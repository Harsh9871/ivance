import type { DatabaseType, LogLevel } from "./config.js";

export interface ProjectRegistration {
  id: string;
  name: string;
  environment: string;
  serverId: string;
  createdAt: number;
  lastSeenAt: number;
}

export interface RequestTelemetryEvent {
  kind: "request";
  id: string;
  projectId: string;
  timestamp: number;
  method: string;
  path: string;
  route?: string;
  statusCode: number;
  durationMs: number;
  isSlow: boolean;
  bytesOut?: number;
  traceId?: string;
  ipHash?: string;
}

export interface AppLogEvent {
  kind: "log";
  id: string;
  projectId: string;
  timestamp: number;
  level: LogLevel;
  message: string;
  meta?: Record<string, unknown>;
  traceId?: string;
}

export interface ErrorTelemetryEvent {
  kind: "error";
  id: string;
  projectId: string;
  timestamp: number;
  fingerprint: string;
  name: string;
  message: string;
  stackTrace?: string;
  context?: Record<string, unknown>;
  traceId?: string;
}

export interface DbMetricSnapshot {
  kind: "db_metric";
  id: string;
  projectId: string;
  connectionName: string;
  dbType: DatabaseType;
  timestamp: number;
  status: "up" | "degraded" | "down";
  latencyMs: number;
  activeConnections?: number;
  idleConnections?: number;
  maxConnections?: number;
  dbSizeBytes?: number;
  activeLocks?: number;
  deadlocks?: number;
  error?: string;
}

export interface DbSlowQueryEvent {
  kind: "db_slow_query";
  id: string;
  projectId: string;
  connectionName: string;
  timestamp: number;
  fingerprint: string;
  durationMs: number;
  route?: string;
  method?: string;
  traceId?: string;
}

export interface HealthSnapshot {
  kind: "health";
  id: string;
  projectId: string;
  timestamp: number;
  uptimeSec: number;
  rssBytes: number;
  heapUsedBytes: number;
  eventLoopLagMs: number;
  cpuUserUs: number;
  cpuSystemUs: number;
}

export interface SystemMetricSnapshot {
  kind: "system";
  id: string;
  projectId: string;
  serverId: string;
  timestamp: number;
  cpuPercent: number;
  load1m: number;
  load5m: number;
  load15m: number;
  memTotalBytes: number;
  memUsedBytes: number;
  memPercent: number;
  diskTotalBytes: number;
  diskUsedBytes: number;
  diskPercent: number;
  diskReadBytesSec: number;
  diskWriteBytesSec: number;
  netRxBytesSec: number;
  netTxBytesSec: number;
  processCount: number;
}

export type JobStatus = "pending" | "active" | "completed" | "failed";

export interface JobTelemetryEvent {
  kind: "job";
  id: string;
  projectId: string;
  jobName: string;
  jobId: string;
  queueName: string;
  timestamp: number;
  status: JobStatus;
  durationMs?: number;
  attempts: number;
  errorMessage?: string;
  meta?: Record<string, unknown>;
}

export type AlertSeverity = "info" | "warn" | "critical";
export type AlertStatus = "firing" | "resolved";

export interface AlertRecord {
  id: string;
  projectId: string;
  ruleName: string;
  severity: AlertSeverity;
  metric: string;
  value: number;
  threshold: number;
  message: string;
  channels: string[];
  status: AlertStatus;
  firedAt: number;
  resolvedAt?: number;
}

export type AnalyticsEventType = "pageview" | "custom" | "conversion";

export interface AnalyticsTelemetryEvent {
  kind: "analytics";
  id: string;
  projectId: string;
  visitorId: string;
  sessionId: string;
  eventType: AnalyticsEventType;
  eventName: string;
  path?: string;
  referrer?: string;
  value?: number;
  meta?: Record<string, unknown>;
  timestamp: number;
}

export type CustomMetricType = "counter" | "gauge" | "histogram";

export interface CustomMetricEvent {
  kind: "custom_metric";
  id: string;
  projectId: string;
  name: string;
  metricType: CustomMetricType;
  value: number;
  tags?: Record<string, string | number | boolean>;
  timestamp: number;
}

export type SecurityEventType = "failed_login" | "suspicious_request" | "rate_limit" | "admin_audit";
export type SecuritySeverity = "low" | "medium" | "high" | "critical";

export interface SecurityTelemetryEvent {
  kind: "security";
  id: string;
  projectId: string;
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  actor?: string;
  ipHash?: string;
  path?: string;
  details?: Record<string, unknown>;
  timestamp: number;
}

export type TelemetryEvent =
  | RequestTelemetryEvent
  | AppLogEvent
  | ErrorTelemetryEvent
  | DbMetricSnapshot
  | DbSlowQueryEvent
  | HealthSnapshot
  | SystemMetricSnapshot
  | JobTelemetryEvent
  | AnalyticsTelemetryEvent
  | CustomMetricEvent
  | SecurityTelemetryEvent;

export interface TelemetryBatch {
  requests: RequestTelemetryEvent[];
  logs: AppLogEvent[];
  errors: ErrorTelemetryEvent[];
  dbMetrics: DbMetricSnapshot[];
  dbSlowQueries: DbSlowQueryEvent[];
  healthSnapshots: HealthSnapshot[];
  systemMetrics: SystemMetricSnapshot[];
  jobs: JobTelemetryEvent[];
  analytics: AnalyticsTelemetryEvent[];
  customMetrics: CustomMetricEvent[];
  securityEvents: SecurityTelemetryEvent[];
}
