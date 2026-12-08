import crypto from "node:crypto";
import { monitorEventLoopDelay, type IntervalHistogram } from "node:perf_hooks";
import type { NodeWatchEngine } from "../core/engine.js";

export interface LiveHealthReport {
  status: "ok";
  uptimeSec: number;
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  eventLoopLagMs: number;
  pid: number;
  nodeVersion: string;
  timestamp: number;
}

export class HealthCollector {
  private timer: NodeJS.Timeout | null = null;
  private histogram: IntervalHistogram | null = null;
  private lastCpuUsage = process.cpuUsage();

  constructor(private readonly engine: NodeWatchEngine) {
    try {
      this.histogram = monitorEventLoopDelay({ resolution: 20 });
      this.histogram.enable();
    } catch {
      this.histogram = null;
    }
  }

  public start(): void {
    if (this.timer) return;
    // Record initial baseline snapshot
    this.collectOnce();
    this.timer = setInterval(() => {
      this.collectOnce();
    }, this.engine.config.performance.healthIntervalMs);
    this.timer.unref();
  }

  public collectOnce(): LiveHealthReport {
    const mem = process.memoryUsage();
    const cpuDelta = process.cpuUsage(this.lastCpuUsage);
    this.lastCpuUsage = process.cpuUsage();

    const lagMs = this.histogram
      ? Number((this.histogram.mean / 1e6).toFixed(3))
      : 0;
    if (this.histogram) {
      this.histogram.reset();
    }

    const now = Date.now();
    const uptimeSec = Math.floor(process.uptime());

    this.engine.recordHealthSnapshot({
      timestamp: now,
      uptimeSec,
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      eventLoopLagMs: Number.isFinite(lagMs) ? lagMs : 0,
      cpuUserUs: cpuDelta.user,
      cpuSystemUs: cpuDelta.system,
    });

    return {
      status: "ok",
      uptimeSec,
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      eventLoopLagMs: Number.isFinite(lagMs) ? lagMs : 0,
      pid: process.pid,
      nodeVersion: process.version,
      timestamp: now,
    };
  }

  public getLiveStatus(): LiveHealthReport {
    const mem = process.memoryUsage();
    const lagMs = this.histogram
      ? Number((this.histogram.mean / 1e6).toFixed(3))
      : 0;
    return {
      status: "ok",
      uptimeSec: Math.floor(process.uptime()),
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      eventLoopLagMs: Number.isFinite(lagMs) ? lagMs : 0,
      pid: process.pid,
      nodeVersion: process.version,
      timestamp: Date.now(),
    };
  }

  public static createSnapshotId(): string {
    return crypto.randomUUID();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.histogram) {
      try {
        this.histogram.disable();
      } catch {
        // ignore
      }
      this.histogram = null;
    }
  }
}
