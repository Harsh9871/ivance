import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NodeWatchConfig } from "../types/config.js";
import { NodeWatchConfigError } from "./errors.js";

const ENV_INTERPOLATION_RE = /\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g;
const ENV_PREFIX_RE = /^env:([A-Za-z_][A-Za-z0-9_]*)$/;

const SENSITIVE_KEY_RE = /^(password|apiKey|collectorApiKey|botToken|secret|token|connectionString|pass|auth)$/i;

/**
 * Minimal zero-dependency parser for `.env` / `.env.local` files in `cwd`.
 * Does not override keys already defined in `env`.
 */
export function loadDotEnv(cwd: string, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const loaded: Record<string, string> = {};
  for (const filename of [".env", ".env.local"]) {
    const filePath = path.join(cwd, filename);
    if (!fs.existsSync(filePath)) continue;
    let raw = "";
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
      raw = fs.readFileSync(filePath, "utf8");
    } catch {
      continue;
    }
    for (const lineRaw of raw.split(/\r?\n/)) {
      const trimmed = lineRaw.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const cleanLine = trimmed.startsWith("export ") ? trimmed.slice(7).trim() : trimmed;
      const eqIdx = cleanLine.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = cleanLine.slice(0, eqIdx).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      let val = cleanLine.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      } else {
        const hashIdx = val.indexOf(" #");
        if (hashIdx !== -1) val = val.slice(0, hashIdx).trim();
      }
      loaded[key] = val;
      if (env[key] === undefined) {
        env[key] = val;
      }
    }
  }
  return loaded;
}

export function resolveSecretFromEnv(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const candidate = env.IVANCE_SECRET || env.NODIVANCE_SECRET;
  const trimmed = candidate?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Ensures an optional Devivance secret exists in `.env` (auto-generating one if missing).
 */
export function ensureDotEnvSecret(
  cwd: string,
  options: { envVarName?: string; secret?: string; env?: NodeJS.ProcessEnv } = {}
): { secret: string; envPath: string; created: boolean } {
  const envVarName = options.envVarName || "IVANCE_SECRET";
  const env = options.env ?? process.env;
  loadDotEnv(cwd, env);

  const existing = env[envVarName]?.trim();
  const envPath = path.join(cwd, ".env");
  if (existing) {
    return { secret: existing, envPath, created: false };
  }

  const secret = (options.secret?.trim() || `iv_${crypto.randomBytes(24).toString("hex")}`);
  let content = "";
  if (fs.existsSync(envPath)) {
    content = fs.readFileSync(envPath, "utf8");
  }
  const line = `${envVarName}=${secret}\n`;
  if (!content) {
    fs.writeFileSync(envPath, `# Added by nodivance / devivance\n${line}`, { encoding: "utf8", mode: 0o600 });
  } else {
    const prefix = content.endsWith("\n") ? "" : "\n";
    fs.appendFileSync(envPath, `${prefix}${line}`, "utf8");
  }
  env[envVarName] = secret;
  return { secret, envPath, created: true };
}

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
