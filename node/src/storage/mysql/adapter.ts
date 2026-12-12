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
  AppLogEvent,
  DbMetricSnapshot,
  DbSlowQueryEvent,
  HealthSnapshot,
  ProjectRegistration,
  RequestTelemetryEvent,
  SecurityTelemetryEvent,
  SystemMetricSnapshot,
  TelemetryBatch,
} from "../../types/events.js";
import { getMysqlSchemaSql } from "../schemas/mysql.js";
import { aggregateAnalyticsEvents, aggregateCustomMetrics, aggregateRequestMetrics } from "../shared/metrics-aggregator.js";
import {
  mapAlertRow,
  mapAnalyticsRow,
  mapCustomMetricRow,
  mapDbMetricRow,
  mapDbSlowQueryRow,
  mapErrorEventRow,
  mapErrorGroupRow,
  mapHealthRow,
  mapJobRow,
  mapLogRow,
  mapProjectRow,
  mapRequestRow,
  mapSecurityEventRow,
  mapSystemRow,
  SqlParamBuilder,
} from "../shared/sql-helpers.js";

export interface MysqlStorageConn {
  query(sql: string, params?: unknown[]): Promise<[Array<Record<string, unknown>> & { affectedRows?: number }, unknown]>;
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
}

export interface MysqlStoragePool {
  query(sql: string, params?: unknown[]): Promise<[Array<Record<string, unknown>> & { affectedRows?: number }, unknown]>;
  getConnection(): Promise<MysqlStorageConn>;
  end(): Promise<void>;
}

export type MysqlStorageModule = {
  createPool(opts: Record<string, unknown>): MysqlStoragePool;
};

export class MysqlStorageAdapter implements StorageAdapter {
  public readonly type = "mysql" as const;
  private pool: MysqlStoragePool | null = null;
  private readonly p: string;

  constructor(
    private readonly config: ResolvedNodeWatchConfig,
    private readonly moduleOverride?: MysqlStorageModule
  ) {
    this.p = config.storage.tablePrefix;
  }

  private ensurePool(): MysqlStoragePool {
    if (!this.pool) {
      throw new Error("[NodeWatch Storage] MySQL adapter is not initialized. Call init() first.");
    }
    return this.pool;
  }

  public async init(): Promise<void> {
    if (this.pool) return;
    const mysqlMod = this.moduleOverride ?? loadOptionalPackage<MysqlStorageModule>("mysql2/promise", this.config.cwd);
    const s = this.config.storage;
    this.pool = mysqlMod.createPool({
      uri: s.connectionString,
      host: s.host,
      port: s.port,
      database: s.database,
      user: s.user,
      password: s.password,
      multipleStatements: true,
      connectionLimit: 10,
      connectTimeout: 10_000,
    });

    await this.pool.query("SELECT 1");

    if (s.autoMigrate) {
      await this.runMigrations();
    } else {
      const [rows] = await this.pool.query(
        `SHOW TABLES LIKE ?`,
        [`${this.p}migrations`]
      );
      if (rows.length === 0) {
        throw new Error(
          `[NodeWatch Storage] autoMigrate is disabled and "${this.p}migrations" table does not exist in MySQL.`
        );
      }
    }
  }

  public async runMigrations(): Promise<MigrationResult> {
    const pool = this.ensurePool();
    const statements = getMysqlSchemaSql(this.p)
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await pool.query(stmt);
    }

    const [existing] = await pool.query(`SELECT version FROM ${this.p}migrations ORDER BY version ASC`);
    const seen = new Set(existing.map((r) => Number(r.version)));
    const applied: string[] = [];
    const migrations = [
      { version: 1, name: "001_initial_schema" },
      { version: 2, name: "002_v2_infrastructure" },
      { version: 3, name: "003_v3_analytics" },
      { version: 4, name: "004_v4_ecosystem" },
      { version: 5, name: "005_v5_slow_query_route" },
    ];
    let currentVersion = Math.max(0, ...seen);
    for (const m of migrations) {
      if (!seen.has(m.version)) {
        if (m.version === 5) {
          for (const alterSql of [
            `ALTER TABLE ${this.p}db_slow_queries ADD COLUMN route TEXT`,
            `ALTER TABLE ${this.p}db_slow_queries ADD COLUMN method VARCHAR(16)`,
            `ALTER TABLE ${this.p}db_slow_queries ADD COLUMN trace_id VARCHAR(64)`,
          ]) {
            try {
              await pool.query(alterSql);
            } catch (err) {
              const code = (err as { code?: string; errno?: number })?.code;
              const errno = (err as { errno?: number })?.errno;
              if (code !== "ER_DUP_FIELDNAME" && errno !== 1060) throw err;
            }
          }
        }
        await pool.query(
          `INSERT INTO ${this.p}migrations (version, name, applied_at) VALUES (?, ?, ?)`,
          [m.version, m.name, Date.now()]
        );
        applied.push(m.name);
        currentVersion = m.version;
      }
    }
    return { applied, currentVersion };
  }

  public async upsertProject(project: ProjectRegistration): Promise<void> {
    await this.ensurePool().query(
      `INSERT INTO ${this.p}projects (id, name, environment, server_id, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         environment = VALUES(environment),
         server_id = VALUES(server_id),
         last_seen_at = VALUES(last_seen_at)`,
      [project.id, project.name, project.environment, project.serverId, project.createdAt, project.lastSeenAt]
    );
  }

  public async listProjects(): Promise<ProjectRegistration[]> {
    const [rows] = await this.ensurePool().query(
      `SELECT id, name, environment, server_id, created_at, last_seen_at FROM ${this.p}projects ORDER BY last_seen_at DESC`
    );
    return rows.map(mapProjectRow);
  }

  public async writeBatch(batch: TelemetryBatch): Promise<void> {
    const conn = await this.ensurePool().getConnection();
    try {
      await conn.beginTransaction();

      for (const r of batch.requests) {
        await conn.query(
          `INSERT INTO ${this.p}request_logs
           (id, project_id, timestamp, method, path, route, status_code, duration_ms, is_slow, bytes_out, trace_id, ip_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            r.id, r.projectId, r.timestamp, r.method, r.path, r.route ?? null,
            r.statusCode, r.durationMs, r.isSlow ? 1 : 0, r.bytesOut ?? null, r.traceId ?? null, r.ipHash ?? null,
          ]
        );
      }

      for (const l of batch.logs) {
        await conn.query(
          `INSERT INTO ${this.p}app_logs (id, project_id, timestamp, level, message, meta_json, trace_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [l.id, l.projectId, l.timestamp, l.level, l.message, l.meta ? JSON.stringify(l.meta) : null, l.traceId ?? null]
        );
      }

      for (const e of batch.errors) {
        const ctxJson = e.context ? JSON.stringify(e.context) : null;
        const candId = crypto.randomUUID();
        await conn.query(
          `INSERT INTO ${this.p}error_groups
           (id, project_id, fingerprint, name, message, occurrence_count, first_seen_at, last_seen_at, status, latest_stack_trace, latest_context_json)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'open', ?, ?)
           ON DUPLICATE KEY UPDATE
             occurrence_count = occurrence_count + 1,
             last_seen_at = GREATEST(last_seen_at, VALUES(last_seen_at)),
             message = VALUES(message),
             latest_stack_trace = COALESCE(VALUES(latest_stack_trace), latest_stack_trace),
             latest_context_json = COALESCE(VALUES(latest_context_json), latest_context_json)`,
          [candId, e.projectId, e.fingerprint, e.name, e.message, e.timestamp, e.timestamp, e.stackTrace ?? null, ctxJson]
        );
        const [grpRows] = await conn.query(
          `SELECT id FROM ${this.p}error_groups WHERE project_id = ? AND fingerprint = ?`,
          [e.projectId, e.fingerprint]
        );
        const groupId = grpRows[0]?.id ? String(grpRows[0].id) : candId;
        await conn.query(
          `INSERT INTO ${this.p}error_events (id, group_id, project_id, timestamp, stack_trace, context_json, trace_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [e.id, groupId, e.projectId, e.timestamp, e.stackTrace ?? null, ctxJson, e.traceId ?? null]
        );
      }

      for (const m of batch.dbMetrics) {
        await conn.query(
          `INSERT INTO ${this.p}db_metrics
           (id, project_id, connection_name, db_type, timestamp, status, latency_ms, active_connections, idle_connections, max_connections, db_size_bytes, active_locks, deadlocks, error)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            m.id, m.projectId, m.connectionName, m.dbType, m.timestamp, m.status, m.latencyMs,
            m.activeConnections ?? null, m.idleConnections ?? null, m.maxConnections ?? null,
            m.dbSizeBytes ?? null, m.activeLocks ?? null, m.deadlocks ?? null, m.error ?? null,
          ]
        );
      }

      for (const q of batch.dbSlowQueries) {
        await conn.query(
          `INSERT INTO ${this.p}db_slow_queries (id, project_id, connection_name, timestamp, fingerprint, duration_ms, route, method, trace_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [q.id, q.projectId, q.connectionName, q.timestamp, q.fingerprint, q.durationMs, q.route ?? null, q.method ?? null, q.traceId ?? null]
        );
      }

      for (const h of batch.healthSnapshots) {
        await conn.query(
          `INSERT INTO ${this.p}health_snapshots
           (id, project_id, timestamp, uptime_sec, rss_bytes, heap_used_bytes, event_loop_lag_ms, cpu_user_us, cpu_system_us)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [h.id, h.projectId, h.timestamp, h.uptimeSec, h.rssBytes, h.heapUsedBytes, h.eventLoopLagMs, h.cpuUserUs, h.cpuSystemUs]
        );
      }

      for (const s of batch.systemMetrics) {
        await conn.query(
          `INSERT INTO ${this.p}system_metrics
           (id, project_id, server_id, timestamp, cpu_percent, load_1m, load_5m, load_15m,
            mem_total_bytes, mem_used_bytes, mem_percent, disk_total_bytes, disk_used_bytes, disk_percent,
            disk_read_bytes_sec, disk_write_bytes_sec, net_rx_bytes_sec, net_tx_bytes_sec, process_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            s.id, s.projectId, s.serverId, s.timestamp, s.cpuPercent, s.load1m, s.load5m, s.load15m,
            s.memTotalBytes, s.memUsedBytes, s.memPercent, s.diskTotalBytes, s.diskUsedBytes, s.diskPercent,
            s.diskReadBytesSec, s.diskWriteBytesSec, s.netRxBytesSec, s.netTxBytesSec, s.processCount,
          ]
        );
      }

      for (const j of batch.jobs) {
        await conn.query(
          `INSERT INTO ${this.p}job_events
           (id, project_id, job_name, job_id, queue_name, timestamp, status, duration_ms, attempts, error_message, meta_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            j.id, j.projectId, j.jobName, j.jobId, j.queueName, j.timestamp,
            j.status, j.durationMs ?? null, j.attempts, j.errorMessage ?? null, j.meta ? JSON.stringify(j.meta) : null,
          ]
        );
      }

      for (const a of batch.analytics) {
        await conn.query(
          `INSERT INTO ${this.p}analytics_events
           (id, project_id, visitor_id, session_id, event_type, event_name, path, referrer, value, meta_json, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            a.id, a.projectId, a.visitorId, a.sessionId, a.eventType, a.eventName,
            a.path ?? null, a.referrer ?? null, a.value ?? null, a.meta ? JSON.stringify(a.meta) : null, a.timestamp,
          ]
        );
      }

      for (const m of batch.customMetrics) {
        await conn.query(
          `INSERT INTO ${this.p}custom_metrics (id, project_id, name, metric_type, value, tags_json, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [m.id, m.projectId, m.name, m.metricType, m.value, m.tags ? JSON.stringify(m.tags) : null, m.timestamp]
        );
      }

      for (const s of batch.securityEvents) {
        await conn.query(
          `INSERT INTO ${this.p}security_events (id, project_id, event_type, severity, actor, ip_hash, path, details_json, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [s.id, s.projectId, s.eventType, s.severity, s.actor ?? null, s.ipHash ?? null, s.path ?? null, s.details ? JSON.stringify(s.details) : null, s.timestamp]
        );
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback().catch(() => undefined);
      throw err;
    } finally {
      conn.release();
    }
  }

  public async queryMetrics(filter: PaginationFilter): Promise<RequestMetricsSummary> {
    const now = Date.now();
    const from = filter.from ?? now - 60 * 60 * 1000;
    const to = filter.to ?? now;
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow({ ...filter, from, to });
    const [rows] = await this.ensurePool().query(
      `SELECT timestamp, method, COALESCE(route, path) AS route_key, status_code, duration_ms, is_slow
       FROM ${this.p}request_logs ${qb.whereSql()}`,
      qb.values()
    );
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
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.statusCode !== undefined) qb.add("status_code = ?", filter.statusCode);
    if (filter.minStatus !== undefined) qb.add("status_code >= ?", filter.minStatus);
    if (filter.slowOnly) qb.add("is_slow = ?", 1);
    if (filter.method) qb.add("UPPER(method) = UPPER(?)", filter.method);
    if (filter.pathContains) qb.add("path LIKE ?", `%${filter.pathContains}%`);
    if (filter.traceId) qb.add("trace_id = ?", filter.traceId);

    const where = qb.whereSql();
    const [countRows] = await this.ensurePool().query(`SELECT COUNT(*) AS cnt FROM ${this.p}request_logs ${where}`, [...qb.values()]);
    const total = Number(countRows[0]?.cnt ?? 0);
    const { values } = qb.nextLimitOffset(limit, offset);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, timestamp, method, path, route, status_code, duration_ms, is_slow, bytes_out, trace_id, ip_hash
       FROM ${this.p}request_logs ${where} ORDER BY timestamp DESC LIMIT ? OFFSET ?`,
      values
    );
    return { total, limit, offset, items: rows.map(mapRequestRow) };
  }

  public async queryLogs(filter: LogQuery): Promise<PaginatedResult<Omit<AppLogEvent, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.level) qb.add("level = ?", filter.level);
    if (filter.traceId) qb.add("trace_id = ?", filter.traceId);
    if (filter.search) qb.add("message LIKE ?", `%${filter.search}%`);

    const where = qb.whereSql();
    const [countRows] = await this.ensurePool().query(`SELECT COUNT(*) AS cnt FROM ${this.p}app_logs ${where}`, [...qb.values()]);
    const total = Number(countRows[0]?.cnt ?? 0);
    const { values } = qb.nextLimitOffset(limit, offset);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, timestamp, level, message, meta_json, trace_id
       FROM ${this.p}app_logs ${where} ORDER BY timestamp DESC LIMIT ? OFFSET ?`,
      values
    );
    return { total, limit, offset, items: rows.map(mapLogRow) };
  }

  public async queryErrors(filter: ErrorQuery): Promise<PaginatedResult<ErrorGroupRecord>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const offset = Math.max(0, filter.offset ?? 0);
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter, "last_seen_at");
    if (filter.status) qb.add("status = ?", filter.status);
    if (filter.search) qb.addPair("(name LIKE ? OR message LIKE ?)", `%${filter.search}%`, `%${filter.search}%`);

    const where = qb.whereSql();
    const [countRows] = await this.ensurePool().query(`SELECT COUNT(*) AS cnt FROM ${this.p}error_groups ${where}`, [...qb.values()]);
    const total = Number(countRows[0]?.cnt ?? 0);
    const { values } = qb.nextLimitOffset(limit, offset);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, fingerprint, name, message, occurrence_count, first_seen_at, last_seen_at, status, latest_stack_trace, latest_context_json
       FROM ${this.p}error_groups ${where} ORDER BY last_seen_at DESC LIMIT ? OFFSET ?`,
      values
    );
    return { total, limit, offset, items: rows.map(mapErrorGroupRow) };
  }

  public async queryErrorEvents(groupId: string, limit = 50): Promise<ErrorEventRecord[]> {
    const safeLimit = Math.min(200, Math.max(1, limit));
    const [rows] = await this.ensurePool().query(
      `SELECT id, group_id, project_id, timestamp, stack_trace, context_json, trace_id
       FROM ${this.p}error_events WHERE group_id = ? ORDER BY timestamp DESC LIMIT ?`,
      [groupId, safeLimit]
    );
    return rows.map(mapErrorEventRow);
  }

  public async updateErrorStatus(groupId: string, status: ErrorGroupRecord["status"]): Promise<boolean> {
    const [res] = await this.ensurePool().query(
      `UPDATE ${this.p}error_groups SET status = ? WHERE id = ?`,
      [status, groupId]
    );
    return Number((res as unknown as { affectedRows?: number }).affectedRows ?? 0) > 0;
  }

  public async queryDbMetrics(filter: DbStatsQuery): Promise<Array<Omit<DbMetricSnapshot, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.connectionName) qb.add("connection_name = ?", filter.connectionName);
    if (filter.traceId) qb.add("trace_id = ?", filter.traceId);
    const where = qb.whereSql();
    const { values } = qb.nextLimitOffset(limit);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, connection_name, db_type, timestamp, status, latency_ms,
              active_connections, idle_connections, max_connections, db_size_bytes, active_locks, deadlocks, error
       FROM ${this.p}db_metrics ${where} ORDER BY timestamp DESC LIMIT ?`,
      values
    );
    return rows.map(mapDbMetricRow);
  }

  public async queryDbSlowQueries(filter: DbStatsQuery): Promise<Array<Omit<DbSlowQueryEvent, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.connectionName) qb.add("connection_name = ?", filter.connectionName);
    if (filter.traceId) qb.add("trace_id = ?", filter.traceId);
    const where = qb.whereSql();
    const { values } = qb.nextLimitOffset(limit);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, connection_name, timestamp, fingerprint, duration_ms, route, method, trace_id
       FROM ${this.p}db_slow_queries ${where} ORDER BY timestamp DESC LIMIT ?`,
      values
    );
    return rows.map(mapDbSlowQueryRow);
  }

  public async queryLatestHealth(projectId?: string): Promise<Omit<HealthSnapshot, "kind"> | null> {
    const [rows] = projectId
      ? await this.ensurePool().query(
          `SELECT id, project_id, timestamp, uptime_sec, rss_bytes, heap_used_bytes, event_loop_lag_ms, cpu_user_us, cpu_system_us
           FROM ${this.p}health_snapshots WHERE project_id = ? ORDER BY timestamp DESC LIMIT 1`,
          [projectId]
        )
      : await this.ensurePool().query(
          `SELECT id, project_id, timestamp, uptime_sec, rss_bytes, heap_used_bytes, event_loop_lag_ms, cpu_user_us, cpu_system_us
           FROM ${this.p}health_snapshots ORDER BY timestamp DESC LIMIT 1`
        );
    return rows[0] ? mapHealthRow(rows[0]) : null;
  }

  public async querySystemMetrics(filter: SystemMetricsQuery): Promise<Array<Omit<SystemMetricSnapshot, "kind">>> {
    const limit = Math.min(1000, Math.max(1, filter.limit ?? 120));
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.serverId) qb.add("server_id = ?", filter.serverId);
    const where = qb.whereSql();
    const { values } = qb.nextLimitOffset(limit);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, server_id, timestamp, cpu_percent, load_1m, load_5m, load_15m,
              mem_total_bytes, mem_used_bytes, mem_percent, disk_total_bytes, disk_used_bytes, disk_percent,
              disk_read_bytes_sec, disk_write_bytes_sec, net_rx_bytes_sec, net_tx_bytes_sec, process_count
       FROM ${this.p}system_metrics ${where} ORDER BY timestamp DESC LIMIT ?`,
      values
    );
    return rows.map(mapSystemRow);
  }

  public async queryJobs(filter: JobQuery): Promise<JobSummary> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 50));
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.status) qb.add("status = ?", filter.status);
    if (filter.queueName) qb.add("queue_name = ?", filter.queueName);
    if (filter.jobName) qb.add("job_name = ?", filter.jobName);
    const where = qb.whereSql();

    const [aggRows] = await this.ensurePool().query(
      `SELECT status, COUNT(*) AS cnt, AVG(duration_ms) AS avg_dur FROM ${this.p}job_events ${where} GROUP BY status`,
      [...qb.values()]
    );
    let pending = 0, active = 0, completed = 0, failed = 0, durSum = 0, durWeight = 0;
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
    const { values } = qb.nextLimitOffset(limit);
    const [recentRows] = await this.ensurePool().query(
      `SELECT id, project_id, job_name, job_id, queue_name, timestamp, status, duration_ms, attempts, error_message, meta_json
       FROM ${this.p}job_events ${where} ORDER BY timestamp DESC LIMIT ?`,
      values
    );
    return {
      pending,
      active,
      completed,
      failed,
      avgDurationMs: durWeight > 0 ? Number((durSum / durWeight).toFixed(2)) : 0,
      recent: recentRows.map(mapJobRow),
    };
  }

  public async upsertAlert(alert: AlertRecord): Promise<void> {
    await this.ensurePool().query(
      `INSERT INTO ${this.p}alerts
       (id, project_id, rule_name, severity, metric, value, threshold, message, channels_json, status, fired_at, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         value = VALUES(value),
         message = VALUES(message),
         resolved_at = VALUES(resolved_at)`,
      [
        alert.id, alert.projectId, alert.ruleName, alert.severity, alert.metric,
        alert.value, alert.threshold, alert.message, JSON.stringify(alert.channels),
        alert.status, alert.firedAt, alert.resolvedAt ?? null,
      ]
    );
  }

  public async queryAlerts(filter: AlertQuery): Promise<AlertRecord[]> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter, "fired_at");
    if (filter.status) qb.add("status = ?", filter.status);
    const where = qb.whereSql();
    const { values } = qb.nextLimitOffset(limit);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, rule_name, severity, metric, value, threshold, message, channels_json, status, fired_at, resolved_at
       FROM ${this.p}alerts ${where} ORDER BY fired_at DESC LIMIT ?`,
      values
    );
    return rows.map(mapAlertRow);
  }

  public async queryAnalytics(filter: AnalyticsQuery): Promise<AnalyticsSummary> {
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.eventName) qb.add("event_name = ?", filter.eventName);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, visitor_id, session_id, event_type, event_name, path, referrer, value, meta_json, timestamp
       FROM ${this.p}analytics_events ${qb.whereSql()} ORDER BY timestamp ASC`,
      qb.values()
    );
    return aggregateAnalyticsEvents(rows.map(mapAnalyticsRow), filter.funnelSteps ?? [], filter.limit ?? 50);
  }

  public async queryCustomMetrics(filter: CustomMetricsQuery): Promise<CustomMetricsSummary> {
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.name) qb.add("name = ?", filter.name);
    if (filter.metricType) qb.add("metric_type = ?", filter.metricType);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, name, metric_type, value, tags_json, timestamp
       FROM ${this.p}custom_metrics ${qb.whereSql()} ORDER BY timestamp ASC`,
      qb.values()
    );
    return aggregateCustomMetrics(rows.map(mapCustomMetricRow), filter.limit ?? 100);
  }

  public async querySecurityEvents(filter: SecurityEventsQuery): Promise<Array<Omit<SecurityTelemetryEvent, "kind">>> {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const qb = new SqlParamBuilder("qmark");
    qb.addTimeWindow(filter);
    if (filter.eventType) qb.add("event_type = ?", filter.eventType);
    const where = qb.whereSql();
    const { values } = qb.nextLimitOffset(limit);
    const [rows] = await this.ensurePool().query(
      `SELECT id, project_id, event_type, severity, actor, ip_hash, path, details_json, timestamp
       FROM ${this.p}security_events ${where} ORDER BY timestamp DESC LIMIT ?`,
      values
    );
    return rows.map(mapSecurityEventRow);
  }

  public async pruneBefore(cutoffEpochMs: number): Promise<{ deletedRows: number }> {
    const pool = this.ensurePool();
    let deletedRows = 0;
    const tables = [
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
    for (const t of tables) {
      const [r] = await pool.query(`DELETE FROM ${this.p}${t} WHERE timestamp < ?`, [cutoffEpochMs]);
      deletedRows += Number((r as unknown as { affectedRows?: number }).affectedRows ?? 0);
    }
    const [grp] = await pool.query(`DELETE FROM ${this.p}error_groups WHERE last_seen_at < ?`, [cutoffEpochMs]);
    deletedRows += Number((grp as unknown as { affectedRows?: number }).affectedRows ?? 0);
    const [al] = await pool.query(`DELETE FROM ${this.p}alerts WHERE fired_at < ? AND status = 'resolved'`, [cutoffEpochMs]);
    deletedRows += Number((al as unknown as { affectedRows?: number }).affectedRows ?? 0);
    return { deletedRows };
  }

  public async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
