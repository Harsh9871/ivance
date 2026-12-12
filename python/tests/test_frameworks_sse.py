import asyncio
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path

from pyivance import PyivanceClient
from pyivance.adapters.fastapi_adapter import PyivanceASGIMiddleware
from pyivance.adapters.flask_adapter import PyivanceWSGIMiddleware


class TestFrameworksAndSse(unittest.TestCase):
    def test_wsgi_flask_style_shared_port_and_sse_stream(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "config.pyivance.py").write_text(
                'CONFIG = {"app": {"name": "flask-demo"}, "dashboard": {"base_path": "/_mon"}}\n',
                encoding="utf-8",
            )
            client = PyivanceClient().init({"cwd": tmp})

            def sample_wsgi(environ, start_response):
                if environ["PATH_INFO"] == "/boom":
                    raise ValueError("Simulated WSGI crash")
                start_response("200 OK", [("Content-Type", "application/json")])
                return [b'{"ok":true}']

            wrapped = PyivanceWSGIMiddleware(sample_wsgi, client=client)
            try:
                # Normal request
                captured = {}

                def start_resp(status, headers, _exc=None):
                    captured["status"] = status
                    captured["headers"] = dict(headers)

                body = b"".join(wrapped({"PATH_INFO": "/hello", "REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp))
                self.assertEqual(captured["status"], "200 OK")
                self.assertEqual(body, b'{"ok":true}')

                # Unhandled exception tracked
                with self.assertRaises(ValueError):
                    wrapped({"PATH_INFO": "/boom", "REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp)
                client.flush()

                # Dashboard HTML served on same host port at /_mon
                dash_body = b"".join(wrapped({"PATH_INFO": "/_mon", "REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp)).decode("utf-8")
                self.assertIn("powered by pyivance - Raithatha Harsh", dash_body)

                # Shared API endpoint
                ov_bytes = b"".join(wrapped({"PATH_INFO": "/_mon/api/overview", "REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp))
                ov = json.loads(ov_bytes.decode("utf-8"))
                self.assertEqual(ov["metrics"]["totalRequests"], 2)
                self.assertEqual(ov["metrics"]["errorRequests"], 1)

                # Sync SSE generator yields connected + live update when flush fires
                sse_gen = iter(wrapped({"PATH_INFO": "/_mon/api/stream", "REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp))
                self.assertIn("text/event-stream", captured["headers"]["Content-Type"])
                first_chunk = next(sse_gen).decode("utf-8")
                self.assertIn("event: connected", first_chunk)

                client.info("trigger sse update")
                client.flush()
                second_chunk = next(sse_gen).decode("utf-8")
                self.assertIn("event: update", second_chunk)
            finally:
                client.shutdown()

    def test_asgi_fastapi_style_shared_port_and_async_sse(self) -> None:
        async def run_test() -> None:
            with tempfile.TemporaryDirectory() as tmp:
                Path(tmp, "config.pyivance.py").write_text(
                    'CONFIG = {"app": {"name": "fastapi-demo"}, "dashboard": {"base_path": "/_observe"}}\n',
                    encoding="utf-8",
                )
                client = PyivanceClient().init({"cwd": tmp})

                async def inner_asgi(scope, _receive, send):
                    await send({"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"application/json")]})
                    await send({"type": "http.response.body", "body": b'{"fastapi":true}', "more_body": False})

                mw = PyivanceASGIMiddleware(inner_asgi, client=client)
                try:
                    async def call(path: str, method: str = "GET"):
                        msgs = []
                        async def receive():
                            return {"type": "http.request", "body": b"", "more_body": False}
                        async def send(msg):
                            msgs.append(msg)
                        await mw({"type": "http", "method": method, "path": path, "query_string": b"", "headers": []}, receive, send)
                        return msgs

                    res = await call("/items")
                    self.assertEqual(res[0]["status"], 200)
                    client.flush()

                    ui_msgs = await call("/_observe")
                    self.assertEqual(ui_msgs[0]["status"], 200)
                    self.assertIn(b"powered by pyivance - Raithatha Harsh", ui_msgs[1]["body"])

                    api_msgs = await call("/_observe/api/overview")
                    ov = json.loads(api_msgs[1]["body"].decode("utf-8"))
                    self.assertEqual(ov["project"]["name"], "fastapi-demo")
                    self.assertEqual(ov["metrics"]["totalRequests"], 1)

                    # Async SSE test
                    sse_msgs = []
                    async def sse_receive():
                        return {"type": "http.request", "body": b"", "more_body": False}
                    done = asyncio.Event()
                    async def sse_send(msg):
                        sse_msgs.append(msg)
                        if len(sse_msgs) >= 3:
                            done.set()
                    task = asyncio.create_task(
                        mw({"type": "http", "method": "GET", "path": "/_observe/api/stream", "query_string": b"", "headers": []}, sse_receive, sse_send)
                    )
                    await asyncio.sleep(0.05)
                    client.info("async sse ping")
                    client.flush()
                    await asyncio.wait_for(done.wait(), timeout=2.0)
                    task.cancel()
                    try:
                        await task
                    except asyncio.CancelledError:
                        pass
                    joined = b"".join(m.get("body", b"") for m in sse_msgs[1:]).decode("utf-8")
                    self.assertIn("event: connected", joined)
                    self.assertIn("event: update", joined)
                finally:
                    client.shutdown()

        asyncio.run(run_test())

    def test_django_middleware_shared_port_routing(self) -> None:
        # Mock lightweight django.http classes to validate Django middleware contract cleanly
        fake_django = types.ModuleType("django")
        fake_http = types.ModuleType("django.http")

        class FakeHttpResponse:
            def __init__(self, content=b"", status=200, content_type=None):
                self.content = content if isinstance(content, (bytes, bytearray)) else str(content).encode("utf-8")
                self.status_code = status
                self.headers = {}
                if content_type:
                    self.headers["Content-Type"] = content_type
            def __setitem__(self, k, v):
                self.headers[k] = v

        class FakeStreamingHttpResponse(FakeHttpResponse):
            def __init__(self, streaming_content, content_type=None):
                super().__init__(b"", status=200, content_type=content_type)
                self.streaming_content = streaming_content

        fake_http.HttpResponse = FakeHttpResponse
        fake_http.StreamingHttpResponse = FakeStreamingHttpResponse
        fake_django.http = fake_http
        prev_dj, prev_http = sys.modules.get("django"), sys.modules.get("django.http")
        sys.modules["django"] = fake_django
        sys.modules["django.http"] = fake_http

        try:
            with tempfile.TemporaryDirectory() as tmp:
                Path(tmp, "config.pyivance.py").write_text(
                    'CONFIG = {"app": {"name": "django-shop"}, "dashboard": {"base_path": "/_dj"}}\n',
                    encoding="utf-8",
                )
                client = PyivanceClient().init({"cwd": tmp})
                MwCls = client.django()
                mw = MwCls(lambda req: FakeHttpResponse(b"ok", status=201))

                class FakeReq:
                    def __init__(self, path: str, method: str = "GET"):
                        self.path = path
                        self.method = method
                        self.headers = {}
                        self.META = {"REMOTE_ADDR": "127.0.0.1"}
                        self.GET = {}
                        self.body = b""
                    def get_full_path(self):
                        return self.path

                try:
                    r1 = mw(FakeReq("/orders"))
                    self.assertEqual(r1.status_code, 201)
                    client.flush()

                    ui = mw(FakeReq("/_dj"))
                    self.assertEqual(ui.status_code, 200)
                    self.assertIn(b"powered by pyivance - Raithatha Harsh", ui.content)

                    sse_resp = mw(FakeReq("/_dj/api/stream"))
                    self.assertIn("text/event-stream", sse_resp.headers["Content-Type"])
                    first = next(iter(sse_resp.streaming_content)).decode("utf-8")
                    self.assertIn("event: connected", first)
                finally:
                    client.shutdown()
        finally:
            if prev_dj is None:
                sys.modules.pop("django", None)
            else:
                sys.modules["django"] = prev_dj
            if prev_http is None:
                sys.modules.pop("django.http", None)
            else:
                sys.modules["django.http"] = prev_http

    def test_devtools_handshake_trace_lookup_and_optional_dotenv_secret(self) -> None:
        import os

        prev_env = os.environ.pop("IVANCE_SECRET", None)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                Path(tmp, ".env").write_text('IVANCE_SECRET="py-dev-secret-55"\n', encoding="utf-8")
                client = PyivanceClient().init({"cwd": tmp, "app": {"name": "py-devtools-app"}})

                def sample_wsgi(environ, start_response):
                    client.info("py trace log line")
                    client.track_query("pg_main", "SELECT id FROM invoices WHERE id = 9", 9.4)
                    start_response("200 OK", [("Content-Type", "application/json")])
                    return [b'{"ok":true}']

                wrapped = PyivanceWSGIMiddleware(sample_wsgi, client=client)
                try:
                    captured: dict[str, object] = {}

                    def start_resp(status, headers, _exc=None):
                        captured["status"] = status
                        captured["headers"] = {k.lower(): v for k, v in headers}

                    # Unauthenticated handshake reports authRequired=True, authenticated=False
                    hs_raw = b"".join(wrapped({"PATH_INFO": "/_pyivance/api/devtools/handshake", "REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp))
                    hs = json.loads(hs_raw.decode("utf-8"))
                    self.assertEqual(hs["runtime"], "pyivance")
                    self.assertEqual(hs["authRequired"], True)
                    self.assertEqual(hs["authenticated"], False)

                    # Protected API rejects missing secret
                    unauth_raw = b"".join(wrapped({"PATH_INFO": "/_pyivance/api/overview", "REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp))
                    self.assertTrue(str(captured["status"]).startswith("401"))
                    self.assertIn("Unauthorized", unauth_raw.decode("utf-8"))

                    # Request returns X-Ivance-Trace-Id + X-Ivance-Runtime
                    b"".join(wrapped({"PATH_INFO": "/invoices", "REQUEST_METHOD": "GET", "QUERY_STRING": ""}, start_resp))
                    hdrs = captured["headers"]
                    assert isinstance(hdrs, dict)
                    trace_id = hdrs.get("x-ivance-trace-id")
                    self.assertTrue(trace_id and len(trace_id) >= 8)
                    self.assertEqual(hdrs.get("x-ivance-runtime"), "pyivance")
                    client.flush()

                    # Authenticated trace lookup via X-Ivance-Secret
                    trace_raw = b"".join(
                        wrapped(
                            {
                                "PATH_INFO": f"/_pyivance/api/traces/{trace_id}",
                                "REQUEST_METHOD": "GET",
                                "QUERY_STRING": "",
                                "HTTP_X_IVANCE_SECRET": "py-dev-secret-55",
                            },
                            start_resp,
                        )
                    )
                    self.assertTrue(str(captured["status"]).startswith("200"))
                    trace_data = json.loads(trace_raw.decode("utf-8"))
                    self.assertEqual(trace_data["traceId"], trace_id)
                    self.assertEqual(trace_data["runtime"], "pyivance")
                    self.assertEqual(trace_data["request"]["path"], "/invoices")
                    self.assertTrue(any(l["message"] == "py trace log line" for l in trace_data["logs"]))
                    self.assertTrue(any(q["connectionName"] == "pg_main" for q in trace_data["dbQueries"]))
                finally:
                    client.shutdown()

            # Opt-in auto_generate_secret writes .env when secret is absent
            os.environ.pop("IVANCE_SECRET", None)
            with tempfile.TemporaryDirectory() as tmp2:
                client2 = PyivanceClient().init(
                    {
                        "cwd": tmp2,
                        "app": {"name": "auto-secret-py"},
                        "dashboard": {"devtools": {"auto_generate_secret": True}},
                    }
                )
                try:
                    env_text = Path(tmp2, ".env").read_text(encoding="utf-8")
                    self.assertIn("IVANCE_SECRET=iv_", env_text)
                finally:
                    client2.shutdown()
        finally:
            os.environ.pop("IVANCE_SECRET", None)
            if prev_env is not None:
                os.environ["IVANCE_SECRET"] = prev_env

    def test_slow_query_route_trace_attribution_and_sqlite_migration(self) -> None:
        import sqlite3
        from pyivance.core.context import TraceContext, run_with_trace_context
        from pyivance.storage.sqlite_adapter import SqliteStorageAdapter

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp, "legacy.db")
            # Simulate an existing pre-5.0.1 SQLite schema without route/method/trace_id
            conn = sqlite3.connect(str(db_path))
            conn.execute(
                """
                CREATE TABLE nw_db_slow_queries (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    connection_name TEXT NOT NULL,
                    timestamp INTEGER NOT NULL,
                    fingerprint TEXT NOT NULL,
                    duration_ms REAL NOT NULL
                )
                """
            )
            conn.commit()
            conn.close()

            client = PyivanceClient().init(
                {
                    "cwd": tmp,
                    "storage": {"path": str(db_path)},
                    "database": {"slow_query_ms": 50, "log_queries": False},
                }
            )
            try:
                assert isinstance(client._engine.storage, SqliteStorageAdapter)
                with run_with_trace_context(
                    TraceContext(
                        trace_id="tr-py-slow-1",
                        method="POST",
                        route="/checkout/:id",
                    )
                ):
                    client._engine.record_db_slow_query(
                        "pg_checkout",
                        "UPDATE invoices SET paid = 1 WHERE id = $1",
                        145.5,
                    )

                client.flush()
                slow_rows = client._engine.storage.query_db_slow_queries(trace_id="tr-py-slow-1")
                self.assertEqual(len(slow_rows), 1)
                self.assertEqual(slow_rows[0]["route"], "/checkout/:id")
                self.assertEqual(slow_rows[0]["method"], "POST")
                self.assertEqual(slow_rows[0]["traceId"], "tr-py-slow-1")

                # Verify /api/traces/:trace_id falls back to slow queries when log_queries is False
                status, _headers, raw_body = client._router.handle(
                    "GET", "/_pyivance/api/traces/tr-py-slow-1", {}
                )
                self.assertEqual(status, 200)
                trace_payload = json.loads(raw_body.decode("utf-8"))
                self.assertEqual(trace_payload["traceId"], "tr-py-slow-1")
                self.assertEqual(len(trace_payload["dbQueries"]), 1)
                self.assertEqual(trace_payload["dbQueries"][0]["route"], "/checkout/:id")
                self.assertEqual(trace_payload["dbQueries"][0]["method"], "POST")
            finally:
                client.shutdown()


if __name__ == "__main__":
    unittest.main()
