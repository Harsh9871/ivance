import crypto from "node:crypto";
import type { SecurityConfig } from "../types/config.js";

const REDACTED = "[REDACTED]";
const MAX_DEPTH = 6;
const URI_CREDS_RE = /([a-zA-Z0-9+.-]+:\/\/)([^/@\s]+)@/g;
const BEARER_RE = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi;

export class TelemetryRedactor {
  private readonly headerSet: Set<string>;
  private readonly fieldSet: Set<string>;
  private readonly queryParamSet: Set<string>;
  private readonly captureIpHash: boolean;

  constructor(security: Required<SecurityConfig>) {
    this.headerSet = new Set(security.redactHeaders.map((h) => h.toLowerCase()));
    this.fieldSet = new Set(security.redactBodyFields.map((f) => f.toLowerCase()));
    this.queryParamSet = new Set(security.redactQueryParams.map((q) => q.toLowerCase()));
    this.captureIpHash = security.captureIpHash;
  }

  public redactString(input: string): string {
    return input.replace(URI_CREDS_RE, "$1***@").replace(BEARER_RE, "$1[REDACTED]");
  }

  public redactUrlPath(rawUrl: string): string {
    try {
      const qIdx = rawUrl.indexOf("?");
      if (qIdx === -1) return rawUrl;
      const pathname = rawUrl.slice(0, qIdx);
      const search = rawUrl.slice(qIdx + 1);
      if (!search) return pathname;

      const params = new URLSearchParams(search);
      let modified = false;
      for (const key of params.keys()) {
        if (this.queryParamSet.has(key.toLowerCase())) {
          params.set(key, REDACTED);
          modified = true;
        }
      }
      return modified ? `${pathname}?${params.toString()}` : rawUrl;
    } catch {
      return rawUrl.split("?")[0] ?? rawUrl;
    }
  }

  public redactHeaders(headers: Record<string, string | string[] | undefined>): Record<string, string | string[]> {
    const out: Record<string, string | string[]> = {};
    for (const [key, val] of Object.entries(headers)) {
      if (val === undefined) continue;
      if (this.headerSet.has(key.toLowerCase())) {
        out[key] = REDACTED;
      } else if (typeof val === "string") {
        out[key] = this.redactString(val);
      } else {
        out[key] = val.map((v) => this.redactString(v));
      }
    }
    return out;
  }

  public redactObject(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
    if (value === null || value === undefined) return value;
    if (typeof value === "string") return this.redactString(value);
    if (typeof value !== "object") return value;
    if (depth >= MAX_DEPTH) return "[MAX_DEPTH]";

    if (seen.has(value)) return "[CIRCULAR]";
    seen.add(value);

    if (Array.isArray(value)) {
      return value.map((item) => this.redactObject(item, depth + 1, seen));
    }

    if (value instanceof Error) {
      return {
        name: value.name,
        message: this.redactString(value.message),
      };
    }

    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val === undefined || typeof val === "function") continue;
      if (this.fieldSet.has(key.toLowerCase())) {
        out[key] = REDACTED;
      } else {
        out[key] = this.redactObject(val, depth + 1, seen);
      }
    }
    return out;
  }

  public hashIp(ip?: string): string | undefined {
    if (!ip || !this.captureIpHash) return undefined;
    return crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);
  }
}
