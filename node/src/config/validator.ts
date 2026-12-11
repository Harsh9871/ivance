import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import type {
  DashboardMode,
  DatabaseType,
  InitOptions,
  NodeWatchConfig,
  ResolvedNodeWatchConfig,
  StorageType,
} from "../types/config.js";
import { ensureDotEnvSecret, resolveSecretFromEnv } from "./env.js";
import { NodeWatchConfigError } from "./errors.js";

const VALID_DASHBOARD_MODES: readonly DashboardMode[] = ["builtin", "api", "disabled"];
const VALID_DB_TYPES: readonly DatabaseType[] = ["postgres", "mysql", "mongodb"];
const VALID_STORAGE_TYPES: readonly StorageType[] = ["sqlite", "postgres", "mysql", "mongodb"];

const DURATION_RE = /^(\d+)(ms|s|m|h|d|w|mo)$/i;

const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
  mo: 30 * 24 * 60 * 60 * 1000,
};

export function parseDurationMs(input: string, fieldPath = "storage.retention"): number {
  const trimmed = input.trim();
  const match = DURATION_RE.exec(trimmed);
  if (!match || !match[1] || !match[2]) {
    throw new NodeWatchConfigError(
      `expected duration like "7d", "24h", "30m", "3mo", or "60s", received "${input}"`,
      fieldPath
    );
  }
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const factor = UNIT_MS[unit];
  if (!Number.isFinite(amount) || amount <= 0 || !factor) {
    throw new NodeWatchConfigError(`duration must be positive, received "${input}"`, fieldPath);
  }
  return amount * factor;
}

function assertBoolean(val: unknown, fieldPath: string): void {
  if (val !== undefined && typeof val !== "boolean") {
    throw new NodeWatchConfigError(`expected boolean, received ${typeof val}`, fieldPath);
  }
}

function assertPositiveNumber(val: unknown, fieldPath: string, allowZero = false): void {
  if (val === undefined) return;
  if (typeof val !== "number" || !Number.isFinite(val) || (allowZero ? val < 0 : val <= 0)) {
    throw new NodeWatchConfigError(
      `expected ${allowZero ? "non-negative" : "positive"} number, received ${String(val)}`,
      fieldPath
    );
  }
}

function deriveProjectId(name: string, environment: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "app";
  const hash = crypto.createHash("sha256").update(`${name}:${environment}`).digest("hex").slice(0, 8);
  return `${slug}-${hash}`;
}

export function validateAndResolveConfig(
  raw: NodeWatchConfig,
  options: { cwd?: string; configFilePath?: string; captureProcessErrors?: boolean; env?: NodeJS.ProcessEnv } = {}
): ResolvedNodeWatchConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new NodeWatchConfigError("configuration must export a plain object");
  }

  const env = options.env ?? process.env;
  const cwd = path.resolve(options.cwd ?? process.cwd());

  // App validation
  const appName = raw.app?.name?.trim() || "nodewatch-app";
  if (raw.app?.name !== undefined && (typeof raw.app.name !== "string" || raw.app.name.trim().length === 0)) {
    throw new NodeWatchConfigError("expected non-empty string", "app.name");
  }
  const environment = raw.app?.environment?.trim() || env.NODE_ENV || "development";
  const projectId = raw.app?.projectId?.trim() || deriveProjectId(appName, environment);
  const serverId = raw.app?.serverId?.trim() || os.hostname();

  // Dashboard validation
  const dashEnabled = raw.dashboard?.enabled ?? true;
  assertBoolean(raw.dashboard?.enabled, "dashboard.enabled");

  const dashMode: DashboardMode = dashEnabled
    ? (raw.dashboard?.mode ?? "builtin")
    : "disabled";
  if (raw.dashboard?.mode !== undefined && !VALID_DASHBOARD_MODES.includes(raw.dashboard.mode)) {
    throw new NodeWatchConfigError(
      `expected one of ${VALID_DASHBOARD_MODES.join(", ")}, received "${String(raw.dashboard.mode)}"`,
      "dashboard.mode"
    );
  }

  let basePath = raw.dashboard?.basePath ?? "/_nodewatch";
  if (typeof basePath !== "string" || !basePath.startsWith("/")) {
    throw new NodeWatchConfigError(`expected path starting with "/", received "${String(basePath)}"`, "dashboard.basePath");
  }
  basePath = basePath.length > 1 ? basePath.replace(/\/+$/, "") : basePath;

  if (raw.dashboard?.port !== undefined) {
    assertPositiveNumber(raw.dashboard.port, "dashboard.port", true);
    if (!Number.isInteger(raw.dashboard.port) || raw.dashboard.port > 65535) {
      throw new NodeWatchConfigError("expected valid TCP port (0-65535)", "dashboard.port");
    }
  }

  // Monitoring modules
  const monitoring = {
    logs: raw.monitoring?.logs ?? true,
    errors: raw.monitoring?.errors ?? true,
    apiMetrics: raw.monitoring?.apiMetrics ?? true,
    database: raw.monitoring?.database ?? true,
    server: raw.monitoring?.server ?? false,
    analytics: raw.monitoring?.analytics ?? false,
    jobs: raw.monitoring?.jobs ?? false,
    security: raw.monitoring?.security ?? true,
  };
  for (const [k, v] of Object.entries(raw.monitoring ?? {})) {
    assertBoolean(v, `monitoring.${k}`);
  }

  // Database monitor connections
  const resolvedDatabases: ResolvedNodeWatchConfig["database"] = {};
  if (raw.database !== undefined) {
    if (typeof raw.database !== "object" || raw.database === null || Array.isArray(raw.database)) {
      throw new NodeWatchConfigError("expected object map of named database connections", "database");
    }
    for (const [connName, conn] of Object.entries(raw.database)) {
      if (!conn || typeof conn !== "object") {
        throw new NodeWatchConfigError("expected database connection object", `database.${connName}`);
      }
      if (!VALID_DB_TYPES.includes(conn.type)) {
        throw new NodeWatchConfigError(
          `expected one of ${VALID_DB_TYPES.join(", ")}, received "${String(conn.type)}"`,
          `database.${connName}.type`
        );
      }
      if (!conn.connectionString && !conn.host) {
        throw new NodeWatchConfigError(
          'must provide either "connectionString" or "host"',
          `database.${connName}`
        );
      }
      assertPositiveNumber(conn.pollIntervalMs, `database.${connName}.pollIntervalMs`);
      assertPositiveNumber(conn.slowQueryThresholdMs, `database.${connName}.slowQueryThresholdMs`, true);
      assertBoolean(conn.logQueries, `database.${connName}.logQueries`);
      assertBoolean(conn.enabled, `database.${connName}.enabled`);

      resolvedDatabases[connName] = {
        ...conn,
        pollIntervalMs: conn.pollIntervalMs ?? 15_000,
        slowQueryThresholdMs: conn.slowQueryThresholdMs ?? 200,
        logQueries: conn.logQueries ?? true,
        enabled: conn.enabled ?? true,
      };
    }
  }

  // Storage validation (Mode 1 default SQLite, Mode 2 external DB)
  const storageType: StorageType = raw.storage?.type ?? "sqlite";
  if (!VALID_STORAGE_TYPES.includes(storageType)) {
    throw new NodeWatchConfigError(
      `expected one of ${VALID_STORAGE_TYPES.join(", ")}, received "${String(storageType)}"`,
      "storage.type"
    );
  }

  if (storageType !== "sqlite" && !raw.storage?.connectionString && !raw.storage?.host) {
    throw new NodeWatchConfigError(
      `external storage "${storageType}" requires "connectionString" or "host"`,
      "storage"
    );
  }

  const rawStoragePath = raw.storage?.path ?? path.join(".nodewatch", "nodewatch.db");
  const resolvedStoragePath = path.isAbsolute(rawStoragePath)
    ? rawStoragePath
    : path.resolve(cwd, rawStoragePath);
  const logsDir = path.join(path.dirname(resolvedStoragePath), "logs");

  const retentionMonths = raw.storage?.retentionMonths;
  assertPositiveNumber(retentionMonths, "storage.retentionMonths");
  assertBoolean(raw.storage?.persistLogs, "storage.persistLogs");

  const retention = raw.storage?.retention ?? (retentionMonths !== undefined ? `${retentionMonths}mo` : "7d");
  const retentionMs =
    raw.storage?.retention === undefined && retentionMonths !== undefined
      ? retentionMonths * 30 * 24 * 60 * 60 * 1000
      : parseDurationMs(retention, "storage.retention");
  const persistLogs = raw.storage?.persistLogs ?? true;

  assertBoolean(raw.storage?.autoMigrate, "storage.autoMigrate");
  const tablePrefix = raw.storage?.tablePrefix ?? "nw_";
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(tablePrefix)) {
    throw new NodeWatchConfigError(
      `expected alphanumeric/underscore identifier prefix, received "${tablePrefix}"`,
      "storage.tablePrefix"
    );
  }

  // Server monitoring validation
  assertPositiveNumber(raw.server?.pollIntervalMs, "server.pollIntervalMs");
  const serverConfig = {
    pollIntervalMs: raw.server?.pollIntervalMs ?? 15_000,
    diskPath: raw.server?.diskPath ?? "/",
    collectorUrl: raw.server?.collectorUrl,
    collectorApiKey: raw.server?.collectorApiKey,
  };

  // Alerts validation
  assertBoolean(raw.alerts?.enabled, "alerts.enabled");
  assertPositiveNumber(raw.alerts?.evaluationIntervalMs, "alerts.evaluationIntervalMs");
  assertPositiveNumber(raw.alerts?.cooldownMs, "alerts.cooldownMs", true);
  const alertsConfig = {
    enabled: raw.alerts?.enabled ?? false,
    evaluationIntervalMs: raw.alerts?.evaluationIntervalMs ?? 30_000,
    cooldownMs: raw.alerts?.cooldownMs ?? 5 * 60_000,
    thresholds: {
      cpuPercent: raw.alerts?.thresholds?.cpuPercent ?? 90,
      memPercent: raw.alerts?.thresholds?.memPercent ?? 90,
      diskPercent: raw.alerts?.thresholds?.diskPercent ?? 90,
      errorRatePercent: raw.alerts?.thresholds?.errorRatePercent ?? 10,
      dbPoolUtilizationPercent: raw.alerts?.thresholds?.dbPoolUtilizationPercent ?? 90,
      failedJobsWindow: raw.alerts?.thresholds?.failedJobsWindow ?? 5,
    },
    telegram: raw.alerts?.telegram,
    email: raw.alerts?.email,
    webhook: raw.alerts?.webhook,
  };

  // Performance validation
  assertPositiveNumber(raw.performance?.maxQueueSize, "performance.maxQueueSize");
  assertPositiveNumber(raw.performance?.flushIntervalMs, "performance.flushIntervalMs");
  assertPositiveNumber(raw.performance?.batchSize, "performance.batchSize");
  assertPositiveNumber(raw.performance?.slowRequestMs, "performance.slowRequestMs", true);
  assertPositiveNumber(raw.performance?.healthIntervalMs, "performance.healthIntervalMs");

  const sampleRate = raw.performance?.sampleRate ?? 1.0;
  if (typeof sampleRate !== "number" || !Number.isFinite(sampleRate) || sampleRate < 0 || sampleRate > 1) {
    throw new NodeWatchConfigError(
      `expected number between 0 and 1, received ${String(sampleRate)}`,
      "performance.sampleRate"
    );
  }

  assertBoolean(raw.dashboard?.devtools?.traceHeaders, "dashboard.devtools.traceHeaders");
  assertBoolean(raw.dashboard?.devtools?.autoGenerateSecret, "dashboard.devtools.autoGenerateSecret");
  const autoGenerateSecret = raw.dashboard?.devtools?.autoGenerateSecret ?? false;
  const traceHeaders = raw.dashboard?.devtools?.traceHeaders ?? true;
  let envSecret = resolveSecretFromEnv(env);
  let devtoolsSecret = raw.dashboard?.devtools?.secret?.trim() || envSecret;
  const explicitApiKey = raw.dashboard?.auth?.apiKey?.trim() || undefined;
  if (autoGenerateSecret && !explicitApiKey && !devtoolsSecret) {
    const generated = ensureDotEnvSecret(cwd, { env });
    envSecret = generated.secret;
    devtoolsSecret = generated.secret;
  }
  const effectiveApiKey = explicitApiKey ?? devtoolsSecret;
  const resolvedAuth =
    raw.dashboard?.auth || effectiveApiKey
      ? {
          ...raw.dashboard?.auth,
          apiKey: effectiveApiKey,
        }
      : undefined;

  return {
    cwd,
    configFilePath: options.configFilePath,
    captureProcessErrors: options.captureProcessErrors ?? true,
    app: {
      name: appName,
      environment,
      projectId,
      serverId,
    },
    dashboard: {
      enabled: dashEnabled && dashMode !== "disabled",
      mode: dashMode,
      basePath,
      port: raw.dashboard?.port,
      host: raw.dashboard?.host ?? "127.0.0.1",
      auth: resolvedAuth,
      devtools: {
        traceHeaders,
        autoGenerateSecret,
        secret: devtoolsSecret ?? explicitApiKey,
      },
    },
    database: resolvedDatabases,
    monitoring,
    server: serverConfig,
    alerts: alertsConfig,
    storage: {
      type: storageType,
      path: resolvedStoragePath,
      logsDir,
      connectionString: raw.storage?.connectionString,
      host: raw.storage?.host,
      port: raw.storage?.port,
      database: raw.storage?.database,
      user: raw.storage?.user,
      password: raw.storage?.password,
      ssl: raw.storage?.ssl,
      tablePrefix,
      autoMigrate: raw.storage?.autoMigrate ?? true,
      retention,
      retentionMonths,
      retentionMs,
      persistLogs,
    },
    performance: {
      maxQueueSize: raw.performance?.maxQueueSize ?? 5000,
      flushIntervalMs: raw.performance?.flushIntervalMs ?? 1000,
      batchSize: raw.performance?.batchSize ?? 100,
      sampleRate,
      slowRequestMs: raw.performance?.slowRequestMs ?? 500,
      healthIntervalMs: raw.performance?.healthIntervalMs ?? 15_000,
    },
    security: {
      redactHeaders: raw.security?.redactHeaders ?? [
        "authorization",
        "cookie",
        "set-cookie",
        "x-api-key",
        "x-nodewatch-key",
        "x-pyivance-key",
        "x-ivance-key",
        "x-ivance-secret",
      ],
      redactBodyFields: raw.security?.redactBodyFields ?? [
        "password",
        "pass",
        "token",
        "accessToken",
        "refreshToken",
        "secret",
        "apiKey",
        "creditCard",
        "ssn",
      ],
      redactQueryParams: raw.security?.redactQueryParams ?? [
        "token",
        "access_token",
        "api_key",
        "apikey",
        "password",
        "secret",
      ],
      captureIpHash: raw.security?.captureIpHash ?? true,
      detectSuspiciousRequests: raw.security?.detectSuspiciousRequests ?? false,
    },
  };
}

export function extractInlineConfig(options: InitOptions): NodeWatchConfig {
  const { configPath: _cp, cwd: _cwd, captureProcessErrors: _cpe, ...rest } = options;
  return rest;
}
