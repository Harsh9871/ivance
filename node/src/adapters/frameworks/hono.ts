import crypto from "node:crypto";
import { runWithTraceContext } from "../../core/context.js";
import {
  type AdapterOptions,
  type EngineAccessor,
  extractClientIp,
  isDashboardPath,
  isSseStreamPath,
  resolveRequestTraceId,
  shouldExcludePath,
} from "./base.js";

export interface HonoLikeContext {
  req: {
    method: string;
    path: string;
    url: string;
    routePath?: string;
    header(name?: string): Record<string, string> | string | undefined;
    text(): Promise<string>;
  };
  res: Response;
  error?: unknown;
}

export type HonoMiddleware = (c: HonoLikeContext, next: () => Promise<void>) => Promise<Response | void>;

export function createHonoMiddleware(accessor: EngineAccessor, options: AdapterOptions = {}): HonoMiddleware {
  return async (c, next) => {
    const engine = accessor.getEngine() ?? (await accessor.waitForReady());
    if (!engine) {
      await next();
      return;
    }

    const pathname = c.req.path || "/";
    const rawHeaders = (c.req.header() as Record<string, string> | undefined) ?? {};
    let parsedUrl = pathname;
    try {
      const u = new URL(c.req.url);
      parsedUrl = `${u.pathname}${u.search}`;
    } catch {
      parsedUrl = pathname;
    }

    // Serve built-in dashboard / API if mounted on basePath
    const dashHandler = accessor.getDashboardHandler();
    const shouldMountDash = options.mountDashboard ?? engine.config.dashboard.port === undefined;
    if (
      dashHandler &&
      shouldMountDash &&
      engine.config.dashboard.enabled &&
      isDashboardPath(pathname, engine.config.dashboard.basePath)
    ) {
      const sse = accessor.getSseManager();
      if (sse && c.req.method === "GET" && isSseStreamPath(pathname, engine.config.dashboard.basePath)) {
        return sse.createWebSseResponse(parsedUrl, rawHeaders);
      }
      let body: string | undefined;
      if (c.req.method !== "GET" && c.req.method !== "HEAD") {
        try {
          body = await c.req.text();
        } catch {
          body = undefined;
        }
      }
      const out = await dashHandler({
        method: c.req.method,
        url: parsedUrl,
        headers: rawHeaders,
        body,
      });
      return new Response(out.body, { status: out.status, headers: out.headers });
    }

    if (shouldExcludePath(pathname, options.excludePaths)) {
      await next();
      return;
    }

    const startNs = process.hrtime.bigint();
    const traceId = resolveRequestTraceId(rawHeaders);
    let capturedStatus: number | undefined;

    try {
      await runWithTraceContext(
        { traceId, method: c.req.method, route: c.req.routePath || pathname },
        () => next()
      );
      if (engine.config.dashboard.devtools.traceHeaders && c.res && c.res.headers) {
        try {
          c.res.headers.set("X-Ivance-Trace-Id", traceId);
          c.res.headers.set("X-Ivance-Runtime", "nodivance");
          const existingExpose = c.res.headers.get("access-control-expose-headers") || "";
          const exposeSet = new Set(existingExpose.split(",").map((s) => s.trim()).filter(Boolean));
          exposeSet.add("X-Ivance-Trace-Id");
          exposeSet.add("X-Ivance-Runtime");
          c.res.headers.set("Access-Control-Expose-Headers", Array.from(exposeSet).join(", "));
        } catch {
          // Immutable response headers (e.g. redirect)
        }
      }
      if (c.error) {
        engine.captureError(c.error, {
          framework: "hono",
          method: c.req.method,
          route: c.req.routePath || pathname,
        });
      }
    } catch (err) {
      capturedStatus = 500;
      engine.captureError(err, {
        framework: "hono",
        method: c.req.method,
        route: c.req.routePath || pathname,
      });
      throw err;
    } finally {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      const statusCode = capturedStatus ?? c.res?.status ?? 200;
      engine.recordRequest({
        method: c.req.method,
        path: parsedUrl,
        route: c.req.routePath,
        statusCode,
        durationMs,
        ip: extractClientIp(rawHeaders),
        traceId,
      });
    }
  };
}
