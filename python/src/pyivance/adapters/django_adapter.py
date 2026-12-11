from __future__ import annotations

import json
import re
import time
import uuid
from typing import Any, Callable

from ..api.auth import is_authorized_request
from ..collectors.security_collector import inspect_and_record_suspicious_request
from ..core.context import TraceContext, run_with_trace_context

_TRACE_ID_RE = re.compile(r"^[A-Za-z0-9._-]{8,128}$")


def _resolve_trace_id(headers: dict[str, str]) -> str:
    candidate = (headers.get("x-ivance-trace-id") or "").strip()
    if candidate and _TRACE_ID_RE.match(candidate):
        return candidate
    return str(uuid.uuid4())


class PyivanceDjangoMiddleware:
    """
    Django MIDDLEWARE class sharing Django's port and routing dashboard_base_path from config.pyivance.py.
    Add `"pyivance.django.PyivanceDjangoMiddleware"` to `settings.MIDDLEWARE`.
    """

    def __init__(self, get_response: Callable[[Any], Any], *, client: Any = None) -> None:
        self.get_response = get_response
        self.client = client

    def _resolve_client(self) -> Any:
        if self.client is not None:
            return self.client
        from .. import default_client

        return default_client

    def __call__(self, request: Any) -> Any:
        from django.http import HttpResponse, StreamingHttpResponse  # type: ignore

        client = self._resolve_client()
        engine = client.ensure_initialized()
        router = client.get_router()
        sse = client.get_sse_manager()

        path = getattr(request, "path", "/") or "/"
        raw_url = request.get_full_path() if hasattr(request, "get_full_path") else path
        headers = {k.lower(): v for k, v in (getattr(request, "headers", None) or {}).items()}
        method = str(getattr(request, "method", "GET") or "GET").upper()

        if engine and router and engine.config["dashboard"]["enabled"] and router.is_dashboard_path(path):
            if sse and method == "GET" and router.is_sse_path(path):
                api_key_q = (request.GET.get("apiKey") or request.GET.get("secret")) if hasattr(request, "GET") else None
                ok, challenge = is_authorized_request(
                    headers,
                    api_key_q,
                    engine.config["dashboard"].get("auth"),
                    engine.config["dashboard"].get("devtools"),
                )
                if not ok:
                    resp = HttpResponse(json.dumps({"error": "Unauthorized"}), status=401, content_type="application/json")
                    if challenge:
                        resp["WWW-Authenticate"] = 'Basic realm="Pyivance SSE"'
                    return resp
                resp = StreamingHttpResponse(sse.subscribe_sync(), content_type="text/event-stream; charset=utf-8")
                resp["Cache-Control"] = "no-cache, no-transform"
                resp["X-Accel-Buffering"] = "no"
                resp["Access-Control-Allow-Origin"] = "*"
                return resp

            body = getattr(request, "body", b"") or b""
            status, res_headers, out_body = router.handle(method, raw_url, headers, body)
            resp = HttpResponse(out_body, status=status)
            for k, v in res_headers.items():
                if k.lower() != "content-length":
                    resp[k] = v
            return resp

        ip = headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.META.get("REMOTE_ADDR") if hasattr(request, "META") else None)
        if engine:
            inspect_and_record_suspicious_request(engine, raw_url, headers, ip)

        trace_id = _resolve_trace_id(headers)
        t0 = time.perf_counter()
        status_code = 200
        emit_trace_headers = bool(engine and (engine.config["dashboard"].get("devtools") or {}).get("trace_headers", True))
        try:
            with run_with_trace_context(TraceContext(trace_id=trace_id, method=method, route=path)):
                response = self.get_response(request)
                status_code = int(getattr(response, "status_code", 200))
                if emit_trace_headers:
                    try:
                        response["X-Ivance-Trace-Id"] = trace_id
                        response["X-Ivance-Runtime"] = "pyivance"
                        hdr_map = getattr(response, "headers", None)
                        if hdr_map is None or "Access-Control-Expose-Headers" not in hdr_map:
                            response["Access-Control-Expose-Headers"] = "X-Ivance-Trace-Id, X-Ivance-Runtime"
                    except Exception:
                        pass
                return response
        except Exception as exc:
            status_code = 500
            if engine:
                engine.capture_error(exc, {"framework": "django", "method": method, "route": path})
            raise
        finally:
            if engine:
                dur_ms = (time.perf_counter() - t0) * 1000.0
                engine.record_request(
                    method=method,
                    path=raw_url,
                    route=path,
                    status_code=status_code,
                    duration_ms=dur_ms,
                    ip=ip,
                    trace_id=trace_id,
                )

    def process_exception(self, request: Any, exception: BaseException) -> None:
        client = self._resolve_client()
        engine = client.get_engine()
        if engine:
            engine.capture_error(
                exception,
                {"framework": "django", "method": getattr(request, "method", "GET"), "route": getattr(request, "path", "/")},
            )
