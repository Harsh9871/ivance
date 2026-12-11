from __future__ import annotations

import hashlib
import re
import traceback
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

SENSITIVE_KEYS = {
    "password",
    "pass",
    "token",
    "accesstoken",
    "access_token",
    "refreshtoken",
    "refresh_token",
    "secret",
    "apikey",
    "api_key",
    "authorization",
    "cookie",
    "x-ivance-secret",
    "x-ivance-key",
    "x-pyivance-key",
    "x-nodewatch-key",
    "creditcard",
    "ssn",
}
REDACT_PARAMS = {"token", "access_token", "api_key", "apikey", "password", "secret"}
CONN_STR_RE = re.compile(r"([a-zA-Z0-9+.-]+://)([^/@\s]+)@")


class TelemetryRedactor:
    def __init__(self, capture_ip_hash: bool = True) -> None:
        self.capture_ip_hash = capture_ip_hash

    def redact_string(self, text: str) -> str:
        return CONN_STR_RE.sub(r"\1***@", text)

    def redact_url_path(self, raw_url: str) -> str:
        parts = urlsplit(raw_url)
        if not parts.query:
            return parts.path or raw_url
        cleaned = []
        for k, v in parse_qsl(parts.query, keep_blank_values=True):
            cleaned.append((k, "[REDACTED]" if k.lower() in REDACT_PARAMS else v))
        return urlunsplit(("", "", parts.path, urlencode(cleaned), ""))

    def redact_obj(self, value: Any, depth: int = 0) -> Any:
        if depth > 6:
            return "[DEPTH_LIMIT]"
        if isinstance(value, str):
            return self.redact_string(value)
        if isinstance(value, list):
            return [self.redact_obj(v, depth + 1) for v in value[:100]]
        if isinstance(value, dict):
            out: dict[str, Any] = {}
            for k, v in value.items():
                if str(k).lower() in SENSITIVE_KEYS:
                    out[str(k)] = "[REDACTED]"
                else:
                    out[str(k)] = self.redact_obj(v, depth + 1)
            return out
        return value

    def hash_ip(self, ip: str | None) -> str | None:
        if not ip or not self.capture_ip_hash:
            return None
        return hashlib.sha256(ip.encode("utf-8")).hexdigest()[:16]


def normalize_and_fingerprint_error(exc: BaseException | str) -> dict[str, str | None]:
    if isinstance(exc, BaseException):
        name = type(exc).__name__
        message = str(exc) or name
        stack = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
    else:
        name = "Error"
        message = str(exc)
        stack = None

    top_frame = ""
    if stack:
        for line in stack.splitlines():
            stripped = line.strip()
            if stripped.startswith("File "):
                top_frame = stripped
    fp_raw = f"{name}:{message}:{top_frame}"
    fingerprint = hashlib.sha256(fp_raw.encode("utf-8")).hexdigest()[:16]
    return {"name": name, "message": message, "stack_trace": stack, "fingerprint": fingerprint}
