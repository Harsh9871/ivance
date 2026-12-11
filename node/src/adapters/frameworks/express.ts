import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { inspectAndRecordSuspiciousRequest } from "../../collectors/security-collector.js";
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

export interface ExpressLikeRequest extends IncomingMessage {
  originalUrl?: string;
  path?: string;
  baseUrl?: string;
  ip?: string;
  route?: { path?: string };
  body?: unknown;
}

export interface ExpressLikeResponse extends ServerResponse {
  getHeader(name: string): number | string | string[] | undefined;
}

export type ExpressNextFunction = (err?: unknown) => void;
export type ExpressMiddleware = (req: ExpressLikeRequest, res: ExpressLikeResponse, next: ExpressNextFunction) => void;
export type ExpressErrorMiddleware = (
  err: unknown,
  req: ExpressLikeRequest,
  res: ExpressLikeResponse,
  next: ExpressNextFunction
) => void;

export function createExpressMiddleware(accessor: EngineAccessor, options: AdapterOptions = {}): ExpressMiddleware {
  return (req, res, next) => {
    const rawUrl = req.originalUrl || req.url || "/";
    const pathname = req.path || extractPathname(rawUrl);

    const handleAsync = async () => {
      const engine = accessor.getEngine() ?? (await accessor.waitForReady());
      if (!engine) {
        next();
        return;
      }

      // Serve built-in dashboard / API when mounted without a dedicated standalone port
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
          typeof req.body === "string"
            ? req.body
            : req.body && typeof req.body === "object"
              ? JSON.stringify(req.body)
              : await readNodeRequestBody(req);
        const out = await dashHandler({
          method: req.method || "GET",
          url: rawUrl,
          headers: req.headers,
          body,
        });
        writeNormalizedResponseToNodeRes(res, out);
        return;
      }

      if (shouldExcludePath(pathname, options.excludePaths)) {
        next();
        return;
      }

      const startNs = process.hrtime.bigint();
      const traceId = resolveRequestTraceId(req.headers);
      attachTraceHeadersToNodeRes(engine, res, traceId);
      const clientIp = req.ip || extractClientIp(req.headers, req.socket?.remoteAddress);
      inspectAndRecordSuspiciousRequest(engine, rawUrl, req.headers, clientIp);
      let recorded = false;

      const recordOnce = () => {
        if (recorded) return;
        recorded = true;
        try {
          const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
          const routePath = req.route?.path ? `${req.baseUrl ?? ""}${req.route.path}` : undefined;
          const contentLenRaw = res.getHeader("content-length");
          const bytesOut = contentLenRaw !== undefined ? Number(contentLenRaw) : undefined;
          engine.recordRequest({
            method: req.method || "GET",
            path: rawUrl,
            route: routePath,
            statusCode: res.statusCode || 200,
            durationMs,
            bytesOut: Number.isFinite(bytesOut) ? bytesOut : undefined,
            ip: req.ip || extractClientIp(req.headers, req.socket?.remoteAddress),
            traceId,
          });
        } catch {
          // Never fail host app
        }
      };

      res.once("finish", recordOnce);
      res.once("close", recordOnce);

      runWithTraceContext(
        { traceId, method: req.method || "GET", route: pathname },
        () => {
          next();
        }
      );
    };

    void handleAsync().catch((err) => {
      next(err);
    });
  };
}

export function createExpressErrorMiddleware(accessor: EngineAccessor): ExpressErrorMiddleware {
  return (err, req, _res, next) => {
    try {
      const engine = accessor.getEngine();
      if (engine) {
        const routePath = req.route?.path ? `${req.baseUrl ?? ""}${req.route.path}` : extractPathname(req.originalUrl || req.url || "/");
        engine.captureError(err, {
          framework: "express",
          method: req.method,
          route: routePath,
        });
      }
    } catch {
      // ignore
    }
    next(err);
  };
}
