import type { StorageAdapter } from "../types/adapters.js";

export class RetentionManager {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly storage: StorageAdapter,
    private readonly retentionMs: number,
    private readonly intervalMs = 60 * 60 * 1000,
    private readonly onError?: (err: unknown) => void
  ) {}

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.intervalMs);
    this.timer.unref();
  }

  public async runOnce(nowMs = Date.now()): Promise<{ deletedRows: number }> {
    if (this.running) return { deletedRows: 0 };
    this.running = true;
    try {
      const cutoff = nowMs - this.retentionMs;
      return await this.storage.pruneBefore(cutoff);
    } catch (err) {
      this.onError?.(err);
      return { deletedRows: 0 };
    } finally {
      this.running = false;
    }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
