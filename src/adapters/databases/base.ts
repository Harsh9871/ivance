import { createRequire } from "node:module";
import path from "node:path";
import type { DatabaseMonitorConnectionConfig } from "../../types/config.js";

/**
 * Strips string literals and numeric literals from SQL/query text for safe slow-query grouping.
 */
export function sanitizeQueryFingerprint(query: string, maxLen = 500): string {
  const cleaned = query
    .replace(/'([^'\\]|\\.)*'/g, "'?'")
    .replace(/"([^"\\]|\\.)*"/g, '"?"')
    .replace(/\b\d+(\.\d+)?\b/g, "?")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}...` : cleaned;
}

export function loadOptionalPackage<T = unknown>(pkgName: string, cwd: string): T {
  try {
    const req = createRequire(path.join(cwd, "__nodewatch_db_pkg__.js"));
    return req(pkgName) as T;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Optional database driver "${pkgName}" is not installed in "${cwd}". Run "npm install ${pkgName}" to enable this database monitor. (${msg})`
    );
  }
}

export function buildConnectionOptions(conn: DatabaseMonitorConnectionConfig) {
  return {
    connectionString: conn.connectionString,
    host: conn.host,
    port: conn.port,
    database: conn.database,
    user: conn.user,
    password: conn.password,
    ssl: conn.ssl,
  };
}

/**
 * Non-invasively wraps `.query` (and `.execute` for mysql2) on a user DB client/pool
 * to capture slow queries without altering return values or throwing monitoring errors.
 */
export function wrapSqlClientMethods<TClient extends object>(
  client: TClient,
  methodNames: readonly string[],
  slowThresholdMs: number,
  onSlowQuery: (fingerprint: string, durationMs: number) => void
): TClient {
  const target = client as Record<string, unknown>;
  for (const methodName of methodNames) {
    const original = target[methodName];
    if (typeof original !== "function") continue;
    const wrappedFlag = Symbol.for(`nodewatch.wrapped.${methodName}`);
    if ((original as unknown as Record<symbol, unknown>)[wrappedFlag]) continue;

    const boundOriginal = original as (...args: unknown[]) => unknown;
    const wrapped = function (this: unknown, ...args: unknown[]) {
      const startNs = process.hrtime.bigint();
      const firstArg = args[0];
      const rawSql =
        typeof firstArg === "string"
          ? firstArg
          : firstArg && typeof firstArg === "object" && "text" in firstArg
            ? String((firstArg as { text: unknown }).text)
            : firstArg && typeof firstArg === "object" && "sql" in firstArg
              ? String((firstArg as { sql: unknown }).sql)
              : "";

      const recordIfSlow = () => {
        if (!rawSql) return;
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        if (durationMs >= slowThresholdMs) {
          try {
            onSlowQuery(sanitizeQueryFingerprint(rawSql), durationMs);
          } catch {
            // ignore monitoring errors
          }
        }
      };

      // Support callback-style or Promise-style drivers
      const lastArg = args[args.length - 1];
      if (typeof lastArg === "function") {
        const cb = lastArg as (...cbArgs: unknown[]) => void;
        args[args.length - 1] = function (this: unknown, ...cbArgs: unknown[]) {
          recordIfSlow();
          return cb.apply(this, cbArgs);
        };
        return boundOriginal.apply(this, args);
      }

      const result = boundOriginal.apply(this, args);
      if (result && typeof (result as Promise<unknown>).then === "function") {
        return (result as Promise<unknown>).then(
          (res) => {
            recordIfSlow();
            return res;
          },
          (err) => {
            recordIfSlow();
            throw err;
          }
        );
      }
      recordIfSlow();
      return result;
    };

    (wrapped as unknown as Record<symbol, unknown>)[wrappedFlag] = true;
    target[methodName] = wrapped;
  }

  return client;
}
