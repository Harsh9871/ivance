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

export interface PgLikePool {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  end(): Promise<void>;
  totalCount?: number;
  idleCount?: number;
  waitingCount?: number;
}

export type PgModuleLike = {
  Pool: new (opts: Record<string, unknown>) => PgLikePool;
};

export class PostgresMonitorAdapter implements DatabaseMonitorAdapter {
  public readonly type = "postgres" as const;
  private pool: PgLikePool | null = null;

  constructor(
    public readonly name: string,
    private readonly config: DatabaseMonitorConnectionConfig,
    private readonly cwd: string,
    private readonly onSlowQuery?: (fingerprint: string, durationMs: number) => void,
    private readonly moduleOverride?: PgModuleLike,
    private readonly onQuery?: (info: DbQueryExecutionInfo) => void
  ) {}

  public async connect(): Promise<void> {
    if (this.pool) return;
    const pgMod = this.moduleOverride ?? loadOptionalPackage<PgModuleLike>("pg", this.cwd);
    const opts = buildConnectionOptions(this.config);
    this.pool = new pgMod.Pool({
      ...opts,
      max: 2,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }

  public async checkHealth(): Promise<DbConnectionHealth> {
    const startNs = process.hrtime.bigint();
    try {
      await this.connect();
      await this.pool!.query("SELECT 1 AS ok");
      return {
        connectionName: this.name,
        type: "postgres",
        status: "up",
        latencyMs: Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(2)),
        checkedAt: Date.now(),
      };
    } catch (err) {
      return {
        connectionName: this.name,
        type: "postgres",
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
    let maxConnections = 100;
    let databaseSizeBytes = 0;
    let activeLocks = 0;
    let deadlocks = 0;
    const slowQueries: DbSlowQueryRecord[] = [];

    try {
      const activityRes = await this.pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE state = 'active')::int AS active_count,
           COUNT(*) FILTER (WHERE state = 'idle')::int AS idle_count
         FROM pg_stat_activity
         WHERE datname = current_database()`
      );
      const row = activityRes.rows[0];
      if (row) {
        activeConnections = Number(row.active_count ?? 0);
        idleConnections = Number(row.idle_count ?? 0);
      }
    } catch {
      // Elevated privileges may be restricted; degrade gracefully
    }

    try {
      const maxRes = await this.pool.query("SHOW max_connections");
      const maxRow = maxRes.rows[0];
      if (maxRow?.max_connections) {
        maxConnections = Number(maxRow.max_connections) || 100;
      }
    } catch {
      // ignore
    }

    try {
      const sizeRes = await this.pool.query(
        `SELECT
           pg_database_size(current_database())::bigint AS db_size,
           (SELECT deadlocks FROM pg_stat_database WHERE datname = current_database())::int AS deadlocks,
           (SELECT COUNT(*) FROM pg_locks WHERE granted = true)::int AS locks`
      );
      const row = sizeRes.rows[0];
      if (row) {
        databaseSizeBytes = Number(row.db_size ?? 0);
        deadlocks = Number(row.deadlocks ?? 0);
        activeLocks = Number(row.locks ?? 0);
      }
    } catch {
      // ignore
    }

    try {
      const threshold = this.config.slowQueryThresholdMs ?? 200;
      const slowRes = await this.pool.query(
        `SELECT query, mean_exec_time, calls
         FROM pg_stat_statements
         WHERE mean_exec_time >= $1
         ORDER BY mean_exec_time DESC
         LIMIT 10`,
        [threshold]
      );
      const now = Date.now();
      for (const r of slowRes.rows) {
        slowQueries.push({
          fingerprint: sanitizeQueryFingerprint(String(r.query ?? "")),
          durationMs: Number(r.mean_exec_time ?? 0),
          calls: Number(r.calls ?? 1),
          timestamp: now,
        });
      }
    } catch {
      // pg_stat_statements is optional and may not be enabled
    }

    const totalUsed = activeConnections + idleConnections;
    return {
      health,
      pool: {
        activeConnections,
        idleConnections,
        waitingRequests: this.pool.waitingCount ?? 0,
        maxConnections,
        utilizationPercent: maxConnections > 0 ? Number(((totalUsed / maxConnections) * 100).toFixed(2)) : 0,
      },
      storage: {
        databaseSizeBytes,
        activeLocks,
        deadlocks,
      },
      slowQueries,
    };
  }

  public instrumentClient<TClient>(client: TClient): TClient {
    if (!client || typeof client !== "object") return client;
    return wrapSqlClientMethods(
      client as unknown as object,
      ["query"],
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
