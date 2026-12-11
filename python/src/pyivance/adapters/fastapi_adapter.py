from __future__ import annotations

import json
import re
import time
import uuid
from typing import Any, Awaitable, Callable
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


def _scope_headers(scope: dict[str, Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for raw_k, raw_v in scope.get("headers") or []:
        out[raw_k.decode("latin1").lower()] = raw_v.decode("latin1")
    return out


class PyivanceASGIMiddleware:
    """Pure ASGI middleware for FastAPI sharing the app port and streaming async SSE cleanly."""

    def __init__(self, app: Callable[..., Awaitable[Any]], *, client: Any = None) -> None:
        self.app = app
        self.client = client

    def _resolve_client(self) -> Any:
        if self.client is not None:
            return self.client
        from .. import default_client

        return default_client

    async def __call__(self, scope: dict[str, Any], receive: Callable[..., Awaitable[Any]], send: Callable[..., Awaitable[Any]]) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        client = self._resolve_client()
        engine = client.ensure_initialized()
        router = client.get_router()
        sse = client.get_sse_manager()
        path = scope.get("path") or "/"
        qs_bytes = scope.get("query_string") or b""
        query_str = qs_bytes.decode("latin1")
        raw_url = f"{path}?{query_str}" if query_str else path
        headers = _scope_headers(scope)
        method = str(scope.get("method") or "GET").upper()

        if engine and router and engine.config["dashboard"]["enabled"] and router.is_dashboard_path(path):
            if sse and method == "GET" and router.is_sse_path(path):
                sp = {k: v[0] for k, v in parse_qs(query_str).items() if v}
                ok, challenge = is_authorized_request(
                    headers,
                    sp.get("apiKey") or sp.get("secret"),
                    engine.config["dashboard"].get("auth"),
                    engine.config["dashboard"].get("devtools"),
                )
                if not ok:
                    hdrs = [(b"content-type", b"application/json; charset=utf-8")]
                    if challenge:
                        hdrs.append((b"www-authenticate", b'Basic realm="Pyivance SSE"'))
                    await send({"type": "http.response.start", "status": 401, "headers": hdrs})
                    await send({"type": "http.response.body", "body": json.dumps({"error": "Unauthorized"}).encode("utf-8"), "more_body": False})
                    return

                await send(
                    {
                        "type": "http.response.start",
                        "status": 200,
                        "headers": [
                            (b"content-type", b"text/event-stream; charset=utf-8"),
                            (b"cache-control", b"no-cache, no-transform"),
                            (b"connection", b"keep-alive"),
                            (b"x-accel-buffering", b"no"),
                            (b"access-control-allow-origin", b"*"),
                        ],
                    }
                )
                async for chunk in sse.subscribe_async():
                    await send({"type": "http.response.body", "body": chunk, "more_body": True})
                await send({"type": "http.response.body", "body": b"", "more_body": False})
                return

            chunks: list[bytes] = []
            if method not in ("GET", "HEAD"):
                while True:
                    msg = await receive()
                    chunks.append(msg.get("body") or b"")
                    if not msg.get("more_body", False):
                        break
            status, res_headers, body = router.handle(method, raw_url, headers, b"".join(chunks))
            raw_hdrs = [(k.lower().encode("latin1"), str(v).encode("latin1")) for k, v in res_headers.items()]
            await send({"type": "http.response.start", "status": status, "headers": raw_hdrs})
            await send({"type": "http.response.body", "body": body, "more_body": False})
            return

        client_info = scope.get("client")
        client_ip = headers.get("x-forwarded-for", "").split(",")[0].strip() or (client_info[0] if client_info else None)
        if engine:
            inspect_and_record_suspicious_request(engine, raw_url, headers, client_ip)

        trace_id = _resolve_trace_id(headers)
        t0 = time.perf_counter()
        status_holder = {"status": 200}
        emit_trace_headers = bool(engine and (engine.config["dashboard"].get("devtools") or {}).get("trace_headers", True))

        async def wrapped_send(msg: dict[str, Any]) -> None:
            if msg.get("type") == "http.response.start":
                status_holder["status"] = int(msg.get("status", 200))
                if emit_trace_headers:
                    hdrs = list(msg.get("headers") or [])
                    lower_names = {k.lower() for k, _ in hdrs}
                    if b"x-ivance-trace-id" not in lower_names:
                        hdrs.append((b"x-ivance-trace-id", trace_id.encode("latin1")))
                    if b"x-ivance-runtime" not in lower_names:
                        hdrs.append((b"x-ivance-runtime", b"pyivance"))
                    if b"access-control-expose-headers" not in lower_names:
                        hdrs.append((b"access-control-expose-headers", b"X-Ivance-Trace-Id, X-Ivance-Runtime"))
                    msg = {**msg, "headers": hdrs}
            await send(msg)

        try:
            with run_with_trace_context(TraceContext(trace_id=trace_id, method=method, route=path)):
                await self.app(scope, receive, wrapped_send)
        except Exception as exc:
            status_holder["status"] = 500
            if engine:
                engine.capture_error(exc, {"framework": "fastapi", "method": method, "route": path})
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


def attach_fastapi(client: Any, app: Any) -> Any:
    """Attaches Pyivance middleware cleanly to a FastAPI app sharing its host port."""
    app.add_middleware(PyivanceASGIMiddleware, client=client)
    return app
