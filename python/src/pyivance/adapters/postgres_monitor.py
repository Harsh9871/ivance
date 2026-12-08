from __future__ import annotations

import time
from typing import Any

from .db import sanitize_query_fingerprint


def _connect_postgres(conn_cfg: dict[str, Any]) -> Any:
    conn_str = conn_cfg.get("connection_string") or conn_cfg.get("connectionString")
    kwargs: dict[str, Any] = {
        "host": conn_cfg.get("host", "127.0.0.1"),
        "port": int(conn_cfg.get("port", 5432)),
        "dbname": conn_cfg.get("database", "postgres"),
        "user": conn_cfg.get("user", "postgres"),
        "password": conn_cfg.get("password", ""),
        "connect_timeout": 5,
    }
    try:
        import psycopg  # type: ignore

        return psycopg.connect(conn_str, connect_timeout=5) if conn_str else psycopg.connect(**kwargs)
    except ImportError:
        pass

    try:
        import psycopg2  # type: ignore

        return psycopg2.connect(conn_str, connect_timeout=5) if conn_str else psycopg2.connect(**kwargs)
    except ImportError as exc:
        raise RuntimeError(
            'Optional PostgreSQL driver is not installed. Run "pip install psycopg2-binary" or "pip install psycopg[binary]".'
        ) from exc


class PostgresMonitorAdapter:
    """Optional-dependency PostgreSQL health, pool, size, locks, and slow-query collector."""

    def __init__(self, name: str, config: dict[str, Any]) -> None:
        self.name = name
        self.db_type = "postgres"
        self.config = config

    def collect_stats(self) -> dict[str, Any]:
        t0 = time.perf_counter()
        checked_at = int(time.time() * 1000)
        conn = None
        try:
            conn = _connect_postgres(self.config)
            conn.autocommit = True
            cur = conn.cursor()
            cur.execute("SELECT 1")
            cur.fetchone()
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

            active_conns = 0
            idle_conns = 0
            max_conns = 100
            db_size = 0
            locks = 0
            deadlocks = 0
            slow_queries: list[dict[str, Any]] = []

            try:
                cur.execute(
                    """
                    SELECT
                      COUNT(*) FILTER (WHERE state = 'active')::int,
                      COUNT(*) FILTER (WHERE state = 'idle')::int
                    FROM pg_stat_activity
                    WHERE datname = current_database()
                    """
                )
                row = cur.fetchone()
                if row:
                    active_conns = int(row[0] or 0)
                    idle_conns = int(row[1] or 0)
            except Exception:
                pass

            try:
                cur.execute("SHOW max_connections")
                row = cur.fetchone()
                if row and row[0]:
                    max_conns = int(row[0])
            except Exception:
                pass

            try:
                cur.execute(
                    """
                    SELECT
                      pg_database_size(current_database())::bigint,
                      COALESCE((SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()), 0)::int,
                      COALESCE((SELECT COUNT(*) FROM pg_locks WHERE granted = true), 0)::int
                    """
                )
                row = cur.fetchone()
                if row:
                    db_size = int(row[0] or 0)
                    deadlocks = int(row[1] or 0)
                    locks = int(row[2] or 0)
            except Exception:
                pass

            try:
                threshold = float(self.config.get("slow_query_threshold_ms", self.config.get("slowQueryThresholdMs", 200)))
                cur.execute(
                    "SELECT query, mean_exec_time FROM pg_stat_statements WHERE mean_exec_time >= %s ORDER BY mean_exec_time DESC LIMIT 10",
                    (threshold,),
                )
                for q_text, mean_ms in cur.fetchall() or []:
                    slow_queries.append(
                        {"fingerprint": sanitize_query_fingerprint(str(q_text or "")), "duration_ms": float(mean_ms or 0)}
                    )
            except Exception:
                pass

            return {
                "metric": {
                    "connection_name": self.name,
                    "db_type": "postgres",
                    "timestamp": checked_at,
                    "status": "up",
                    "latency_ms": latency_ms,
                    "active_connections": active_conns,
                    "idle_connections": idle_conns,
                    "max_connections": max_conns,
                    "db_size_bytes": db_size,
                    "active_locks": locks,
                    "deadlocks": deadlocks,
                    "error": None,
                },
                "slow_queries": slow_queries,
            }
        except Exception as exc:
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            return {
                "metric": {
                    "connection_name": self.name,
                    "db_type": "postgres",
                    "timestamp": checked_at,
                    "status": "down",
                    "latency_ms": latency_ms,
                    "error": str(exc),
                },
                "slow_queries": [],
            }
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass


class DatabaseMonitorManager:
    """Periodic background database health/stats poller."""

    def __init__(self, engine: Any) -> None:
        self.engine = engine
        self._stop = False
        self._threads = []
        self._adapters: list[tuple[str, PostgresMonitorAdapter, float]] = []

        if not engine.config["monitoring"]["database"]:
            return

        for name, cfg in (engine.config.get("database") or {}).items():
            if not isinstance(cfg, dict) or not cfg.get("enabled", True):
                continue
            if cfg.get("type") == "postgres":
                interval = max(1.0, float(cfg.get("poll_interval_ms", cfg.get("pollIntervalMs", 15000))) / 1000.0)
                self._adapters.append((name, PostgresMonitorAdapter(name, cfg), interval))

    def start(self) -> None:
        import threading

        for _name, adapter, interval_sec in self._adapters:
            self.poll_once(adapter)

            def _loop(adp: PostgresMonitorAdapter = adapter, sec: float = interval_sec) -> None:
                while not self._stop:
                    time.sleep(sec)
                    if not self._stop:
                        self.poll_once(adp)

            t = threading.Thread(target=_loop, daemon=True, name=f"pyivance-db-{_name}")
            t.start()
            self._threads.append(t)

    def poll_once(self, adapter: PostgresMonitorAdapter) -> None:
        res = adapter.collect_stats()
        self.engine.record_db_metric(res["metric"])
        for sq in res["slow_queries"]:
            self.engine.record_db_slow_query(adapter.name, sq["fingerprint"], sq["duration_ms"])

    def stop(self) -> None:
        self._stop = True
