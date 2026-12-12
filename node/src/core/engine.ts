import crypto from "node:crypto";
import { loadAndResolveConfig } from "../config/loader.js";
import { type NodeWatchPlugin, PluginManager } from "../plugins/manager.js";
import { createStorageAdapter } from "../storage/manager.js";
import { PersistentLogWriter } from "../storage/persistent-logs.js";
import { RetentionManager } from "../storage/retention.js";
import type { StorageAdapter } from "../types/adapters.js";
import type { InitOptions, LogLevel, ResolvedNodeWatchConfig } from "../types/config.js";
import type {
  AnalyticsTelemetryEvent,
  AppLogEvent,
  CustomMetricEvent,
  CustomMetricType,
  DbMetricSnapshot,
  DbSlowQueryEvent,
  ErrorTelemetryEvent,
  HealthSnapshot,
  JobTelemetryEvent,
  RequestTelemetryEvent,
  SecurityEventType,
  SecuritySeverity,
  SecurityTelemetryEvent,
  SystemMetricSnapshot,
  TelemetryBatch,
  TelemetryEvent,
} from "../types/events.js";
import { getTraceContext } from "./context.js";
import { normalizeAndFingerprintError } from "./fingerprint.js";
import { BoundedRingBuffer } from "./queue.js";
import { TelemetryRedactor } from "./redactor.js";
import { shouldSample } from "./sampler.js";

function partitionEvents(events: TelemetryEvent[]): TelemetryBatch {
  const batch: TelemetryBatch = {
    requests: [],
    logs: [],
    errors: [],
    dbMetrics: [],
    dbSlowQueries: [],
    healthSnapshots: [],
    systemMetrics: [],
    jobs: [],
    analytics: [],
    customMetrics: [],
    securityEvents: [],
  };

  for (const ev of events) {
    switch (ev.kind) {
      case "request":
        batch.requests.push(ev);
        break;
      case "log":
        batch.logs.push(ev);
        break;
      case "error":
        batch.errors.push(ev);
        break;
      case "db_metric":
        batch.dbMetrics.push(ev);
        break;
      case "db_slow_query":
        batch.dbSlowQueries.push(ev);
        break;
      case "health":
        batch.healthSnapshots.push(ev);
        break;
      case "system":
        batch.systemMetrics.push(ev);
        break;
      case "job":
        batch.jobs.push(ev);
        break;
      case "analytics":
        batch.analytics.push(ev);
        break;
      case "custom_metric":
        batch.customMetrics.push(ev);
        break;
      case "security":
        batch.securityEvents.push(ev);
        break;
    }
  }

  return batch;
}

export class NodeWatchEngine {
  public readonly config: ResolvedNodeWatchConfig;
  public readonly storage: StorageAdapter;
  public readonly redactor: TelemetryRedactor;
  public readonly plugins = new PluginManager();
  private readonly queue: BoundedRingBuffer<TelemetryEvent>;
  private readonly logWriter: PersistentLogWriter;
  private readonly retention: RetentionManager;
  private readonly flushListeners = new Set<(writtenCount: number) => void>();
  private flushTimer: NodeJS.Timeout | null = null;
  private flushing = false;
  private initialized = false;
  private closed = false;
  private internalErrors = 0;
  private lastInternalError?: string;
  private lastInternalErrorLogAt = 0;

  private uncaughtHandler?: (err: Error) => void;
  private rejectionHandler?: (reason: unknown) => void;

  private constructor(config: ResolvedNodeWatchConfig, storage: StorageAdapter) {
    this.config = config;
    this.storage = storage;
    this.redactor = new TelemetryRedactor(config.security);
    this.queue = new BoundedRingBuffer<TelemetryEvent>(config.performance.maxQueueSize);
    this.logWriter = new PersistentLogWriter(config.storage.logsDir, config.storage.persistLogs);
    this.retention = new RetentionManager(
      storage,
      config.storage.retentionMs,
      60 * 60 * 1000,
      (err) => this.handleInternalError(err),
      this.logWriter
    );
  }

  public static async create(options: InitOptions = {}): Promise<NodeWatchEngine> {
    const config = await loadAndResolveConfig(options);
    const storage = createStorageAdapter(config);
    const engine = new NodeWatchEngine(config, storage);
    await engine.start();
    return engine;
  }

  private async start(): Promise<void> {
    if (this.initialized) return;
    await this.storage.init();
    const now = Date.now();
    await this.storage.upsertProject({
      id: this.config.app.projectId,
      name: this.config.app.name,
      environment: this.config.app.environment,
      serverId: this.config.app.serverId,
      createdAt: now,
      lastSeenAt: now,
    });

    this.flushTimer = setInterval(() => {
      void this.flush();
    }, this.config.performance.flushIntervalMs);
    this.flushTimer.unref();

    this.retention.start();

    if (this.config.captureProcessErrors && this.config.monitoring.errors) {
      this.attachProcessErrorHooks();
    }

    await this.plugins.initAll({
      config: this.config,
      emit: (ev) => this.enqueue(ev),
    });

    this.initialized = true;
  }

  public async usePlugin(plugin: NodeWatchPlugin): Promise<void> {
    await this.plugins.register(plugin);
  }

  private attachProcessErrorHooks(): void {
    this.uncaughtHandler = (err: Error) => {
      this.captureError(err, { source: "uncaughtException" });
    };
    this.rejectionHandler = (reason: unknown) => {
      this.captureError(reason, { source: "unhandledRejection" });
    };
    process.on("uncaughtException", this.uncaughtHandler);
    process.on("unhandledRejection", this.rejectionHandler);
  }

  private detachProcessErrorHooks(): void {
    if (this.uncaughtHandler) {
      process.off("uncaughtException", this.uncaughtHandler);
      this.uncaughtHandler = undefined;
    }
    if (this.rejectionHandler) {
      process.off("unhandledRejection", this.rejectionHandler);
      this.rejectionHandler = undefined;
    }
  }

  private handleInternalError(err: unknown): void {
    this.internalErrors++;
    const msg = this.redactor.redactString(err instanceof Error ? err.message : String(err));
    this.lastInternalError = msg;
    const now = Date.now();
    // Rate-limit internal error prints to avoid flooding application stderr
    if (now - this.lastInternalErrorLogAt > 30_000) {
      this.lastInternalErrorLogAt = now;
      process.stderr.write(`[NodeWatch] Internal monitoring warning: ${msg}\n`);
    }
  }

  public enqueue(event: TelemetryEvent): void {
    if (this.closed) return;
    try {
      const processed = this.plugins.runOnEvent(event);
      if (!processed) return;
      this.queue.push(processed);
      if (this.queue.size >= this.config.performance.batchSize && !this.flushing) {
        queueMicrotask(() => {
          void this.flush();
        });
      }
    } catch (err) {
      this.handleInternalError(err);
    }
  }

  public recordRequest(input: {
    method: string;
    path: string;
    route?: string;
    statusCode: number;
    durationMs: number;
    bytesOut?: number;
    ip?: string;
    traceId?: string;
  }): void {
    if (!this.config.monitoring.apiMetrics || this.closed) return;
    // Always record errors/slow requests; apply sampling to normal requests
    const isError = input.statusCode >= 500;
    const isSlow = input.durationMs >= this.config.performance.slowRequestMs;
    if (!isError && !isSlow && !shouldSample(this.config.performance.sampleRate)) {
      return;
    }

    const event: RequestTelemetryEvent = {
      kind: "request",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
      timestamp: Date.now(),
      method: input.method.toUpperCase(),
      path: this.redactor.redactUrlPath(input.path),
      route: input.route,
      statusCode: input.statusCode,
      durationMs: Number(input.durationMs.toFixed(3)),
      isSlow,
      bytesOut: input.bytesOut,
      traceId: input.traceId ?? getTraceContext()?.traceId,
      ipHash: this.redactor.hashIp(input.ip),
    };
    this.enqueue(event);
  }

  public log(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    if (!this.config.monitoring.logs || this.closed) return;
    const redactedMeta = meta ? (this.redactor.redactObject(meta) as Record<string, unknown>) : undefined;
    const event: AppLogEvent = {
      kind: "log",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
      timestamp: Date.now(),
      level,
      message: this.redactor.redactString(message),
      meta: redactedMeta,
      traceId: getTraceContext()?.traceId,
    };
    this.enqueue(event);
  }

  public captureError(err: unknown, context?: Record<string, unknown>): void {
    if (!this.config.monitoring.errors || this.closed) return;
    const parsed = normalizeAndFingerprintError(err);
    const trace = getTraceContext();
    const mergedContext = context || trace ? { ...(trace ? { route: trace.route, method: trace.method } : {}), ...context } : undefined;
    const redactedContext = mergedContext
      ? (this.redactor.redactObject(mergedContext) as Record<string, unknown>)
      : undefined;

    const event: ErrorTelemetryEvent = {
      kind: "error",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
      timestamp: Date.now(),
      fingerprint: parsed.fingerprint,
      name: parsed.name,
      message: this.redactor.redactString(parsed.message),
      stackTrace: parsed.stackTrace ? this.redactor.redactString(parsed.stackTrace) : undefined,
      context: redactedContext,
      traceId: trace?.traceId,
    };
    this.enqueue(event);
  }

  public recordDbMetric(metric: Omit<DbMetricSnapshot, "kind" | "id" | "projectId">): void {
    if (!this.config.monitoring.database || this.closed) return;
    this.enqueue({
      ...metric,
      kind: "db_metric",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
      error: metric.error ? this.redactor.redactString(metric.error) : undefined,
    });
  }

  public recordDbSlowQuery(
    connectionName: string,
    fingerprint: string,
    durationMs: number,
    ctx?: { route?: string; method?: string; traceId?: string }
  ): void {
    if (!this.config.monitoring.database || this.closed) return;
    const trace = getTraceContext();
    const event: DbSlowQueryEvent = {
      kind: "db_slow_query",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
      connectionName,
      timestamp: Date.now(),
      fingerprint: this.redactor.redactString(fingerprint),
      durationMs: Number(durationMs.toFixed(3)),
      route: ctx?.route ?? trace?.route,
      method: ctx?.method ?? trace?.method,
      traceId: ctx?.traceId ?? trace?.traceId,
    };
    this.enqueue(event);
  }

  public recordHealthSnapshot(snapshot: Omit<HealthSnapshot, "kind" | "id" | "projectId">): void {
    if (this.closed) return;
    this.enqueue({
      ...snapshot,
      kind: "health",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
    });
  }

  public recordSystemMetric(snapshot: Omit<SystemMetricSnapshot, "kind" | "id" | "projectId"> & { projectId?: string }): void {
    if (this.closed) return;
    this.enqueue({
      ...snapshot,
      kind: "system",
      id: crypto.randomUUID(),
      projectId: snapshot.projectId ?? this.config.app.projectId,
    });
  }

  public recordJob(job: Omit<JobTelemetryEvent, "kind" | "id" | "projectId" | "timestamp"> & { timestamp?: number }): void {
    if (!this.config.monitoring.jobs || this.closed) return;
    const redactedMeta = job.meta ? (this.redactor.redactObject(job.meta) as Record<string, unknown>) : undefined;
    this.enqueue({
      ...job,
      kind: "job",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
      timestamp: job.timestamp ?? Date.now(),
      errorMessage: job.errorMessage ? this.redactor.redactString(job.errorMessage) : undefined,
      meta: redactedMeta,
    });
  }

  public recordAnalytics(
    input: Omit<AnalyticsTelemetryEvent, "kind" | "id" | "projectId" | "timestamp"> & {
      projectId?: string;
      timestamp?: number;
    }
  ): void {
    if (!this.config.monitoring.analytics || this.closed) return;
    const redactedMeta = input.meta ? (this.redactor.redactObject(input.meta) as Record<string, unknown>) : undefined;
    this.enqueue({
      ...input,
      kind: "analytics",
      id: crypto.randomUUID(),
      projectId: input.projectId ?? this.config.app.projectId,
      path: input.path ? this.redactor.redactUrlPath(input.path) : undefined,
      timestamp: input.timestamp ?? Date.now(),
      meta: redactedMeta,
    });
  }

  public recordCustomMetric(
    name: string,
    value: number,
    metricType: CustomMetricType = "gauge",
    tags?: Record<string, string | number | boolean>
  ): void {
    if (this.closed) return;
    const ev: CustomMetricEvent = {
      kind: "custom_metric",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
      name,
      metricType,
      value,
      tags,
      timestamp: Date.now(),
    };
    this.enqueue(ev);
  }

  public recordSecurityEvent(input: {
    eventType: SecurityEventType;
    severity: SecuritySeverity;
    actor?: string;
    ip?: string;
    path?: string;
    details?: Record<string, unknown>;
  }): void {
    if (!this.config.monitoring.security || this.closed) return;
    const ev: SecurityTelemetryEvent = {
      kind: "security",
      id: crypto.randomUUID(),
      projectId: this.config.app.projectId,
      eventType: input.eventType,
      severity: input.severity,
      actor: input.actor ? this.redactor.redactString(input.actor) : undefined,
      ipHash: this.redactor.hashIp(input.ip),
      path: input.path ? this.redactor.redactUrlPath(input.path) : undefined,
      details: input.details ? (this.redactor.redactObject(input.details) as Record<string, unknown>) : undefined,
      timestamp: Date.now(),
    };
    this.enqueue(ev);
  }

  public async flush(): Promise<number> {
    if (this.flushing || this.queue.size === 0) return 0;
    this.flushing = true;
    let totalWritten = 0;

    try {
      while (this.queue.size > 0) {
        const items = this.queue.drain(this.config.performance.batchSize);
        if (items.length === 0) break;
        const batch = partitionEvents(items);
        await this.plugins.runOnBeforeFlush(batch);
        await this.storage.writeBatch(batch);
        this.logWriter.appendLogs(batch.logs);
        totalWritten += items.length;
      }
    } catch (err) {
      this.handleInternalError(err);
    } finally {
      this.flushing = false;
    }

    if (totalWritten > 0) {
      for (const listener of this.flushListeners) {
        try {
          listener(totalWritten);
        } catch {
          // ignore stream listener errors
        }
      }
    }

    return totalWritten;
  }

  public onFlush(listener: (writtenCount: number) => void): () => void {
    this.flushListeners.add(listener);
    return () => {
      this.flushListeners.delete(listener);
    };
  }

  public async runRetentionCleanup(nowMs = Date.now()): Promise<{ deletedRows: number; deletedLogFiles?: number }> {
    return this.retention.runOnce(nowMs);
  }

  public getInternalStats() {
    return {
      initialized: this.initialized,
      closed: this.closed,
      queueSize: this.queue.size,
      queueCapacity: this.queue.capacity,
      droppedEvents: this.queue.droppedCount,
      totalEnqueued: this.queue.totalEnqueued,
      internalErrors: this.internalErrors,
      lastInternalError: this.lastInternalError,
    };
  }

  public async shutdown(): Promise<void> {
    if (this.closed) return;
    this.detachProcessErrorHooks();
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.retention.stop();
    await this.flush();
    await this.plugins.shutdownAll();
    this.closed = true;
    await this.storage.close();
  }
}
