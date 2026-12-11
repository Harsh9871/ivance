import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { SseStreamManager } from "../../api/sse.js";
import type { NodeWatchEngine } from "../../core/engine.js";

export type DashboardRequestHandler = (
  req: {
    method: string;
    url: string;
    headers: Record<string, string | string[] | undefined>;
    body?: string;
  }
) => Promise<{
  status: number;
  headers: Record<string, string>;
  body: string;
}>;

export interface EngineAccessor {
  getEngine(): NodeWatchEngine | null;
  waitForReady(): Promise<NodeWatchEngine | null>;
  getDashboardHandler(): DashboardRequestHandler | null;
  getSseManager(): SseStreamManager | null;
}

export function isSseStreamPath(reqPath: string, basePath: string): boolean {
  const prefix = basePath === "/" ? "" : basePath;
  return reqPath === `${prefix}/api/stream`;
}

export interface AdapterOptions {
  excludePaths?: string[];
  /** Override whether dashboard/API routes are mounted automatically on basePath */
  mountDashboard?: boolean;
}

export function shouldExcludePath(reqPath: string, excludePaths?: string[]): boolean {
  if (!excludePaths || excludePaths.length === 0) return false;
  return excludePaths.some((prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`));
}

export function isDashboardPath(reqPath: string, basePath: string): boolean {
  return reqPath === basePath || reqPath.startsWith(`${basePath}/`);
}

export function extractPathname(rawUrl: string): string {
  const qIdx = rawUrl.indexOf("?");
  return qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
}

export function extractClientIp(
  headers: Record<string, string | string[] | undefined>,
  remoteAddress?: string
): string | undefined {
  const fwd = headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0]?.trim();
  }
  if (Array.isArray(fwd) && fwd[0]) {
    return fwd[0].split(",")[0]?.trim();
  }
  return remoteAddress;
}

export function readNodeRequestBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total <= maxBytes) {
        chunks.push(chunk);
      }
    });
    req.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", () => resolve(""));
  });
}

export function resolveRequestTraceId(headers: Record<string, string | string[] | undefined>): string {
  const raw = headers["x-ivance-trace-id"];
  const candidate = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  if (candidate && /^[A-Za-z0-9._-]{8,128}$/.test(candidate)) {
    return candidate;
  }
  return crypto.randomUUID();
}

export function attachTraceHeadersToNodeRes(
  engine: NodeWatchEngine,
  res: ServerResponse,
  traceId: string
): void {
  if (!engine.config.dashboard.devtools.traceHeaders || res.headersSent) return;
  try {
    res.setHeader("X-Ivance-Trace-Id", traceId);
    res.setHeader("X-Ivance-Runtime", "nodivance");
    const existing = res.getHeader("access-control-expose-headers");
    const base = Array.isArray(existing) ? existing.join(", ") : existing ? String(existing) : "";
    const parts = new Set(
      base
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
    parts.add("X-Ivance-Trace-Id");
    parts.add("X-Ivance-Runtime");
    res.setHeader("Access-Control-Expose-Headers", Array.from(parts).join(", "));
  } catch {
    // Ignore header errors
  }
}

export function writeNormalizedResponseToNodeRes(
  res: ServerResponse,
  out: { status: number; headers: Record<string, string>; body: string }
): void {
  res.statusCode = out.status;
  for (const [k, v] of Object.entries(out.headers)) {
    res.setHeader(k, v);
  }
  res.end(out.body);
}
