import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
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
import { aggregateAnalyticsEvents, aggregateCustomMetrics, aggregateRequestMetrics } from "../shared/metrics-aggregator.js";
import { mapCustomMetricRow, mapSecurityEventRow } from "../shared/sql-helpers.js";
import { openSqliteConnection, type SqliteConnection } from "./driver.js";
import { SQLITE_MIGRATIONS } from "./migrations/001_initial.js";

function buildWhereClause(
  conditions: string[],
  params: unknown[],
  filter: PaginationFilter,
  tsCol = "timestamp"
): void {
  if (filter.projectId) {
    conditions.push("project_id = ?");
    params.push(filter.projectId);
  }
  if (filter.from !== undefined) {
    conditions.push(`${tsCol} >= ?`);
    params.push(filter.from);
  }
  if (filter.to !== undefined) {
    conditions.push(`${tsCol} <= ?`);
    params.push(filter.to);
  }
}

export class SqliteStorageAdapter implements StorageAdapter {
  public readonly type = "sqlite" as const;
  private db: SqliteConnection | null = null;

  constructor(private readonly config: ResolvedNodeWatchConfig) {}

  private ensureDb(): SqliteConnection {
    if (!this.db) {
      throw new Error("[NodeWatch Storage] SQLite adapter is not initialized. Call init() first.");
    }
    return this.db;
  }

  public async init(): Promise<void> {
    if (this.db) return;

    const dbDir = path.dirname(this.config.storage.path);
    fs.mkdirSync(dbDir, { recursive: true });
    fs.mkdirSync(this.config.storage.logsDir, { recursive: true });

    const db = openSqliteConnection(this.config.storage.path, this.config.cwd);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = NORMAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 5000;");
    this.db = db;

    if (this.config.storage.autoMigrate) {
      await this.runMigrations();
    } else {
      const exists = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'nw_migrations'")
        .get();
      if (!exists) {
        throw new Error(
          "[NodeWatch Storage] autoMigrate is disabled and nw_migrations table does not exist. Run migrations manually first."
        );
      }
    }
  }

  public async runMigrations(): Promise<MigrationResult> {
    const db = this.ensureDb();
    db.exec(`
      CREATE TABLE IF NOT EXISTS nw_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      );
    `);

    const rows = db.prepare("SELECT version FROM nw_migrations ORDER BY version ASC").all();
    const appliedVersions = new Set(rows.map((r) => Number(r.version)));
    const applied: string[] = [];
    let currentVersion = 0;
    for (const v of appliedVersions) {
      if (v > currentVersion) currentVersion = v;
    }

    for (const migration of SQLITE_MIGRATIONS) {
      if (appliedVersions.has(migration.version)) continue;
      db.exec("BEGIN IMMEDIATE;");
      try {
        db.exec(migration.upSql);
        db.prepare("INSERT INTO nw_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
          migration.version,
          migration.name,
          Date.now()
        );
        db.exec("COMMIT;");
        applied.push(migration.name);
        currentVersion = migration.version;
      } catch (err) {
        db.exec("ROLLBACK;");
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`[NodeWatch Storage] Migration "${migration.name}" failed: ${msg}`);
      }
    }

    return { applied, currentVersion };
  }

  public async upsertProject(project: ProjectRegistration): Promise<void> {
    const db = this.ensureDb();
    db.prepare(
      `INSERT INTO nw_projects (id, name, environment, server_id, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         environment = excluded.environment,
         server_id = excluded.server_id,
         last_seen_at = excluded.last_seen_at`
    ).run(
      project.id,
      project.name,
      project.environment,
      project.serverId,
      project.createdAt,
      project.lastSeenAt
    );
  }

  public async listProjects(): Promise<ProjectRegistration[]> {
    const db = this.ensureDb();
    const rows = db
      .prepare("SELECT id, name, environment, server_id, created_at, last_seen_at FROM nw_projects ORDER BY last_seen_at DESC")
      .all();
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      environment: String(r.environment),
      serverId: String(r.server_id),
      createdAt: Number(r.created_at),
      lastSeenAt: Number(r.last_seen_at),
    }));
  }

  public async writeBatch(batch: TelemetryBatch): Promise<void> {
    const db = this.ensureDb();
    const total =
      batch.requests.length +
      batch.logs.length +
      batch.errors.length +
      batch.dbMetrics.length +
      batch.dbSlowQueries.length +
      batch.healthSnapshots.length +
      batch.systemMetrics.length +
      batch.jobs.length +
      batch.analytics.length +
      batch.customMetrics.length +
      batch.securityEvents.length;

    if (total === 0) return;

    db.exec("BEGIN IMMEDIATE;");
    try {
      if (batch.requests.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_request_logs
           (id, project_id, timestamp, method, path, route, status_code, duration_ms, is_slow, bytes_out, trace_id, ip_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const r of batch.requests) {
          stmt.run(
            r.id,
            r.projectId,
            r.timestamp,
            r.method,
            r.path,
            r.route ?? null,
            r.statusCode,
            r.durationMs,
            r.isSlow ? 1 : 0,
            r.bytesOut ?? null,
            r.traceId ?? null,
            r.ipHash ?? null
          );
        }
      }

      if (batch.logs.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_app_logs (id, project_id, timestamp, level, message, meta_json, trace_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const l of batch.logs) {
          stmt.run(
            l.id,
            l.projectId,
            l.timestamp,
            l.level,
            l.message,
            l.meta ? JSON.stringify(l.meta) : null,
            l.traceId ?? null
          );
        }
      }

      if (batch.errors.length > 0) {
        const upsertGroup = db.prepare(
          `INSERT INTO nw_error_groups
           (id, project_id, fingerprint, name, message, occurrence_count, first_seen_at, last_seen_at, status, latest_stack_trace, latest_context_json)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'open', ?, ?)
           ON CONFLICT(project_id, fingerprint) DO UPDATE SET
             occurrence_count = nw_error_groups.occurrence_count + 1,
             last_seen_at = MAX(nw_error_groups.last_seen_at, excluded.last_seen_at),
             message = excluded.message,
             latest_stack_trace = COALESCE(excluded.latest_stack_trace, nw_error_groups.latest_stack_trace),
             latest_context_json = COALESCE(excluded.latest_context_json, nw_error_groups.latest_context_json)`
        );
        const selectGroup = db.prepare(
          "SELECT id FROM nw_error_groups WHERE project_id = ? AND fingerprint = ?"
        );
        const insertEvent = db.prepare(
          `INSERT INTO nw_error_events (id, group_id, project_id, timestamp, stack_trace, context_json, trace_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );

        for (const e of batch.errors) {
          const ctxJson = e.context ? JSON.stringify(e.context) : null;
          const candidateGroupId = crypto.randomUUID();
          upsertGroup.run(
            candidateGroupId,
            e.projectId,
            e.fingerprint,
            e.name,
            e.message,
            e.timestamp,
            e.timestamp,
            e.stackTrace ?? null,
            ctxJson
          );
          const groupRow = selectGroup.get(e.projectId, e.fingerprint);
          const groupId = groupRow ? String(groupRow.id) : candidateGroupId;
          insertEvent.run(
            e.id,
            groupId,
            e.projectId,
            e.timestamp,
            e.stackTrace ?? null,
            ctxJson,
            e.traceId ?? null
          );
        }
      }

      if (batch.dbMetrics.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_db_metrics
           (id, project_id, connection_name, db_type, timestamp, status, latency_ms, active_connections, idle_connections, max_connections, db_size_bytes, active_locks, deadlocks, error)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const m of batch.dbMetrics) {
          stmt.run(
            m.id,
            m.projectId,
            m.connectionName,
            m.dbType,
            m.timestamp,
            m.status,
            m.latencyMs,
            m.activeConnections ?? null,
            m.idleConnections ?? null,
            m.maxConnections ?? null,
            m.dbSizeBytes ?? null,
            m.activeLocks ?? null,
            m.deadlocks ?? null,
            m.error ?? null
          );
        }
      }

      if (batch.dbSlowQueries.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_db_slow_queries (id, project_id, connection_name, timestamp, fingerprint, duration_ms, route, method, trace_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const q of batch.dbSlowQueries) {
          stmt.run(
            q.id,
            q.projectId,
            q.connectionName,
            q.timestamp,
            q.fingerprint,
            q.durationMs,
            q.route ?? null,
            q.method ?? null,
            q.traceId ?? null
          );
        }
      }

      if (batch.healthSnapshots.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_health_snapshots
           (id, project_id, timestamp, uptime_sec, rss_bytes, heap_used_bytes, event_loop_lag_ms, cpu_user_us, cpu_system_us)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const h of batch.healthSnapshots) {
          stmt.run(
            h.id,
            h.projectId,
            h.timestamp,
            h.uptimeSec,
            h.rssBytes,
            h.heapUsedBytes,
            h.eventLoopLagMs,
            h.cpuUserUs,
            h.cpuSystemUs
          );
        }
      }

      if (batch.systemMetrics.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_system_metrics
           (id, project_id, server_id, timestamp, cpu_percent, load_1m, load_5m, load_15m,
            mem_total_bytes, mem_used_bytes, mem_percent, disk_total_bytes, disk_used_bytes, disk_percent,
            disk_read_bytes_sec, disk_write_bytes_sec, net_rx_bytes_sec, net_tx_bytes_sec, process_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const s of batch.systemMetrics) {
          stmt.run(
            s.id,
            s.projectId,
            s.serverId,
            s.timestamp,
            s.cpuPercent,
            s.load1m,
            s.load5m,
            s.load15m,
            s.memTotalBytes,
            s.memUsedBytes,
            s.memPercent,
            s.diskTotalBytes,
            s.diskUsedBytes,
            s.diskPercent,
            s.diskReadBytesSec,
            s.diskWriteBytesSec,
            s.netRxBytesSec,
            s.netTxBytesSec,
            s.processCount
          );
        }
      }

      if (batch.jobs.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_job_events
           (id, project_id, job_name, job_id, queue_name, timestamp, status, duration_ms, attempts, error_message, meta_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const j of batch.jobs) {
          stmt.run(
            j.id,
            j.projectId,
            j.jobName,
            j.jobId,
            j.queueName,
            j.timestamp,
            j.status,
            j.durationMs ?? null,
            j.attempts,
            j.errorMessage ?? null,
            j.meta ? JSON.stringify(j.meta) : null
          );
        }
      }

      if (batch.analytics.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_analytics_events
           (id, project_id, visitor_id, session_id, event_type, event_name, path, referrer, value, meta_json, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const a of batch.analytics) {
          stmt.run(
            a.id,
            a.projectId,
            a.visitorId,
            a.sessionId,
            a.eventType,
            a.eventName,
            a.path ?? null,
            a.referrer ?? null,
            a.value ?? null,
            a.meta ? JSON.stringify(a.meta) : null,
            a.timestamp
          );
        }
      }

      if (batch.customMetrics.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_custom_metrics (id, project_id, name, metric_type, value, tags_json, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const m of batch.customMetrics) {
          stmt.run(
            m.id,
            m.projectId,
            m.name,
            m.metricType,
            m.value,
            m.tags ? JSON.stringify(m.tags) : null,
            m.timestamp
          );
        }
      }

      if (batch.securityEvents.length > 0) {
        const stmt = db.prepare(
          `INSERT INTO nw_security_events (id, project_id, event_type, severity, actor, ip_hash, path, details_json, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const s of batch.securityEvents) {
          stmt.run(
            s.id,
            s.projectId,
            s.eventType,
            s.severity,
            s.actor ?? null,
            s.ipHash ?? null,
            s.path ?? null,
            s.details ? JSON.stringify(s.details) : null,
            s.timestamp
          );
        }
      }

      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  }

  public async queryMetrics(filter: PaginationFilter): Promise<RequestMetricsSummary> {
    const db = this.ensureDb();
    const now = Date.now();
    const from = filter.from ?? now - 60 * 60 * 1000;
    const to = filter.to ?? now;

    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, { ...filter, from, to });
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const rows = db
      .prepare(
        `SELECT timestamp, method, COALESCE(route, path) AS route_key, status_code, duration_ms, is_slow
         FROM nw_request_logs ${whereSql}`
      )
      .all(...params);

    return aggregateRequestMetrics(
      rows.map((r) => ({
        timestamp: Number(r.timestamp),
        method: String(r.method),
        routeKey: String(r.route_key),
        statusCode: Number(r.status_code),
        durationMs: Number(r.duration_ms),
        isSlow: Number(r.is_slow) === 1,
      })),
      from,
      to
    );
  }

  public async queryRequests(filter: RequestQuery): Promise<PaginatedResult<Omit<RequestTelemetryEvent, "kind">>> {
    const db = this.ensureDb();
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);

    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);

    if (filter.statusCode !== undefined) {
      conditions.push("status_code = ?");
      params.push(filter.statusCode);
    }
    if (filter.minStatus !== undefined) {
      conditions.push("status_code >= ?");
      params.push(filter.minStatus);
    }
    if (filter.slowOnly) {
      conditions.push("is_slow = 1");
    }
    if (filter.method) {
      conditions.push("UPPER(method) = UPPER(?)");
      params.push(filter.method);
    }
    if (filter.pathContains) {
      conditions.push("path LIKE ?");
      params.push(`%${filter.pathContains}%`);
    }
    if (filter.traceId) {
      conditions.push("trace_id = ?");
      params.push(filter.traceId);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM nw_request_logs ${whereSql}`).get(...params);
    const total = Number(countRow?.cnt ?? 0);

    const rows = db
      .prepare(
        `SELECT id, project_id, timestamp, method, path, route, status_code, duration_ms, is_slow, bytes_out, trace_id, ip_hash
         FROM nw_request_logs ${whereSql} ORDER BY timestamp DESC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    return {
      total,
      limit,
      offset,
      items: rows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        timestamp: Number(r.timestamp),
        method: String(r.method),
        path: String(r.path),
        route: r.route ? String(r.route) : undefined,
        statusCode: Number(r.status_code),
        durationMs: Number(r.duration_ms),
        isSlow: Number(r.is_slow) === 1,
        bytesOut: r.bytes_out !== null && r.bytes_out !== undefined ? Number(r.bytes_out) : undefined,
        traceId: r.trace_id ? String(r.trace_id) : undefined,
        ipHash: r.ip_hash ? String(r.ip_hash) : undefined,
      })),
    };
  }

  public async queryLogs(filter: LogQuery): Promise<PaginatedResult<Omit<AppLogEvent, "kind">>> {
    const db = this.ensureDb();
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);

    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);

    if (filter.level) {
      conditions.push("level = ?");
      params.push(filter.level);
    }
    if (filter.traceId) {
      conditions.push("trace_id = ?");
      params.push(filter.traceId);
    }
    if (filter.search) {
      conditions.push("message LIKE ?");
      params.push(`%${filter.search}%`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM nw_app_logs ${whereSql}`).get(...params);
    const total = Number(countRow?.cnt ?? 0);

    const rows = db
      .prepare(
        `SELECT id, project_id, timestamp, level, message, meta_json, trace_id
         FROM nw_app_logs ${whereSql} ORDER BY timestamp DESC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    return {
      total,
      limit,
      offset,
      items: rows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        timestamp: Number(r.timestamp),
        level: String(r.level) as AppLogEvent["level"],
        message: String(r.message),
        meta: r.meta_json ? (JSON.parse(String(r.meta_json)) as Record<string, unknown>) : undefined,
        traceId: r.trace_id ? String(r.trace_id) : undefined,
      })),
    };
  }

  public async queryErrors(filter: ErrorQuery): Promise<PaginatedResult<ErrorGroupRecord>> {
    const db = this.ensureDb();
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);

    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter, "last_seen_at");

    if (filter.status) {
      conditions.push("status = ?");
      params.push(filter.status);
    }
    if (filter.search) {
      conditions.push("(name LIKE ? OR message LIKE ?)");
      params.push(`%${filter.search}%`, `%${filter.search}%`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM nw_error_groups ${whereSql}`).get(...params);
    const total = Number(countRow?.cnt ?? 0);

    const rows = db
      .prepare(
        `SELECT id, project_id, fingerprint, name, message, occurrence_count, first_seen_at, last_seen_at, status, latest_stack_trace, latest_context_json
         FROM nw_error_groups ${whereSql} ORDER BY last_seen_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    return {
      total,
      limit,
      offset,
      items: rows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        fingerprint: String(r.fingerprint),
        name: String(r.name),
        message: String(r.message),
        occurrenceCount: Number(r.occurrence_count),
        firstSeenAt: Number(r.first_seen_at),
        lastSeenAt: Number(r.last_seen_at),
        status: String(r.status) as ErrorGroupRecord["status"],
        latestStackTrace: r.latest_stack_trace ? String(r.latest_stack_trace) : undefined,
        latestContext: r.latest_context_json
          ? (JSON.parse(String(r.latest_context_json)) as Record<string, unknown>)
          : undefined,
      })),
    };
  }

  public async queryDbMetrics(filter: DbStatsQuery): Promise<Array<Omit<DbMetricSnapshot, "kind">>> {
    const db = this.ensureDb();
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);
    if (filter.connectionName) {
      conditions.push("connection_name = ?");
      params.push(filter.connectionName);
    }
    if (filter.traceId) {
      conditions.push("trace_id = ?");
      params.push(filter.traceId);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT id, project_id, connection_name, db_type, timestamp, status, latency_ms,
                active_connections, idle_connections, max_connections, db_size_bytes, active_locks, deadlocks, error
         FROM nw_db_metrics ${whereSql} ORDER BY timestamp DESC LIMIT ?`
      )
      .all(...params, limit);

    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      connectionName: String(r.connection_name),
      dbType: String(r.db_type) as DbMetricSnapshot["dbType"],
      timestamp: Number(r.timestamp),
      status: String(r.status) as DbMetricSnapshot["status"],
      latencyMs: Number(r.latency_ms),
      activeConnections: r.active_connections !== null ? Number(r.active_connections) : undefined,
      idleConnections: r.idle_connections !== null ? Number(r.idle_connections) : undefined,
      maxConnections: r.max_connections !== null ? Number(r.max_connections) : undefined,
      dbSizeBytes: r.db_size_bytes !== null ? Number(r.db_size_bytes) : undefined,
      activeLocks: r.active_locks !== null ? Number(r.active_locks) : undefined,
      deadlocks: r.deadlocks !== null ? Number(r.deadlocks) : undefined,
      error: r.error ? String(r.error) : undefined,
    }));
  }

  public async queryDbSlowQueries(filter: DbStatsQuery): Promise<Array<Omit<DbSlowQueryEvent, "kind">>> {
    const db = this.ensureDb();
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);
    if (filter.connectionName) {
      conditions.push("connection_name = ?");
      params.push(filter.connectionName);
    }
    if (filter.traceId) {
      conditions.push("trace_id = ?");
      params.push(filter.traceId);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT id, project_id, connection_name, timestamp, fingerprint, duration_ms, route, method, trace_id
         FROM nw_db_slow_queries ${whereSql} ORDER BY timestamp DESC LIMIT ?`
      )
      .all(...params, limit);

    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      connectionName: String(r.connection_name),
      timestamp: Number(r.timestamp),
      fingerprint: String(r.fingerprint),
      durationMs: Number(r.duration_ms),
      route: r.route ? String(r.route) : undefined,
      method: r.method ? String(r.method) : undefined,
      traceId: r.trace_id ? String(r.trace_id) : undefined,
    }));
  }

  public async queryLatestHealth(projectId?: string): Promise<Omit<HealthSnapshot, "kind"> | null> {
    const db = this.ensureDb();
    const row = projectId
      ? db
          .prepare(
            `SELECT id, project_id, timestamp, uptime_sec, rss_bytes, heap_used_bytes, event_loop_lag_ms, cpu_user_us, cpu_system_us
             FROM nw_health_snapshots WHERE project_id = ? ORDER BY timestamp DESC LIMIT 1`
          )
          .get(projectId)
      : db
          .prepare(
            `SELECT id, project_id, timestamp, uptime_sec, rss_bytes, heap_used_bytes, event_loop_lag_ms, cpu_user_us, cpu_system_us
             FROM nw_health_snapshots ORDER BY timestamp DESC LIMIT 1`
          )
          .get();

    if (!row) return null;
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      timestamp: Number(row.timestamp),
      uptimeSec: Number(row.uptime_sec),
      rssBytes: Number(row.rss_bytes),
      heapUsedBytes: Number(row.heap_used_bytes),
      eventLoopLagMs: Number(row.event_loop_lag_ms),
      cpuUserUs: Number(row.cpu_user_us),
      cpuSystemUs: Number(row.cpu_system_us),
    };
  }

  public async querySystemMetrics(filter: SystemMetricsQuery): Promise<Array<Omit<SystemMetricSnapshot, "kind">>> {
    const db = this.ensureDb();
    const limit = Math.min(1000, Math.max(1, filter.limit ?? 120));
    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);
    if (filter.serverId) {
      conditions.push("server_id = ?");
      params.push(filter.serverId);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT id, project_id, server_id, timestamp, cpu_percent, load_1m, load_5m, load_15m,
                mem_total_bytes, mem_used_bytes, mem_percent, disk_total_bytes, disk_used_bytes, disk_percent,
                disk_read_bytes_sec, disk_write_bytes_sec, net_rx_bytes_sec, net_tx_bytes_sec, process_count
         FROM nw_system_metrics ${whereSql} ORDER BY timestamp DESC LIMIT ?`
      )
      .all(...params, limit);

    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      serverId: String(r.server_id),
      timestamp: Number(r.timestamp),
      cpuPercent: Number(r.cpu_percent),
      load1m: Number(r.load_1m),
      load5m: Number(r.load_5m),
      load15m: Number(r.load_15m),
      memTotalBytes: Number(r.mem_total_bytes),
      memUsedBytes: Number(r.mem_used_bytes),
      memPercent: Number(r.mem_percent),
      diskTotalBytes: Number(r.disk_total_bytes),
      diskUsedBytes: Number(r.disk_used_bytes),
      diskPercent: Number(r.disk_percent),
      diskReadBytesSec: Number(r.disk_read_bytes_sec),
      diskWriteBytesSec: Number(r.disk_write_bytes_sec),
      netRxBytesSec: Number(r.net_rx_bytes_sec),
      netTxBytesSec: Number(r.net_tx_bytes_sec),
      processCount: Number(r.process_count),
    }));
  }

  public async queryJobs(filter: JobQuery): Promise<JobSummary> {
    const db = this.ensureDb();
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);
    if (filter.status) {
      conditions.push("status = ?");
      params.push(filter.status);
    }
    if (filter.queueName) {
      conditions.push("queue_name = ?");
      params.push(filter.queueName);
    }
    if (filter.jobName) {
      conditions.push("job_name = ?");
      params.push(filter.jobName);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const aggRows = db
      .prepare(
        `SELECT status, COUNT(*) AS cnt, AVG(duration_ms) AS avg_dur
         FROM nw_job_events ${whereSql} GROUP BY status`
      )
      .all(...params);

    let pending = 0;
    let active = 0;
    let completed = 0;
    let failed = 0;
    let avgDurationMs = 0;
    let durWeight = 0;
    let durSum = 0;

    for (const r of aggRows) {
      const cnt = Number(r.cnt ?? 0);
      const st = String(r.status);
      if (st === "pending") pending = cnt;
      if (st === "active") active = cnt;
      if (st === "completed") completed = cnt;
      if (st === "failed") failed = cnt;
      if (r.avg_dur !== null && r.avg_dur !== undefined) {
        durSum += Number(r.avg_dur) * cnt;
        durWeight += cnt;
      }
    }
    if (durWeight > 0) {
      avgDurationMs = Number((durSum / durWeight).toFixed(2));
    }

    const recentRows = db
      .prepare(
        `SELECT id, project_id, job_name, job_id, queue_name, timestamp, status, duration_ms, attempts, error_message, meta_json
         FROM nw_job_events ${whereSql} ORDER BY timestamp DESC LIMIT ?`
      )
      .all(...params, limit);

    return {
      pending,
      active,
      completed,
      failed,
      avgDurationMs,
      recent: recentRows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        jobName: String(r.job_name),
        jobId: String(r.job_id),
        queueName: String(r.queue_name),
        timestamp: Number(r.timestamp),
        status: String(r.status) as JobTelemetryEvent["status"],
        durationMs: r.duration_ms !== null && r.duration_ms !== undefined ? Number(r.duration_ms) : undefined,
        attempts: Number(r.attempts),
        errorMessage: r.error_message ? String(r.error_message) : undefined,
        meta: r.meta_json ? (JSON.parse(String(r.meta_json)) as Record<string, unknown>) : undefined,
      })),
    };
  }

  public async upsertAlert(alert: AlertRecord): Promise<void> {
    const db = this.ensureDb();
    db.prepare(
      `INSERT INTO nw_alerts
       (id, project_id, rule_name, severity, metric, value, threshold, message, channels_json, status, fired_at, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         value = excluded.value,
         message = excluded.message,
         resolved_at = excluded.resolved_at`
    ).run(
      alert.id,
      alert.projectId,
      alert.ruleName,
      alert.severity,
      alert.metric,
      alert.value,
      alert.threshold,
      alert.message,
      JSON.stringify(alert.channels),
      alert.status,
      alert.firedAt,
      alert.resolvedAt ?? null
    );
  }

  public async queryAlerts(filter: AlertQuery): Promise<AlertRecord[]> {
    const db = this.ensureDb();
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter, "fired_at");
    if (filter.status) {
      conditions.push("status = ?");
      params.push(filter.status);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT id, project_id, rule_name, severity, metric, value, threshold, message, channels_json, status, fired_at, resolved_at
         FROM nw_alerts ${whereSql} ORDER BY fired_at DESC LIMIT ?`
      )
      .all(...params, limit);

    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      ruleName: String(r.rule_name),
      severity: String(r.severity) as AlertRecord["severity"],
      metric: String(r.metric),
      value: Number(r.value),
      threshold: Number(r.threshold),
      message: String(r.message),
      channels: JSON.parse(String(r.channels_json || "[]")) as string[],
      status: String(r.status) as AlertRecord["status"],
      firedAt: Number(r.fired_at),
      resolvedAt: r.resolved_at !== null && r.resolved_at !== undefined ? Number(r.resolved_at) : undefined,
    }));
  }

  public async queryErrorEvents(groupId: string, limit = 50): Promise<ErrorEventRecord[]> {
    const db = this.ensureDb();
    const safeLimit = Math.min(200, Math.max(1, limit));
    const rows = db
      .prepare(
        `SELECT id, group_id, project_id, timestamp, stack_trace, context_json, trace_id
         FROM nw_error_events WHERE group_id = ? ORDER BY timestamp DESC LIMIT ?`
      )
      .all(groupId, safeLimit);

    return rows.map((r) => ({
      id: String(r.id),
      groupId: String(r.group_id),
      projectId: String(r.project_id),
      timestamp: Number(r.timestamp),
      stackTrace: r.stack_trace ? String(r.stack_trace) : undefined,
      context: r.context_json ? (JSON.parse(String(r.context_json)) as Record<string, unknown>) : undefined,
      traceId: r.trace_id ? String(r.trace_id) : undefined,
    }));
  }

  public async queryErrorEventsByTraceId(traceId: string, projectId?: string): Promise<ErrorEventRecord[]> {
    const db = this.ensureDb();
    const rows = projectId
      ? db
          .prepare(
            `SELECT id, group_id, project_id, timestamp, stack_trace, context_json, trace_id
             FROM nw_error_events WHERE trace_id = ? AND project_id = ? ORDER BY timestamp DESC LIMIT 100`
          )
          .all(traceId, projectId)
      : db
          .prepare(
            `SELECT id, group_id, project_id, timestamp, stack_trace, context_json, trace_id
             FROM nw_error_events WHERE trace_id = ? ORDER BY timestamp DESC LIMIT 100`
          )
          .all(traceId);

    return rows.map((r) => ({
      id: String(r.id),
      groupId: String(r.group_id),
      projectId: String(r.project_id),
      timestamp: Number(r.timestamp),
      stackTrace: r.stack_trace ? String(r.stack_trace) : undefined,
      context: r.context_json ? (JSON.parse(String(r.context_json)) as Record<string, unknown>) : undefined,
      traceId: r.trace_id ? String(r.trace_id) : undefined,
    }));
  }

  public async updateErrorStatus(groupId: string, status: ErrorGroupRecord["status"]): Promise<boolean> {
    const db = this.ensureDb();
    const res = db.prepare("UPDATE nw_error_groups SET status = ? WHERE id = ?").run(status, groupId);
    return Number(res.changes) > 0;
  }

  public async queryAnalytics(filter: AnalyticsQuery): Promise<AnalyticsSummary> {
    const db = this.ensureDb();
    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);
    if (filter.eventName) {
      conditions.push("event_name = ?");
      params.push(filter.eventName);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT id, project_id, visitor_id, session_id, event_type, event_name, path, referrer, value, meta_json, timestamp
         FROM nw_analytics_events ${whereSql} ORDER BY timestamp ASC`
      )
      .all(...params);

    const events: Array<Omit<AnalyticsTelemetryEvent, "kind">> = rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      visitorId: String(r.visitor_id),
      sessionId: String(r.session_id),
      eventType: String(r.event_type) as AnalyticsTelemetryEvent["eventType"],
      eventName: String(r.event_name),
      path: r.path ? String(r.path) : undefined,
      referrer: r.referrer ? String(r.referrer) : undefined,
      value: r.value !== null && r.value !== undefined ? Number(r.value) : undefined,
      meta: r.meta_json ? (JSON.parse(String(r.meta_json)) as Record<string, unknown>) : undefined,
      timestamp: Number(r.timestamp),
    }));

    return aggregateAnalyticsEvents(events, filter.funnelSteps ?? [], filter.limit ?? 50);
  }

  public async queryCustomMetrics(filter: CustomMetricsQuery): Promise<CustomMetricsSummary> {
    const db = this.ensureDb();
    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);
    if (filter.name) {
      conditions.push("name = ?");
      params.push(filter.name);
    }
    if (filter.metricType) {
      conditions.push("metric_type = ?");
      params.push(filter.metricType);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT id, project_id, name, metric_type, value, tags_json, timestamp
         FROM nw_custom_metrics ${whereSql} ORDER BY timestamp ASC`
      )
      .all(...params);
    return aggregateCustomMetrics(rows.map(mapCustomMetricRow), filter.limit ?? 100);
  }

  public async querySecurityEvents(filter: SecurityEventsQuery): Promise<Array<Omit<SecurityTelemetryEvent, "kind">>> {
    const db = this.ensureDb();
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const conditions: string[] = [];
    const params: unknown[] = [];
    buildWhereClause(conditions, params, filter);
    if (filter.eventType) {
      conditions.push("event_type = ?");
      params.push(filter.eventType);
    }
    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT id, project_id, event_type, severity, actor, ip_hash, path, details_json, timestamp
         FROM nw_security_events ${whereSql} ORDER BY timestamp DESC LIMIT ?`
      )
      .all(...params, limit);
    return rows.map(mapSecurityEventRow);
  }

  public async pruneBefore(cutoffEpochMs: number): Promise<{ deletedRows: number }> {
    const db = this.ensureDb();
    let deletedRows = 0;

    db.exec("BEGIN IMMEDIATE;");
    try {
      const tables = [
        "nw_request_logs",
        "nw_app_logs",
        "nw_error_events",
        "nw_db_metrics",
        "nw_db_slow_queries",
        "nw_health_snapshots",
        "nw_system_metrics",
        "nw_job_events",
        "nw_analytics_events",
        "nw_custom_metrics",
        "nw_security_events",
      ];
      for (const table of tables) {
        const res = db.prepare(`DELETE FROM ${table} WHERE timestamp < ?`).run(cutoffEpochMs);
        deletedRows += Number(res.changes);
      }
      const grpRes = db.prepare("DELETE FROM nw_error_groups WHERE last_seen_at < ?").run(cutoffEpochMs);
      deletedRows += Number(grpRes.changes);
      const alertRes = db.prepare("DELETE FROM nw_alerts WHERE fired_at < ? AND status = 'resolved'").run(cutoffEpochMs);
      deletedRows += Number(alertRes.changes);
      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }

    return { deletedRows };
  }

  public async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
