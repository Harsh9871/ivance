import type { IncomingMessage, ServerResponse } from "node:http";
import { recordDatabaseQueryHit, sanitizeQueryFingerprint } from "./adapters/databases/base.js";
import { DatabaseMonitorManager } from "./adapters/databases/manager.js";
import type { AdapterOptions, DashboardRequestHandler, EngineAccessor } from "./adapters/frameworks/base.js";
import { createDashboardRouter } from "./api/router.js";
import { type StandaloneDashboardServer, startStandaloneDashboardServer } from "./api/server.js";
import { SseStreamManager } from "./api/sse.js";
import {
  createExpressErrorMiddleware,
  createExpressMiddleware,
  type ExpressErrorMiddleware,
  type ExpressMiddleware,
} from "./adapters/frameworks/express.js";
import { createFastifyPlugin, type FastifyPlugin } from "./adapters/frameworks/fastify.js";
import { createHonoMiddleware, type HonoMiddleware } from "./adapters/frameworks/hono.js";
import { createNestInterceptor, createNestMiddleware } from "./adapters/frameworks/nestjs.js";
import {
  createKoaMiddleware,
  createNodeHttpHandler,
  type KoaMiddleware,
  type NodeHttpRequestHandler,
  trackNodeHttpRequest,
} from "./adapters/frameworks/node-http.js";
import { AlertEngine } from "./alerts/engine.js";
import { HealthCollector, type LiveHealthReport } from "./collectors/health-collector.js";
import { recordJobEvent, type RecordJobInput, trackJobExecution, type TrackJobOptions } from "./collectors/job-collector.js";
import { SystemCollector } from "./collectors/system-collector.js";
import { NodeWatchEngine } from "./core/engine.js";
import type { NodeWatchPlugin } from "./plugins/manager.js";
import type { InitOptions, LogLevel } from "./types/config.js";

export class NodeWatchClient {
  private engine: NodeWatchEngine | null = null;
  private initPromise: Promise<NodeWatchEngine> | null = null;
  private healthCollector: HealthCollector | null = null;
  private systemCollector: SystemCollector | null = null;
  private alertEngine: AlertEngine | null = null;
  private dashboardHandler: DashboardRequestHandler | null = null;
  private dashboardServer: StandaloneDashboardServer | null = null;
  private sseManager: SseStreamManager | null = null;
  private dbManager: { start(): Promise<void>; stop(): Promise<void>; instrumentClient<T>(name: string, client: T): T } | null = null;
  private readonly pendingPlugins: NodeWatchPlugin[] = [];
  private initGeneration = 0;

  private readonly accessor: EngineAccessor = {
    getEngine: () => this.engine,
    waitForReady: async () => {
      if (this.engine) return this.engine;
      if (this.initPromise) {
        try {
          return await this.initPromise;
        } catch {
          return null;
        }
      }
      return null;
    },
    getDashboardHandler: () => this.dashboardHandler,
    getSseManager: () => this.sseManager,
  };

  public readonly fastify: FastifyPlugin;

  constructor() {
    this.fastify = createFastifyPlugin(this.accessor);
  }

  public init(options: InitOptions = {}): Promise<NodeWatchClient> {
    if (this.engine) {
      return Promise.resolve(this);
    }
    if (this.initPromise) {
      return this.initPromise.then(() => this);
    }

    const gen = ++this.initGeneration;
    this.initPromise = NodeWatchEngine.create(options)
      .then(async (engine) => {
        if (gen !== this.initGeneration) {
          await engine.shutdown();
          throw new Error("NodeWatch initialization superseded by shutdown");
        }
        this.engine = engine;
        this.healthCollector = new HealthCollector(engine);
        this.healthCollector.start();
        await this.onEngineReady(engine);
        return engine;
      })
      .catch((err) => {
        if (gen === this.initGeneration) {
          this.initPromise = null;
        }
        throw err;
      });

    return this.initPromise.then(() => this);
  }

  protected async onEngineReady(engine: NodeWatchEngine): Promise<void> {
    for (const plugin of this.pendingPlugins) {
      await engine.usePlugin(plugin);
    }

    if (engine.config.monitoring.server) {
      this.systemCollector = SystemCollector.attachToEngine(engine);
      this.systemCollector.start();
    }

    if (engine.config.monitoring.database && Object.keys(engine.config.database).length > 0) {
      const dbMgr = new DatabaseMonitorManager(engine);
      this.setDbManager(dbMgr);
      await dbMgr.start();
    }

    if (engine.config.alerts.enabled) {
      this.alertEngine = new AlertEngine(engine);
      this.alertEngine.start();
    }

    if (engine.config.dashboard.enabled && engine.config.dashboard.mode !== "disabled" && this.healthCollector) {
      const router = createDashboardRouter(engine, this.healthCollector);
      this.setDashboardHandler(router);
      this.sseManager = new SseStreamManager(engine);

      if (engine.config.dashboard.port !== undefined) {
        const srv = await startStandaloneDashboardServer(router, {
          host: engine.config.dashboard.host,
          port: engine.config.dashboard.port,
          basePath: engine.config.dashboard.basePath,
          sseManager: this.sseManager,
        });
        this.setDashboardServer(srv);
      }
    }
  }

  public setDashboardHandler(handler: DashboardRequestHandler | null): void {
    this.dashboardHandler = handler;
  }

  public setDashboardServer(server: StandaloneDashboardServer | null): void {
    this.dashboardServer = server;
  }

  public getDashboardUrl(): string | null {
    return this.dashboardServer?.url ?? null;
  }

  public setDbManager(
    manager: { start(): Promise<void>; stop(): Promise<void>; instrumentClient<T>(name: string, client: T): T } | null
  ): void {
    this.dbManager = manager;
  }

  public express(options?: AdapterOptions): ExpressMiddleware {
    return createExpressMiddleware(this.accessor, options);
  }

  public expressErrorHandler(): ExpressErrorMiddleware {
    return createExpressErrorMiddleware(this.accessor);
  }

  public hono(options?: AdapterOptions): HonoMiddleware {
    return createHonoMiddleware(this.accessor, options);
  }

  public koa(options?: AdapterOptions): KoaMiddleware {
    return createKoaMiddleware(this.accessor, options);
  }

  public nestjsMiddleware(options?: AdapterOptions) {
    return createNestMiddleware(this.accessor, options);
  }

  public nestjsInterceptor() {
    return createNestInterceptor(this.accessor);
  }

  public http(handler: NodeHttpRequestHandler, options?: AdapterOptions): NodeHttpRequestHandler {
    return createNodeHttpHandler(this.accessor, handler, options);
  }

  public trackRequest(
    req: IncomingMessage,
    res: ServerResponse,
    options?: { route?: string; traceId?: string }
  ): string {
    return trackNodeHttpRequest(this.accessor, req, res, options);
  }

  public log(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    this.engine?.log(level, message, meta);
  }

  public info(message: string, meta?: Record<string, unknown>): void {
    this.log("info", message, meta);
  }

  public warn(message: string, meta?: Record<string, unknown>): void {
    this.log("warn", message, meta);
  }

  public error(message: string, meta?: Record<string, unknown>): void {
    this.log("error", message, meta);
  }

  public captureError(err: unknown, context?: Record<string, unknown>): void {
    this.engine?.captureError(err, context);
  }

  public trackQuery(
    connectionName: string,
    queryOrFingerprint: string,
    durationMs: number,
    options?: { ok?: boolean; error?: string }
  ): void {
    const engine = this.engine;
    if (!engine) return;
    const threshold = engine.config.database[connectionName]?.slowQueryThresholdMs ?? 200;
    recordDatabaseQueryHit(engine, connectionName, {
      fingerprint: sanitizeQueryFingerprint(queryOrFingerprint),
      durationMs,
      isSlow: durationMs >= threshold,
      ok: options?.ok ?? true,
      error: options?.error,
    });
  }

  public instrumentDatabase<TClient>(connectionName: string, client: TClient): TClient {
    if (!this.dbManager) return client;
    return this.dbManager.instrumentClient(connectionName, client);
  }

  public recordJob(input: RecordJobInput): void {
    if (!this.engine) return;
    recordJobEvent(this.engine, input);
  }

  public async trackJob<T>(jobName: string, fn: () => Promise<T> | T, options?: TrackJobOptions): Promise<T> {
    if (!this.engine) {
      return fn();
    }
    return trackJobExecution(this.engine, jobName, fn, options);
  }

  public async use(plugin: NodeWatchPlugin): Promise<NodeWatchClient> {
    if (!this.pendingPlugins.some((p) => p.name === plugin.name)) {
      this.pendingPlugins.push(plugin);
    }
    if (this.engine) {
      await this.engine.usePlugin(plugin);
    }
    return this;
  }

  public increment(name: string, value = 1, tags?: Record<string, string | number | boolean>): void {
    this.engine?.recordCustomMetric(name, value, "counter", tags);
  }

  public gauge(name: string, value: number, tags?: Record<string, string | number | boolean>): void {
    this.engine?.recordCustomMetric(name, value, "gauge", tags);
  }

  public histogram(name: string, value: number, tags?: Record<string, string | number | boolean>): void {
    this.engine?.recordCustomMetric(name, value, "histogram", tags);
  }

  public recordSecurityEvent(input: {
    eventType: "failed_login" | "suspicious_request" | "rate_limit" | "admin_audit";
    severity: "low" | "medium" | "high" | "critical";
    actor?: string;
    ip?: string;
    path?: string;
    details?: Record<string, unknown>;
  }): void {
    this.engine?.recordSecurityEvent(input);
  }

  public recordFailedLogin(input: { actor?: string; ip?: string; reason?: string; path?: string }): void {
    this.recordSecurityEvent({
      eventType: "failed_login",
      severity: "medium",
      actor: input.actor,
      ip: input.ip,
      path: input.path,
      details: input.reason ? { reason: input.reason } : undefined,
    });
  }

  public recordRateLimit(input: { ip?: string; path?: string; limit?: number }): void {
    this.recordSecurityEvent({
      eventType: "rate_limit",
      severity: "medium",
      ip: input.ip,
      path: input.path,
      details: input.limit !== undefined ? { limit: input.limit } : undefined,
    });
  }

  public recordAuditEvent(input: {
    actor: string;
    action: string;
    target?: string;
    ip?: string;
    details?: Record<string, unknown>;
  }): void {
    this.recordSecurityEvent({
      eventType: "admin_audit",
      severity: "low",
      actor: input.actor,
      ip: input.ip,
      details: { action: input.action, target: input.target, ...input.details },
    });
  }

  public trackVisitor(input: {
    visitorId: string;
    sessionId: string;
    path?: string;
    referrer?: string;
    meta?: Record<string, unknown>;
  }): void {
    this.engine?.recordAnalytics({
      visitorId: input.visitorId,
      sessionId: input.sessionId,
      eventType: "pageview",
      eventName: input.path || "pageview",
      path: input.path,
      referrer: input.referrer,
      meta: input.meta,
    });
  }

  public trackEvent(
    eventName: string,
    input: {
      visitorId: string;
      sessionId: string;
      path?: string;
      value?: number;
      meta?: Record<string, unknown>;
    }
  ): void {
    this.engine?.recordAnalytics({
      visitorId: input.visitorId,
      sessionId: input.sessionId,
      eventType: "custom",
      eventName,
      path: input.path,
      value: input.value,
      meta: input.meta,
    });
  }

  public trackConversion(
    eventName: string,
    input: {
      visitorId: string;
      sessionId: string;
      value?: number;
      path?: string;
      meta?: Record<string, unknown>;
    }
  ): void {
    this.engine?.recordAnalytics({
      visitorId: input.visitorId,
      sessionId: input.sessionId,
      eventType: "conversion",
      eventName,
      path: input.path,
      value: input.value,
      meta: input.meta,
    });
  }

  public getHealth(): LiveHealthReport | null {
    return this.healthCollector?.getLiveStatus() ?? null;
  }

  public getEngine(): NodeWatchEngine | null {
    return this.engine;
  }

  public async flush(): Promise<number> {
    if (!this.engine) {
      if (this.initPromise) {
        await this.initPromise;
      } else {
        return 0;
      }
    }
    return this.engine ? this.engine.flush() : 0;
  }

  public async shutdown(): Promise<void> {
    this.initGeneration++;
    if (this.initPromise) {
      try {
        await this.initPromise;
      } catch {
        // ignore failed init during shutdown
      }
    }
    this.healthCollector?.stop();
    this.healthCollector = null;
    this.systemCollector?.stop();
    this.systemCollector = null;
    this.alertEngine?.stop();
    this.alertEngine = null;
    if (this.dbManager) {
      await this.dbManager.stop();
      this.dbManager = null;
    }
    if (this.sseManager) {
      this.sseManager.closeAll();
      this.sseManager = null;
    }
    if (this.dashboardServer) {
      await this.dashboardServer.close();
      this.dashboardServer = null;
    }
    this.dashboardHandler = null;
    if (this.engine) {
      await this.engine.shutdown();
      this.engine = null;
    }
    this.initPromise = null;
  }
}

export const defaultClient = new NodeWatchClient();
