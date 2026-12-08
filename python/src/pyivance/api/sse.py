from __future__ import annotations

import asyncio
import json
import queue
import threading
import time
from typing import Any, AsyncIterator, Iterator


class SseStreamManager:
    """Thread-safe + async-compatible Server-Sent Events broadcaster for ASGI (FastAPI) and WSGI (Flask/Django)."""

    def __init__(self, engine: Any, heartbeat_sec: float = 10.0, max_clients: int = 100) -> None:
        self.engine = engine
        self.heartbeat_sec = heartbeat_sec
        self.max_clients = max_clients
        self._clients: set[queue.Queue[str | None]] = set()
        self._lock = threading.Lock()
        self._last_broadcast_ts = 0.0
        self._pending_timer: threading.Timer | None = None
        self._pending_count = 0
        self._unsub = engine.on_flush(self._on_engine_flush)

    def _on_engine_flush(self, written_count: int) -> None:
        with self._lock:
            if not self._clients:
                return
            now = time.monotonic()
            elapsed = now - self._last_broadcast_ts
            if elapsed >= 0.35:
                if self._pending_timer:
                    self._pending_timer.cancel()
                    self._pending_timer = None
                self._emit_update_locked(written_count)
                return
            self._pending_count += written_count
            if self._pending_timer is None:
                delay = max(0.01, 0.35 - elapsed)
                t = threading.Timer(delay, self._flush_pending)
                t.daemon = True
                self._pending_timer = t
                t.start()

    def _flush_pending(self) -> None:
        with self._lock:
            self._pending_timer = None
            cnt = self._pending_count
            self._pending_count = 0
            if not self._clients:
                return
            self._emit_update_locked(cnt)

    def _emit_update_locked(self, written_count: int) -> None:
        self._last_broadcast_ts = time.monotonic()
        payload = f"event: update\ndata: {json.dumps({'ts': int(time.time() * 1000), 'count': written_count})}\n\n"
        clients = list(self._clients)
        for q in clients:
            try:
                if q.full():
                    try:
                        q.get_nowait()
                    except queue.Empty:
                        pass
                q.put_nowait(payload)
            except Exception:
                pass

    def broadcast(self, chunk: str) -> None:
        with self._lock:
            clients = list(self._clients)
        for q in clients:
            try:
                if q.full():
                    try:
                        q.get_nowait()
                    except queue.Empty:
                        pass
                q.put_nowait(chunk)
            except Exception:
                pass

    def subscribe_sync(self) -> Iterator[bytes]:
        q: queue.Queue[str | None] = queue.Queue(maxsize=64)
        with self._lock:
            if len(self._clients) >= self.max_clients:
                yield b"event: error\ndata: {\"error\":\"Too many SSE clients\"}\n\n"
                return
            self._clients.add(q)
        try:
            yield f"event: connected\ndata: {json.dumps({'ts': int(time.time() * 1000)})}\n\n".encode("utf-8")
            while True:
                try:
                    msg = q.get(timeout=self.heartbeat_sec)
                    if msg is None:
                        break
                    yield msg.encode("utf-8")
                except queue.Empty:
                    yield f"event: heartbeat\ndata: {json.dumps({'ts': int(time.time() * 1000)})}\n\n".encode("utf-8")
        finally:
            with self._lock:
                self._clients.discard(q)

    async def subscribe_async(self) -> AsyncIterator[bytes]:
        q: queue.Queue[str | None] = queue.Queue(maxsize=64)
        with self._lock:
            if len(self._clients) >= self.max_clients:
                yield b"event: error\ndata: {\"error\":\"Too many SSE clients\"}\n\n"
                return
            self._clients.add(q)
        try:
            yield f"event: connected\ndata: {json.dumps({'ts': int(time.time() * 1000)})}\n\n".encode("utf-8")
            last_hb = time.monotonic()
            while True:
                try:
                    msg = q.get_nowait()
                    if msg is None:
                        break
                    yield msg.encode("utf-8")
                    last_hb = time.monotonic()
                except queue.Empty:
                    now = time.monotonic()
                    if now - last_hb >= self.heartbeat_sec:
                        last_hb = now
                        yield f"event: heartbeat\ndata: {json.dumps({'ts': int(time.time() * 1000)})}\n\n".encode("utf-8")
                    await asyncio.sleep(0.15)
        finally:
            with self._lock:
                self._clients.discard(q)

    def close_all(self) -> None:
        self._unsub()
        with self._lock:
            if self._pending_timer:
                self._pending_timer.cancel()
                self._pending_timer = None
            clients = list(self._clients)
            self._clients.clear()
        for q in clients:
            try:
                q.put_nowait(None)
            except Exception:
                pass
