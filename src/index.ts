export {
  defineConfig,
  type AppConfig,
  type DashboardAuthConfig,
  type DashboardConfig,
  type DashboardMode,
  type DatabaseMonitorConnectionConfig,
  type DatabaseType,
  type InitOptions,
  type LogLevel,
  type MonitoringModulesConfig,
  type NodeWatchConfig,
  type PerformanceConfig,
  type ResolvedNodeWatchConfig,
  type SecurityConfig,
  type StorageConfig,
  type StorageType,
} from "./types/config.js";

export type {
  AppLogEvent,
  DbMetricSnapshot,
  DbSlowQueryEvent,
  ErrorTelemetryEvent,
  HealthSnapshot,
  ProjectRegistration,
  RequestTelemetryEvent,
  TelemetryBatch,
  TelemetryEvent,
} from "./types/events.js";

export type {
  DatabaseMonitorAdapter,
  DbConnectionHealth,
  DbMonitorStatsResult,
  DbPoolStats,
  DbSizeAndLocks,
  DbSlowQueryRecord,
  ErrorGroupRecord,
  ErrorQuery,
  FrameworkAdapter,
  LogQuery,
  MigrationRecord,
  MigrationResult,
  NormalizedRequest,
  NormalizedResponse,
  PaginatedResult,
  PaginationFilter,
  RequestMetricsSummary,
  RequestQuery,
  StorageAdapter,
} from "./types/adapters.js";

export { NodeWatchConfigError } from "./config/errors.js";
export { redactConnectionString, sanitizeConfigForDisplay } from "./config/env.js";
export { discoverConfigFile, loadAndResolveConfig } from "./config/loader.js";
export { parseDurationMs, validateAndResolveConfig } from "./config/validator.js";

export { getTraceContext, runWithTraceContext, type TraceContext } from "./core/context.js";
export { NodeWatchEngine } from "./core/engine.js";
export { normalizeAndFingerprintError } from "./core/fingerprint.js";
export { BoundedRingBuffer } from "./core/queue.js";
export { TelemetryRedactor } from "./core/redactor.js";

export { getMongoCollectionSpecs } from "./storage/schemas/mongodb.js";
export { getMysqlSchemaSql } from "./storage/schemas/mysql.js";
export { getPostgresSchemaSql } from "./storage/schemas/postgres.js";
export { SqliteStorageAdapter } from "./storage/sqlite/adapter.js";
