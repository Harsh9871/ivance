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
