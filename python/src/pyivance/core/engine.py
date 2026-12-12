from __future__ import annotations

import calendar
import datetime
import json
import os
import re
import threading
import time
import uuid
from collections import deque
from pathlib import Path
from typing import Any, Callable

_LOG_FILE_RE = re.compile(r"^app-(\d{4})-(\d{2})\.ndjson$")

from ..config.loader import load_and_resolve_config
from ..storage.sqlite_adapter import SqliteStorageAdapter
from .context import get_trace_context
from .redactor import TelemetryRedactor, normalize_and_fingerprint_error


class PyivanceEngine:
    """Thread-safe telemetry engine with bounded queue, background flushing, and SSE hooks."""

    def __init__(self, config: dict[str, Any]) -> None:
        self.config = config
        self.redactor = TelemetryRedactor(capture_ip_hash=config["security"]["capture_ip_hash"])
        self.storage = SqliteStorageAdapter(config["storage"]["path"])
        self.storage.init()

        now = int(time.time() * 1000)
        self.storage.upsert_project(
            {
                "id": config["app"]["project_id"],
                "name": config["app"]["name"],
                "environment": config["app"]["environment"],
                "server_id": config["app"]["server_id"],
                "created_at": now,
                "last_seen_at": now,
            }
        )

        max_q = max(100, int(config["performance"]["max_queue_size"]))
        self._queue: deque[dict[str, Any]] = deque(maxlen=max_q)
        self._dropped_events = 0
        self._lock = threading.Lock()
        self._flush_lock = threading.Lock()
        self._listeners: set[Callable[[int], None]] = set()
        self._stop_event = threading.Event()
        self._closed = False
        self._started_at = time.time()
        self._last_retention_check = time.monotonic()

        self._persist_logs = bool(config["storage"].get("persist_logs", True))
        self._logs_dir = Path(config["storage"]["logs_dir"])
        if self._persist_logs:
            self._logs_dir.mkdir(parents=True, exist_ok=True)

        interval_sec = max(0.05, float(config["performance"]["flush_interval_ms"]) / 1000.0)
        self._timer = threading.Thread(target=self._flush_loop, args=(interval_sec,), daemon=True, name="pyivance-flush")
        self._timer.start()

    @classmethod
    def create(cls, options: dict[str, Any] | None = None) -> "PyivanceEngine":
        cfg = load_and_resolve_config(options)
        return cls(cfg)

    def _flush_loop(self, interval_sec: float) -> None:
        while not self._stop_event.wait(interval_sec):
            try:
                self.flush()
                if time.monotonic() - self._last_retention_check >= 3600.0:
                    self._last_retention_check = time.monotonic()
                    self.run_retention_cleanup()
            except Exception:
                pass

    def _append_persistent_logs(self, batch: list[dict[str, Any]]) -> None:
        if not self._persist_logs:
            return
        by_month: dict[str, list[str]] = {}
        for ev in batch:
            if ev.get("kind") != "log":
                continue
            dt = datetime.datetime.fromtimestamp(float(ev["timestamp"]) / 1000.0, tz=datetime.timezone.utc)
            ym = f"{dt.year:04d}-{dt.month:02d}"
            by_month.setdefault(ym, []).append(json.dumps(ev))
        if not by_month:
            return
        self._logs_dir.mkdir(parents=True, exist_ok=True)
        for ym, lines in by_month.items():
            target = self._logs_dir / f"app-{ym}.ndjson"
            with open(target, "a", encoding="utf-8") as fh:
                fh.write("\n".join(lines) + "\n")

    def run_retention_cleanup(self, now_ms: int | None = None) -> dict[str, int]:
        ref_ms = now_ms if now_ms is not None else int(time.time() * 1000)
        ret_ms = int(self.config["storage"]["retention_ms"])
        cutoff = ref_ms - ret_ms
        deleted_rows = self.storage.prune_before(cutoff)
        deleted_files = 0
        if self._persist_logs and self._logs_dir.exists():
            for entry in os.listdir(self._logs_dir):
                m = _LOG_FILE_RE.match(entry)
                if not m:
                    continue
                year, month = int(m.group(1)), int(m.group(2))
                last_day = calendar.monthrange(year, month)[1]
                end_dt = datetime.datetime(year, month, last_day, 23, 59, 59, 999000, tzinfo=datetime.timezone.utc)
                if int(end_dt.timestamp() * 1000) < cutoff:
                    try:
                        os.unlink(self._logs_dir / entry)
                        deleted_files += 1
                    except OSError:
                        pass
        return {"deletedRows": deleted_rows, "deletedLogFiles": deleted_files}

    def on_flush(self, callback: Callable[[int], None]) -> Callable[[], None]:
        with self._lock:
            self._listeners.add(callback)
        return lambda: self._listeners.discard(callback)

    def enqueue(self, event: dict[str, Any]) -> None:
        if self._closed:
            return
        with self._lock:
            if len(self._queue) == self._queue.maxlen:
                self._dropped_events += 1
            self._queue.append(event)

    def flush(self) -> int:
        if self._closed:
            return 0
        with self._flush_lock:
            with self._lock:
                if not self._queue:
                    return 0
                batch = list(self._queue)
                self._queue.clear()
            self.storage.write_batch(batch)
            self._append_persistent_logs(batch)
            written = len(batch)
            listeners = list(self._listeners)
        for cb in listeners:
            try:
                cb(written)
            except Exception:
                pass
        return written

    def get_internal_stats(self) -> dict[str, Any]:
        with self._lock:
            return {
                "queueSize": len(self._queue),
                "queueCapacity": self._queue.maxlen,
                "droppedEvents": self._dropped_events,
            }

    def record_request(
        self,
        *,
        method: str,
        path: str,
        status_code: int,
        duration_ms: float,
        route: str | None = None,
        bytes_out: int | None = None,
        ip: str | None = None,
        trace_id: str | None = None,
    ) -> None:
        if not self.config["monitoring"]["api_metrics"] or self._closed:
            return
        ctx = get_trace_context()
        self.enqueue(
            {
                "kind": "request",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "timestamp": int(time.time() * 1000),
                "method": method.upper(),
                "path": self.redactor.redact_url_path(path),
                "route": route,
                "status_code": int(status_code),
                "duration_ms": round(duration_ms, 2),
                "is_slow": duration_ms >= float(self.config["performance"]["slow_request_ms"]),
                "bytes_out": bytes_out,
                "trace_id": trace_id or (ctx.trace_id if ctx else None),
                "ip_hash": self.redactor.hash_ip(ip),
            }
        )

    def log(self, level: str, message: str, meta: dict[str, Any] | None = None) -> None:
        if not self.config["monitoring"]["logs"] or self._closed:
            return
        ctx = get_trace_context()
        self.enqueue(
            {
                "kind": "log",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "timestamp": int(time.time() * 1000),
                "level": level.lower(),
                "message": self.redactor.redact_string(str(message)),
                "meta": self.redactor.redact_obj(meta) if meta is not None else None,
                "trace_id": ctx.trace_id if ctx else None,
            }
        )

    def capture_error(self, exc: BaseException | str, context: dict[str, Any] | None = None) -> None:
        if not self.config["monitoring"]["errors"] or self._closed:
            return
        parsed = normalize_and_fingerprint_error(exc)
        ctx = get_trace_context()
        merged_ctx = dict(context or {})
        if ctx:
            if ctx.route and "route" not in merged_ctx:
                merged_ctx["route"] = ctx.route
            if ctx.method and "method" not in merged_ctx:
                merged_ctx["method"] = ctx.method
        self.enqueue(
            {
                "kind": "error",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "timestamp": int(time.time() * 1000),
                "fingerprint": parsed["fingerprint"],
                "name": parsed["name"],
                "message": self.redactor.redact_string(str(parsed["message"])),
                "stack_trace": self.redactor.redact_string(parsed["stack_trace"]) if parsed["stack_trace"] else None,
                "context": self.redactor.redact_obj(merged_ctx) if merged_ctx else None,
                "trace_id": ctx.trace_id if ctx else None,
            }
        )

    def record_db_metric(self, metric: dict[str, Any]) -> None:
        if not self.config["monitoring"]["database"] or self._closed:
            return
        self.enqueue(
            {
                **metric,
                "kind": "db_metric",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "timestamp": metric.get("timestamp", int(time.time() * 1000)),
            }
        )

    def record_db_slow_query(
        self,
        connection_name: str,
        fingerprint: str,
        duration_ms: float,
        *,
        route: str | None = None,
        method: str | None = None,
        trace_id: str | None = None,
    ) -> None:
        if not self.config["monitoring"]["database"] or self._closed:
            return
        ctx = get_trace_context()
        self.enqueue(
            {
                "kind": "db_slow_query",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "connection_name": connection_name,
                "timestamp": int(time.time() * 1000),
                "fingerprint": self.redactor.redact_string(fingerprint),
                "duration_ms": round(duration_ms, 2),
                "route": route if route is not None else (ctx.route if ctx else None),
                "method": method if method is not None else (ctx.method if ctx else None),
                "trace_id": trace_id if trace_id is not None else (ctx.trace_id if ctx else None),
            }
        )

    def record_system_metric(self, snapshot: dict[str, Any]) -> None:
        if self._closed:
            return
        self.enqueue(
            {
                **snapshot,
                "kind": "system",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "server_id": snapshot.get("server_id", self.config["app"]["server_id"]),
                "timestamp": snapshot.get("timestamp", int(time.time() * 1000)),
            }
        )

    def record_job(self, job: dict[str, Any]) -> None:
        if not self.config["monitoring"]["jobs"] or self._closed:
            return
        self.enqueue(
            {
                "kind": "job",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "job_name": job["job_name"],
                "job_id": job.get("job_id") or str(uuid.uuid4()),
                "queue_name": job.get("queue_name") or "default",
                "timestamp": job.get("timestamp", int(time.time() * 1000)),
                "status": job["status"],
                "duration_ms": job.get("duration_ms"),
                "attempts": job.get("attempts", 1),
                "error_message": self.redactor.redact_string(job["error_message"]) if job.get("error_message") else None,
                "meta": self.redactor.redact_obj(job["meta"]) if job.get("meta") is not None else None,
            }
        )

    def record_analytics(self, item: dict[str, Any]) -> None:
        if not self.config["monitoring"]["analytics"] or self._closed:
            return
        self.enqueue(
            {
                "kind": "analytics",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "visitor_id": item["visitor_id"],
                "session_id": item["session_id"],
                "event_type": item["event_type"],
                "event_name": item["event_name"],
                "path": item.get("path"),
                "referrer": item.get("referrer"),
                "value": item.get("value"),
                "meta": self.redactor.redact_obj(item["meta"]) if item.get("meta") is not None else None,
                "timestamp": item.get("timestamp", int(time.time() * 1000)),
            }
        )

    def record_custom_metric(self, name: str, value: float, metric_type: str = "counter", tags: dict[str, Any] | None = None) -> None:
        if self._closed:
            return
        self.enqueue(
            {
                "kind": "custom_metric",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "name": name,
                "metric_type": metric_type,
                "value": float(value),
                "tags": tags,
                "timestamp": int(time.time() * 1000),
            }
        )

    def record_security_event(self, ev: dict[str, Any]) -> None:
        if not self.config["monitoring"]["security"] or self._closed:
            return
        self.enqueue(
            {
                "kind": "security",
                "id": str(uuid.uuid4()),
                "project_id": self.config["app"]["project_id"],
                "event_type": ev["event_type"],
                "severity": ev.get("severity", "medium"),
                "actor": ev.get("actor"),
                "ip_hash": self.redactor.hash_ip(ev.get("ip")),
                "path": ev.get("path"),
                "details": self.redactor.redact_obj(ev["details"]) if ev.get("details") is not None else None,
                "timestamp": ev.get("timestamp", int(time.time() * 1000)),
            }
        )

    def shutdown(self) -> None:
        if self._closed:
            return
        try:
            self.flush()
        except Exception:
            pass
        self._closed = True
        self._stop_event.set()
        self.storage.close()
