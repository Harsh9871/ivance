import type {
  DatabaseMonitorAdapter,
  DbConnectionHealth,
  DbMonitorStatsResult,
  DbSlowQueryRecord,
} from "../../types/adapters.js";
import type { DatabaseMonitorConnectionConfig } from "../../types/config.js";
import { loadOptionalPackage } from "./base.js";

export interface MongoLikeDb {
  command(cmd: Record<string, unknown>): Promise<Record<string, unknown>>;
  admin(): { command(cmd: Record<string, unknown>): Promise<Record<string, unknown>> };
  collection?(name: string): {
    find(query: Record<string, unknown>): {
      sort(s: Record<string, number>): { limit(n: number): { toArray(): Promise<Array<Record<string, unknown>>> } };
    };
  };
}

export interface MongoLikeClient {
  connect(): Promise<unknown>;
  db(name?: string): MongoLikeDb;
  close(): Promise<void>;
}

export type MongoModuleLike = {
  MongoClient: new (uri: string, opts?: Record<string, unknown>) => MongoLikeClient;
};

function buildMongoUri(conn: DatabaseMonitorConnectionConfig): string {
  if (conn.connectionString) return conn.connectionString;
  const auth = conn.user
    ? `${encodeURIComponent(conn.user)}:${encodeURIComponent(conn.password ?? "")}@`
    : "";
  const host = conn.host ?? "127.0.0.1";
  const port = conn.port ?? 27017;
  const db = conn.database ? `/${conn.database}` : "";
  return `mongodb://${auth}${host}:${port}${db}`;
}

export class MongoMonitorAdapter implements DatabaseMonitorAdapter {
  public readonly type = "mongodb" as const;
  private client: MongoLikeClient | null = null;

  constructor(
    public readonly name: string,
    private readonly config: DatabaseMonitorConnectionConfig,
    private readonly cwd: string,
    private readonly moduleOverride?: MongoModuleLike
  ) {}

  public async connect(): Promise<void> {
    if (this.client) return;
    const mongoMod = this.moduleOverride ?? loadOptionalPackage<MongoModuleLike>("mongodb", this.cwd);
    const uri = buildMongoUri(this.config);
    this.client = new mongoMod.MongoClient(uri, {
      maxPoolSize: 2,
      serverSelectionTimeoutMS: 5000,
    });
    await this.client.connect();
  }

  public async checkHealth(): Promise<DbConnectionHealth> {
    const startNs = process.hrtime.bigint();
    try {
      await this.connect();
      const db = this.client!.db(this.config.database);
      await db.command({ ping: 1 });
      return {
        connectionName: this.name,
        type: "mongodb",
        status: "up",
        latencyMs: Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(2)),
        checkedAt: Date.now(),
      };
    } catch (err) {
      return {
        connectionName: this.name,
        type: "mongodb",
        status: "down",
        latencyMs: Number((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(2)),
        checkedAt: Date.now(),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public async collectStats(): Promise<DbMonitorStatsResult> {
    const health = await this.checkHealth();
    if (health.status === "down" || !this.client) {
      return { health, slowQueries: [] };
    }

    const db = this.client.db(this.config.database);
    let databaseSizeBytes = 0;
    let tableOrCollectionCount = 0;
    let activeConnections = 0;
    let idleConnections = 0;
    let maxConnections = 0;
    let activeLocks = 0;
    const slowQueries: DbSlowQueryRecord[] = [];

    try {
      const dbStats = await db.command({ dbStats: 1 });
      databaseSizeBytes = Number(dbStats.dataSize ?? 0) + Number(dbStats.indexSize ?? 0);
      tableOrCollectionCount = Number(dbStats.collections ?? 0);
    } catch {
      // ignore
    }

    try {
      const serverStatus = await db.admin().command({ serverStatus: 1 });
      const conns = serverStatus.connections as Record<string, unknown> | undefined;
      if (conns) {
        const current = Number(conns.current ?? 0);
        const available = Number(conns.available ?? 0);
        activeConnections = Number(conns.active ?? current);
        idleConnections = Math.max(0, current - activeConnections);
        maxConnections = current + available;
      }
      const globalLock = serverStatus.globalLock as Record<string, unknown> | undefined;
      const currentQueue = globalLock?.currentQueue as Record<string, unknown> | undefined;
      if (currentQueue) {
        activeLocks = Number(currentQueue.total ?? 0);
      }
    } catch {
      // serverStatus requires clusterMonitor role; degrade gracefully
    }

    try {
      const thresholdMs = this.config.slowQueryThresholdMs ?? 200;
      if (db.collection) {
        const docs = await db
          .collection("system.profile")
          .find({ millis: { $gte: thresholdMs } })
          .sort({ ts: -1 })
          .limit(10)
          .toArray();
        for (const d of docs) {
          slowQueries.push({
            fingerprint: `${String(d.op ?? "op")} ${String(d.ns ?? "")}`.trim(),
            durationMs: Number(d.millis ?? 0),
            timestamp: d.ts instanceof Date ? d.ts.getTime() : Date.now(),
          });
        }
      }
    } catch {
      // system.profile optional
    }

    return {
      health,
      pool:
        maxConnections > 0
          ? {
              activeConnections,
              idleConnections,
              waitingRequests: 0,
              maxConnections,
              utilizationPercent: Number((((activeConnections + idleConnections) / maxConnections) * 100).toFixed(2)),
            }
          : undefined,
      storage: {
        databaseSizeBytes,
        activeLocks,
        tableOrCollectionCount,
      },
      slowQueries,
    };
  }

  public async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
    }
  }
}
