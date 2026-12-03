import { SystemCollector, type SystemMetricPayload } from "../collectors/system-collector.js";
import { loadAndResolveConfig } from "../config/loader.js";
import { BoundedRingBuffer } from "../core/queue.js";
import type { InitOptions } from "../types/config.js";

export interface UbuntuAgentOptions extends InitOptions {
  collectorUrl?: string;
  collectorApiKey?: string;
  pollIntervalMs?: number;
  fetchImpl?: typeof fetch;
}

export class UbuntuAgent {
  private readonly collector: SystemCollector;
  private readonly buffer = new BoundedRingBuffer<SystemMetricPayload>(500);
  private readonly collectorUrl?: string;
  private readonly apiKey?: string;
  private readonly projectId: string;
  private readonly projectName: string;
  private readonly environment: string;
  private readonly serverId: string;
  private readonly fetchFn: typeof fetch;
  private timer: NodeJS.Timeout | null = null;
  private inFlightShip: Promise<number> | null = null;

  private constructor(opts: {
    collectorUrl?: string;
    apiKey?: string;
    projectId: string;
    projectName: string;
    environment: string;
    serverId: string;
    diskPath: string;
    pollIntervalMs: number;
    fetchFn: typeof fetch;
  }) {
    this.collectorUrl = opts.collectorUrl?.replace(/\/+$/, "");
    this.apiKey = opts.apiKey;
    this.projectId = opts.projectId;
    this.projectName = opts.projectName;
    this.environment = opts.environment;
    this.serverId = opts.serverId;
    this.fetchFn = opts.fetchFn;

    this.collector = new SystemCollector({
      serverId: opts.serverId,
      diskPath: opts.diskPath,
      pollIntervalMs: opts.pollIntervalMs,
      onSnapshot: (snap) => {
        this.buffer.push(snap);
        void this.shipPending();
      },
    });
  }

  public static async create(options: UbuntuAgentOptions = {}): Promise<UbuntuAgent> {
    const resolved = await loadAndResolveConfig(options);
    return new UbuntuAgent({
      collectorUrl: options.collectorUrl ?? resolved.server.collectorUrl,
      apiKey: options.collectorApiKey ?? resolved.server.collectorApiKey ?? resolved.dashboard.auth?.apiKey,
      projectId: resolved.app.projectId,
      projectName: resolved.app.name,
      environment: resolved.app.environment,
      serverId: resolved.app.serverId,
      diskPath: resolved.server.diskPath,
      pollIntervalMs: options.pollIntervalMs ?? resolved.server.pollIntervalMs,
      fetchFn: options.fetchImpl ?? fetch,
    });
  }

  public start(): void {
    this.collector.start();
  }

  public collectOnce(): SystemMetricPayload {
    return this.collector.collectOnce();
  }

  public async shipPending(): Promise<number> {
    if (this.inFlightShip) {
      return this.inFlightShip;
    }
    if (this.buffer.size === 0 || !this.collectorUrl) return 0;

    this.inFlightShip = this.flushBufferOnce();
    try {
      return await this.inFlightShip;
    } finally {
      this.inFlightShip = null;
    }
  }

  private async flushBufferOnce(): Promise<number> {
    if (this.buffer.size === 0 || !this.collectorUrl) return 0;
    let sentCount = 0;
    try {
      const batch = this.buffer.drain(50);
      if (batch.length === 0) return 0;

      const headers: Record<string, string> = {
        "content-type": "application/json",
      };
      if (this.apiKey) {
        headers["x-nodewatch-key"] = this.apiKey;
      }

      const res = await this.fetchFn(`${this.collectorUrl}/api/ingest/system`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          project: {
            id: this.projectId,
            name: this.projectName,
            environment: this.environment,
            serverId: this.serverId,
          },
          metrics: batch,
        }),
      });

      if (!res.ok) {
        // Re-queue on transient failure
        for (const item of batch) {
          this.buffer.push(item);
        }
        return 0;
      }

      sentCount = batch.length;
    } catch {
      // Retain bounded buffer for next poll without crashing agent
    }

    return sentCount;
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.collector.stop();
  }
}
