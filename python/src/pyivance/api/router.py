from __future__ import annotations

import json
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

from ..config.loader import sanitize_config_for_display
from ..dashboard.renderer import render_dashboard_html
from .auth import is_authorized_request

_CORS_ALLOW_HEADERS = "Content-Type, Authorization, X-Pyivance-Key, X-NodeWatch-Key, X-Ivance-Key, X-Ivance-Secret, X-Ivance-Trace-Id"
_PYIVANCE_VERSION = "5.0.1"


def _parse_int(val: str | None) -> int | None:
    if not val:
        return None
    try:
        return int(float(val))
    except ValueError:
        return None


def _json_res(status: int, data: Any, extra_headers: dict[str, str] | None = None) -> tuple[int, dict[str, str], bytes]:
    headers = {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "access-control-allow-origin": "*",
        "access-control-allow-headers": _CORS_ALLOW_HEADERS,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-expose-headers": "X-Ivance-Trace-Id, X-Ivance-Runtime",
    }
    if extra_headers:
        headers.update(extra_headers)
    return status, headers, json.dumps(data).encode("utf-8")


class DashboardRouter:
    """Framework-agnostic router handling HTML UI shell & JSON telemetry API endpoints."""

    def __init__(self, engine: Any, health_collector: Any) -> None:
        self.engine = engine
        self.health_collector = health_collector

    def is_dashboard_path(self, pathname: str) -> bool:
        bp = self.engine.config["dashboard"]["base_path"]
        return pathname == bp or pathname.startswith(f"{bp}/")

    def is_sse_path(self, pathname: str) -> bool:
        bp = self.engine.config["dashboard"]["base_path"]
        prefix = "" if bp == "/" else bp
        return pathname == f"{prefix}/api/stream"

    def handle(self, method: str, raw_url: str, headers: dict[str, str], body: bytes | str = b"") -> tuple[int, dict[str, str], bytes]:
        dash = self.engine.config["dashboard"]
        if not dash["enabled"] or dash["mode"] == "disabled":
            return _json_res(404, {"error": "Pyivance dashboard and API are disabled."})

        if method.upper() == "OPTIONS":
            return 204, {
                "access-control-allow-origin": "*",
                "access-control-allow-headers": _CORS_ALLOW_HEADERS,
                "access-control-allow-methods": "GET, POST, OPTIONS",
                "access-control-expose-headers": "X-Ivance-Trace-Id, X-Ivance-Runtime",
            }, b""

        parsed = urlsplit(raw_url)
        bp = dash["base_path"]
        rel = parsed.path
        if rel.startswith(bp):
            rel = rel[len(bp):] or "/"
        sp = {k: v[0] for k, v in parse_qs(parsed.query).items() if v}

        if rel in ("", "/"):
            if dash["mode"] == "api":
                return _json_res(404, {"error": "Built-in dashboard UI is disabled in api mode."})
            auth_cfg = dash.get("auth")
            if auth_cfg and auth_cfg.get("username") and auth_cfg.get("password") and not (auth_cfg.get("api_key") or auth_cfg.get("apiKey")):
                ok, _ = is_authorized_request(headers, sp.get("apiKey"), auth_cfg)
                if not ok:
                    return 401, {"www-authenticate": 'Basic realm="Pyivance Dashboard"', "content-type": "text/plain"}, b"Unauthorized"
            html_out = render_dashboard_html(bp, self.engine.config["app"]["name"], dash["watermark"])
            return 200, {"content-type": "text/html; charset=utf-8", "cache-control": "no-store"}, html_out.encode("utf-8")

        if not rel.startswith("/api"):
            return _json_res(404, {"error": "Not found"})

        secret_param = sp.get("apiKey") or sp.get("secret")
        auth_cfg = dash.get("auth")
        dt_cfg = dash.get("devtools") or {}

        if rel == "/api/devtools/handshake":
            hs_ok, _ = is_authorized_request(headers, secret_param, auth_cfg, dt_cfg)
            auth_required = bool(
                (auth_cfg and (auth_cfg.get("api_key") or auth_cfg.get("apiKey") or (auth_cfg.get("username") and auth_cfg.get("password"))))
                or dt_cfg.get("secret")
            )
            return _json_res(
                200,
                {
                    "ok": True,
                    "runtime": "pyivance",
                    "version": _PYIVANCE_VERSION,
                    "appName": self.engine.config["app"]["name"],
                    "environment": self.engine.config["app"]["environment"],
                    "projectId": self.engine.config["app"]["project_id"],
                    "basePath": bp,
                    "authRequired": auth_required,
                    "secretEnvVar": "IVANCE_SECRET",
                    "traceHeaders": bool(dt_cfg.get("trace_headers", True)),
                    "authenticated": hs_ok,
                },
            )

        ok, challenge = is_authorized_request(headers, secret_param, auth_cfg, dt_cfg)
        if not ok:
            return _json_res(401, {"error": "Unauthorized"}, {"www-authenticate": 'Basic realm="Pyivance API"'} if challenge else None)

        api_path = rel[4:] or "/"
        project_id = sp.get("projectId") or self.engine.config["app"]["project_id"]
        from_ts = _parse_int(sp.get("from"))
        to_ts = _parse_int(sp.get("to"))
        limit = _parse_int(sp.get("limit")) or 100
        offset = _parse_int(sp.get("offset")) or 0
        st = self.engine.storage

        if api_path == "/health":
            return _json_res(200, {"status": "ok", "live": self.health_collector.get_live_status(), "internal": self.engine.get_internal_stats()})

        if api_path == "/projects":
            return _json_res(200, {"projects": st.list_projects()})

        if api_path == "/overview":
            projects = st.list_projects()
            proj = next((p for p in projects if p["id"] == project_id), projects[0] if projects else None)
            metrics = st.query_metrics(project_id, from_ts, to_ts)
            errs = st.query_errors(project_id=project_id, from_ts=from_ts, to_ts=to_ts, limit=5)
            dbs = st.query_db_metrics(project_id=project_id, limit=10)
            return _json_res(200, {"project": proj, "metrics": metrics, "recentErrors": errs["items"], "databases": dbs, "health": {"live": self.health_collector.get_live_status()}})

        if api_path == "/requests":
            return _json_res(
                200,
                st.query_requests(
                    project_id=project_id,
                    from_ts=from_ts,
                    to_ts=to_ts,
                    limit=limit,
                    offset=offset,
                    method=sp.get("method"),
                    min_status=_parse_int(sp.get("minStatus")),
                    path_contains=sp.get("path"),
                    slow_only=sp.get("slowOnly") == "true",
                ),
            )

        if api_path == "/logs":
            return _json_res(
                200,
                st.query_logs(
                    project_id=project_id,
                    from_ts=from_ts,
                    to_ts=to_ts,
                    limit=limit,
                    offset=offset,
                    level=sp.get("level"),
                    search=sp.get("search"),
                    trace_id=sp.get("traceId"),
                ),
            )

        if api_path == "/errors":
            return _json_res(
                200,
                st.query_errors(
                    project_id=project_id,
                    from_ts=from_ts,
                    to_ts=to_ts,
                    limit=_parse_int(sp.get("limit")) or 50,
                    offset=offset,
                    status=sp.get("status"),
                    search=sp.get("search"),
                ),
            )

        if api_path.startswith("/errors/") and api_path.endswith("/status") and method.upper() == "POST":
            group_id = api_path[len("/errors/"):-len("/status")]
            try:
                raw_text = body.decode("utf-8") if isinstance(body, (bytes, bytearray)) else str(body)
                payload = json.loads(raw_text) if raw_text else {}
            except Exception:
                payload = {}
            new_status = payload.get("status")
            if new_status not in ("open", "resolved", "ignored"):
                return _json_res(400, {"error": "Invalid status"})
            updated = st.update_error_status(group_id, new_status)
            return _json_res(200 if updated else 404, {"id": group_id, "status": new_status} if updated else {"error": "Not found"})

        if api_path == "/databases":
            conn_name = sp.get("connectionName")
            q_limit = min(limit, 200)
            q_offset = offset
            metrics = st.query_db_metrics(project_id=project_id, from_ts=from_ts, to_ts=to_ts, limit=limit)
            slow = st.query_db_slow_queries(project_id=project_id, from_ts=from_ts, to_ts=to_ts, limit=limit)
            logs_res = st.query_logs(
                project_id=project_id,
                from_ts=from_ts,
                to_ts=to_ts,
                limit=q_limit,
                offset=q_offset,
                search=f"[DB:{conn_name}]" if conn_name else "[DB:",
            )
            q_logs = [
                {
                    "id": l["id"],
                    "timestamp": l["timestamp"],
                    "level": l["level"],
                    "connectionName": (l.get("meta") or {}).get("connectionName", ""),
                    "fingerprint": (l.get("meta") or {}).get("fingerprint", l["message"]),
                    "durationMs": (l.get("meta") or {}).get("durationMs", 0),
                    "slow": bool((l.get("meta") or {}).get("slow", False)),
                    "ok": (l.get("meta") or {}).get("ok", True) is not False,
                    "traceId": l.get("traceId"),
                }
                for l in logs_res["items"]
                if (l.get("meta") or {}).get("kind") == "db_query"
            ]
            return _json_res(
                200,
                {
                    "metrics": metrics,
                    "slowQueries": slow,
                    "queryLogs": q_logs,
                    "queryLogsTotal": logs_res["total"],
                    "queryLogsLimit": logs_res["limit"],
                    "queryLogsOffset": logs_res["offset"],
                },
            )

        if api_path == "/server":
            hist = st.query_system_metrics(project_id=project_id, from_ts=from_ts, to_ts=to_ts, limit=limit)
            return _json_res(200, {"latest": hist[0] if hist else None, "history": list(reversed(hist))})

        if api_path == "/jobs":
            return _json_res(200, st.query_jobs(project_id=project_id, from_ts=from_ts, to_ts=to_ts, status=sp.get("status"), limit=limit))

        if api_path == "/traces" or api_path.startswith("/traces/"):
            trace_id = (unquote(api_path[len("/traces/"):]) if api_path.startswith("/traces/") else (sp.get("traceId") or "")).strip()
            if not trace_id:
                return _json_res(400, {"error": "Missing traceId"})
            req_res = st.query_requests(project_id=project_id, trace_id=trace_id, limit=20)
            log_res = st.query_logs(project_id=project_id, trace_id=trace_id, limit=200)
            err_events = st.query_error_events_by_trace_id(trace_id, project_id)
            db_queries = [
                {
                    "id": l["id"],
                    "timestamp": l["timestamp"],
                    "level": l["level"],
                    "connectionName": (l.get("meta") or {}).get("connectionName", ""),
                    "fingerprint": (l.get("meta") or {}).get("fingerprint", l["message"]),
                    "durationMs": (l.get("meta") or {}).get("durationMs", 0),
                    "slow": bool((l.get("meta") or {}).get("slow", False)),
                    "ok": (l.get("meta") or {}).get("ok", True) is not False,
                    "error": (l.get("meta") or {}).get("error") if isinstance((l.get("meta") or {}).get("error"), str) else None,
                    "route": (l.get("meta") or {}).get("route") if isinstance((l.get("meta") or {}).get("route"), str) else None,
                    "method": (l.get("meta") or {}).get("method") if isinstance((l.get("meta") or {}).get("method"), str) else None,
                    "traceId": l.get("traceId"),
                }
                for l in log_res["items"]
                if (l.get("meta") or {}).get("kind") == "db_query"
            ]
            if not db_queries:
                slow_rows = st.query_db_slow_queries(project_id=project_id, trace_id=trace_id, limit=100)
                db_queries = [
                    {
                        "id": sq["id"],
                        "timestamp": sq["timestamp"],
                        "level": "warn",
                        "connectionName": sq["connectionName"],
                        "fingerprint": sq["fingerprint"],
                        "durationMs": sq["durationMs"],
                        "slow": True,
                        "ok": True,
                        "route": sq.get("route"),
                        "method": sq.get("method"),
                        "traceId": sq.get("traceId"),
                    }
                    for sq in slow_rows
                ]
            app_logs = [l for l in log_res["items"] if (l.get("meta") or {}).get("kind") != "db_query"]
            return _json_res(
                200,
                {
                    "traceId": trace_id,
                    "runtime": "pyivance",
                    "request": req_res["items"][0] if req_res["items"] else None,
                    "requests": req_res["items"],
                    "logs": app_logs,
                    "dbQueries": db_queries,
                    "errors": err_events,
                },
            )

        if api_path == "/analytics":
            steps_raw = sp.get("steps", "")
            steps = [s.strip() for s in steps_raw.split(",") if s.strip()]
            return _json_res(200, st.query_analytics(project_id=project_id, from_ts=from_ts, to_ts=to_ts, funnel_steps=steps))

        if api_path == "/custom-metrics":
            return _json_res(200, st.query_custom_metrics(project_id=project_id, from_ts=from_ts, to_ts=to_ts, metric_type=sp.get("type")))

        if api_path == "/security":
            return _json_res(200, {"events": st.query_security_events(project_id=project_id, from_ts=from_ts, to_ts=to_ts, limit=limit)})

        if api_path == "/alerts":
            return _json_res(200, {"alerts": st.query_alerts(project_id=project_id, status=sp.get("status"), limit=limit)})

        if api_path == "/config":
            return _json_res(200, sanitize_config_for_display(self.engine.config))

        return _json_res(404, {"error": f"Unknown Pyivance API endpoint: {api_path}"})
