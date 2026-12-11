export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";

export type DashboardMode = "builtin" | "api" | "disabled";

export type DatabaseType = "postgres" | "mysql" | "mongodb";

export type StorageType = "sqlite" | DatabaseType;

export interface AppConfig {
  name: string;
  environment?: string;
  projectId?: string;
  serverId?: string;
}

export interface DashboardAuthConfig {
  apiKey?: string;
  username?: string;
  password?: string;
}

export interface DashboardDevtoolsConfig {
  /** Emit X-Ivance-Trace-Id & X-Ivance-Runtime response headers (default: true) */
  traceHeaders?: boolean;
  /** Auto-generate IVANCE_SECRET in .env if missing and no secret/apiKey is configured (default: false) */
  autoGenerateSecret?: boolean;
  /** Optional shared secret for Devivance Chrome extension (defaults to env.IVANCE_SECRET or auth.apiKey) */
  secret?: string;
}

export interface DashboardConfig {
  enabled?: boolean;
  mode?: DashboardMode;
  basePath?: string;
  port?: number;
  host?: string;
  auth?: DashboardAuthConfig;
  devtools?: DashboardDevtoolsConfig;
}

export interface DatabaseMonitorConnectionConfig {
  type: DatabaseType;
  connectionString?: string;
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
  ssl?: boolean | Record<string, unknown>;
  pollIntervalMs?: number;
  slowQueryThresholdMs?: number;
  logQueries?: boolean;
  enabled?: boolean;
}

export interface MonitoringModulesConfig {
  logs?: boolean;
  errors?: boolean;
  apiMetrics?: boolean;
  database?: boolean;
  server?: boolean;
  analytics?: boolean;
  jobs?: boolean;
  security?: boolean;
}

export interface StorageConfig {
  type?: StorageType;
  /** Mode 1 SQLite path (default: ".nodewatch/nodewatch.db") */
  path?: string;
  /** Mode 2 external database connection string */
  connectionString?: string;
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
  ssl?: boolean | Record<string, unknown>;
  /** Mode 2 table/collection prefix (default: "nw_") */
  tablePrefix?: string;
  /** Automatically run schema migrations on startup (default: true) */
  autoMigrate?: boolean;
  /** Data retention period e.g. "7d", "24h", "30d", "3mo", "6mo" (default: "7d") */
  retention?: string;
  /** Maintain logs and telemetry for this many months (overrides retention when set) */
  retentionMonths?: number;
  /** Persist application logs as monthly rolling NDJSON files under storage/logs (default: true) */
  persistLogs?: boolean;
}

export interface PerformanceConfig {
  maxQueueSize?: number;
  flushIntervalMs?: number;
  batchSize?: number;
  sampleRate?: number;
  slowRequestMs?: number;
  healthIntervalMs?: number;
}

export interface SecurityConfig {
  redactHeaders?: string[];
  redactBodyFields?: string[];
  redactQueryParams?: string[];
  captureIpHash?: boolean;
  detectSuspiciousRequests?: boolean;
}

export interface ServerMonitoringConfig {
  /** Poll interval for host CPU/RAM/disk/network metrics (default: 15000ms) */
  pollIntervalMs?: number;
  /** Mount path for disk space check (default: "/") */
  diskPath?: string;
  /** Optional remote central collector endpoint for standalone Ubuntu agent */
  collectorUrl?: string;
  /** API key used when shipping metrics to a central collector */
  collectorApiKey?: string;
}

export interface AlertThresholdsConfig {
  cpuPercent?: number;
  memPercent?: number;
  diskPercent?: number;
  errorRatePercent?: number;
  dbPoolUtilizationPercent?: number;
  failedJobsWindow?: number;
}

export interface TelegramAlertConfig {
  enabled?: boolean;
  botToken: string;
  chatId: string;
}

export interface EmailAlertConfig {
  enabled?: boolean;
  host: string;
  port?: number;
  secure?: boolean;
  user?: string;
  password?: string;
  from: string;
  to: string | string[];
}

export interface WebhookAlertConfig {
  enabled?: boolean;
  url: string;
  headers?: Record<string, string>;
}

export interface AlertsConfig {
  enabled?: boolean;
  evaluationIntervalMs?: number;
  cooldownMs?: number;
  thresholds?: AlertThresholdsConfig;
  telegram?: TelegramAlertConfig;
  email?: EmailAlertConfig;
  webhook?: WebhookAlertConfig;
}

export interface NodeWatchConfig {
  app?: AppConfig;
  dashboard?: DashboardConfig;
  database?: Record<string, DatabaseMonitorConnectionConfig>;
  monitoring?: MonitoringModulesConfig;
  server?: ServerMonitoringConfig;
  alerts?: AlertsConfig;
  storage?: StorageConfig;
  performance?: PerformanceConfig;
  security?: SecurityConfig;
  /** Optional environment-specific overrides keyed by NODE_ENV / app.environment */
  env?: Record<string, Partial<Omit<NodeWatchConfig, "env">>>;
}

export interface InitOptions extends NodeWatchConfig {
  /** Explicit path to nodewatch.config.js or nodewatch.config.ts */
  configPath?: string;
  /** Working directory for config auto-discovery and default .nodewatch/ storage */
  cwd?: string;
  /** Disable global uncaughtException / unhandledRejection hooks (useful in tests) */
  captureProcessErrors?: boolean;
}

export interface ResolvedNodeWatchConfig {
  cwd: string;
  configFilePath?: string;
  captureProcessErrors: boolean;
  app: {
    name: string;
    environment: string;
    projectId: string;
    serverId: string;
  };
  dashboard: {
    enabled: boolean;
    mode: DashboardMode;
    basePath: string;
    port?: number;
    host: string;
    auth?: DashboardAuthConfig;
    devtools: {
      traceHeaders: boolean;
      autoGenerateSecret: boolean;
      secret?: string;
    };
  };
  database: Record<string, Required<Pick<DatabaseMonitorConnectionConfig, "type" | "pollIntervalMs" | "slowQueryThresholdMs" | "logQueries" | "enabled">> & DatabaseMonitorConnectionConfig>;
  monitoring: Required<MonitoringModulesConfig>;
  server: {
    pollIntervalMs: number;
    diskPath: string;
    collectorUrl?: string;
    collectorApiKey?: string;
  };
  alerts: {
    enabled: boolean;
    evaluationIntervalMs: number;
    cooldownMs: number;
    thresholds: Required<AlertThresholdsConfig>;
    telegram?: TelegramAlertConfig;
    email?: EmailAlertConfig;
    webhook?: WebhookAlertConfig;
  };
  storage: {
    type: StorageType;
    path: string;
    logsDir: string;
    connectionString?: string;
    host?: string;
    port?: number;
    database?: string;
    user?: string;
    password?: string;
    ssl?: boolean | Record<string, unknown>;
    tablePrefix: string;
    autoMigrate: boolean;
    retention: string;
    retentionMonths?: number;
    retentionMs: number;
    persistLogs: boolean;
  };
  performance: Required<PerformanceConfig>;
  security: Required<SecurityConfig>;
}

/**
 * Helper for TypeScript and JavaScript configurations with full IDE autocomplete.
 */
export function defineConfig(config: NodeWatchConfig): NodeWatchConfig {
  return config;
}
