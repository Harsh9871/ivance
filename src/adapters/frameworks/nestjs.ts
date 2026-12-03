import type { AdapterOptions, EngineAccessor } from "./base.js";
import { createExpressMiddleware, type ExpressLikeRequest, type ExpressLikeResponse, type ExpressNextFunction } from "./express.js";

export interface NestExecutionContextLike {
  switchToHttp(): {
    getRequest(): { method?: string; url?: string; originalUrl?: string; route?: { path?: string } };
  };
}

export interface NestCallHandlerLike {
  handle(): { pipe(...ops: unknown[]): unknown } | Promise<unknown>;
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
 * NestJS-compatible interceptor helper for capturing controller/service exceptions with route context.
 */
export function createNestInterceptor(accessor: EngineAccessor) {
  return {
    intercept(context: NestExecutionContextLike, next: NestCallHandlerLike) {
      const httpCtx = context.switchToHttp();
      const req = httpCtx.getRequest();
      const captureErr = (err: unknown) => {
        const engine = accessor.getEngine();
        if (engine) {
          engine.captureError(err, {
            framework: "nestjs",
            method: req?.method,
            route: req?.route?.path || req?.originalUrl || req?.url,
          });
        }
      };

      const res = next.handle();
      if (res && typeof (res as Promise<unknown>).then === "function") {
        return (res as Promise<unknown>).catch((err) => {
          captureErr(err);
          throw err;
        });
      }
      return res;
    },
  };
}
