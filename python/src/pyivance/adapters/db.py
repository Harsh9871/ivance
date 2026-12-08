from __future__ import annotations

import re
import time
from typing import Any

STR_SINGLE_RE = re.compile(r"'([^'\\]|\\.)*'")
STR_DOUBLE_RE = re.compile(r'"([^"\\]|\\.)*"')
NUM_LIT_RE = re.compile(r"\b\d+(\.\d+)?\b")
WS_RE = re.compile(r"\s+")


def sanitize_query_fingerprint(query: str, max_len: int = 500) -> str:
    cleaned = STR_SINGLE_RE.sub("'?'", query)
    cleaned = STR_DOUBLE_RE.sub('"?"', cleaned)
    cleaned = NUM_LIT_RE.sub("?", cleaned)
    cleaned = WS_RE.sub(" ", cleaned).strip()
    return f"{cleaned[:max_len]}..." if len(cleaned) > max_len else cleaned


def record_database_query_hit(
    engine: Any,
    connection_name: str,
    raw_query: str,
    duration_ms: float,
    *,
    ok: bool = True,
    error: str | None = None,
) -> None:
    if not engine or not raw_query:
        return
    conn_cfg = (engine.config.get("database") or {}).get(connection_name) or {}
    threshold = float(conn_cfg.get("slow_query_threshold_ms", conn_cfg.get("slowQueryThresholdMs", 200)))
    should_log = bool(conn_cfg.get("log_queries", conn_cfg.get("logQueries", True)))
    dur = round(duration_ms, 2)
    fp = sanitize_query_fingerprint(raw_query)
    is_slow = dur >= threshold

    if is_slow:
        engine.record_db_slow_query(connection_name, fp, dur)

    if should_log and engine.config["monitoring"]["logs"]:
        level = "error" if not ok else ("warn" if is_slow else "info")
        suffix = f" FAILED: {error}" if (not ok and error) else (" [SLOW]" if is_slow else "")
        engine.log(
            level,
            f"[DB:{connection_name}] {fp} ({dur}ms){suffix}",
            {
                "kind": "db_query",
                "connectionName": connection_name,
                "fingerprint": fp,
                "durationMs": dur,
                "slow": is_slow,
                "ok": ok,
                **({"error": error} if error else {}),
            },
        )


class _TrackedCursor:
    def __init__(self, cursor: Any, get_engine: Any, connection_name: str) -> None:
        self._cursor = cursor
        self._get_engine = get_engine
        self._connection_name = connection_name

    def execute(self, sql: str, *args: Any, **kwargs: Any) -> Any:
        t0 = time.perf_counter()
        try:
            res = self._cursor.execute(sql, *args, **kwargs)
            dur = (time.perf_counter() - t0) * 1000.0
            record_database_query_hit(self._get_engine(), self._connection_name, str(sql), dur, ok=True)
            return res
        except Exception as exc:
            dur = (time.perf_counter() - t0) * 1000.0
            record_database_query_hit(self._get_engine(), self._connection_name, str(sql), dur, ok=False, error=str(exc))
            raise

    def executemany(self, sql: str, *args: Any, **kwargs: Any) -> Any:
        t0 = time.perf_counter()
        try:
            res = self._cursor.executemany(sql, *args, **kwargs)
            dur = (time.perf_counter() - t0) * 1000.0
            record_database_query_hit(self._get_engine(), self._connection_name, str(sql), dur, ok=True)
            return res
        except Exception as exc:
            dur = (time.perf_counter() - t0) * 1000.0
            record_database_query_hit(self._get_engine(), self._connection_name, str(sql), dur, ok=False, error=str(exc))
            raise

    def __getattr__(self, item: str) -> Any:
        return getattr(self._cursor, item)

    def __iter__(self) -> Any:
        return iter(self._cursor)

    def __enter__(self) -> "_TrackedCursor":
        if hasattr(self._cursor, "__enter__"):
            self._cursor.__enter__()
        return self

    def __exit__(self, *args: Any) -> Any:
        if hasattr(self._cursor, "__exit__"):
            return self._cursor.__exit__(*args)
        return False


class TrackedDBAPIConnection:
    """Proxy wrapping any PEP 249 DBAPI2 connection (sqlite3, psycopg, pymysql) to log every query hit."""

    def __init__(self, conn: Any, get_engine: Any, connection_name: str) -> None:
        self._conn = conn
        self._get_engine = get_engine
        self._connection_name = connection_name

    def cursor(self, *args: Any, **kwargs: Any) -> _TrackedCursor:
        return _TrackedCursor(self._conn.cursor(*args, **kwargs), self._get_engine, self._connection_name)

    def execute(self, sql: str, *args: Any, **kwargs: Any) -> Any:
        t0 = time.perf_counter()
        try:
            res = self._conn.execute(sql, *args, **kwargs)
            dur = (time.perf_counter() - t0) * 1000.0
            record_database_query_hit(self._get_engine(), self._connection_name, str(sql), dur, ok=True)
            return res
        except Exception as exc:
            dur = (time.perf_counter() - t0) * 1000.0
            record_database_query_hit(self._get_engine(), self._connection_name, str(sql), dur, ok=False, error=str(exc))
            raise

    def __getattr__(self, item: str) -> Any:
        return getattr(self._conn, item)

    def __enter__(self) -> "TrackedDBAPIConnection":
        if hasattr(self._conn, "__enter__"):
            self._conn.__enter__()
        return self

    def __exit__(self, *args: Any) -> Any:
        if hasattr(self._conn, "__exit__"):
            return self._conn.__exit__(*args)
        return False
