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

export type TelemetryEvent =
  | RequestTelemetryEvent
  | AppLogEvent
  | ErrorTelemetryEvent
  | DbMetricSnapshot
  | DbSlowQueryEvent
  | HealthSnapshot;

export interface TelemetryBatch {
  requests: RequestTelemetryEvent[];
  logs: AppLogEvent[];
  errors: ErrorTelemetryEvent[];
  dbMetrics: DbMetricSnapshot[];
  dbSlowQueries: DbSlowQueryEvent[];
  healthSnapshots: HealthSnapshot[];
}
