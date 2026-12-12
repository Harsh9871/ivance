from __future__ import annotations

import json
import math
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, max(0, math.ceil((pct / 100.0) * len(sorted_vals)) - 1))
    return round(sorted_vals[idx], 2)


class SqliteStorageAdapter:
    """Lightweight stdlib SQLite storage adapter matching the shared Nodivance API contract."""

    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        self._lock = threading.RLock()
        self._conn: sqlite3.Connection | None = None

    def init(self) -> None:
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS nw_projects (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                environment TEXT NOT NULL,
                server_id TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                last_seen_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS nw_request_logs (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                method TEXT NOT NULL,
                path TEXT NOT NULL,
                route TEXT,
                status_code INTEGER NOT NULL,
                duration_ms REAL NOT NULL,
                is_slow INTEGER NOT NULL,
                bytes_out INTEGER,
                trace_id TEXT,
                ip_hash TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_req_proj_ts ON nw_request_logs (project_id, timestamp DESC);

            CREATE TABLE IF NOT EXISTS nw_app_logs (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                level TEXT NOT NULL,
                message TEXT NOT NULL,
                meta_json TEXT,
                trace_id TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_log_proj_ts ON nw_app_logs (project_id, timestamp DESC);

            CREATE TABLE IF NOT EXISTS nw_error_groups (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                fingerprint TEXT NOT NULL,
                name TEXT NOT NULL,
                message TEXT NOT NULL,
                occurrence_count INTEGER NOT NULL DEFAULT 1,
                first_seen_at INTEGER NOT NULL,
                last_seen_at INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'open',
                latest_stack_trace TEXT,
                latest_context_json TEXT,
                UNIQUE(project_id, fingerprint)
            );
            CREATE TABLE IF NOT EXISTS nw_error_events (
                id TEXT PRIMARY KEY,
                group_id TEXT NOT NULL,
                project_id TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                stack_trace TEXT,
                context_json TEXT,
                trace_id TEXT
            );
            CREATE TABLE IF NOT EXISTS nw_db_metrics (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                connection_name TEXT NOT NULL,
                db_type TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                status TEXT NOT NULL,
                latency_ms REAL NOT NULL,
                active_connections INTEGER,
                idle_connections INTEGER,
                max_connections INTEGER,
                db_size_bytes INTEGER,
                active_locks INTEGER,
                deadlocks INTEGER,
                error TEXT
            );
            CREATE TABLE IF NOT EXISTS nw_db_slow_queries (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                connection_name TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                fingerprint TEXT NOT NULL,
                duration_ms REAL NOT NULL,
                route TEXT,
                method TEXT,
                trace_id TEXT
            );
            CREATE TABLE IF NOT EXISTS nw_health_snapshots (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                uptime_sec INTEGER NOT NULL,
                rss_bytes INTEGER NOT NULL,
                heap_used_bytes INTEGER NOT NULL,
                event_loop_lag_ms REAL NOT NULL,
                cpu_user_us INTEGER NOT NULL,
                cpu_system_us INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS nw_system_metrics (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                server_id TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                cpu_percent REAL NOT NULL,
                load_1m REAL NOT NULL,
                load_5m REAL NOT NULL,
                load_15m REAL NOT NULL,
                mem_total_bytes INTEGER NOT NULL,
                mem_used_bytes INTEGER NOT NULL,
                mem_percent REAL NOT NULL,
                disk_total_bytes INTEGER NOT NULL,
                disk_used_bytes INTEGER NOT NULL,
                disk_percent REAL NOT NULL,
                disk_read_bytes_sec REAL NOT NULL,
                disk_write_bytes_sec REAL NOT NULL,
                net_rx_bytes_sec REAL NOT NULL,
                net_tx_bytes_sec REAL NOT NULL,
                process_count INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS nw_job_events (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                job_name TEXT NOT NULL,
                job_id TEXT NOT NULL,
                queue_name TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                status TEXT NOT NULL,
                duration_ms REAL,
                attempts INTEGER NOT NULL,
                error_message TEXT,
                meta_json TEXT
            );
            CREATE TABLE IF NOT EXISTS nw_analytics_events (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                visitor_id TEXT NOT NULL,
                session_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                event_name TEXT NOT NULL,
                path TEXT,
                referrer TEXT,
                value REAL,
                meta_json TEXT,
                timestamp INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS nw_custom_metrics (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                name TEXT NOT NULL,
                metric_type TEXT NOT NULL,
                value REAL NOT NULL,
                tags_json TEXT,
                timestamp INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS nw_security_events (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                actor TEXT,
                ip_hash TEXT,
                path TEXT,
                details_json TEXT,
                timestamp INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS nw_alert_records (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                rule_name TEXT NOT NULL,
                severity TEXT NOT NULL,
                metric TEXT NOT NULL,
                value REAL NOT NULL,
                threshold REAL NOT NULL,
                message TEXT NOT NULL,
                channels_json TEXT NOT NULL,
                status TEXT NOT NULL,
                fired_at INTEGER NOT NULL,
                resolved_at INTEGER
            );
            """
        )
        existing_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(nw_db_slow_queries)").fetchall()
        }
        for col, col_type in (("route", "TEXT"), ("method", "TEXT"), ("trace_id", "TEXT")):
            if col not in existing_cols:
                conn.execute(f"ALTER TABLE nw_db_slow_queries ADD COLUMN {col} {col_type}")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_nw_dbsq_proj_trace ON nw_db_slow_queries (project_id, trace_id)"
        )
        conn.commit()
        self._conn = conn

    def _require_conn(self) -> sqlite3.Connection:
        if self._conn is None:
            raise RuntimeError("SqliteStorageAdapter is not initialized.")
        return self._conn

    def upsert_project(self, project: dict[str, Any]) -> None:
        with self._lock:
            conn = self._require_conn()
            conn.execute(
                """
                INSERT INTO nw_projects (id, name, environment, server_id, created_at, last_seen_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    environment = excluded.environment,
                    server_id = excluded.server_id,
                    last_seen_at = excluded.last_seen_at
                """,
                (
                    project["id"],
                    project["name"],
                    project["environment"],
                    project["server_id"],
                    project["created_at"],
                    project["last_seen_at"],
                ),
            )
            conn.commit()

    def list_projects(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._require_conn().execute(
                "SELECT id, name, environment, server_id, created_at, last_seen_at FROM nw_projects ORDER BY last_seen_at DESC"
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "environment": r["environment"],
                    "serverId": r["server_id"],
                    "createdAt": r["created_at"],
                    "lastSeenAt": r["last_seen_at"],
                }
                for r in rows
            ]

    def write_batch(self, events: list[dict[str, Any]]) -> None:
        if not events:
            return
        with self._lock:
            conn = self._require_conn()
            with conn:
                for ev in events:
                    kind = ev["kind"]
                    if kind == "request":
                        conn.execute(
                            """
                            INSERT INTO nw_request_logs
                            (id, project_id, timestamp, method, path, route, status_code, duration_ms, is_slow, bytes_out, trace_id, ip_hash)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                ev["id"], ev["project_id"], ev["timestamp"], ev["method"], ev["path"],
                                ev.get("route"), ev["status_code"], ev["duration_ms"], 1 if ev.get("is_slow") else 0,
                                ev.get("bytes_out"), ev.get("trace_id"), ev.get("ip_hash"),
                            ),
                        )
                    elif kind == "log":
                        conn.execute(
                            "INSERT INTO nw_app_logs (id, project_id, timestamp, level, message, meta_json, trace_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
                            (
                                ev["id"], ev["project_id"], ev["timestamp"], ev["level"], ev["message"],
                                json.dumps(ev["meta"]) if ev.get("meta") is not None else None,
                                ev.get("trace_id"),
                            ),
                        )
                    elif kind == "error":
                        group_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{ev['project_id']}:{ev['fingerprint']}"))
                        conn.execute(
                            """
                            INSERT INTO nw_error_groups
                            (id, project_id, fingerprint, name, message, occurrence_count, first_seen_at, last_seen_at, status, latest_stack_trace, latest_context_json)
                            VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'open', ?, ?)
                            ON CONFLICT(project_id, fingerprint) DO UPDATE SET
                                occurrence_count = nw_error_groups.occurrence_count + 1,
                                last_seen_at = excluded.last_seen_at,
                                latest_stack_trace = COALESCE(excluded.latest_stack_trace, nw_error_groups.latest_stack_trace),
                                latest_context_json = COALESCE(excluded.latest_context_json, nw_error_groups.latest_context_json),
                                status = CASE WHEN nw_error_groups.status = 'resolved' THEN 'open' ELSE nw_error_groups.status END
                            """,
                            (
                                group_id, ev["project_id"], ev["fingerprint"], ev["name"], ev["message"],
                                ev["timestamp"], ev["timestamp"], ev.get("stack_trace"),
                                json.dumps(ev["context"]) if ev.get("context") is not None else None,
                            ),
                        )
                        conn.execute(
                            "INSERT INTO nw_error_events (id, group_id, project_id, timestamp, stack_trace, context_json, trace_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
                            (
                                ev["id"], group_id, ev["project_id"], ev["timestamp"], ev.get("stack_trace"),
                                json.dumps(ev["context"]) if ev.get("context") is not None else None,
                                ev.get("trace_id"),
                            ),
                        )
                    elif kind == "db_metric":
                        conn.execute(
                            """
                            INSERT INTO nw_db_metrics
                            (id, project_id, connection_name, db_type, timestamp, status, latency_ms, active_connections, idle_connections, max_connections, db_size_bytes, active_locks, deadlocks, error)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                ev["id"], ev["project_id"], ev["connection_name"], ev["db_type"], ev["timestamp"],
                                ev["status"], ev["latency_ms"], ev.get("active_connections"), ev.get("idle_connections"),
                                ev.get("max_connections"), ev.get("db_size_bytes"), ev.get("active_locks"),
                                ev.get("deadlocks"), ev.get("error"),
                            ),
                        )
                    elif kind == "db_slow_query":
                        conn.execute(
                            "INSERT INTO nw_db_slow_queries (id, project_id, connection_name, timestamp, fingerprint, duration_ms, route, method, trace_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (
                                ev["id"],
                                ev["project_id"],
                                ev["connection_name"],
                                ev["timestamp"],
                                ev["fingerprint"],
                                ev["duration_ms"],
                                ev.get("route"),
                                ev.get("method"),
                                ev.get("trace_id"),
                            ),
                        )
                    elif kind == "health":
                        conn.execute(
                            "INSERT INTO nw_health_snapshots (id, project_id, timestamp, uptime_sec, rss_bytes, heap_used_bytes, event_loop_lag_ms, cpu_user_us, cpu_system_us) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (ev["id"], ev["project_id"], ev["timestamp"], ev["uptime_sec"], ev["rss_bytes"], ev["heap_used_bytes"], ev["event_loop_lag_ms"], ev["cpu_user_us"], ev["cpu_system_us"]),
                        )
                    elif kind == "system":
                        conn.execute(
                            """
                            INSERT INTO nw_system_metrics
                            (id, project_id, server_id, timestamp, cpu_percent, load_1m, load_5m, load_15m, mem_total_bytes, mem_used_bytes, mem_percent, disk_total_bytes, disk_used_bytes, disk_percent, disk_read_bytes_sec, disk_write_bytes_sec, net_rx_bytes_sec, net_tx_bytes_sec, process_count)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                ev["id"], ev["project_id"], ev["server_id"], ev["timestamp"], ev["cpu_percent"],
                                ev["load_1m"], ev["load_5m"], ev["load_15m"], ev["mem_total_bytes"], ev["mem_used_bytes"],
                                ev["mem_percent"], ev["disk_total_bytes"], ev["disk_used_bytes"], ev["disk_percent"],
                                ev["disk_read_bytes_sec"], ev["disk_write_bytes_sec"], ev["net_rx_bytes_sec"],
                                ev["net_tx_bytes_sec"], ev["process_count"],
                            ),
                        )
                    elif kind == "job":
                        conn.execute(
                            "INSERT INTO nw_job_events (id, project_id, job_name, job_id, queue_name, timestamp, status, duration_ms, attempts, error_message, meta_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (
                                ev["id"], ev["project_id"], ev["job_name"], ev["job_id"], ev["queue_name"],
                                ev["timestamp"], ev["status"], ev.get("duration_ms"), ev.get("attempts", 1),
                                ev.get("error_message"), json.dumps(ev["meta"]) if ev.get("meta") is not None else None,
                            ),
                        )
                    elif kind == "analytics":
                        conn.execute(
                            "INSERT INTO nw_analytics_events (id, project_id, visitor_id, session_id, event_type, event_name, path, referrer, value, meta_json, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (
                                ev["id"], ev["project_id"], ev["visitor_id"], ev["session_id"], ev["event_type"],
                                ev["event_name"], ev.get("path"), ev.get("referrer"), ev.get("value"),
                                json.dumps(ev["meta"]) if ev.get("meta") is not None else None, ev["timestamp"],
                            ),
                        )
                    elif kind == "custom_metric":
                        conn.execute(
                            "INSERT INTO nw_custom_metrics (id, project_id, name, metric_type, value, tags_json, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)",
                            (
                                ev["id"], ev["project_id"], ev["name"], ev["metric_type"], ev["value"],
                                json.dumps(ev["tags"]) if ev.get("tags") is not None else None, ev["timestamp"],
                            ),
                        )
                    elif kind == "security":
                        conn.execute(
                            "INSERT INTO nw_security_events (id, project_id, event_type, severity, actor, ip_hash, path, details_json, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (
                                ev["id"], ev["project_id"], ev["event_type"], ev["severity"], ev.get("actor"),
                                ev.get("ip_hash"), ev.get("path"),
                                json.dumps(ev["details"]) if ev.get("details") is not None else None, ev["timestamp"],
                            ),
                        )

    def _time_where(
        self,
        project_id: str | None,
        from_ts: int | None,
        to_ts: int | None,
        col: str = "timestamp",
        extra: list[str] | None = None,
        extra_params: list[Any] | None = None,
    ) -> tuple[str, list[Any]]:
        clauses = []
        params: list[Any] = []
        if project_id:
            clauses.append("project_id = ?")
            params.append(project_id)
        if from_ts is not None:
            clauses.append(f"{col} >= ?")
            params.append(from_ts)
        if to_ts is not None:
            clauses.append(f"{col} <= ?")
            params.append(to_ts)
        if extra:
            clauses.extend(extra)
        if extra_params:
            params.extend(extra_params)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        return where, params

    def query_metrics(self, project_id: str | None = None, from_ts: int | None = None, to_ts: int | None = None) -> dict[str, Any]:
        with self._lock:
            where, params = self._time_where(project_id, from_ts, to_ts)
            rows = self._require_conn().execute(
                f"SELECT timestamp, method, path, route, status_code, duration_ms, is_slow FROM nw_request_logs {where} ORDER BY timestamp ASC",
                params,
            ).fetchall()

        total = len(rows)
        if total == 0:
            return {
                "totalRequests": 0,
                "errorRequests": 0,
                "errorRatePercent": 0,
                "slowRequests": 0,
                "avgDurationMs": 0,
                "p95DurationMs": 0,
                "p99DurationMs": 0,
                "rpm": 0,
                "statusBuckets": {"2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0},
                "topSlowRoutes": [],
                "timeSeries": [],
            }

        durations = sorted(float(r["duration_ms"]) for r in rows)
        err_reqs = sum(1 for r in rows if int(r["status_code"]) >= 500)
        slow_reqs = sum(1 for r in rows if int(r["is_slow"]) == 1)
        buckets = {"2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0}
        route_stats: dict[tuple[str, str], list[float]] = {}
        series_map: dict[int, dict[str, Any]] = {}

        span_ms = max(60_000, ((to_ts or int(time.time() * 1000)) - (from_ts or rows[0]["timestamp"])))
        span_min = max(1.0, span_ms / 60_000.0)

        for r in rows:
            sc = int(r["status_code"])
            dur = float(r["duration_ms"])
            ts = int(r["timestamp"])
            if 200 <= sc < 300:
                buckets["2xx"] += 1
            elif 300 <= sc < 400:
                buckets["3xx"] += 1
            elif 400 <= sc < 500:
                buckets["4xx"] += 1
            elif sc >= 500:
                buckets["5xx"] += 1

            rk = (str(r["method"]), str(r["route"] or r["path"]))
            route_stats.setdefault(rk, []).append(dur)

            b_ts = (ts // 60_000) * 60_000
            sb = series_map.setdefault(b_ts, {"bucketTs": b_ts, "requests": 0, "errors": 0, "_sum": 0.0})
            sb["requests"] += 1
            if sc >= 500:
                sb["errors"] += 1
            sb["_sum"] += dur

        top_slow = [
            {
                "method": m,
                "route": rt,
                "count": len(durs),
                "avgDurationMs": round(sum(durs) / len(durs), 2),
                "maxDurationMs": round(max(durs), 2),
            }
            for (m, rt), durs in route_stats.items()
        ]
        top_slow.sort(key=lambda x: x["maxDurationMs"], reverse=True)

        ts_list = [
            {
                "bucketTs": b["bucketTs"],
                "requests": b["requests"],
                "errors": b["errors"],
                "avgDurationMs": round(b["_sum"] / b["requests"], 2),
            }
            for b in sorted(series_map.values(), key=lambda x: x["bucketTs"])
        ]

        return {
            "totalRequests": total,
            "errorRequests": err_reqs,
            "errorRatePercent": round((err_reqs / total) * 100.0, 2),
            "slowRequests": slow_reqs,
            "avgDurationMs": round(sum(durations) / total, 2),
            "p95DurationMs": _percentile(durations, 95),
            "p99DurationMs": _percentile(durations, 99),
            "rpm": round(total / span_min, 2),
            "statusBuckets": buckets,
            "topSlowRoutes": top_slow[:10],
            "timeSeries": ts_list,
        }

    def query_requests(
        self,
        *,
        project_id: str | None = None,
        from_ts: int | None = None,
        to_ts: int | None = None,
        limit: int = 100,
        offset: int = 0,
        method: str | None = None,
        min_status: int | None = None,
        path_contains: str | None = None,
        slow_only: bool = False,
        trace_id: str | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            clauses, params = self._time_where(project_id, from_ts, to_ts)
            extra = []
            if clauses:
                extra.append(clauses[6:])
            if method:
                extra.append("method = ?")
                params.append(method.upper())
            if min_status is not None:
                extra.append("status_code >= ?")
                params.append(min_status)
            if path_contains:
                extra.append("(path LIKE ? OR route LIKE ?)")
                params.extend([f"%{path_contains}%", f"%{path_contains}%"])
            if slow_only:
                extra.append("is_slow = 1")
            if trace_id:
                extra.append("trace_id = ?")
                params.append(trace_id)
            where_sql = f"WHERE {' AND '.join(extra)}" if extra else ""
            conn = self._require_conn()
            total = conn.execute(f"SELECT COUNT(*) FROM nw_request_logs {where_sql}", params).fetchone()[0]
            rows = conn.execute(
                f"SELECT * FROM nw_request_logs {where_sql} ORDER BY timestamp DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [
                {
                    "id": r["id"],
                    "projectId": r["project_id"],
                    "timestamp": r["timestamp"],
                    "method": r["method"],
                    "path": r["path"],
                    "route": r["route"],
                    "statusCode": r["status_code"],
                    "durationMs": r["duration_ms"],
                    "isSlow": bool(r["is_slow"]),
                    "bytesOut": r["bytes_out"],
                    "traceId": r["trace_id"],
                }
                for r in rows
            ],
        }

    def query_logs(
        self,
        *,
        project_id: str | None = None,
        from_ts: int | None = None,
        to_ts: int | None = None,
        limit: int = 100,
        offset: int = 0,
        level: str | None = None,
        search: str | None = None,
        trace_id: str | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            clauses, params = self._time_where(project_id, from_ts, to_ts)
            extra = [clauses[6:]] if clauses else []
            if level:
                extra.append("level = ?")
                params.append(level.lower())
            if search:
                extra.append("message LIKE ?")
                params.append(f"%{search}%")
            if trace_id:
                extra.append("trace_id = ?")
                params.append(trace_id)
            where_sql = f"WHERE {' AND '.join(extra)}" if extra else ""
            conn = self._require_conn()
            total = conn.execute(f"SELECT COUNT(*) FROM nw_app_logs {where_sql}", params).fetchone()[0]
            rows = conn.execute(
                f"SELECT * FROM nw_app_logs {where_sql} ORDER BY timestamp DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [
                {
                    "id": r["id"],
                    "projectId": r["project_id"],
                    "timestamp": r["timestamp"],
                    "level": r["level"],
                    "message": r["message"],
                    "meta": json.loads(r["meta_json"]) if r["meta_json"] else None,
                    "traceId": r["trace_id"],
                }
                for r in rows
            ],
        }

    def query_errors(
        self,
        *,
        project_id: str | None = None,
        from_ts: int | None = None,
        to_ts: int | None = None,
        limit: int = 50,
        offset: int = 0,
        status: str | None = None,
        search: str | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            clauses, params = self._time_where(project_id, from_ts, to_ts, col="last_seen_at")
            extra = [clauses[6:]] if clauses else []
            if status:
                extra.append("status = ?")
                params.append(status)
            if search:
                extra.append("(name LIKE ? OR message LIKE ?)")
                params.extend([f"%{search}%", f"%{search}%"])
            where_sql = f"WHERE {' AND '.join(extra)}" if extra else ""
            conn = self._require_conn()
            total = conn.execute(f"SELECT COUNT(*) FROM nw_error_groups {where_sql}", params).fetchone()[0]
            rows = conn.execute(
                f"SELECT * FROM nw_error_groups {where_sql} ORDER BY last_seen_at DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [
                {
                    "id": r["id"],
                    "projectId": r["project_id"],
                    "fingerprint": r["fingerprint"],
                    "name": r["name"],
                    "message": r["message"],
                    "occurrenceCount": r["occurrence_count"],
                    "firstSeenAt": r["first_seen_at"],
                    "lastSeenAt": r["last_seen_at"],
                    "status": r["status"],
                    "latestStackTrace": r["latest_stack_trace"],
                    "latestContext": json.loads(r["latest_context_json"]) if r["latest_context_json"] else None,
                }
                for r in rows
            ],
        }

    def update_error_status(self, group_id: str, status: str) -> bool:
        with self._lock:
            conn = self._require_conn()
            cur = conn.execute("UPDATE nw_error_groups SET status = ? WHERE id = ?", (status, group_id))
            conn.commit()
            return cur.rowcount > 0

    def query_error_events_by_trace_id(self, trace_id: str, project_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            conn = self._require_conn()
            if project_id:
                rows = conn.execute(
                    "SELECT id, group_id, project_id, timestamp, stack_trace, context_json, trace_id FROM nw_error_events WHERE trace_id = ? AND project_id = ? ORDER BY timestamp DESC LIMIT 100",
                    (trace_id, project_id),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id, group_id, project_id, timestamp, stack_trace, context_json, trace_id FROM nw_error_events WHERE trace_id = ? ORDER BY timestamp DESC LIMIT 100",
                    (trace_id,),
                ).fetchall()
        return [
            {
                "id": r["id"],
                "groupId": r["group_id"],
                "projectId": r["project_id"],
                "timestamp": r["timestamp"],
                "stackTrace": r["stack_trace"],
                "context": json.loads(r["context_json"]) if r["context_json"] else None,
                "traceId": r["trace_id"],
            }
            for r in rows
        ]

    def query_db_metrics(self, *, project_id: str | None = None, from_ts: int | None = None, to_ts: int | None = None, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            where, params = self._time_where(project_id, from_ts, to_ts)
            rows = self._require_conn().execute(
                f"SELECT * FROM nw_db_metrics {where} ORDER BY timestamp DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        return [
            {
                "id": r["id"],
                "projectId": r["project_id"],
                "connectionName": r["connection_name"],
                "dbType": r["db_type"],
                "timestamp": r["timestamp"],
                "status": r["status"],
                "latencyMs": r["latency_ms"],
                "activeConnections": r["active_connections"],
                "idleConnections": r["idle_connections"],
                "maxConnections": r["max_connections"],
                "dbSizeBytes": r["db_size_bytes"],
                "activeLocks": r["active_locks"],
                "deadlocks": r["deadlocks"],
                "error": r["error"],
            }
            for r in rows
        ]

    def query_db_slow_queries(self, *, project_id: str | None = None, from_ts: int | None = None, to_ts: int | None = None, trace_id: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            extra: list[str] = []
            extra_params: list[Any] = []
            if trace_id:
                extra.append("trace_id = ?")
                extra_params.append(trace_id)
            where, params = self._time_where(project_id, from_ts, to_ts, extra=extra, extra_params=extra_params)
            rows = self._require_conn().execute(
                f"SELECT * FROM nw_db_slow_queries {where} ORDER BY timestamp DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        return [
            {
                "id": r["id"],
                "projectId": r["project_id"],
                "connectionName": r["connection_name"],
                "timestamp": r["timestamp"],
                "fingerprint": r["fingerprint"],
                "durationMs": r["duration_ms"],
                "route": r["route"],
                "method": r["method"],
                "traceId": r["trace_id"],
            }
            for r in rows
        ]

    def query_system_metrics(self, *, project_id: str | None = None, from_ts: int | None = None, to_ts: int | None = None, limit: int = 120) -> list[dict[str, Any]]:
        with self._lock:
            where, params = self._time_where(project_id, from_ts, to_ts)
            rows = self._require_conn().execute(
                f"SELECT * FROM nw_system_metrics {where} ORDER BY timestamp DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        return [
            {
                "id": r["id"],
                "projectId": r["project_id"],
                "serverId": r["server_id"],
                "timestamp": r["timestamp"],
                "cpuPercent": r["cpu_percent"],
                "load1m": r["load_1m"],
                "load5m": r["load_5m"],
                "load15m": r["load_15m"],
                "memTotalBytes": r["mem_total_bytes"],
                "memUsedBytes": r["mem_used_bytes"],
                "memPercent": r["mem_percent"],
                "diskTotalBytes": r["disk_total_bytes"],
                "diskUsedBytes": r["disk_used_bytes"],
                "diskPercent": r["disk_percent"],
                "diskReadBytesSec": r["disk_read_bytes_sec"],
                "diskWriteBytesSec": r["disk_write_bytes_sec"],
                "netRxBytesSec": r["net_rx_bytes_sec"],
                "netTxBytesSec": r["net_tx_bytes_sec"],
                "processCount": r["process_count"],
            }
            for r in rows
        ]

    def query_jobs(self, *, project_id: str | None = None, from_ts: int | None = None, to_ts: int | None = None, status: str | None = None, limit: int = 100) -> dict[str, Any]:
        with self._lock:
            clauses, params = self._time_where(project_id, from_ts, to_ts)
            extra = [clauses[6:]] if clauses else []
            if status:
                extra.append("status = ?")
                params.append(status)
            where_sql = f"WHERE {' AND '.join(extra)}" if extra else ""
            rows = self._require_conn().execute(
                f"SELECT * FROM nw_job_events {where_sql} ORDER BY timestamp DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        counts = {"pending": 0, "active": 0, "completed": 0, "failed": 0}
        durs: list[float] = []
        recent = []
        for r in rows:
            st = str(r["status"])
            if st in counts:
                counts[st] += 1
            if r["duration_ms"] is not None:
                durs.append(float(r["duration_ms"]))
            recent.append(
                {
                    "id": r["id"],
                    "projectId": r["project_id"],
                    "jobName": r["job_name"],
                    "jobId": r["job_id"],
                    "queueName": r["queue_name"],
                    "timestamp": r["timestamp"],
                    "status": st,
                    "durationMs": r["duration_ms"],
                    "attempts": r["attempts"],
                    "errorMessage": r["error_message"],
                }
            )
        return {
            **counts,
            "avgDurationMs": round(sum(durs) / len(durs), 2) if durs else 0,
            "recent": recent,
        }

    def query_analytics(self, *, project_id: str | None = None, from_ts: int | None = None, to_ts: int | None = None, funnel_steps: list[str] | None = None) -> dict[str, Any]:
        with self._lock:
            where, params = self._time_where(project_id, from_ts, to_ts)
            rows = self._require_conn().execute(
                f"SELECT * FROM nw_analytics_events {where} ORDER BY timestamp DESC LIMIT 2000",
                params,
            ).fetchall()

        visitors = {r["visitor_id"] for r in rows}
        sessions = {r["session_id"] for r in rows}
        pageviews = sum(1 for r in rows if r["event_type"] == "pageview")
        custom_events = sum(1 for r in rows if r["event_type"] == "custom")
        conversions = sum(1 for r in rows if r["event_type"] == "conversion")
        conv_rate = round((conversions / len(sessions)) * 100.0, 2) if sessions else 0

        event_agg: dict[tuple[str, str], dict[str, Any]] = {}
        step_sessions: dict[str, set[str]] = {}
        for r in rows:
            key = (str(r["event_name"]), str(r["event_type"]))
            agg = event_agg.setdefault(key, {"eventName": key[0], "eventType": key[1], "count": 0, "totalValue": 0.0})
            agg["count"] += 1
            if r["value"] is not None:
                agg["totalValue"] = round(agg["totalValue"] + float(r["value"]), 2)
            step_sessions.setdefault(str(r["event_name"]), set()).add(str(r["session_id"]))
            if r["path"]:
                step_sessions.setdefault(str(r["path"]), set()).add(str(r["session_id"]))

        funnel = []
        base_sessions = len(sessions) or 1
        for step in (funnel_steps or []):
            cnt = len(step_sessions.get(step, set()))
            funnel.append({"step": step, "sessions": cnt, "conversionPercent": round((cnt / base_sessions) * 100.0, 2)})

        top_events = sorted(event_agg.values(), key=lambda x: x["count"], reverse=True)[:15]
        return {
            "uniqueVisitors": len(visitors),
            "uniqueSessions": len(sessions),
            "pageviews": pageviews,
            "customEvents": custom_events,
            "conversions": conversions,
            "conversionRatePercent": conv_rate,
            "topEvents": top_events,
            "funnel": funnel,
        }

    def query_custom_metrics(self, *, project_id: str | None = None, from_ts: int | None = None, to_ts: int | None = None, metric_type: str | None = None) -> dict[str, Any]:
        with self._lock:
            clauses, params = self._time_where(project_id, from_ts, to_ts)
            extra = [clauses[6:]] if clauses else []
            if metric_type:
                extra.append("metric_type = ?")
                params.append(metric_type)
            where_sql = f"WHERE {' AND '.join(extra)}" if extra else ""
            rows = self._require_conn().execute(
                f"SELECT * FROM nw_custom_metrics {where_sql} ORDER BY timestamp DESC LIMIT 2000",
                params,
            ).fetchall()

        groups: dict[tuple[str, str], list[float]] = {}
        for r in rows:
            groups.setdefault((str(r["name"]), str(r["metric_type"])), []).append(float(r["value"]))

        series = []
        for (name, mtype), vals in groups.items():
            series.append(
                {
                    "name": name,
                    "metricType": mtype,
                    "count": len(vals),
                    "sum": round(sum(vals), 2),
                    "latest": round(vals[0], 2),
                    "min": round(min(vals), 2),
                    "max": round(max(vals), 2),
                    "avg": round(sum(vals) / len(vals), 2),
                }
            )
        return {"series": series}

    def query_security_events(self, *, project_id: str | None = None, from_ts: int | None = None, to_ts: int | None = None, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            where, params = self._time_where(project_id, from_ts, to_ts)
            rows = self._require_conn().execute(
                f"SELECT * FROM nw_security_events {where} ORDER BY timestamp DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        return [
            {
                "id": r["id"],
                "projectId": r["project_id"],
                "eventType": r["event_type"],
                "severity": r["severity"],
                "actor": r["actor"],
                "ipHash": r["ip_hash"],
                "path": r["path"],
                "details": json.loads(r["details_json"]) if r["details_json"] else None,
                "timestamp": r["timestamp"],
            }
            for r in rows
        ]

    def query_alerts(self, *, project_id: str | None = None, status: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            extra = []
            params: list[Any] = []
            if project_id:
                extra.append("project_id = ?")
                params.append(project_id)
            if status:
                extra.append("status = ?")
                params.append(status)
            where_sql = f"WHERE {' AND '.join(extra)}" if extra else ""
            rows = self._require_conn().execute(
                f"SELECT * FROM nw_alert_records {where_sql} ORDER BY fired_at DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        return [
            {
                "id": r["id"],
                "projectId": r["project_id"],
                "ruleName": r["rule_name"],
                "severity": r["severity"],
                "metric": r["metric"],
                "value": r["value"],
                "threshold": r["threshold"],
                "message": r["message"],
                "status": r["status"],
                "firedAt": r["fired_at"],
                "resolvedAt": r["resolved_at"],
            }
            for r in rows
        ]

    def prune_before(self, cutoff_ms: int) -> int:
        deleted = 0
        tables = (
            ("nw_request_logs", "timestamp"),
            ("nw_app_logs", "timestamp"),
            ("nw_error_events", "timestamp"),
            ("nw_db_metrics", "timestamp"),
            ("nw_db_slow_queries", "timestamp"),
            ("nw_health_snapshots", "timestamp"),
            ("nw_system_metrics", "timestamp"),
            ("nw_job_events", "timestamp"),
            ("nw_analytics_events", "timestamp"),
            ("nw_custom_metrics", "timestamp"),
            ("nw_security_events", "timestamp"),
        )
        with self._lock:
            conn = self._require_conn()
            with conn:
                for tbl, col in tables:
                    cur = conn.execute(f"DELETE FROM {tbl} WHERE {col} < ?", (cutoff_ms,))
                    deleted += max(0, cur.rowcount)
                cur = conn.execute("DELETE FROM nw_error_groups WHERE last_seen_at < ? AND status = 'resolved'", (cutoff_ms,))
                deleted += max(0, cur.rowcount)
        return deleted

    def close(self) -> None:
        with self._lock:
            if self._conn is not None:
                self._conn.close()
                self._conn = None
