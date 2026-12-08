import type { NodeWatchEngine } from "../../core/engine.js";
import type { DatabaseMonitorAdapter } from "../../types/adapters.js";
import { type DbQueryExecutionInfo, recordDatabaseQueryHit } from "./base.js";
import { MongoMonitorAdapter } from "./mongodb.js";
import { MysqlMonitorAdapter } from "./mysql.js";
import { PostgresMonitorAdapter } from "./postgres.js";

export class DatabaseMonitorManager {
  private readonly adapters = new Map<string, { adapter: DatabaseMonitorAdapter; timer?: NodeJS.Timeout; intervalMs: number }>();

  constructor(private readonly engine: NodeWatchEngine) {
    if (!engine.config.monitoring.database) return;

    for (const [connName, connCfg] of Object.entries(engine.config.database)) {
      if (!connCfg.enabled) continue;
      const onQuery = (info: DbQueryExecutionInfo) => {
        recordDatabaseQueryHit(engine, connName, info);
      };

      let adapter: DatabaseMonitorAdapter;
      switch (connCfg.type) {
        case "postgres":
          adapter = new PostgresMonitorAdapter(connName, connCfg, engine.config.cwd, undefined, undefined, onQuery);
          break;
        case "mysql":
          adapter = new MysqlMonitorAdapter(connName, connCfg, engine.config.cwd, undefined, undefined, onQuery);
          break;
        case "mongodb":
          adapter = new MongoMonitorAdapter(connName, connCfg, engine.config.cwd);
          break;
      }

      this.adapters.set(connName, {
        adapter,
        intervalMs: connCfg.pollIntervalMs,
      });
    }
  }

  public async start(): Promise<void> {
    for (const [connName, entry] of this.adapters.entries()) {
      // Poll once asynchronously without blocking app startup if DB is temporarily unreachable
      void this.pollOne(connName, entry.adapter);
      entry.timer = setInterval(() => {
        void this.pollOne(connName, entry.adapter);
      }, entry.intervalMs);
      entry.timer.unref();
    }
  }

  public async pollOne(connName: string, adapter: DatabaseMonitorAdapter): Promise<void> {
    try {
      const stats = await adapter.collectStats();
      this.engine.recordDbMetric({
        connectionName: connName,
        dbType: adapter.type,
        timestamp: stats.health.checkedAt,
        status: stats.health.status,
        latencyMs: stats.health.latencyMs,
        activeConnections: stats.pool?.activeConnections,
        idleConnections: stats.pool?.idleConnections,
        maxConnections: stats.pool?.maxConnections,
        dbSizeBytes: stats.storage?.databaseSizeBytes,
        activeLocks: stats.storage?.activeLocks,
        deadlocks: stats.storage?.deadlocks,
        error: stats.health.error,
      });

      for (const sq of stats.slowQueries) {
        this.engine.recordDbSlowQuery(connName, sq.fingerprint, sq.durationMs);
      }
    } catch (err) {
      this.engine.recordDbMetric({
        connectionName: connName,
        dbType: adapter.type,
        timestamp: Date.now(),
        status: "down",
        latencyMs: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  public instrumentClient<TClient>(connectionName: string, client: TClient): TClient {
    const entry = this.adapters.get(connectionName);
    if (!entry?.adapter.instrumentClient) return client;
    return entry.adapter.instrumentClient(client);
  }

  public async stop(): Promise<void> {
    for (const entry of this.adapters.values()) {
      if (entry.timer) {
        clearInterval(entry.timer);
        entry.timer = undefined;
      }
      try {
        await entry.adapter.disconnect();
      } catch {
        // ignore disconnect failures during shutdown
      }
    }
  }
}
