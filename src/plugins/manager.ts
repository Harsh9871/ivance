import type { ResolvedNodeWatchConfig } from "../types/config.js";
import type { TelemetryBatch, TelemetryEvent } from "../types/events.js";

export interface NodeWatchPluginContext {
  config: ResolvedNodeWatchConfig;
  emit(event: TelemetryEvent): void;
}

export interface NodeWatchPlugin {
  readonly name: string;
  readonly version?: string;
  onInit?(ctx: NodeWatchPluginContext): Promise<void> | void;
  /** Inspect, enrich, or return null to filter an event before queueing */
  onEvent?(event: TelemetryEvent): TelemetryEvent | null | void;
  onBeforeFlush?(batch: TelemetryBatch): Promise<void> | void;
  onShutdown?(): Promise<void> | void;
}

export class PluginManager {
  private readonly plugins: NodeWatchPlugin[] = [];
  private context: NodeWatchPluginContext | null = null;

  public async register(plugin: NodeWatchPlugin): Promise<void> {
    if (this.plugins.some((p) => p.name === plugin.name)) {
      return;
    }
    this.plugins.push(plugin);
    if (this.context && plugin.onInit) {
      await plugin.onInit(this.context);
    }
  }

  public async initAll(ctx: NodeWatchPluginContext): Promise<void> {
    this.context = ctx;
    for (const plugin of this.plugins) {
      if (plugin.onInit) {
        await plugin.onInit(ctx);
      }
    }
  }

  public runOnEvent(event: TelemetryEvent): TelemetryEvent | null {
    let current: TelemetryEvent = event;
    for (const plugin of this.plugins) {
      if (!plugin.onEvent) continue;
      try {
        const res = plugin.onEvent(current);
        if (res === null) return null;
        if (res !== undefined) current = res;
      } catch {
        // Plugin errors must never crash host app
      }
    }
    return current;
  }

  public async runOnBeforeFlush(batch: TelemetryBatch): Promise<void> {
    for (const plugin of this.plugins) {
      if (!plugin.onBeforeFlush) continue;
      try {
        await plugin.onBeforeFlush(batch);
      } catch {
        // ignore plugin hook errors
      }
    }
  }

  public async shutdownAll(): Promise<void> {
    for (const plugin of this.plugins) {
      if (!plugin.onShutdown) continue;
      try {
        await plugin.onShutdown();
      } catch {
        // ignore
      }
    }
  }

  public listNames(): string[] {
    return this.plugins.map((p) => p.name);
  }
}
