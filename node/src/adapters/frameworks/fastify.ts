import crypto from "node:crypto";
import type { ServerResponse } from "node:http";
import { runWithTraceContext } from "../../core/context.js";
import {
  type AdapterOptions,
  type EngineAccessor,
  extractClientIp,
  extractPathname,
  isDashboardPath,
  isSseStreamPath,
  resolveRequestTraceId,
  shouldExcludePath,
} from "./base.js";

export interface FastifyLikeRequest {
  id?: string;
  method: string;
  url: string;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
  routeOptions?: { url?: string };
  socket?: { remoteAddress?: string };
  body?: unknown;
  [key: symbol]: unknown;
}

export interface FastifyLikeReply {
  statusCode: number;
  raw?: ServerResponse;
  hijack?(): void;
  code(statusCode: number): FastifyLikeReply;
  header(key: string, value: string): FastifyLikeReply;
  send(payload?: unknown): unknown;
}

export interface FastifyLikeInstance {
  addHook(name: string, fn: (...args: any[]) => unknown): void;
  all(path: string, handler: (req: FastifyLikeRequest, reply: FastifyLikeReply) => Promise<unknown>): void;
}

const NW_START_SYM = Symbol("nodewatch.startNs");
const NW_TRACE_SYM = Symbol("nodewatch.traceId");

export type FastifyPlugin = ((
  fastify: FastifyLikeInstance,
  opts?: AdapterOptions
) => Promise<void>) & {
  [key: symbol]: unknown;
};

export function createFastifyPlugin(accessor: EngineAccessor): FastifyPlugin {
  const pluginFn = async (fastify: FastifyLikeInstance, opts: AdapterOptions = {}) => {
    const engine = accessor.getEngine() ?? (await accessor.waitForReady());
    const dashHandler = accessor.getDashboardHandler();
    const shouldMountDash = opts.mountDashboard ?? (engine ? engine.config.dashboard.port === undefined : true);

    if (engine && dashHandler && shouldMountDash && engine.config.dashboard.enabled) {
      const basePath = engine.config.dashboard.basePath;
      const forwardDash = async (req: FastifyLikeRequest, reply: FastifyLikeReply) => {
        const sse = accessor.getSseManager();
        if (sse && req.method === "GET" && isSseStreamPath(extractPathname(req.url), basePath) && reply.raw) {
          reply.hijack?.();
          sse.handleNodeSse(req.url, req.headers, reply.raw);
          return;
        }
        const body =
          typeof req.body === "string"
            ? req.body
            : req.body && typeof req.body === "object"
              ? JSON.stringify(req.body)
              : undefined;
        const out = await dashHandler({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body,
        });
        reply.code(out.status);
        for (const [k, v] of Object.entries(out.headers)) {
          reply.header(k, v);
        }
        return reply.send(out.body);
      };

      fastify.all(basePath, forwardDash);
      fastify.all(`${basePath}/*`, forwardDash);
    }

    fastify.addHook("onRequest", (req: FastifyLikeRequest, reply: FastifyLikeReply, done: () => void) => {
      const pathname = extractPathname(req.url);
      if (
        (engine && engine.config.dashboard.enabled && isDashboardPath(pathname, engine.config.dashboard.basePath)) ||
        shouldExcludePath(pathname, opts.excludePaths)
      ) {
        done();
        return;
      }

      const traceId = resolveRequestTraceId(req.headers);
      req[NW_START_SYM] = process.hrtime.bigint();
      req[NW_TRACE_SYM] = traceId;
      if (engine?.config.dashboard.devtools.traceHeaders) {
        reply.header("X-Ivance-Trace-Id", traceId);
        reply.header("X-Ivance-Runtime", "nodivance");
        reply.header("Access-Control-Expose-Headers", "X-Ivance-Trace-Id, X-Ivance-Runtime");
      }

      runWithTraceContext(
        { traceId, method: req.method, route: req.routeOptions?.url || pathname },
        done
      );
    });

    fastify.addHook("onResponse", async (req: FastifyLikeRequest, reply: FastifyLikeReply) => {
      const startNs = req[NW_START_SYM] as bigint | undefined;
      if (!startNs) return;
      const activeEngine = accessor.getEngine();
      if (!activeEngine) return;

      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      activeEngine.recordRequest({
        method: req.method,
        path: req.url,
        route: req.routeOptions?.url,
        statusCode: reply.statusCode,
        durationMs,
        ip: req.ip || extractClientIp(req.headers, req.socket?.remoteAddress),
        traceId: req[NW_TRACE_SYM] as string | undefined,
      });
    });

    fastify.addHook("onError", async (req: FastifyLikeRequest, _reply: FastifyLikeReply, err: unknown) => {
      const activeEngine = accessor.getEngine();
      if (!activeEngine) return;
      activeEngine.captureError(err, {
        framework: "fastify",
        method: req.method,
        route: req.routeOptions?.url || extractPathname(req.url),
      });
    });
  };

  // Bypass Fastify encapsulation globally without adding fastify-plugin as a mandatory dependency
  const plugin = pluginFn as FastifyPlugin;
  plugin[Symbol.for("skip-override")] = true;
  plugin[Symbol.for("fastify.display-name")] = "nodewatch";

  return plugin;
}
