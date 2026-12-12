import { AsyncLocalStorage } from "node:async_hooks";

export interface TraceContext {
  traceId: string;
  route?: string;
  method?: string;
}

const traceStorage = new AsyncLocalStorage<TraceContext>();

export function runWithTraceContext<T>(ctx: TraceContext, fn: () => T): T {
  return traceStorage.run(ctx, fn);
}

export function getTraceContext(): TraceContext | undefined {
  return traceStorage.getStore();
}

export function updateTraceContext(patch: Partial<Pick<TraceContext, "route" | "method">>): void {
  const store = traceStorage.getStore();
  if (!store) return;
  if (patch.route !== undefined) store.route = patch.route;
  if (patch.method !== undefined) store.method = patch.method;
}
