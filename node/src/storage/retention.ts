import type { StorageAdapter } from "../types/adapters.js";
import type { PersistentLogWriter } from "./persistent-logs.js";

export class RetentionManager {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly storage: StorageAdapter,
    private readonly retentionMs: number,
    private readonly intervalMs = 60 * 60 * 1000,
    private readonly onError?: (err: unknown) => void,
    private readonly logWriter?: PersistentLogWriter
  ) {}

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.intervalMs);
    this.timer.unref();
  }

  public async runOnce(nowMs = Date.now()): Promise<{ deletedRows: number; deletedLogFiles?: number }> {
    if (this.running) return { deletedRows: 0 };
    this.running = true;
    try {
      const cutoff = nowMs - this.retentionMs;
      const res = await this.storage.pruneBefore(cutoff);
      const deletedLogFiles = this.logWriter?.pruneExpiredFiles(cutoff) ?? 0;
      return { ...res, deletedLogFiles };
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
