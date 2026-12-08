from __future__ import annotations

import os
import resource
import sys
import time
import tracemalloc
from typing import Any


class HealthCollector:
    """Lightweight runtime health status collector using Python stdlib."""

    def __init__(self, started_at: float | None = None) -> None:
        self._started_at = started_at or time.time()

    def get_live_status(self) -> dict[str, Any]:
        rss_bytes = self._read_rss_bytes()
        current, peak = tracemalloc.get_traced_memory() if tracemalloc.is_tracing() else (0, 0)
        return {
            "status": "ok",
            "uptimeSec": int(max(0, time.time() - self._started_at)),
            "rssBytes": rss_bytes,
            "heapUsedBytes": current or rss_bytes,
            "heapTotalBytes": peak or rss_bytes,
            "eventLoopLagMs": 0.0,
            "pid": os.getpid(),
            "nodeVersion": f"Python {sys.version.split()[0]}",
            "timestamp": int(time.time() * 1000),
        }

    @staticmethod
    def _read_rss_bytes() -> int:
        try:
            with open("/proc/self/statm", "r", encoding="utf-8") as fh:
                parts = fh.read().split()
                if len(parts) >= 2:
                    return int(parts[1]) * os.sysconf("SC_PAGE_SIZE")
        except Exception:
            pass
        usage = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return int(usage * (1 if sys.platform == "darwin" else 1024))
