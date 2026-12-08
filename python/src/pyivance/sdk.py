from __future__ import annotations

import threading
import time
import uuid
from typing import Any, Callable, TypeVar

from .adapters.db import TrackedDBAPIConnection, record_database_query_hit
from .adapters.django_adapter import PyivanceDjangoMiddleware
from .adapters.fastapi_adapter import PyivanceASGIMiddleware, attach_fastapi
from .adapters.flask_adapter import PyivanceWSGIMiddleware, attach_flask
from .adapters.postgres_monitor import DatabaseMonitorManager
from .api.router import DashboardRouter
from .api.sse import SseStreamManager
from .collectors.health_collector import HealthCollector
from .collectors.system_collector import SystemCollector
from .core.engine import PyivanceEngine

T = TypeVar("T")


class PyivanceClient:
    """High-level Python telemetry SDK for FastAPI, Flask, and Django sharing host ports."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._engine: PyivanceEngine | None = None
        self._health_collector: HealthCollector | None = None
        self._system_collector: SystemCollector | None = None
        self._db_manager: DatabaseMonitorManager | None = None
        self._router: DashboardRouter | None = None
        self._sse_manager: SseStreamManager | None = None

    def init(self, options: dict[str, Any] | None = None) -> "PyivanceClient":
        with self._lock:
            if self._engine is not None:
                return self
            engine = PyivanceEngine.create(options)
            self._engine = engine
            self._health_collector = HealthCollector(engine._started_at)
            if engine.config["monitoring"]["server"]:
                self._system_collector = SystemCollector(engine)
                self._system_collector.start()
            if engine.config["monitoring"]["database"] and engine.config.get("database"):
                self._db_manager = DatabaseMonitorManager(engine)
                self._db_manager.start()
            if engine.config["dashboard"]["enabled"] and engine.config["dashboard"]["mode"] != "disabled":
                self._router = DashboardRouter(engine, self._health_collector)
                self._sse_manager = SseStreamManager(engine)
            return self

    def ensure_initialized(self) -> PyivanceEngine:
        if self._engine is None:
            self.init()
        assert self._engine is not None
        return self._engine

    def get_engine(self) -> PyivanceEngine | None:
        return self._engine

    def get_router(self) -> DashboardRouter | None:
        return self._router

    def get_sse_manager(self) -> SseStreamManager | None:
        return self._sse_manager

    def fastapi(self, app: Any) -> Any:
        self.ensure_initialized()
        return attach_fastapi(self, app)

    def flask(self, app: Any) -> Any:
        self.ensure_initialized()
        return attach_flask(self, app)

    def django(self) -> type[PyivanceDjangoMiddleware]:
        client = self

        class BoundDjangoMiddleware(PyivanceDjangoMiddleware):
            def __init__(self, get_response: Callable[[Any], Any]) -> None:
                super().__init__(get_response, client=client)

        return BoundDjangoMiddleware

    def log(self, level: str, message: str, meta: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.log(level, message, meta)

    def info(self, message: str, meta: dict[str, Any] | None = None) -> None:
        self.log("info", message, meta)

    def warn(self, message: str, meta: dict[str, Any] | None = None) -> None:
        self.log("warn", message, meta)

    def error(self, message: str, meta: dict[str, Any] | None = None) -> None:
        self.log("error", message, meta)

    def capture_error(self, exc: BaseException | str, context: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.capture_error(exc, context)

    def track_query(
        self,
        connection_name: str,
        query_or_fingerprint: str,
        duration_ms: float,
        *,
        ok: bool = True,
        error: str | None = None,
    ) -> None:
        if self._engine:
            record_database_query_hit(self._engine, connection_name, query_or_fingerprint, duration_ms, ok=ok, error=error)

    def instrument_db(self, connection_name: str, conn: Any) -> TrackedDBAPIConnection:
        return TrackedDBAPIConnection(conn, lambda: self._engine, connection_name)

    def record_job(
        self,
        *,
        job_name: str,
        status: str,
        queue_name: str = "default",
        job_id: str | None = None,
        duration_ms: float | None = None,
        attempts: int = 1,
        error_message: str | None = None,
        meta: dict[str, Any] | None = None,
    ) -> None:
        if self._engine:
            self._engine.record_job(
                {
                    "job_name": job_name,
                    "job_id": job_id or str(uuid.uuid4()),
                    "queue_name": queue_name,
                    "status": status,
                    "duration_ms": duration_ms,
                    "attempts": attempts,
                    "error_message": error_message,
                    "meta": meta,
                }
            )

    def track_job(self, job_name: str, fn: Callable[[], T], *, queue_name: str = "default", meta: dict[str, Any] | None = None) -> T:
        job_id = str(uuid.uuid4())
        self.record_job(job_name=job_name, job_id=job_id, queue_name=queue_name, status="active", meta=meta)
        t0 = time.perf_counter()
        try:
            res = fn()
            dur = round((time.perf_counter() - t0) * 1000.0, 2)
            self.record_job(job_name=job_name, job_id=job_id, queue_name=queue_name, status="completed", duration_ms=dur, meta=meta)
            return res
        except Exception as exc:
            dur = round((time.perf_counter() - t0) * 1000.0, 2)
            self.record_job(job_name=job_name, job_id=job_id, queue_name=queue_name, status="failed", duration_ms=dur, error_message=str(exc), meta=meta)
            self.capture_error(exc, {"source": "background_job", "job_name": job_name, "queue_name": queue_name})
            raise

    def track_visitor(self, visitor_id: str, session_id: str, *, path: str = "/", referrer: str | None = None, meta: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.record_analytics(
                {"visitor_id": visitor_id, "session_id": session_id, "event_type": "pageview", "event_name": path or "pageview", "path": path, "referrer": referrer, "meta": meta}
            )

    def track_event(self, event_name: str, *, visitor_id: str, session_id: str, path: str | None = None, value: float | None = None, meta: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.record_analytics(
                {"visitor_id": visitor_id, "session_id": session_id, "event_type": "custom", "event_name": event_name, "path": path, "value": value, "meta": meta}
            )

    def track_conversion(self, event_name: str, *, visitor_id: str, session_id: str, value: float | None = None, path: str | None = None, meta: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.record_analytics(
                {"visitor_id": visitor_id, "session_id": session_id, "event_type": "conversion", "event_name": event_name, "path": path, "value": value, "meta": meta}
            )

    def increment(self, name: str, value: float = 1.0, tags: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.record_custom_metric(name, value, "counter", tags)

    def gauge(self, name: str, value: float, tags: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.record_custom_metric(name, value, "gauge", tags)

    def histogram(self, name: str, value: float, tags: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.record_custom_metric(name, value, "histogram", tags)

    def record_security_event(self, event_type: str, *, severity: str = "medium", actor: str | None = None, ip: str | None = None, path: str | None = None, details: dict[str, Any] | None = None) -> None:
        if self._engine:
            self._engine.record_security_event({"event_type": event_type, "severity": severity, "actor": actor, "ip": ip, "path": path, "details": details})

    def record_failed_login(self, *, actor: str | None = None, ip: str | None = None, reason: str | None = None, path: str | None = None) -> None:
        self.record_security_event("failed_login", severity="medium", actor=actor, ip=ip, path=path, details={"reason": reason} if reason else None)

    def record_rate_limit(self, *, ip: str | None = None, path: str | None = None, limit: int | None = None) -> None:
        self.record_security_event("rate_limit", severity="medium", ip=ip, path=path, details={"limit": limit} if limit is not None else None)

    def record_audit_event(self, *, actor: str, action: str, target: str | None = None, ip: str | None = None, details: dict[str, Any] | None = None) -> None:
        self.record_security_event("admin_audit", severity="low", actor=actor, ip=ip, details={"action": action, "target": target, **(details or {})})

    def get_health(self) -> dict[str, Any] | None:
        return self._health_collector.get_live_status() if self._health_collector else None

    def flush(self) -> int:
        return self._engine.flush() if self._engine else 0

    def shutdown(self) -> None:
        with self._lock:
            if self._db_manager:
                self._db_manager.stop()
                self._db_manager = None
            if self._system_collector:
                self._system_collector.stop()
                self._system_collector = None
            if self._sse_manager:
                self._sse_manager.close_all()
                self._sse_manager = None
            if self._engine:
                self._engine.shutdown()
                self._engine = None
            self._router = None
            self._health_collector = None


default_client = PyivanceClient()
