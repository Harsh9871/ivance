import { defaultClient, NodeWatchClient } from "./sdk.js";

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
  AlertQuery,
  AnalyticsQuery,
  AnalyticsSummary,
  DatabaseMonitorAdapter,
  DbConnectionHealth,
  DbMonitorStatsResult,
  DbPoolStats,
  DbSizeAndLocks,
  DbSlowQueryRecord,
  ErrorEventRecord,
  ErrorGroupRecord,
  ErrorQuery,
  FrameworkAdapter,
  JobQuery,
  JobSummary,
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
  SystemMetricsQuery,
} from "./types/adapters.js";

export { NodeWatchConfigError } from "./config/errors.js";
export {
  ensureDotEnvSecret,
  loadDotEnv,
  redactConnectionString,
  resolveSecretFromEnv,
  sanitizeConfigForDisplay,
} from "./config/env.js";
export { discoverConfigFile, loadAndResolveConfig } from "./config/loader.js";
export { parseDurationMs, validateAndResolveConfig } from "./config/validator.js";

export { getTraceContext, runWithTraceContext, type TraceContext } from "./core/context.js";
export { NodeWatchEngine } from "./core/engine.js";
export { normalizeAndFingerprintError } from "./core/fingerprint.js";
export { BoundedRingBuffer } from "./core/queue.js";
export { TelemetryRedactor } from "./core/redactor.js";

export { sendEmailAlertSmtp, sendTelegramAlert, sendWebhookAlert } from "./alerts/channels.js";
export { detectSuspiciousRequest } from "./collectors/security-collector.js";
export { AlertEngine } from "./alerts/engine.js";
export { recordJobEvent, type RecordJobInput, trackJobExecution, type TrackJobOptions } from "./collectors/job-collector.js";
export { HealthCollector, type LiveHealthReport } from "./collectors/health-collector.js";
export {
  parseProcDiskStats,
  parseProcMeminfo,
  parseProcNetDev,
  parseProcStatCpu,
  SystemCollector,
  type SystemMetricPayload,
} from "./collectors/system-collector.js";
export { UbuntuAgent, type UbuntuAgentOptions } from "./agent/ubuntu-agent.js";
export type { AdapterOptions, DashboardRequestHandler } from "./adapters/frameworks/base.js";
export type { ExpressErrorMiddleware, ExpressMiddleware } from "./adapters/frameworks/express.js";
export type { FastifyPlugin } from "./adapters/frameworks/fastify.js";
export type { HonoMiddleware } from "./adapters/frameworks/hono.js";
export type { KoaMiddleware, NodeHttpRequestHandler } from "./adapters/frameworks/node-http.js";

export { sanitizeQueryFingerprint, type DbQueryExecutionInfo } from "./adapters/databases/base.js";
export { DatabaseMonitorManager } from "./adapters/databases/manager.js";
export { MongoMonitorAdapter } from "./adapters/databases/mongodb.js";
export { MysqlMonitorAdapter } from "./adapters/databases/mysql.js";
export { PostgresMonitorAdapter } from "./adapters/databases/postgres.js";

export { getMongoCollectionSpecs } from "./storage/schemas/mongodb.js";
export { getMysqlSchemaSql } from "./storage/schemas/mysql.js";
export { getPostgresSchemaSql } from "./storage/schemas/postgres.js";
export { PluginManager, type NodeWatchPlugin, type NodeWatchPluginContext } from "./plugins/manager.js";
export { MongoStorageAdapter } from "./storage/mongodb/adapter.js";
export { MysqlStorageAdapter } from "./storage/mysql/adapter.js";
export { PostgresStorageAdapter } from "./storage/postgres/adapter.js";
export { SqliteStorageAdapter } from "./storage/sqlite/adapter.js";

export { NodeWatchClient } from "./sdk.js";

export const init = defaultClient.init.bind(defaultClient);
export const create = (): NodeWatchClient => new NodeWatchClient();
export const express = defaultClient.express.bind(defaultClient);
export const expressErrorHandler = defaultClient.expressErrorHandler.bind(defaultClient);
export const fastify = defaultClient.fastify;
export const hono = defaultClient.hono.bind(defaultClient);
export const koa = defaultClient.koa.bind(defaultClient);
export const nestjsMiddleware = defaultClient.nestjsMiddleware.bind(defaultClient);
export const nestjsInterceptor = defaultClient.nestjsInterceptor.bind(defaultClient);
export const http = defaultClient.http.bind(defaultClient);
export const trackRequest = defaultClient.trackRequest.bind(defaultClient);
export const log = defaultClient.log.bind(defaultClient);
export const info = defaultClient.info.bind(defaultClient);
export const warn = defaultClient.warn.bind(defaultClient);
export const error = defaultClient.error.bind(defaultClient);
export const captureError = defaultClient.captureError.bind(defaultClient);
export const trackQuery = defaultClient.trackQuery.bind(defaultClient);
export const instrumentDatabase = defaultClient.instrumentDatabase.bind(defaultClient);
export const recordJob = defaultClient.recordJob.bind(defaultClient);
export const trackJob = defaultClient.trackJob.bind(defaultClient);
export const trackVisitor = defaultClient.trackVisitor.bind(defaultClient);
export const trackEvent = defaultClient.trackEvent.bind(defaultClient);
export const trackConversion = defaultClient.trackConversion.bind(defaultClient);
export const use = defaultClient.use.bind(defaultClient);
export const increment = defaultClient.increment.bind(defaultClient);
export const gauge = defaultClient.gauge.bind(defaultClient);
export const histogram = defaultClient.histogram.bind(defaultClient);
export const recordSecurityEvent = defaultClient.recordSecurityEvent.bind(defaultClient);
export const recordFailedLogin = defaultClient.recordFailedLogin.bind(defaultClient);
export const recordRateLimit = defaultClient.recordRateLimit.bind(defaultClient);
export const recordAuditEvent = defaultClient.recordAuditEvent.bind(defaultClient);
export const getHealth = defaultClient.getHealth.bind(defaultClient);
export const getDashboardUrl = defaultClient.getDashboardUrl.bind(defaultClient);
export const getEngine = defaultClient.getEngine.bind(defaultClient);
export const flush = defaultClient.flush.bind(defaultClient);
export const shutdown = defaultClient.shutdown.bind(defaultClient);

const NodeWatch = {
  init,
  create,
  express,
  expressErrorHandler,
  fastify,
  hono,
  koa,
  nestjsMiddleware,
  nestjsInterceptor,
  http,
  trackRequest,
  log,
  info,
  warn,
  error,
  captureError,
  trackQuery,
  instrumentDatabase,
  recordJob,
  trackJob,
  trackVisitor,
  trackEvent,
  trackConversion,
  use,
  increment,
  gauge,
  histogram,
  recordSecurityEvent,
  recordFailedLogin,
  recordRateLimit,
  recordAuditEvent,
  getHealth,
  getDashboardUrl,
  getEngine,
  flush,
  shutdown,
  NodeWatchClient,
};

export default NodeWatch;
