import crypto from "node:crypto";
import { loadOptionalPackage } from "../../adapters/databases/base.js";
import type {
  AlertQuery,
  AnalyticsQuery,
  AnalyticsSummary,
  CustomMetricsQuery,
  CustomMetricsSummary,
  DbStatsQuery,
  ErrorEventRecord,
  ErrorGroupRecord,
  ErrorQuery,
  JobQuery,
  JobSummary,
  LogQuery,
  MigrationResult,
  PaginatedResult,
  PaginationFilter,
  RequestMetricsSummary,
  RequestQuery,
  SecurityEventsQuery,
  StorageAdapter,
  SystemMetricsQuery,
} from "../../types/adapters.js";
import type { ResolvedNodeWatchConfig } from "../../types/config.js";
import type {
  AlertRecord,
  AnalyticsTelemetryEvent,
  AppLogEvent,
  CustomMetricEvent,
  DbMetricSnapshot,
  DbSlowQueryEvent,
  HealthSnapshot,
  JobTelemetryEvent,
  ProjectRegistration,
  RequestTelemetryEvent,
  SecurityTelemetryEvent,
  SystemMetricSnapshot,
  TelemetryBatch,
} from "../../types/events.js";
import { getMongoCollectionSpecs } from "../schemas/mongodb.js";
import { aggregateAnalyticsEvents, aggregateCustomMetrics, aggregateRequestMetrics } from "../shared/metrics-aggregator.js";

export interface MongoCursorLike {
  sort(s: Record<string, 1 | -1>): MongoCursorLike;
  skip(n: number): MongoCursorLike;
  limit(n: number): MongoCursorLike;
  toArray(): Promise<Array<Record<string, unknown>>>;
}

export interface MongoCollectionLike {
  createIndex(keys: Record<string, 1 | -1>, opts?: Record<string, unknown>): Promise<unknown>;
  insertMany(docs: Array<Record<string, unknown>>): Promise<unknown>;
  updateOne(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    opts?: Record<string, unknown>
  ): Promise<{ matchedCount?: number; modifiedCount?: number; upsertedId?: unknown }>;
  findOne(filter: Record<string, unknown>, opts?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  find(filter: Record<string, unknown>): MongoCursorLike;
  countDocuments(filter: Record<string, unknown>): Promise<number>;
  deleteMany(filter: Record<string, unknown>): Promise<{ deletedCount?: number }>;
}

export interface MongoStorageDb {
  collection(name: string): MongoCollectionLike;
  listCollections(filter?: Record<string, unknown>): { toArray(): Promise<Array<{ name: string }>> };
  command(cmd: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export interface MongoStorageClient {
  connect(): Promise<unknown>;
  db(name?: string): MongoStorageDb;
  close(): Promise<void>;
}

export type MongoStorageModule = {
  MongoClient: new (uri: string, opts?: Record<string, unknown>) => MongoStorageClient;
};

function buildMongoUri(s: ResolvedNodeWatchConfig["storage"]): string {
  if (s.connectionString) return s.connectionString;
  const auth = s.user ? `${encodeURIComponent(s.user)}:${encodeURIComponent(s.password ?? "")}@` : "";
  const host = s.host ?? "127.0.0.1";
  const port = s.port ?? 27017;
  const db = s.database ? `/${s.database}` : "/nodewatch";
  return `mongodb://${auth}${host}:${port}${db}`;
}

function buildMongoFilter(filter: PaginationFilter, tsField = "timestamp"): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  if (filter.projectId) query.projectId = filter.projectId;
  if (filter.from !== undefined || filter.to !== undefined) {
    const range: Record<string, number> = {};
    if (filter.from !== undefined) range.$gte = filter.from;
    if (filter.to !== undefined) range.$lte = filter.to;
    query[tsField] = range;
  }
  return query;
}

export class MongoStorageAdapter implements StorageAdapter {
  public readonly type = "mongodb" as const;
  private client: MongoStorageClient | null = null;
  private db: MongoStorageDb | null = null;
  private readonly p: string;

  constructor(
    private readonly config: ResolvedNodeWatchConfig,
    private readonly moduleOverride?: MongoStorageModule
  ) {
    this.p = config.storage.tablePrefix;
  }

  private ensureDb(): MongoStorageDb {
    if (!this.db) {
      throw new Error("[NodeWatch Storage] MongoDB adapter is not initialized. Call init() first.");
    }
    return this.db;
  }

  private col(suffix: string): MongoCollectionLike {
    return this.ensureDb().collection(`${this.p}${suffix}`);
  }

  public async init(): Promise<void> {
    if (this.db) return;
    const mongoMod = this.moduleOverride ?? loadOptionalPackage<MongoStorageModule>("mongodb", this.config.cwd);
    this.client = new mongoMod.MongoClient(buildMongoUri(this.config.storage), {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10_000,
    });
    await this.client.connect();
    this.db = this.client.db(this.config.storage.database);
    await this.db.command({ ping: 1 });

    if (this.config.storage.autoMigrate) {
      await this.runMigrations();
    } else {
      const existing = await this.db.listCollections({ name: `${this.p}migrations` }).toArray();
      if (existing.length === 0) {
        throw new Error(
          `[NodeWatch Storage] autoMigrate is disabled and "${this.p}migrations" collection does not exist in MongoDB.`
        );
      }
    }
  }

  public async runMigrations(): Promise<MigrationResult> {
    const db = this.ensureDb();
    const specs = getMongoCollectionSpecs(this.p);
    for (const spec of specs) {
      const c = db.collection(spec.collection);
      for (const idx of spec.indexes) {
        const opts: Record<string, unknown> = {};
        if (idx.unique) opts.unique = true;
        if (idx.expireAfterSeconds !== undefined) opts.expireAfterSeconds = idx.expireAfterSeconds;
        await c.createIndex(idx.keys, opts);
      }
    }

    const migCol = this.col("migrations");
    const docs = await migCol.find({}).sort({ version: 1 }).toArray();
    const seen = new Set(docs.map((d) => Number(d.version)));
    const applied: string[] = [];
    const migrations = [
      { version: 1, name: "001_initial_schema" },
      { version: 2, name: "002_v2_infrastructure" },
      { version: 3, name: "003_v3_analytics" },
      { version: 4, name: "004_v4_ecosystem" },
    ];
    let currentVersion = Math.max(0, ...seen);
    for (const m of migrations) {
      if (!seen.has(m.version)) {
        await migCol.updateOne(
          { version: m.version },
          { $setOnInsert: { version: m.version, name: m.name, appliedAt: Date.now() } },
          { upsert: true }
        );
        applied.push(m.name);
        currentVersion = m.version;
      }
    }
    return { applied, currentVersion };
  }

  public async upsertProject(project: ProjectRegistration): Promise<void> {
    await this.col("projects").updateOne(
      { id: project.id },
      {
        $set: {
          name: project.name,
          environment: project.environment,
          serverId: project.serverId,
          lastSeenAt: project.lastSeenAt,
        },
        $setOnInsert: { id: project.id, createdAt: project.createdAt },
      },
      { upsert: true }
    );
  }

  public async listProjects(): Promise<ProjectRegistration[]> {
    const docs = await this.col("projects").find({}).sort({ lastSeenAt: -1 }).toArray();
    return docs.map((d) => ({
      id: String(d.id),
      name: String(d.name),
      environment: String(d.environment),
      serverId: String(d.serverId),
      createdAt: Number(d.createdAt),
      lastSeenAt: Number(d.lastSeenAt),
    }));
  }

  public async writeBatch(batch: TelemetryBatch): Promise<void> {
    const retMs = this.config.storage.retentionMs;
    const withExpiry = (ts: number) => new Date(ts + retMs);

    if (batch.requests.length > 0) {
      await this.col("request_logs").insertMany(
        batch.requests.map((r) => ({ ...r, kind: undefined, expiresAt: withExpiry(r.timestamp) }))
      );
    }
    if (batch.logs.length > 0) {
      await this.col("app_logs").insertMany(
        batch.logs.map((l) => ({ ...l, kind: undefined, expiresAt: withExpiry(l.timestamp) }))
      );
    }
    for (const e of batch.errors) {
      const grp = await this.col("error_groups").findOne({ projectId: e.projectId, fingerprint: e.fingerprint });
      const groupId = grp ? String(grp.id) : crypto.randomUUID();
      await this.col("error_groups").updateOne(
        { projectId: e.projectId, fingerprint: e.fingerprint },
        {
          $setOnInsert: {
            id: groupId,
            projectId: e.projectId,
            fingerprint: e.fingerprint,
            name: e.name,
            firstSeenAt: e.timestamp,
            status: "open",
          },
          $set: {
            message: e.message,
            lastSeenAt: e.timestamp,
            latestStackTrace: e.stackTrace,
            latestContext: e.context,
          },
          $inc: { occurrenceCount: 1 },
        },
        { upsert: true }
      );
      await this.col("error_events").insertMany([
        {
          id: e.id,
          groupId,
          projectId: e.projectId,
          timestamp: e.timestamp,
          stackTrace: e.stackTrace,
          context: e.context,
          traceId: e.traceId,
          expiresAt: withExpiry(e.timestamp),
        },
      ]);
    }
    if (batch.dbMetrics.length > 0) {
      await this.col("db_metrics").insertMany(
        batch.dbMetrics.map((m) => ({ ...m, kind: undefined, expiresAt: withExpiry(m.timestamp) }))
      );
    }
    if (batch.dbSlowQueries.length > 0) {
      await this.col("db_slow_queries").insertMany(
        batch.dbSlowQueries.map((q) => ({ ...q, kind: undefined, expiresAt: withExpiry(q.timestamp) }))
      );
    }
    if (batch.healthSnapshots.length > 0) {
      await this.col("health_snapshots").insertMany(
        batch.healthSnapshots.map((h) => ({ ...h, kind: undefined, expiresAt: withExpiry(h.timestamp) }))
      );
    }
    if (batch.systemMetrics.length > 0) {
      await this.col("system_metrics").insertMany(
        batch.systemMetrics.map((s) => ({ ...s, kind: undefined, expiresAt: withExpiry(s.timestamp) }))
      );
    }
    if (batch.jobs.length > 0) {
      await this.col("job_events").insertMany(
        batch.jobs.map((j) => ({ ...j, kind: undefined, expiresAt: withExpiry(j.timestamp) }))
      );
    }
    if (batch.analytics.length > 0) {
      await this.col("analytics_events").insertMany(
        batch.analytics.map((a) => ({ ...a, kind: undefined, expiresAt: withExpiry(a.timestamp) }))
      );
    }
    if (batch.customMetrics?.length > 0) {
      await this.col("custom_metrics").insertMany(
        batch.customMetrics.map((m) => ({ ...m, kind: undefined, expiresAt: withExpiry(m.timestamp) }))
      );
    }
    if (batch.securityEvents?.length > 0) {
      await this.col("security_events").insertMany(
        batch.securityEvents.map((s) => ({ ...s, kind: undefined, expiresAt: withExpiry(s.timestamp) }))
      );
    }
  }

  public async queryMetrics(filter: PaginationFilter): Promise<RequestMetricsSummary> {
    const now = Date.now();
    const from = filter.from ?? now - 60 * 60 * 1000;
    const to = filter.to ?? now;
    const docs = await this.col("request_logs")
      .find(buildMongoFilter({ ...filter, from, to }))
      .toArray();
    return aggregateRequestMetrics(
      docs.map((d) => ({
        timestamp: Number(d.timestamp),
        method: String(d.method),
        routeKey: String(d.route || d.path),
        statusCode: Number(d.statusCode),
        durationMs: Number(d.durationMs),
        isSlow: Boolean(d.isSlow),
      })),
      from,
      to
    );
  }

  public async queryRequests(filter: RequestQuery): Promise<PaginatedResult<Omit<RequestTelemetryEvent, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);
    const q = buildMongoFilter(filter);
    if (filter.statusCode !== undefined) q.statusCode = filter.statusCode;
    if (filter.minStatus !== undefined) q.statusCode = { $gte: filter.minStatus };
    if (filter.slowOnly) q.isSlow = true;
    if (filter.method) q.method = filter.method.toUpperCase();
    if (filter.pathContains) q.path = { $regex: filter.pathContains, $options: "i" };
    if (filter.traceId) q.traceId = filter.traceId;

    const col = this.col("request_logs");
    const total = await col.countDocuments(q);
    const docs = await col.find(q).sort({ timestamp: -1 }).skip(offset).limit(limit).toArray();
    return {
      total,
      limit,
      offset,
      items: docs as unknown as Array<Omit<RequestTelemetryEvent, "kind">>,
    };
  }

  public async queryLogs(filter: LogQuery): Promise<PaginatedResult<Omit<AppLogEvent, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);
    const q = buildMongoFilter(filter);
    if (filter.level) q.level = filter.level;
    if (filter.traceId) q.traceId = filter.traceId;
    if (filter.search) q.message = { $regex: filter.search, $options: "i" };

    const col = this.col("app_logs");
    const total = await col.countDocuments(q);
    const docs = await col.find(q).sort({ timestamp: -1 }).skip(offset).limit(limit).toArray();
    return { total, limit, offset, items: docs as unknown as Array<Omit<AppLogEvent, "kind">> };
  }

  public async queryErrors(filter: ErrorQuery): Promise<PaginatedResult<ErrorGroupRecord>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);
    const q = buildMongoFilter(filter, "lastSeenAt");
    if (filter.status) q.status = filter.status;
    if (filter.search) {
      q.$or = [
        { name: { $regex: filter.search, $options: "i" } },
        { message: { $regex: filter.search, $options: "i" } },
      ];
    }

    const col = this.col("error_groups");
    const total = await col.countDocuments(q);
    const docs = await col.find(q).sort({ lastSeenAt: -1 }).skip(offset).limit(limit).toArray();
    return { total, limit, offset, items: docs as unknown as ErrorGroupRecord[] };
  }

  public async queryErrorEvents(groupId: string, limit = 50): Promise<ErrorEventRecord[]> {
    const safeLimit = Math.min(200, Math.max(1, limit));
    const docs = await this.col("error_events")
      .find({ groupId })
      .sort({ timestamp: -1 })
      .limit(safeLimit)
      .toArray();
    return docs as unknown as ErrorEventRecord[];
  }

  public async updateErrorStatus(groupId: string, status: ErrorGroupRecord["status"]): Promise<boolean> {
    const res = await this.col("error_groups").updateOne({ id: groupId }, { $set: { status } });
    return (res.matchedCount ?? 0) > 0;
  }

  public async queryDbMetrics(filter: DbStatsQuery): Promise<Array<Omit<DbMetricSnapshot, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const q = buildMongoFilter(filter);
    if (filter.connectionName) q.connectionName = filter.connectionName;
    const docs = await this.col("db_metrics").find(q).sort({ timestamp: -1 }).limit(limit).toArray();
    return docs as unknown as Array<Omit<DbMetricSnapshot, "kind">>;
  }

  public async queryDbSlowQueries(filter: DbStatsQuery): Promise<Array<Omit<DbSlowQueryEvent, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const q = buildMongoFilter(filter);
    if (filter.connectionName) q.connectionName = filter.connectionName;
    if (filter.traceId) q.traceId = filter.traceId;
    const docs = await this.col("db_slow_queries").find(q).sort({ timestamp: -1 }).limit(limit).toArray();
    return docs as unknown as Array<Omit<DbSlowQueryEvent, "kind">>;
  }

  public async queryLatestHealth(projectId?: string): Promise<Omit<HealthSnapshot, "kind"> | null> {
    const docs = await this.col("health_snapshots")
      .find(projectId ? { projectId } : {})
      .sort({ timestamp: -1 })
      .limit(1)
      .toArray();
    return (docs[0] as unknown as Omit<HealthSnapshot, "kind">) ?? null;
  }

  public async querySystemMetrics(filter: SystemMetricsQuery): Promise<Array<Omit<SystemMetricSnapshot, "kind">>> {
    const limit = Math.min(1000, Math.max(1, filter.limit ?? 120));
    const q = buildMongoFilter(filter);
    if (filter.serverId) q.serverId = filter.serverId;
    const docs = await this.col("system_metrics").find(q).sort({ timestamp: -1 }).limit(limit).toArray();
    return docs as unknown as Array<Omit<SystemMetricSnapshot, "kind">>;
  }

  public async queryJobs(filter: JobQuery): Promise<JobSummary> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const q = buildMongoFilter(filter);
    if (filter.status) q.status = filter.status;
    if (filter.queueName) q.queueName = filter.queueName;
    if (filter.jobName) q.jobName = filter.jobName;

    const allDocs = (await this.col("job_events").find(q).sort({ timestamp: -1 }).toArray()) as unknown as Array<
      Omit<JobTelemetryEvent, "kind">
    >;
    let pending = 0, active = 0, completed = 0, failed = 0, durSum = 0, durCnt = 0;
    for (const j of allDocs) {
      if (j.status === "pending") pending++;
      if (j.status === "active") active++;
      if (j.status === "completed") completed++;
      if (j.status === "failed") failed++;
      if (j.durationMs !== undefined) {
        durSum += j.durationMs;
        durCnt++;
      }
    }
    return {
      pending,
      active,
      completed,
      failed,
      avgDurationMs: durCnt > 0 ? Number((durSum / durCnt).toFixed(2)) : 0,
      recent: allDocs.slice(0, limit),
    };
  }

  public async upsertAlert(alert: AlertRecord): Promise<void> {
    await this.col("alerts").updateOne(
      { id: alert.id },
      { $set: alert },
      { upsert: true }
    );
  }

  public async queryAlerts(filter: AlertQuery): Promise<AlertRecord[]> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const q = buildMongoFilter(filter, "firedAt");
    if (filter.status) q.status = filter.status;
    const docs = await this.col("alerts").find(q).sort({ firedAt: -1 }).limit(limit).toArray();
    return docs as unknown as AlertRecord[];
  }

  public async queryAnalytics(filter: AnalyticsQuery): Promise<AnalyticsSummary> {
    const q = buildMongoFilter(filter);
    if (filter.eventName) q.eventName = filter.eventName;
    const docs = await this.col("analytics_events").find(q).sort({ timestamp: 1 }).toArray();
    return aggregateAnalyticsEvents(
      docs as unknown as Array<Omit<AnalyticsTelemetryEvent, "kind">>,
      filter.funnelSteps ?? [],
      filter.limit ?? 50
    );
  }

  public async queryCustomMetrics(filter: CustomMetricsQuery): Promise<CustomMetricsSummary> {
    const q = buildMongoFilter(filter);
    if (filter.name) q.name = filter.name;
    if (filter.metricType) q.metricType = filter.metricType;
    const docs = await this.col("custom_metrics").find(q).sort({ timestamp: 1 }).toArray();
    return aggregateCustomMetrics(
      docs as unknown as Array<Omit<CustomMetricEvent, "kind">>,
      filter.limit ?? 100
    );
  }

  public async querySecurityEvents(filter: SecurityEventsQuery): Promise<Array<Omit<SecurityTelemetryEvent, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const q = buildMongoFilter(filter);
    if (filter.eventType) q.eventType = filter.eventType;
    const docs = await this.col("security_events").find(q).sort({ timestamp: -1 }).limit(limit).toArray();
    return docs as unknown as Array<Omit<SecurityTelemetryEvent, "kind">>;
  }

  public async pruneBefore(cutoffEpochMs: number): Promise<{ deletedRows: number }> {
    let deletedRows = 0;
    const cols = [
      "request_logs",
      "app_logs",
      "error_events",
      "db_metrics",
      "db_slow_queries",
      "health_snapshots",
      "system_metrics",
      "job_events",
      "analytics_events",
      "custom_metrics",
      "security_events",
    ];
    for (const c of cols) {
      const r = await this.col(c).deleteMany({ timestamp: { $lt: cutoffEpochMs } });
      deletedRows += r.deletedCount ?? 0;
    }
    const grp = await this.col("error_groups").deleteMany({ lastSeenAt: { $lt: cutoffEpochMs } });
    deletedRows += grp.deletedCount ?? 0;
    const al = await this.col("alerts").deleteMany({ firedAt: { $lt: cutoffEpochMs }, status: "resolved" });
    deletedRows += al.deletedCount ?? 0;
    return { deletedRows };
  }

  public async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.db = null;
    }
  }
}
