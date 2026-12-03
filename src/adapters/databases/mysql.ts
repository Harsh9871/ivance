import type {
  DatabaseMonitorAdapter,
  DbConnectionHealth,
  DbMonitorStatsResult,
  DbSlowQueryRecord,
} from "../../types/adapters.js";
import type { DatabaseMonitorConnectionConfig } from "../../types/config.js";
import {
  buildConnectionOptions,
  type DbQueryExecutionInfo,
  loadOptionalPackage,
  sanitizeQueryFingerprint,
  wrapSqlClientMethods,
} from "./base.js";

export interface MysqlLikePool {
  query(sql: string, params?: unknown[]): Promise<[Array<Record<string, unknown>>, unknown]>;
  end(): Promise<void>;
}

export type MysqlModuleLike = {
  createPool(opts: Record<string, unknown>): MysqlLikePool;
};

export class MysqlMonitorAdapter implements DatabaseMonitorAdapter {
  public readonly type = "mysql" as const;
  private pool: MysqlLikePool | null = null;

  constructor(
    public readonly name: string,
    private readonly config: DatabaseMonitorConnectionConfig,
    private readonly cwd: string,
    private readonly onSlowQuery?: (fingerprint: string, durationMs: number) => void,
    private readonly moduleOverride?: MysqlModuleLike,
    private readonly onQuery?: (info: DbQueryExecutionInfo) => void
  ) {}

  public async connect(): Promise<void> {
    if (this.pool) return;
    const mysqlMod = this.moduleOverride ?? loadOptionalPackage<MysqlModuleLike>("mysql2/promise", this.cwd);
    const opts = buildConnectionOptions(this.config);
    this.pool = mysqlMod.createPool({
      uri: opts.connectionString,
      host: opts.host,
      port: opts.port,
      database: opts.database,
      user: opts.user,
      password: opts.password,
      connectionLimit: 2,
      connectTimeout: 5000,
    });
  }

  public async checkHealth(): Promise<DbConnectionHealth> {
    const startNs = process.hrtime.bigint();
    try {
      await this.connect();
      await this.pool!.query("SELECT 1 AS ok");
      return {
        connectionName: this.name,
        type: "mysql",
        status: "up",
        latencyMs: Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(2)),
        checkedAt: Date.now(),
      };
    } catch (err) {
      return {
        connectionName: this.name,
        type: "mysql",
        status: "down",
        latencyMs: Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(2)),
        checkedAt: Date.now(),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public async collectStats(): Promise<DbMonitorStatsResult> {
    const health = await this.checkHealth();
    if (health.status === "down" || !this.pool) {
      return { health, slowQueries: [] };
    }

    let activeConnections = 0;
    let idleConnections = 0;
    let maxConnections = 151;
    let databaseSizeBytes = 0;
    let tableOrCollectionCount = 0;
    let activeLocks = 0;
    const slowQueries: DbSlowQueryRecord[] = [];

    try {
      const [statusRows] = await this.pool.query(
        "SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected', 'Threads_running', 'Innodb_row_lock_current_waits')"
      );
      let connected = 0;
      let running = 0;
      for (const r of statusRows) {
        const key = String(r.Variable_name ?? "");
        const val = Number(r.Value ?? 0);
        if (key === "Threads_connected") connected = val;
        if (key === "Threads_running") running = val;
        if (key === "Innodb_row_lock_current_waits") activeLocks = val;
      }
      activeConnections = running;
      idleConnections = Math.max(0, connected - running);
    } catch {
      // ignore
    }

    try {
      const [varRows] = await this.pool.query("SHOW VARIABLES LIKE 'max_connections'");
      const maxRow = varRows[0];
      if (maxRow?.Value) {
        maxConnections = Number(maxRow.Value) || 151;
      }
    } catch {
      // ignore
    }

    try {
      const [sizeRows] = await this.pool.query(
        `SELECT
           COALESCE(SUM(data_length + index_length), 0) AS db_size,
           COUNT(*) AS table_count
         FROM information_schema.TABLES
         WHERE table_schema = DATABASE()`
      );
      const row = sizeRows[0];
      if (row) {
        databaseSizeBytes = Number(row.db_size ?? 0);
        tableOrCollectionCount = Number(row.table_count ?? 0);
      }
    } catch {
      // ignore
    }

    try {
      const thresholdNs = (this.config.slowQueryThresholdMs ?? 200) * 1_000_000;
      const [slowRows] = await this.pool.query(
        `SELECT DIGEST_TEXT, AVG_TIMER_WAIT / 1000000 AS avg_ms, COUNT_STAR AS calls
         FROM performance_schema.events_statements_summary_by_digest
         WHERE AVG_TIMER_WAIT >= ? AND DIGEST_TEXT IS NOT NULL
         ORDER BY AVG_TIMER_WAIT DESC
         LIMIT 10`,
        [thresholdNs]
      );
      const now = Date.now();
      for (const r of slowRows) {
        slowQueries.push({
          fingerprint: sanitizeQueryFingerprint(String(r.DIGEST_TEXT ?? "")),
          durationMs: Number(r.avg_ms ?? 0),
          calls: Number(r.calls ?? 1),
          timestamp: now,
        });
      }
    } catch {
      // performance_schema may be disabled or lack SELECT permission
    }

    const totalUsed = activeConnections + idleConnections;
    return {
      health,
      pool: {
        activeConnections,
        idleConnections,
        waitingRequests: 0,
        maxConnections,
        utilizationPercent: maxConnections > 0 ? Number(((totalUsed / maxConnections) * 100).toFixed(2)) : 0,
      },
      storage: {
        databaseSizeBytes,
        activeLocks,
        tableOrCollectionCount,
      },
      slowQueries,
    };
  }

  public instrumentClient<TClient>(client: TClient): TClient {
    if (!client || typeof client !== "object") return client;
    return wrapSqlClientMethods(
      client as unknown as object,
      ["query", "execute"],
      this.config.slowQueryThresholdMs ?? 200,
      (fp, dur) => this.onSlowQuery?.(fp, dur),
      this.onQuery
    ) as unknown as TClient;
  }

  public async disconnect(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
