from __future__ import annotations

import json
import re
import time
import uuid
from typing import Any, Callable, Iterable
from urllib.parse import parse_qs

from ..api.auth import is_authorized_request
from ..collectors.security_collector import inspect_and_record_suspicious_request
from ..core.context import TraceContext, run_with_trace_context

_TRACE_ID_RE = re.compile(r"^[A-Za-z0-9._-]{8,128}$")


def _resolve_trace_id(headers: dict[str, str]) -> str:
    candidate = (headers.get("x-ivance-trace-id") or "").strip()
    if candidate and _TRACE_ID_RE.match(candidate):
        return candidate
    return str(uuid.uuid4())

_STATUS_PHRASES = {
    200: "200 OK",
    204: "204 No Content",
    400: "400 Bad Request",
    401: "401 Unauthorized",
    404: "404 Not Found",
    500: "500 Internal Server Error",
}


def _wsgi_headers(environ: dict[str, Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for k, v in environ.items():
        if k.startswith("HTTP_"):
            out[k[5:].replace("_", "-").lower()] = str(v)
    if "CONTENT_TYPE" in environ:
        out["content-type"] = str(environ["CONTENT_TYPE"])
    return out


class PyivanceWSGIMiddleware:
    """Pure PEP 3333 WSGI wrapper for Flask sharing the host port + streaming SSE."""

    def __init__(self, wsgi_app: Callable[..., Iterable[bytes]], *, client: Any = None) -> None:
        self.wsgi_app = wsgi_app
        self.client = client

    def _resolve_client(self) -> Any:
        if self.client is not None:
            return self.client
        from .. import default_client

        return default_client

    def __call__(self, environ: dict[str, Any], start_response: Callable[..., Any]) -> Iterable[bytes]:
        client = self._resolve_client()
        engine = client.ensure_initialized()
        router = client.get_router()
        sse = client.get_sse_manager()

        path = environ.get("PATH_INFO") or "/"
        qs = environ.get("QUERY_STRING") or ""
        raw_url = f"{path}?{qs}" if qs else path
        method = str(environ.get("REQUEST_METHOD") or "GET").upper()
        headers = _wsgi_headers(environ)

        if engine and router and engine.config["dashboard"]["enabled"] and router.is_dashboard_path(path):
            if sse and method == "GET" and router.is_sse_path(path):
                sp = {k: v[0] for k, v in parse_qs(qs).items() if v}
                ok, challenge = is_authorized_request(
                    headers,
                    sp.get("apiKey") or sp.get("secret"),
                    engine.config["dashboard"].get("auth"),
                    engine.config["dashboard"].get("devtools"),
                )
                if not ok:
                    hdrs = [("Content-Type", "application/json; charset=utf-8")]
                    if challenge:
                        hdrs.append(("WWW-Authenticate", 'Basic realm="Pyivance SSE"'))
                    start_response("401 Unauthorized", hdrs)
                    return [json.dumps({"error": "Unauthorized"}).encode("utf-8")]

                start_response(
                    "200 OK",
                    [
                        ("Content-Type", "text/event-stream; charset=utf-8"),
                        ("Cache-Control", "no-cache, no-transform"),
                        ("X-Accel-Buffering", "no"),
                        ("Access-Control-Allow-Origin", "*"),
                    ],
                )
                return sse.subscribe_sync()

            body = b""
            if method not in ("GET", "HEAD"):
                try:
                    length = int(environ.get("CONTENT_LENGTH") or 0)
                except ValueError:
                    length = 0
                if length > 0 and "wsgi.input" in environ:
                    body = environ["wsgi.input"].read(min(length, 65536))
            status, res_headers, out_body = router.handle(method, raw_url, headers, body)
            reason = _STATUS_PHRASES.get(status, f"{status} OK")
            start_response(reason, [(k, str(v)) for k, v in res_headers.items()])
            return [out_body]

        client_ip = headers.get("x-forwarded-for", "").split(",")[0].strip() or environ.get("REMOTE_ADDR")
        if engine:
            inspect_and_record_suspicious_request(engine, raw_url, headers, client_ip)

        trace_id = _resolve_trace_id(headers)
        t0 = time.perf_counter()
        status_holder = {"status": 200}
        emit_trace_headers = bool(engine and (engine.config["dashboard"].get("devtools") or {}).get("trace_headers", True))

        def wrapped_start_response(status_str: str, resp_headers: list[tuple[str, str]], exc_info: Any = None) -> Any:
            try:
                status_holder["status"] = int(str(status_str).split(" ", 1)[0])
            except Exception:
                pass
            if emit_trace_headers:
                resp_headers = list(resp_headers)
                existing_names = {k.lower() for k, _ in resp_headers}
                if "x-ivance-trace-id" not in existing_names:
                    resp_headers.append(("X-Ivance-Trace-Id", trace_id))
                if "x-ivance-runtime" not in existing_names:
                    resp_headers.append(("X-Ivance-Runtime", "pyivance"))
                if "access-control-expose-headers" not in existing_names:
                    resp_headers.append(("Access-Control-Expose-Headers", "X-Ivance-Trace-Id, X-Ivance-Runtime"))
            return start_response(status_str, resp_headers, exc_info)

        try:
            with run_with_trace_context(TraceContext(trace_id=trace_id, method=method, route=path)):
                result = self.wsgi_app(environ, wrapped_start_response)
                return list(result) if not hasattr(result, "close") else result
        except Exception as exc:
            status_holder["status"] = 500
            if engine:
                engine.capture_error(exc, {"framework": "flask", "method": method, "route": path})
            raise
        finally:
            if engine:
                dur_ms = (time.perf_counter() - t0) * 1000.0
                engine.record_request(
                    method=method,
                    path=raw_url,
                    route=path,
                    status_code=status_holder["status"],
                    duration_ms=dur_ms,
                    ip=client_ip,
                    trace_id=trace_id,
                )


def attach_flask(client: Any, app: Any) -> Any:
    """Wraps a Flask application's WSGI stack so telemetry & /_pyivance share Flask's port."""
    app.wsgi_app = PyivanceWSGIMiddleware(app.wsgi_app, client=client)
    return app
