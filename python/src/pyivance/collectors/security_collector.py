from __future__ import annotations

import re
from typing import Any
from urllib.parse import unquote

SUSPICIOUS_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("path_traversal", re.compile(r"\.\.[/\\]", re.IGNORECASE)),
    ("sensitive_dotfile_probe", re.compile(r"/\.(env|git|htaccess|htpasswd)\b", re.IGNORECASE)),
    ("sql_injection_probe", re.compile(r"(\bunion\s+select\b|\bor\s+1\s*=\s*1\b|;--)", re.IGNORECASE)),
    ("xss_probe", re.compile(r"<script\b", re.IGNORECASE)),
]
SCANNER_UA_RE = re.compile(r"\b(sqlmap|nikto|nessus|masscan)\b", re.IGNORECASE)


def detect_suspicious_request(raw_url: str, headers: dict[str, str]) -> str | None:
    decoded = unquote(raw_url)
    for reason, pat in SUSPICIOUS_PATTERNS:
        if pat.search(decoded):
            return reason
    ua = headers.get("user-agent", "")
    if ua and SCANNER_UA_RE.search(ua):
        return "scanner_user_agent"
    return None


def inspect_and_record_suspicious_request(engine: Any, raw_url: str, headers: dict[str, str], ip: str | None = None) -> None:
    if not engine.config["monitoring"]["security"] or not engine.config["security"]["detect_suspicious_requests"]:
        return
    reason = detect_suspicious_request(raw_url, headers)
    if reason:
        engine.record_security_event(
            {
                "event_type": "suspicious_request",
                "severity": "high",
                "ip": ip,
                "path": raw_url,
                "details": {"reason": reason},
            }
        )
