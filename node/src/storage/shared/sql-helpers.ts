import type {
  ErrorEventRecord,
  ErrorGroupRecord,
  PaginationFilter,
} from "../../types/adapters.js";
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
} from "../../types/events.js";

export type PlaceholderStyle = "qmark" | "dollar";

export class SqlParamBuilder {
  private readonly conditions: string[] = [];
  private readonly params: unknown[] = [];

  constructor(private readonly style: PlaceholderStyle) {}

  public ph(): string {
    return this.style === "dollar" ? `$${this.params.length}` : "?";
  }

  public add(exprTemplate: string, value: unknown): void {
    this.params.push(value);
    const placeholder = this.ph();
    this.conditions.push(exprTemplate.replaceAll("?", placeholder));
  }

  public addPair(exprTemplate: string, val1: unknown, val2: unknown): void {
    this.params.push(val1);
    const ph1 = this.ph();
    this.params.push(val2);
    const ph2 = this.ph();
    let idx = 0;
    this.conditions.push(exprTemplate.replace(/\?/g, () => (idx++ === 0 ? ph1 : ph2)));
  }

  public addTimeWindow(filter: PaginationFilter, tsCol = "timestamp"): void {
    if (filter.projectId) this.add("project_id = ?", filter.projectId);
    if (filter.from !== undefined) this.add(`${tsCol} >= ?`, filter.from);
    if (filter.to !== undefined) this.add(`${tsCol} <= ?`, filter.to);
  }

  public whereSql(): string {
    return this.conditions.length > 0 ? `WHERE ${this.conditions.join(" AND ")}` : "";
  }

  public nextLimitOffset(limit: number, offset?: number): { limitPh: string; offsetPh?: string; values: unknown[] } {
    this.params.push(limit);
    const limitPh = this.ph();
    if (offset !== undefined) {
      this.params.push(offset);
      const offsetPh = this.ph();
      return { limitPh, offsetPh, values: this.params };
    }
    return { limitPh, values: this.params };
  }

  public values(): unknown[] {
    return this.params;
  }
}

export function parseJsonMaybe(val: unknown): Record<string, unknown> | undefined {
  if (!val) return undefined;
  if (typeof val === "object" && !Array.isArray(val)) return val as Record<string, unknown>;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function mapProjectRow(r: Record<string, unknown>): ProjectRegistration {
  return {
    id: String(r.id),
    name: String(r.name),
    environment: String(r.environment),
    serverId: String(r.server_id),
    createdAt: Number(r.created_at),
    lastSeenAt: Number(r.last_seen_at),
  };
}

export function mapRequestRow(r: Record<string, unknown>): Omit<RequestTelemetryEvent, "kind"> {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    timestamp: Number(r.timestamp),
    method: String(r.method),
    path: String(r.path),
    route: r.route ? String(r.route) : undefined,
    statusCode: Number(r.status_code),
    durationMs: Number(r.duration_ms),
    isSlow: r.is_slow === true || Number(r.is_slow) === 1,
    bytesOut: r.bytes_out !== null && r.bytes_out !== undefined ? Number(r.bytes_out) : undefined,
    traceId: r.trace_id ? String(r.trace_id) : undefined,
    ipHash: r.ip_hash ? String(r.ip_hash) : undefined,
  };
}

export function mapLogRow(r: Record<string, unknown>): Omit<AppLogEvent, "kind"> {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    timestamp: Number(r.timestamp),
    level: String(r.level) as AppLogEvent["level"],
    message: String(r.message),
    meta: parseJsonMaybe(r.meta_json),
    traceId: r.trace_id ? String(r.trace_id) : undefined,
  };
}

export function mapErrorGroupRow(r: Record<string, unknown>): ErrorGroupRecord {
  return {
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
    latestContext: parseJsonMaybe(r.latest_context_json),
  };
}

export function mapErrorEventRow(r: Record<string, unknown>): ErrorEventRecord {
  return {
    id: String(r.id),
    groupId: String(r.group_id),
    projectId: String(r.project_id),
    timestamp: Number(r.timestamp),
    stackTrace: r.stack_trace ? String(r.stack_trace) : undefined,
    context: parseJsonMaybe(r.context_json),
    traceId: r.trace_id ? String(r.trace_id) : undefined,
  };
}

export function mapDbMetricRow(r: Record<string, unknown>): Omit<DbMetricSnapshot, "kind"> {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    connectionName: String(r.connection_name),
    dbType: String(r.db_type) as DbMetricSnapshot["dbType"],
    timestamp: Number(r.timestamp),
    status: String(r.status) as DbMetricSnapshot["status"],
    latencyMs: Number(r.latency_ms),
    activeConnections: r.active_connections !== null && r.active_connections !== undefined ? Number(r.active_connections) : undefined,
    idleConnections: r.idle_connections !== null && r.idle_connections !== undefined ? Number(r.idle_connections) : undefined,
    maxConnections: r.max_connections !== null && r.max_connections !== undefined ? Number(r.max_connections) : undefined,
    dbSizeBytes: r.db_size_bytes !== null && r.db_size_bytes !== undefined ? Number(r.db_size_bytes) : undefined,
    activeLocks: r.active_locks !== null && r.active_locks !== undefined ? Number(r.active_locks) : undefined,
    deadlocks: r.deadlocks !== null && r.deadlocks !== undefined ? Number(r.deadlocks) : undefined,
    error: r.error ? String(r.error) : undefined,
  };
}

export function mapDbSlowQueryRow(r: Record<string, unknown>): Omit<DbSlowQueryEvent, "kind"> {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    connectionName: String(r.connection_name),
    timestamp: Number(r.timestamp),
    fingerprint: String(r.fingerprint),
    durationMs: Number(r.duration_ms),
    route: r.route ? String(r.route) : undefined,
    method: r.method ? String(r.method) : undefined,
    traceId: r.trace_id ? String(r.trace_id) : undefined,
  };
}

export function mapHealthRow(r: Record<string, unknown>): Omit<HealthSnapshot, "kind"> {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    timestamp: Number(r.timestamp),
    uptimeSec: Number(r.uptime_sec),
    rssBytes: Number(r.rss_bytes),
    heapUsedBytes: Number(r.heap_used_bytes),
    eventLoopLagMs: Number(r.event_loop_lag_ms),
    cpuUserUs: Number(r.cpu_user_us),
    cpuSystemUs: Number(r.cpu_system_us),
  };
}

export function mapSystemRow(r: Record<string, unknown>): Omit<SystemMetricSnapshot, "kind"> {
  return {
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
  };
}

export function mapJobRow(r: Record<string, unknown>): Omit<JobTelemetryEvent, "kind"> {
  return {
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
    meta: parseJsonMaybe(r.meta_json),
  };
}

export function mapAlertRow(r: Record<string, unknown>): AlertRecord {
  const rawChannels = r.channels_json;
  const channels = Array.isArray(rawChannels)
    ? (rawChannels as string[])
    : JSON.parse(String(rawChannels || "[]")) as string[];
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    ruleName: String(r.rule_name),
    severity: String(r.severity) as AlertRecord["severity"],
    metric: String(r.metric),
    value: Number(r.value),
    threshold: Number(r.threshold),
    message: String(r.message),
    channels,
    status: String(r.status) as AlertRecord["status"],
    firedAt: Number(r.fired_at),
    resolvedAt: r.resolved_at !== null && r.resolved_at !== undefined ? Number(r.resolved_at) : undefined,
  };
}

export function mapAnalyticsRow(r: Record<string, unknown>): Omit<AnalyticsTelemetryEvent, "kind"> {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    visitorId: String(r.visitor_id),
    sessionId: String(r.session_id),
    eventType: String(r.event_type) as AnalyticsTelemetryEvent["eventType"],
    eventName: String(r.event_name),
    path: r.path ? String(r.path) : undefined,
    referrer: r.referrer ? String(r.referrer) : undefined,
    value: r.value !== null && r.value !== undefined ? Number(r.value) : undefined,
    meta: parseJsonMaybe(r.meta_json),
    timestamp: Number(r.timestamp),
  };
}

export function mapCustomMetricRow(r: Record<string, unknown>): Omit<CustomMetricEvent, "kind"> {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    name: String(r.name),
    metricType: String(r.metric_type) as CustomMetricEvent["metricType"],
    value: Number(r.value),
    tags: parseJsonMaybe(r.tags_json) as CustomMetricEvent["tags"],
    timestamp: Number(r.timestamp),
  };
}

export function mapSecurityEventRow(r: Record<string, unknown>): Omit<SecurityTelemetryEvent, "kind"> {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    eventType: String(r.event_type) as SecurityTelemetryEvent["eventType"],
    severity: String(r.severity) as SecurityTelemetryEvent["severity"],
    actor: r.actor ? String(r.actor) : undefined,
    ipHash: r.ip_hash ? String(r.ip_hash) : undefined,
    path: r.path ? String(r.path) : undefined,
    details: parseJsonMaybe(r.details_json),
    timestamp: Number(r.timestamp),
  };
}
