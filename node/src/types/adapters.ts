import type { DatabaseType, LogLevel, StorageType } from "./config.js";
import type {
  AlertRecord,
  AlertStatus,
  AnalyticsTelemetryEvent,
  AppLogEvent,
  CustomMetricEvent,
  CustomMetricType,
  DbMetricSnapshot,
  DbSlowQueryEvent,
  HealthSnapshot,
  JobStatus,
  JobTelemetryEvent,
  ProjectRegistration,
  RequestTelemetryEvent,
  SecurityEventType,
  SecurityTelemetryEvent,
  SystemMetricSnapshot,
  TelemetryBatch,
} from "./events.js";

export interface NormalizedRequest {
  id: string;
  method: string;
  path: string;
  route?: string;
  ip?: string;
  userAgent?: string;
  headers: Record<string, string | string[] | undefined>;
  startTimeNs: bigint;
}

export interface NormalizedResponse {
  statusCode: number;
  contentLength?: number;
  endTimeNs: bigint;
  error?: unknown;
}

export interface FrameworkAdapter<TMiddleware = unknown, TRouter = unknown> {
  readonly name: string;
  middleware(options?: { excludePaths?: string[] }): TMiddleware;
  mountDashboard?(basePath?: string): TRouter;
}

export interface DbConnectionHealth {
  connectionName: string;
  type: DatabaseType;
  status: "up" | "degraded" | "down";
  latencyMs: number;
  checkedAt: number;
  error?: string;
}

export interface DbPoolStats {
  activeConnections: number;
  idleConnections: number;
  waitingRequests: number;
  maxConnections: number;
  utilizationPercent: number;
}

export interface DbSizeAndLocks {
  databaseSizeBytes: number;
  activeLocks: number;
  deadlocks?: number;
  tableOrCollectionCount?: number;
}

export interface DbSlowQueryRecord {
  fingerprint: string;
  durationMs: number;
  calls?: number;
  timestamp: number;
}

export interface DbMonitorStatsResult {
  health: DbConnectionHealth;
  pool?: DbPoolStats;
  storage?: DbSizeAndLocks;
  slowQueries: DbSlowQueryRecord[];
}

export interface DatabaseMonitorAdapter {
  readonly type: DatabaseType;
  readonly name: string;
  connect(): Promise<void>;
  checkHealth(): Promise<DbConnectionHealth>;
  collectStats(): Promise<DbMonitorStatsResult>;
  instrumentClient?<TClient>(client: TClient): TClient;
  disconnect(): Promise<void>;
}

export interface PaginationFilter {
  projectId?: string;
  from?: number;
  to?: number;
  limit?: number;
  offset?: number;
}

export interface RequestQuery extends PaginationFilter {
  statusCode?: number;
  minStatus?: number;
  slowOnly?: boolean;
  method?: string;
  pathContains?: string;
  traceId?: string;
}

export interface LogQuery extends PaginationFilter {
  level?: LogLevel;
  search?: string;
  traceId?: string;
}

export interface ErrorQuery extends PaginationFilter {
  status?: "open" | "resolved" | "ignored";
  search?: string;
}

export interface DbStatsQuery extends PaginationFilter {
  connectionName?: string;
  traceId?: string;
}

export interface SystemMetricsQuery extends PaginationFilter {
  serverId?: string;
}

export interface JobQuery extends PaginationFilter {
  status?: JobStatus;
  queueName?: string;
  jobName?: string;
}

export interface JobSummary {
  pending: number;
  active: number;
  completed: number;
  failed: number;
  avgDurationMs: number;
  recent: Array<Omit<JobTelemetryEvent, "kind">>;
}

export interface AlertQuery extends PaginationFilter {
  status?: AlertStatus;
}

export interface AnalyticsQuery extends PaginationFilter {
  funnelSteps?: string[];
  eventName?: string;
}

export interface AnalyticsSummary {
  uniqueVisitors: number;
  uniqueSessions: number;
  pageviews: number;
  customEvents: number;
  conversions: number;
  conversionRatePercent: number;
  topEvents: Array<{ eventName: string; eventType: string; count: number; totalValue: number }>;
  funnel: Array<{ step: string; sessions: number; conversionPercent: number }>;
  recent: Array<Omit<AnalyticsTelemetryEvent, "kind">>;
}

export interface ErrorEventRecord {
  id: string;
  groupId: string;
  projectId: string;
  timestamp: number;
  stackTrace?: string;
  context?: Record<string, unknown>;
  traceId?: string;
}

export interface CustomMetricsQuery extends PaginationFilter {
  name?: string;
  metricType?: CustomMetricType;
}

export interface CustomMetricAggregation {
  name: string;
  metricType: CustomMetricType;
  count: number;
  sum: number;
  latest: number;
  min: number;
  max: number;
  avg: number;
}

export interface CustomMetricsSummary {
  series: CustomMetricAggregation[];
  recent: Array<Omit<CustomMetricEvent, "kind">>;
}

export interface SecurityEventsQuery extends PaginationFilter {
  eventType?: SecurityEventType;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface RequestMetricsSummary {
  totalRequests: number;
  errorRequests: number;
  errorRatePercent: number;
  slowRequests: number;
  avgDurationMs: number;
  p95DurationMs: number;
  p99DurationMs: number;
  rpm: number;
  statusBuckets: Record<string, number>;
  topSlowRoutes: Array<{
    route: string;
    method: string;
    count: number;
    avgDurationMs: number;
    maxDurationMs: number;
  }>;
  timeSeries: Array<{
    bucketTs: number;
    requests: number;
    errors: number;
    avgDurationMs: number;
  }>;
}

export interface ErrorGroupRecord {
  id: string;
  projectId: string;
  fingerprint: string;
  name: string;
  message: string;
  occurrenceCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
  status: "open" | "resolved" | "ignored";
  latestStackTrace?: string;
  latestContext?: Record<string, unknown>;
}

export interface MigrationRecord {
  version: number;
  name: string;
  appliedAt: number;
}

export interface MigrationResult {
  applied: string[];
  currentVersion: number;
}

export interface StorageAdapter {
  readonly type: StorageType;
  init(): Promise<void>;
  runMigrations(): Promise<MigrationResult>;
  upsertProject(project: ProjectRegistration): Promise<void>;
  listProjects(): Promise<ProjectRegistration[]>;
  writeBatch(batch: TelemetryBatch): Promise<void>;
  queryMetrics(filter: PaginationFilter): Promise<RequestMetricsSummary>;
  queryRequests(filter: RequestQuery): Promise<PaginatedResult<Omit<RequestTelemetryEvent, "kind">>>;
  queryLogs(filter: LogQuery): Promise<PaginatedResult<Omit<AppLogEvent, "kind">>>;
  queryErrors(filter: ErrorQuery): Promise<PaginatedResult<ErrorGroupRecord>>;
  queryErrorEvents(groupId: string, limit?: number): Promise<ErrorEventRecord[]>;
  queryErrorEventsByTraceId?(traceId: string, projectId?: string): Promise<ErrorEventRecord[]>;
  updateErrorStatus(groupId: string, status: ErrorGroupRecord["status"]): Promise<boolean>;
  queryDbMetrics(filter: DbStatsQuery): Promise<Array<Omit<DbMetricSnapshot, "kind">>>;
  queryDbSlowQueries(filter: DbStatsQuery): Promise<Array<Omit<DbSlowQueryEvent, "kind">>>;
  queryLatestHealth(projectId?: string): Promise<Omit<HealthSnapshot, "kind"> | null>;
  querySystemMetrics(filter: SystemMetricsQuery): Promise<Array<Omit<SystemMetricSnapshot, "kind">>>;
  queryJobs(filter: JobQuery): Promise<JobSummary>;
  upsertAlert(alert: AlertRecord): Promise<void>;
  queryAlerts(filter: AlertQuery): Promise<AlertRecord[]>;
  queryAnalytics(filter: AnalyticsQuery): Promise<AnalyticsSummary>;
  queryCustomMetrics(filter: CustomMetricsQuery): Promise<CustomMetricsSummary>;
  querySecurityEvents(filter: SecurityEventsQuery): Promise<Array<Omit<SecurityTelemetryEvent, "kind">>>;
  pruneBefore(cutoffEpochMs: number): Promise<{ deletedRows: number }>;
  close(): Promise<void>;
}
