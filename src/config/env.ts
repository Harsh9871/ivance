import type { NodeWatchConfig } from "../types/config.js";
import { NodeWatchConfigError } from "./errors.js";

const ENV_INTERPOLATION_RE = /\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g;
const ENV_PREFIX_RE = /^env:([A-Za-z_][A-Za-z0-9_]*)$/;

const SENSITIVE_KEY_RE = /^(password|apiKey|collectorApiKey|botToken|secret|token|connectionString|pass|auth)$/i;

/**
 * Resolves `${VAR}`, `${VAR:-fallback}`, and `env:VAR` references recursively in config values.
 */
export function resolveEnvReferences<T>(value: T, env: NodeJS.ProcessEnv = process.env, path = ""): T {
  if (typeof value === "string") {
    const prefixMatch = ENV_PREFIX_RE.exec(value.trim());
    if (prefixMatch && prefixMatch[1]) {
      const envName = prefixMatch[1];
      const resolved = env[envName];
      if (resolved === undefined) {
        throw new NodeWatchConfigError(`Environment variable "${envName}" is not set.`, path || envName);
      }
      return resolved as unknown as T;
    }

    if (value.includes("${")) {
      const interpolated = value.replace(ENV_INTERPOLATION_RE, (_full, varName: string, fallback?: string) => {
        const envVal = env[varName];
        if (envVal !== undefined && envVal !== "") {
          return envVal;
        }
        if (fallback !== undefined) {
          return fallback;
        }
        throw new NodeWatchConfigError(`Environment variable "${varName}" is not set.`, path || varName);
      });
      return interpolated as unknown as T;
    }

    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item, idx) => resolveEnvReferences(item, env, `${path}[${idx}]`)) as unknown as T;
  }

  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val === undefined) continue;
      const nextPath = path ? `${path}.${key}` : key;
      out[key] = resolveEnvReferences(val, env, nextPath);
    }
    return out as T;
  }

  return value;
}

/**
 * Deep merges plain objects (right-hand side wins; arrays are replaced).
 */
export function deepMerge<T extends Record<string, unknown>>(
  base: T,
  override?: Partial<T> | Record<string, unknown>
): T {
  if (!override) return { ...base };
  const result: Record<string, unknown> = { ...base };

  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    const existing = result[key];
    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      existing !== null &&
      typeof existing === "object" &&
      !Array.isArray(existing)
    ) {
      result[key] = deepMerge(existing as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }

  return result as T;
}

/**
 * Applies environment-specific overrides from `config.env?.[environment]`.
 */
export function applyEnvironmentOverrides(
  config: NodeWatchConfig,
  env: NodeJS.ProcessEnv = process.env
): NodeWatchConfig {
  const environment = config.app?.environment || env.NODE_ENV || "development";
  const envOverrides = config.env?.[environment];
  const { env: _ignored, ...base } = config;
  if (!envOverrides) {
    return base;
  }
  return deepMerge(base as Record<string, unknown>, envOverrides as Record<string, unknown>) as NodeWatchConfig;
}

/**
 * Scrubs credentials from connection strings (e.g. postgres://user:pass@host/db -> postgres://***@host/db).
 */
export function redactConnectionString(uri: string): string {
  return uri.replace(/([a-zA-Z0-9+.-]+:\/\/)([^/@\s]+)@/g, "$1***@");
}

/**
 * Produces a credential-safe copy of configuration suitable for logs or API/dashboard responses.
 */
export function sanitizeConfigForDisplay<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeConfigForDisplay(item)) as unknown as T;
  }

  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val === undefined) continue;
      if (key === "connectionString" && typeof val === "string") {
        out[key] = redactConnectionString(val);
      } else if (SENSITIVE_KEY_RE.test(key)) {
        out[key] = val && typeof val === "object" ? sanitizeConfigForDisplay(val) : "[REDACTED]";
      } else {
        out[key] = sanitizeConfigForDisplay(val);
      }
    }
    return out as T;
  }

  return value;
}
