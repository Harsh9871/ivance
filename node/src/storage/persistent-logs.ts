import fs from "node:fs";
import path from "node:path";
import type { AppLogEvent } from "../types/events.js";

const LOG_FILE_RE = /^app-(\d{4})-(\d{2})\.ndjson$/;

/**
 * Persists flushed application logs into monthly rolling NDJSON files (`app-YYYY-MM.ndjson`)
 * and enforces month/duration-based file retention.
 */
export class PersistentLogWriter {
  constructor(
    private readonly logsDir: string,
    private readonly enabled = true
  ) {
    if (this.enabled) {
      fs.mkdirSync(this.logsDir, { recursive: true });
    }
  }

  public appendLogs(logs: readonly AppLogEvent[]): void {
    if (!this.enabled || logs.length === 0) return;
    fs.mkdirSync(this.logsDir, { recursive: true });

    const byMonth = new Map<string, string[]>();
    for (const log of logs) {
      const dt = new Date(log.timestamp);
      const ym = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
      let lines = byMonth.get(ym);
      if (!lines) {
        lines = [];
        byMonth.set(ym, lines);
      }
      lines.push(JSON.stringify(log));
    }

    for (const [ym, lines] of byMonth.entries()) {
      const filePath = path.join(this.logsDir, `app-${ym}.ndjson`);
      fs.appendFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
    }
  }

  public pruneExpiredFiles(cutoffMs: number): number {
    if (!this.enabled || !fs.existsSync(this.logsDir)) return 0;
    let deleted = 0;
    for (const name of fs.readdirSync(this.logsDir)) {
      const match = LOG_FILE_RE.exec(name);
      if (!match || !match[1] || !match[2]) continue;
      const year = Number(match[1]);
      const month = Number(match[2]); // 1..12
      const monthEndMs = Date.UTC(year, month, 0, 23, 59, 59, 999);
      if (monthEndMs < cutoffMs) {
        try {
          fs.unlinkSync(path.join(this.logsDir, name));
          deleted++;
        } catch {
          // Ignore file unlink race/permissions
        }
      }
    }
    return deleted;
  }
}
