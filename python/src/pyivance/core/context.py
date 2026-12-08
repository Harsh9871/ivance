from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Iterator


@dataclass(frozen=True)
class TraceContext:
    trace_id: str
    method: str | None = None
    route: str | None = None


_trace_var: ContextVar[TraceContext | None] = ContextVar("pyivance_trace", default=None)


def get_trace_context() -> TraceContext | None:
    return _trace_var.get()


@contextmanager
def run_with_trace_context(ctx: TraceContext) -> Iterator[TraceContext]:
    token = _trace_var.set(ctx)
    try:
        yield ctx
    finally:
        _trace_var.reset(token)
