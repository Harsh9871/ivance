import type { ServerResponse } from "node:http";
import { getTraceContext, runWithTraceContext, updateTraceContext, type TraceContext } from "../../core/context.js";
import { attachTraceHeadersToNodeRes, extractPathname, resolveRequestTraceId, type AdapterOptions, type EngineAccessor } from "./base.js";
import { createExpressMiddleware, type ExpressLikeRequest, type ExpressLikeResponse, type ExpressNextFunction } from "./express.js";

export interface NestExecutionContextLike {
  switchToHttp(): {
    getRequest(): {
      method?: string;
      url?: string;
      originalUrl?: string;
      baseUrl?: string;
      route?: { path?: string };
      headers?: Record<string, string | string[] | undefined>;
    };
    getResponse?: () => unknown;
  };
}

export interface NestObserverLike {
  next?: (val: unknown) => void;
  error?: (err: unknown) => void;
  complete?: () => void;
}

export interface NestSubscribableLike {
  subscribe(
    observerOrNext?: NestObserverLike | ((val: unknown) => void),
    error?: (err: unknown) => void,
    complete?: () => void
  ): unknown;
  pipe?(...ops: unknown[]): unknown;
}

export interface NestCallHandlerLike {
  handle(): NestSubscribableLike | Promise<unknown> | unknown;
}

function resolveNestRoute(req: ReturnType<ReturnType<NestExecutionContextLike["switchToHttp"]>["getRequest"]> | undefined): string | undefined {
  if (!req) return undefined;
  if (req.route?.path) {
    return `${req.baseUrl ?? ""}${req.route.path}`;
  }
  const raw = req.originalUrl || req.url;
  return raw ? extractPathname(raw) : undefined;
}

function wrapObserver(
  observerOrNext: NestObserverLike | ((val: unknown) => void) | undefined,
  errorFn: ((err: unknown) => void) | undefined,
  completeFn: (() => void) | undefined,
  onError: (err: unknown) => void
): [NestObserverLike | ((val: unknown) => void) | undefined, ((err: unknown) => void) | undefined, (() => void) | undefined] {
  if (typeof observerOrNext === "object" && observerOrNext !== null) {
    const origError = observerOrNext.error?.bind(observerOrNext);
    return [
      {
        ...observerOrNext,
        next: observerOrNext.next?.bind(observerOrNext),
        complete: observerOrNext.complete?.bind(observerOrNext),
        error: (err: unknown) => {
          onError(err);
          if (origError) {
            origError(err);
          } else {
            throw err;
          }
        },
      },
      undefined,
      undefined,
    ];
  }

  return [
    observerOrNext,
    (err: unknown) => {
      onError(err);
      if (errorFn) {
        errorFn(err);
      } else {
        throw err;
      }
    },
    completeFn,
  ];
}

function wrapObservable(
  source: NestSubscribableLike,
  traceCtx: TraceContext,
  bindContext: boolean,
  onError: (err: unknown) => void
): NestSubscribableLike {
  return new Proxy(source, {
    get(target, prop, receiver) {
      if (prop === "subscribe") {
        return (
          observerOrNext?: NestObserverLike | ((val: unknown) => void),
          errorFn?: (err: unknown) => void,
          completeFn?: () => void
        ) => {
          const args = wrapObserver(observerOrNext, errorFn, completeFn, onError);
          const exec = () => target.subscribe(args[0], args[1], args[2]);
          return bindContext ? runWithTraceContext(traceCtx, exec) : exec();
        };
      }
      if (prop === "pipe" && typeof target.pipe === "function") {
        return (...ops: unknown[]) => {
          const piped = target.pipe!(...ops);
          if (piped && typeof (piped as NestSubscribableLike).subscribe === "function") {
            return wrapObservable(piped as NestSubscribableLike, traceCtx, bindContext, onError);
          }
          return piped;
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/**
 * NestJS-compatible middleware factory (`consumer.apply(NodeWatch.nestjsMiddleware()).forRoutes("*")`).
 */
export function createNestMiddleware(accessor: EngineAccessor, options: AdapterOptions = {}) {
  const expressMw = createExpressMiddleware(accessor, options);
  return function use(req: ExpressLikeRequest, res: ExpressLikeResponse, next: ExpressNextFunction): void {
    expressMw(req, res, next);
  };
}

/**
 * NestJS-compatible interceptor helper that propagates AsyncLocalStorage route/trace context
 * across Promise and RxJS Observable handlers and captures controller/service exceptions.
 */
export function createNestInterceptor(accessor: EngineAccessor) {
  return {
    intercept(context: NestExecutionContextLike, next: NestCallHandlerLike) {
      const httpCtx = context.switchToHttp();
      const req = httpCtx.getRequest();
      const route = resolveNestRoute(req);
      const method = req?.method;

      const existing = getTraceContext();
      const bindContext = !existing;
      const traceCtx: TraceContext = existing
        ? existing
        : {
            traceId: resolveRequestTraceId(req?.headers ?? {}),
            method,
            route,
          };

      if (existing) {
        updateTraceContext({ route, method });
      } else if (typeof httpCtx.getResponse === "function") {
        const engine = accessor.getEngine();
        const res = httpCtx.getResponse() as ServerResponse | undefined;
        if (engine && res && typeof res.setHeader === "function") {
          attachTraceHeadersToNodeRes(engine, res, traceCtx.traceId);
        }
      }

      const captureErr = (err: unknown) => {
        const engine = accessor.getEngine();
        if (engine) {
          engine.captureError(err, {
            framework: "nestjs",
            method,
            route,
          });
        }
      };

      const invoke = () => next.handle();
      let res: unknown;
      try {
        res = bindContext ? runWithTraceContext(traceCtx, invoke) : invoke();
      } catch (err) {
        captureErr(err);
        throw err;
      }

      if (res && typeof (res as Promise<unknown>).then === "function") {
        return (res as Promise<unknown>).catch((err) => {
          captureErr(err);
          throw err;
        });
      }

      if (res && typeof (res as NestSubscribableLike).subscribe === "function") {
        return wrapObservable(res as NestSubscribableLike, traceCtx, bindContext, captureErr);
      }

      return res;
    },
  };
}
