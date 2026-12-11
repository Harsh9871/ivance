import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { runWithTraceContext } from "../../core/context.js";
import {
  type AdapterOptions,
  type EngineAccessor,
  attachTraceHeadersToNodeRes,
  extractClientIp,
  extractPathname,
  isDashboardPath,
  isSseStreamPath,
  readNodeRequestBody,
  resolveRequestTraceId,
  shouldExcludePath,
  writeNormalizedResponseToNodeRes,
} from "./base.js";

export type NodeHttpRequestHandler = (req: IncomingMessage, res: ServerResponse) => unknown | Promise<unknown>;

export function trackNodeHttpRequest(
  accessor: EngineAccessor,
  req: IncomingMessage,
  res: ServerResponse,
  options: { route?: string; traceId?: string } = {}
): string {
  const traceId = options.traceId ?? resolveRequestTraceId(req.headers);
  const startNs = process.hrtime.bigint();
  const rawUrl = req.url || "/";
  const engine = accessor.getEngine();
  if (engine) {
    attachTraceHeadersToNodeRes(engine, res, traceId);
  }
  let recorded = false;

  const recordOnce = () => {
    if (recorded) return;
    recorded = true;
    const engine = accessor.getEngine();
    if (!engine) return;
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const contentLenRaw = res.getHeader("content-length");
    const bytesOut = contentLenRaw !== undefined ? Number(contentLenRaw) : undefined;
    engine.recordRequest({
      method: req.method || "GET",
      path: rawUrl,
      route: options.route,
      statusCode: res.statusCode || 200,
      durationMs,
      bytesOut: Number.isFinite(bytesOut) ? bytesOut : undefined,
      ip: extractClientIp(req.headers, req.socket?.remoteAddress),
      traceId,
    });
  };

  res.once("finish", recordOnce);
  res.once("close", recordOnce);
  return traceId;
}

export function createNodeHttpHandler(
  accessor: EngineAccessor,
  userHandler: NodeHttpRequestHandler,
  options: AdapterOptions = {}
): NodeHttpRequestHandler {
  return async (req, res) => {
    const rawUrl = req.url || "/";
    const pathname = extractPathname(rawUrl);
    const engine = accessor.getEngine() ?? (await accessor.waitForReady());

    if (engine) {
      const dashHandler = accessor.getDashboardHandler();
      const shouldMountDash = options.mountDashboard ?? engine.config.dashboard.port === undefined;
      if (
        dashHandler &&
        shouldMountDash &&
        engine.config.dashboard.enabled &&
        isDashboardPath(pathname, engine.config.dashboard.basePath)
      ) {
        const sse = accessor.getSseManager();
        if (sse && (req.method || "GET") === "GET" && isSseStreamPath(pathname, engine.config.dashboard.basePath)) {
          sse.handleNodeSse(rawUrl, req.headers, res);
          return;
        }
        const body =
          req.method !== "GET" && req.method !== "HEAD" ? await readNodeRequestBody(req) : undefined;
        const out = await dashHandler({
          method: req.method || "GET",
          url: rawUrl,
          headers: req.headers,
          body,
        });
        writeNormalizedResponseToNodeRes(res, out);
        return;
      }

      if (!shouldExcludePath(pathname, options.excludePaths)) {
        const traceId = trackNodeHttpRequest(accessor, req, res);
        try {
          await runWithTraceContext({ traceId, method: req.method || "GET", route: pathname }, () =>
            userHandler(req, res)
          );
        } catch (err) {
          engine.captureError(err, { framework: "node:http", method: req.method, route: pathname });
          if (!res.headersSent) {
            res.statusCode = 500;
            res.end("Internal Server Error");
          }
        }
        return;
      }
    }

    await userHandler(req, res);
  };
}

export interface KoaLikeContext {
  method: string;
  path: string;
  url: string;
  status: number;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  set(field: string, val: string): void;
  _matchedRoute?: string;
}

export type KoaMiddleware = (ctx: KoaLikeContext, next: () => Promise<void>) => Promise<void>;

export function createKoaMiddleware(accessor: EngineAccessor, options: AdapterOptions = {}): KoaMiddleware {
  return async (ctx, next) => {
    const engine = accessor.getEngine() ?? (await accessor.waitForReady());
    if (!engine) {
      await next();
      return;
    }

    const dashHandler = accessor.getDashboardHandler();
    const shouldMountDash = options.mountDashboard ?? engine.config.dashboard.port === undefined;
    if (
      dashHandler &&
      shouldMountDash &&
      engine.config.dashboard.enabled &&
      isDashboardPath(ctx.path, engine.config.dashboard.basePath)
    ) {
      const out = await dashHandler({
        method: ctx.method,
        url: ctx.url,
        headers: ctx.headers,
      });
      ctx.status = out.status;
      for (const [k, v] of Object.entries(out.headers)) {
        ctx.set(k, v);
      }
      ctx.body = out.body;
      return;
    }

    if (shouldExcludePath(ctx.path, options.excludePaths)) {
      await next();
      return;
    }

    const startNs = process.hrtime.bigint();
    const traceId = resolveRequestTraceId(ctx.headers);
    if (engine.config.dashboard.devtools.traceHeaders) {
      ctx.set("X-Ivance-Trace-Id", traceId);
      ctx.set("X-Ivance-Runtime", "nodivance");
    }
    let errored = false;
    try {
      await runWithTraceContext(
        { traceId, method: ctx.method, route: ctx._matchedRoute || ctx.path },
        () => next()
      );
    } catch (err) {
      errored = true;
      engine.captureError(err, {
        framework: "koa",
        method: ctx.method,
        route: ctx._matchedRoute || ctx.path,
      });
      throw err;
    } finally {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      engine.recordRequest({
        method: ctx.method,
        path: ctx.url,
        route: ctx._matchedRoute,
        statusCode: errored && ctx.status < 400 ? 500 : ctx.status,
        durationMs,
        ip: ctx.ip || extractClientIp(ctx.headers),
        traceId,
      });
    }
  };
}
