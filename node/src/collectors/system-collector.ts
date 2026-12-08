import fs from "node:fs";
import os from "node:os";
import type { NodeWatchEngine } from "../core/engine.js";
import type { SystemMetricSnapshot } from "../types/events.js";

export interface CpuSample {
  idle: number;
  total: number;
}

export interface NetIoSample {
  rxBytes: number;
  txBytes: number;
}

export interface DiskIoSample {
  readBytes: number;
  writeBytes: number;
}

export function parseProcStatCpu(content: string): CpuSample | null {
  const firstLine = content.split("\n")[0];
  if (!firstLine || !firstLine.startsWith("cpu ")) return null;
  const parts = firstLine.trim().split(/\s+/).slice(1).map(Number);
  if (parts.length < 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const idle = (parts[3] ?? 0) + (parts[4] ?? 0); // idle + iowait
  const total = parts.reduce((sum, n) => sum + n, 0);
  return { idle, total };
}

export function parseProcMeminfo(content: string): { totalBytes: number; usedBytes: number; percent: number } | null {
  let totalKb = 0;
  let availKb = 0;
  let freeKb = 0;
  let hasAvail = false;

  for (const line of content.split("\n")) {
    if (line.startsWith("MemTotal:")) {
      totalKb = Number(line.replace(/[^0-9]/g, ""));
    } else if (line.startsWith("MemAvailable:")) {
      availKb = Number(line.replace(/[^0-9]/g, ""));
      hasAvail = true;
    } else if (line.startsWith("MemFree:")) {
      freeKb = Number(line.replace(/[^0-9]/g, ""));
    }
  }

  if (!totalKb) return null;
  const effectiveFreeKb = hasAvail ? availKb : freeKb;
  const totalBytes = totalKb * 1024;
  const usedBytes = Math.max(0, (totalKb - effectiveFreeKb) * 1024);
  const percent = Number(((usedBytes / totalBytes) * 100).toFixed(2));
  return { totalBytes, usedBytes, percent };
}

export function parseProcNetDev(content: string): NetIoSample {
  let rxBytes = 0;
  let txBytes = 0;
  const lines = content.split("\n").slice(2);
  for (const line of lines) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const iface = line.slice(0, colonIdx).trim();
    if (!iface || iface === "lo") continue;
    const nums = line
      .slice(colonIdx + 1)
      .trim()
      .split(/\s+/)
      .map(Number);
    if (nums.length >= 9 && Number.isFinite(nums[0]) && Number.isFinite(nums[8])) {
      rxBytes += nums[0]!;
      txBytes += nums[8]!;
    }
  }
  return { rxBytes, txBytes };
}

const WHOLE_DISK_RE = /^(sd[a-z]+|vd[a-z]+|xvd[a-z]+|nvme\d+n\d+|mmcblk\d+)$/;

export function parseProcDiskStats(content: string): DiskIoSample {
  let readSectors = 0;
  let writeSectors = 0;
  for (const line of content.split("\n")) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 10) continue;
    const devName = parts[2] ?? "";
    if (!WHOLE_DISK_RE.test(devName)) continue;
    const r = Number(parts[5]);
    const w = Number(parts[9]);
    if (Number.isFinite(r)) readSectors += r;
    if (Number.isFinite(w)) writeSectors += w;
  }
  return {
    readBytes: readSectors * 512,
    writeBytes: writeSectors * 512,
  };
}

function readCpuFromOs(): CpuSample {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle;
  }
  return { idle, total };
}

export type SystemMetricPayload = Omit<SystemMetricSnapshot, "kind" | "id" | "projectId">;

export class SystemCollector {
  private timer: NodeJS.Timeout | null = null;
  private prevCpu: CpuSample | null = null;
  private prevNet: NetIoSample | null = null;
  private prevDisk: DiskIoSample | null = null;
  private prevSampleAt = 0;
  private latestSnapshot: SystemMetricPayload | null = null;

  constructor(
    private readonly options: {
      serverId: string;
      diskPath?: string;
      pollIntervalMs?: number;
      onSnapshot?: (snapshot: SystemMetricPayload) => void;
    }
  ) {}

  public static attachToEngine(engine: NodeWatchEngine): SystemCollector {
    const collector = new SystemCollector({
      serverId: engine.config.app.serverId,
      diskPath: engine.config.server.diskPath,
      pollIntervalMs: engine.config.server.pollIntervalMs,
      onSnapshot: (snap) => {
        engine.recordSystemMetric(snap);
      },
    });
    return collector;
  }

  public start(): void {
    if (this.timer) return;
    // Capture initial baseline immediately
    this.collectOnce();
    const interval = this.options.pollIntervalMs ?? 15_000;
    this.timer = setInterval(() => {
      this.collectOnce();
    }, interval);
    this.timer.unref();
  }

  public collectOnce(now = Date.now()): SystemMetricPayload {
    const elapsedSec = this.prevSampleAt > 0 ? Math.max(0.001, (now - this.prevSampleAt) / 1000) : 0;

    // 1. CPU %
    let curCpu: CpuSample | null = null;
    try {
      curCpu = parseProcStatCpu(fs.readFileSync("/proc/stat", "utf8"));
    } catch {
      curCpu = null;
    }
    if (!curCpu) curCpu = readCpuFromOs();

    let cpuPercent = 0;
    if (this.prevCpu) {
      const totalDiff = curCpu.total - this.prevCpu.total;
      const idleDiff = curCpu.idle - this.prevCpu.idle;
      if (totalDiff > 0) {
        cpuPercent = Number((((totalDiff - idleDiff) / totalDiff) * 100).toFixed(2));
        cpuPercent = Math.min(100, Math.max(0, cpuPercent));
      }
    }
    this.prevCpu = curCpu;

    // 2. Memory
    let memStats: { totalBytes: number; usedBytes: number; percent: number } | null = null;
    try {
      memStats = parseProcMeminfo(fs.readFileSync("/proc/meminfo", "utf8"));
    } catch {
      memStats = null;
    }
    if (!memStats) {
      const total = os.totalmem();
      const used = Math.max(0, total - os.freemem());
      memStats = {
        totalBytes: total,
        usedBytes: used,
        percent: total > 0 ? Number(((used / total) * 100).toFixed(2)) : 0,
      };
    }

    // 3. Disk space
    let diskTotalBytes = 0;
    let diskUsedBytes = 0;
    let diskPercent = 0;
    try {
      const stat = fs.statfsSync(this.options.diskPath ?? "/");
      const bsize = Number(stat.bsize);
      const blocks = Number(stat.blocks);
      const bfree = Number(stat.bfree);
      const bavail = Number(stat.bavail);
      diskTotalBytes = bsize * blocks;
      diskUsedBytes = Math.max(0, (blocks - bfree) * bsize);
      const availTotal = diskUsedBytes + bavail * bsize;
      diskPercent = availTotal > 0 ? Number(((diskUsedBytes / availTotal) * 100).toFixed(2)) : 0;
    } catch {
      // Non-supported FS
    }

    // 4. Disk I/O bytes/sec
    let diskReadBytesSec = 0;
    let diskWriteBytesSec = 0;
    try {
      const curDisk = parseProcDiskStats(fs.readFileSync("/proc/diskstats", "utf8"));
      if (this.prevDisk && elapsedSec > 0) {
        diskReadBytesSec = Math.max(0, Number(((curDisk.readBytes - this.prevDisk.readBytes) / elapsedSec).toFixed(2)));
        diskWriteBytesSec = Math.max(0, Number(((curDisk.writeBytes - this.prevDisk.writeBytes) / elapsedSec).toFixed(2)));
      }
      this.prevDisk = curDisk;
    } catch {
      // Non-Linux
    }

    // 5. Network RX/TX bytes/sec
    let netRxBytesSec = 0;
    let netTxBytesSec = 0;
    try {
      const curNet = parseProcNetDev(fs.readFileSync("/proc/net/dev", "utf8"));
      if (this.prevNet && elapsedSec > 0) {
        netRxBytesSec = Math.max(0, Number(((curNet.rxBytes - this.prevNet.rxBytes) / elapsedSec).toFixed(2)));
        netTxBytesSec = Math.max(0, Number(((curNet.txBytes - this.prevNet.txBytes) / elapsedSec).toFixed(2)));
      }
      this.prevNet = curNet;
    } catch {
      // Non-Linux
    }

    // 6. Process count
    let processCount = 0;
    try {
      const entries = fs.readdirSync("/proc");
      for (const e of entries) {
        if (/^\d+$/.test(e)) processCount++;
      }
    } catch {
      processCount = 1;
    }

    const [load1m = 0, load5m = 0, load15m = 0] = os.loadavg();
    this.prevSampleAt = now;

    const snapshot: SystemMetricPayload = {
      serverId: this.options.serverId,
      timestamp: now,
      cpuPercent,
      load1m: Number(load1m.toFixed(2)),
      load5m: Number(load5m.toFixed(2)),
      load15m: Number(load15m.toFixed(2)),
      memTotalBytes: memStats.totalBytes,
      memUsedBytes: memStats.usedBytes,
      memPercent: memStats.percent,
      diskTotalBytes,
      diskUsedBytes,
      diskPercent,
      diskReadBytesSec,
      diskWriteBytesSec,
      netRxBytesSec,
      netTxBytesSec,
      processCount,
    };

    this.latestSnapshot = snapshot;
    this.options.onSnapshot?.(snapshot);
    return snapshot;
  }

  public getLatest(): SystemMetricPayload | null {
    return this.latestSnapshot;
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
