import datetime
import json
import os
import re
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
from pathlib import Path

from pyivance import PyivanceClient
from pyivance.adapters.postgres_monitor import PostgresMonitorAdapter
from pyivance.config.loader import load_and_resolve_config, parse_duration_ms, sanitize_config_for_display
from pyivance.dashboard.renderer import render_dashboard_html


class TestCoreAndStorage(unittest.TestCase):
    def test_postgres_monitor_graceful_status(self) -> None:
        adapter = PostgresMonitorAdapter("unreachable", {"type": "postgres", "host": "127.0.0.1", "port": 1, "database": "x"})
        stats = adapter.collect_stats()
        self.assertEqual(stats["metric"]["status"], "down")
        self.assertEqual(stats["metric"]["connection_name"], "unreachable")
    def test_config_pyivance_discovery_and_redaction(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            os.environ["PYIV_TEST_SECRET"] = "top-secret-99"
            Path(tmp, "config.pyivance.py").write_text(
                'CONFIG = {\n'
                '  "app": {"name": "py-shop", "environment": "production"},\n'
                '  "dashboard": {"base_path": "/_telemetry", "auth": {"api_key": "env:PYIV_TEST_SECRET"}},\n'
                '  "monitoring": {"analytics": True, "jobs": True, "server": True},\n'
                '}\n',
                encoding="utf-8",
            )
            cfg = load_and_resolve_config(cwd=tmp)
            self.assertEqual(cfg["app"]["name"], "py-shop")
            self.assertEqual(cfg["dashboard"]["base_path"], "/_telemetry")
            self.assertEqual(cfg["dashboard"]["auth"]["api_key"], "top-secret-99")
            sanitized = sanitize_config_for_display(cfg)
            self.assertEqual(sanitized["dashboard"]["auth"]["api_key"], "[REDACTED]")

    def test_html_template_renders_bento_glass_and_watermark(self) -> None:
        html = render_dashboard_html("/_pyivance", "shop-api")
        self.assertIn("Pyivance · shop-api", html)
        self.assertIn("powered by pyivance - Raithatha Harsh", html)
        self.assertIn("bento-grid", html)
        self.assertIn("backdrop-filter: blur(", html)
        self.assertIn("justify-content: center", html)
        self.assertIn("height: 100dvh", html)

    def test_full_telemetry_and_dbapi_query_logging(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            client = PyivanceClient().init(
                {
                    "cwd": tmp,
                    "app": {"name": "core-unit", "environment": "test"},
                    "monitoring": {"analytics": True, "jobs": True, "server": True, "security": True},
                    "database": {"sqlite_app": {"type": "sqlite", "slow_query_threshold_ms": 50}},
                }
            )
            try:
                raw_conn = sqlite3.connect(":memory:")
                db = client.instrument_db("sqlite_app", raw_conn)
                db.execute("CREATE TABLE items (id INTEGER PRIMARY KEY, price INTEGER)")
                db.execute("INSERT INTO items (price) VALUES (?)", (199,))
                client.track_query("sqlite_app", "SELECT * FROM items WHERE price > 100", 75.5)

                client.track_visitor("v1", "s1", path="/landing")
                client.track_event("signup", visitor_id="v1", session_id="s1")
                client.track_conversion("purchase", visitor_id="v1", session_id="s1", value=199.0)
                client.track_job("mail.send", lambda: "ok", queue_name="mail")
                client.increment("orders.count", 1)
                client.record_failed_login(actor="alice", ip="10.0.0.1", path="/login")
                client.capture_error(RuntimeError("Payment failed"))
                client.flush()

                eng = client.get_engine()
                assert eng is not None
                logs = eng.storage.query_logs()
                self.assertEqual(logs["total"], 3)
                slow = eng.storage.query_db_slow_queries()
                self.assertEqual(len(slow), 1)
                self.assertEqual(slow[0]["fingerprint"], "SELECT * FROM items WHERE price > ?")

                analytics = eng.storage.query_analytics(funnel_steps=["/landing", "signup", "purchase"])
                self.assertEqual(analytics["conversions"], 1)
                self.assertEqual(analytics["funnel"][2]["conversionPercent"], 100.0)

                jobs = eng.storage.query_jobs()
                self.assertEqual(jobs["completed"], 1)

                errs = eng.storage.query_errors()
                self.assertEqual(errs["total"], 1)
                gid = errs["items"][0]["id"]
                self.assertTrue(eng.storage.update_error_status(gid, "resolved"))
            finally:
                client.shutdown()

    def test_month_retention_persistent_logs_pagination_and_ui_script(self) -> None:
        self.assertEqual(parse_duration_ms("3mo"), 3 * 30 * 86400 * 1000)

        html = render_dashboard_html("/_pyivance", "shop-api")
        self.assertIn("Last 30d", html)
        self.assertIn("All Time", html)
        self.assertIn("renderPager", html)
        m = re.search(r"<script>([\s\S]*?)</script>", html)
        self.assertIsNotNone(m)
        if shutil.which("node"):
            subprocess.run(["node", "-e", "new Function(process.argv[1])", m.group(1)], check=True)

        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "config.pyivance.py").write_text(
                'CONFIG = {\n'
                '  "app": {"name": "month-retain", "environment": "production"},\n'
                '  "storage": {"retention_months": 6, "persist_logs": True},\n'
                '}\n',
                encoding="utf-8",
            )
            client = PyivanceClient().init({"cwd": tmp})
            try:
                eng = client.get_engine()
                assert eng is not None
                self.assertEqual(eng.config["storage"]["retention_months"], 6)
                self.assertEqual(eng.config["storage"]["retention"], "6mo")
                self.assertEqual(eng.config["storage"]["retention_ms"], 6 * 30 * 86400 * 1000)

                for idx in range(5):
                    client.info(f"persistent message #{idx}")
                    client.track_query("bjv_test", f"SELECT {idx} FROM orders", 15.0 + idx)
                client.flush()

                now_dt = datetime.datetime.now(datetime.timezone.utc)
                cur_file = Path(eng.config["storage"]["logs_dir"]) / f"app-{now_dt.year:04d}-{now_dt.month:02d}.ndjson"
                self.assertTrue(cur_file.exists())
                self.assertIn("persistent message #4", cur_file.read_text(encoding="utf-8"))

                expired_file = Path(eng.config["storage"]["logs_dir"]) / "app-2020-01.ndjson"
                expired_file.write_text('{"level":"info","message":"expired"}\n', encoding="utf-8")
                cleanup = eng.run_retention_cleanup()
                self.assertEqual(cleanup["deletedLogFiles"], 1)
                self.assertFalse(expired_file.exists())
                self.assertTrue(cur_file.exists())

                assert client._router is not None
                s_all, _h, raw_all_logs = client._router.handle("GET", "/_pyivance/api/logs?limit=20&offset=0", {})
                self.assertEqual(s_all, 200)
                all_logs = json.loads(raw_all_logs.decode("utf-8"))

                status, _hdrs, raw_logs = client._router.handle("GET", "/_pyivance/api/logs?limit=2&offset=2", {})
                self.assertEqual(status, 200)
                logs_payload = json.loads(raw_logs.decode("utf-8"))
                self.assertEqual(logs_payload["total"], all_logs["total"])
                self.assertGreaterEqual(logs_payload["total"], 5)
                self.assertEqual(logs_payload["limit"], 2)
                self.assertEqual(logs_payload["offset"], 2)
                self.assertEqual(len(logs_payload["items"]), 2)
                self.assertEqual(
                    [x["id"] for x in logs_payload["items"]],
                    [x["id"] for x in all_logs["items"][2:4]],
                )

                s_db_all, _h2, raw_db_all = client._router.handle("GET", "/_pyivance/api/databases?limit=20&offset=0", {})
                self.assertEqual(s_db_all, 200)
                all_dbs = json.loads(raw_db_all.decode("utf-8"))

                status, _hdrs, raw_dbs = client._router.handle("GET", "/_pyivance/api/databases?limit=2&offset=1", {})
                self.assertEqual(status, 200)
                db_payload = json.loads(raw_dbs.decode("utf-8"))
                self.assertEqual(db_payload["queryLogsTotal"], 5)
                self.assertEqual(db_payload["queryLogsLimit"], 2)
                self.assertEqual(db_payload["queryLogsOffset"], 1)
                self.assertEqual(len(db_payload["queryLogs"]), 2)
                self.assertEqual(
                    [x["id"] for x in db_payload["queryLogs"]],
                    [x["id"] for x in all_dbs["queryLogs"][1:3]],
                )
            finally:
                client.shutdown()


if __name__ == "__main__":
    unittest.main()
