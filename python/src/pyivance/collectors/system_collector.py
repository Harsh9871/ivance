from __future__ import annotations

import os
import shutil
import threading
import time
from typing import Any


def parse_proc_stat_cpu(content: str) -> tuple[int, int] | None:
    first = content.splitlines()[0] if content else ""
    if not first.startswith("cpu "):
        return None
    parts = [int(p) for p in first.split()[1:]]
    if len(parts) < 4:
        return None
    idle = parts[3] + (parts[4] if len(parts) > 4 else 0)
    return idle, sum(parts)


def parse_proc_meminfo(content: str) -> tuple[int, int, float] | None:
    total_kb = 0
    avail_kb = 0
    free_kb = 0
    has_avail = False
    for line in content.splitlines():
        if line.startswith("MemTotal:"):
            total_kb = int("".join(ch for ch in line if ch.isdigit()) or 0)
        elif line.startswith("MemAvailable:"):
            avail_kb = int("".join(ch for ch in line if ch.isdigit()) or 0)
            has_avail = True
        elif line.startswith("MemFree:"):
            free_kb = int("".join(ch for ch in line if ch.isdigit()) or 0)
    if not total_kb:
        return None
    eff_free = avail_kb if has_avail else free_kb
    total_bytes = total_kb * 1024
    used_bytes = max(0, (total_kb - eff_free) * 1024)
    pct = round((used_bytes / total_bytes) * 100.0, 2)
    return total_bytes, used_bytes, pct


class SystemCollector:
    """Periodic Linux /proc CPU, memory, and disk sampler."""

    def __init__(self, engine: Any) -> None:
        self.engine = engine
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._prev_cpu: tuple[int, int] | None = None

    def start(self) -> None:
        if self._thread is not None:
            return
        self.collect_once()
        interval_sec = max(1.0, float(self.engine.config["server"]["poll_interval_ms"]) / 1000.0)
        self._thread = threading.Thread(target=self._loop, args=(interval_sec,), daemon=True, name="pyivance-sys")
        self._thread.start()

    def _loop(self, interval_sec: float) -> None:
        while not self._stop.wait(interval_sec):
            try:
                self.collect_once()
            except Exception:
                pass

    def collect_once(self) -> None:
        cpu_pct = 0.0
        try:
            with open("/proc/stat", "r", encoding="utf-8") as fh:
                cur = parse_proc_stat_cpu(fh.read())
            if cur and self._prev_cpu:
                tot_d = cur[1] - self._prev_cpu[1]
                idle_d = cur[0] - self._prev_cpu[0]
                if tot_d > 0:
                    cpu_pct = round(max(0.0, min(100.0, ((tot_d - idle_d) / tot_d) * 100.0)), 2)
            self._prev_cpu = cur
        except Exception:
            pass

        mem_total, mem_used, mem_pct = 0, 0, 0.0
        try:
            with open("/proc/meminfo", "r", encoding="utf-8") as fh:
                parsed = parse_proc_meminfo(fh.read())
            if parsed:
                mem_total, mem_used, mem_pct = parsed
        except Exception:
            pass

        disk_total, disk_used, disk_pct = 0, 0, 0.0
        try:
            du = shutil.disk_usage(self.engine.config["server"]["disk_path"])
            disk_total, disk_used = int(du.total), int(du.used)
            disk_pct = round((disk_used / disk_total) * 100.0, 2) if disk_total else 0.0
        except Exception:
            pass

        load1, load5, load15 = (round(v, 2) for v in os.getloadavg()) if hasattr(os, "getloadavg") else (0.0, 0.0, 0.0)
        proc_count = 0
        try:
            proc_count = sum(1 for entry in os.listdir("/proc") if entry.isdigit())
        except Exception:
            pass

        self.engine.record_system_metric(
            {
                "timestamp": int(time.time() * 1000),
                "cpu_percent": cpu_pct,
                "load_1m": load1,
                "load_5m": load5,
                "load_15m": load15,
                "mem_total_bytes": mem_total,
                "mem_used_bytes": mem_used,
                "mem_percent": mem_pct,
                "disk_total_bytes": disk_total,
                "disk_used_bytes": disk_used,
                "disk_percent": disk_pct,
                "disk_read_bytes_sec": 0.0,
                "disk_write_bytes_sec": 0.0,
                "net_rx_bytes_sec": 0.0,
                "net_tx_bytes_sec": 0.0,
                "process_count": proc_count,
            }
        )

    def stop(self) -> None:
        self._stop.set()
