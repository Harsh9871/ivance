from __future__ import annotations

import hashlib
import importlib.util
import os
import re
import secrets
import socket
from pathlib import Path
from typing import Any

CONFIG_CANDIDATES = ("config.pyivance.py", "pyivance.config.py")
SENSITIVE_KEY_RE = re.compile(
    r"^(password|api_key|apiKey|write_key|writeKey|secret|token|connection_string|connectionString|pass|auth)$",
    re.IGNORECASE,
)
ENV_PREFIX_RE = re.compile(r"^env:([A-Za-z_][A-Za-z0-9_]*)$")
ENV_INTERP_RE = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}")


def define_config(config: dict[str, Any]) -> dict[str, Any]:
    """Identity helper for typed IDE authoring inside config.pyivance.py."""
    return config


def load_dotenv(cwd: str | Path, env: dict[str, str] | None = None) -> dict[str, str]:
    """Lightweight zero-dep loader for `.env` and `.env.local` in `cwd`."""
    target_env = os.environ if env is None else env
    loaded: dict[str, str] = {}
    base = Path(cwd)
    for fname in (".env", ".env.local"):
        fpath = base / fname
        if not fpath.is_file():
            continue
        try:
            raw = fpath.read_text(encoding="utf-8")
        except OSError:
            continue
        for raw_line in raw.splitlines():
            trimmed = raw_line.strip()
            if not trimmed or trimmed.startswith("#"):
                continue
            if trimmed.startswith("export "):
                trimmed = trimmed[7:].strip()
            if "=" not in trimmed:
                continue
            key, val = trimmed.split("=", 1)
            key = key.strip()
            if not re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", key):
                continue
            val = val.strip()
            if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                val = val[1:-1]
            elif " #" in val:
                val = val.split(" #", 1)[0].strip()
            loaded[key] = val
            target_env.setdefault(key, val)
    return loaded


def resolve_secret_from_env(env: dict[str, str] | None = None) -> str | None:
    target_env = os.environ if env is None else env
    val = (target_env.get("IVANCE_SECRET") or target_env.get("PYIVANCE_SECRET") or "").strip()
    return val or None


def ensure_dotenv_secret(
    cwd: str | Path,
    *,
    env_var_name: str = "IVANCE_SECRET",
    secret: str | None = None,
    env: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Ensures an optional Devivance secret exists in `.env` (auto-generating one if missing)."""
    target_env = os.environ if env is None else env
    base = Path(cwd).resolve()
    load_dotenv(base, target_env)

    existing = (target_env.get(env_var_name) or "").strip()
    env_path = base / ".env"
    if existing:
        return {"secret": existing, "envPath": str(env_path), "created": False}

    new_secret = (secret or "").strip() or f"iv_{secrets.token_hex(24)}"
    line = f"{env_var_name}={new_secret}\n"
    if env_path.exists():
        content = env_path.read_text(encoding="utf-8")
        prefix = "" if (not content or content.endswith("\n")) else "\n"
        env_path.write_text(content + prefix + line, encoding="utf-8")
    else:
        env_path.write_text(f"# Added by pyivance / devivance\n{line}", encoding="utf-8")
        try:
            os.chmod(env_path, 0o600)
        except OSError:
            pass
    target_env[env_var_name] = new_secret
    return {"secret": new_secret, "envPath": str(env_path), "created": True}


def redact_connection_string(uri: str) -> str:
    return re.sub(r"([a-zA-Z0-9+.-]+://)([^/@\s]+)@", r"\1***@", uri)


def sanitize_config_for_display(value: Any) -> Any:
    if isinstance(value, list):
        return [sanitize_config_for_display(item) for item in value]
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for key, val in value.items():
            if val is None:
                continue
            if key in ("connection_string", "connectionString") and isinstance(val, str):
                out[key] = redact_connection_string(val)
            elif SENSITIVE_KEY_RE.match(str(key)):
                out[key] = sanitize_config_for_display(val) if isinstance(val, dict) else "[REDACTED]"
            else:
                out[key] = sanitize_config_for_display(val)
        return out
    return value


def resolve_env_refs(value: Any) -> Any:
    if isinstance(value, str):
        m = ENV_PREFIX_RE.match(value.strip())
        if m:
            var_name = m.group(1)
            if var_name not in os.environ:
                raise ValueError(f'Environment variable "{var_name}" is not set.')
            return os.environ[var_name]
        if "${" in value:
            def _sub(match: re.Match[str]) -> str:
                var_name = match.group(1)
                fallback = match.group(2)
                env_val = os.environ.get(var_name)
                if env_val:
                    return env_val
                if fallback is not None:
                    return fallback
                raise ValueError(f'Environment variable "{var_name}" is not set.')

            return ENV_INTERP_RE.sub(_sub, value)
        return value
    if isinstance(value, list):
        return [resolve_env_refs(item) for item in value]
    if isinstance(value, dict):
        return {k: resolve_env_refs(v) for k, v in value.items() if v is not None}
    return value


def deep_merge(base: dict[str, Any], override: dict[str, Any] | None) -> dict[str, Any]:
    if not override:
        return dict(base)
    out = dict(base)
    for k, v in override.items():
        if v is None:
            continue
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def discover_config_file(cwd: str | Path, config_path: str | Path | None = None) -> Path | None:
    base = Path(cwd).resolve()
    if config_path:
        target = Path(config_path)
        if not target.is_absolute():
            target = base / target
        return target.resolve() if target.exists() else None
    for candidate in CONFIG_CANDIDATES:
        target = base / candidate
        if target.exists() and target.is_file():
            return target.resolve()
    return None


def _load_python_config_module(file_path: Path) -> dict[str, Any]:
    spec = importlib.util.spec_from_file_location("_pyivance_user_config", str(file_path))
    if not spec or not spec.loader:
        return {}
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    for attr in ("CONFIG", "config", "PYIVANCE_CONFIG"):
        val = getattr(module, attr, None)
        if isinstance(val, dict):
            return val

    assembled: dict[str, Any] = {}
    for key in ("app", "dashboard", "monitoring", "database", "storage", "server", "performance", "security", "alerts"):
        val = getattr(module, key.upper(), getattr(module, key, None))
        if isinstance(val, dict):
            assembled[key] = val
    return assembled


_DURATION_RE = re.compile(r"^(\d+)(ms|s|m|h|d|w|mo)$", re.IGNORECASE)
_DURATION_UNITS = {
    "ms": 1,
    "s": 1000,
    "m": 60 * 1000,
    "h": 3600 * 1000,
    "d": 86400 * 1000,
    "w": 7 * 86400 * 1000,
    "mo": 30 * 86400 * 1000,
}


def parse_duration_ms(raw: str) -> int:
    m = _DURATION_RE.match(raw.strip())
    if not m:
        raise ValueError(f'Invalid retention duration "{raw}". Expected e.g. "7d", "30d", "3mo", "12mo".')
    return int(m.group(1)) * _DURATION_UNITS[m.group(2).lower()]


def _derive_project_id(name: str, environment: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:32] or "app"
    digest = hashlib.sha256(f"{name}:{environment}".encode("utf-8")).hexdigest()[:8]
    return f"{slug}-{digest}"


def load_and_resolve_config(
    options: dict[str, Any] | None = None,
    *,
    cwd: str | Path | None = None,
    config_path: str | Path | None = None,
) -> dict[str, Any]:
    inline = dict(options or {})
    resolved_cwd = Path(inline.pop("cwd", cwd) or os.getcwd()).resolve()
    explicit_cfg_path = inline.pop("config_path", config_path)
    load_dotenv(resolved_cwd)

    file_path = discover_config_file(resolved_cwd, explicit_cfg_path)
    file_cfg = _load_python_config_module(file_path) if file_path else {}
    merged = resolve_env_refs(deep_merge(file_cfg, inline))

    app_raw = merged.get("app") or {}
    app_name = str(app_raw.get("name") or "pyivance-app").strip()
    environment = str(app_raw.get("environment") or os.environ.get("PYIVANCE_ENV") or os.environ.get("ENV") or "development").strip()
    project_id = str(app_raw.get("project_id") or app_raw.get("projectId") or _derive_project_id(app_name, environment))
    server_id = str(app_raw.get("server_id") or app_raw.get("serverId") or socket.gethostname())

    dash_raw = merged.get("dashboard") or {}
    base_path = str(dash_raw.get("base_path") or dash_raw.get("basePath") or "/_pyivance")
    if not base_path.startswith("/"):
        base_path = "/" + base_path
    if len(base_path) > 1:
        base_path = base_path.rstrip("/")

    mon_raw = merged.get("monitoring") or {}
    monitoring = {
        "logs": bool(mon_raw.get("logs", True)),
        "errors": bool(mon_raw.get("errors", True)),
        "api_metrics": bool(mon_raw.get("api_metrics", mon_raw.get("apiMetrics", True))),
        "database": bool(mon_raw.get("database", True)),
        "server": bool(mon_raw.get("server", False)),
        "analytics": bool(mon_raw.get("analytics", False)),
        "jobs": bool(mon_raw.get("jobs", False)),
        "security": bool(mon_raw.get("security", True)),
    }

    stor_raw = merged.get("storage") or {}
    stor_path = Path(str(stor_raw.get("path") or ".pyivance/pyivance.db"))
    if not stor_path.is_absolute():
        stor_path = (resolved_cwd / stor_path).resolve()
    logs_dir = Path(str(stor_raw.get("logs_dir") or stor_raw.get("logsDir") or (stor_path.parent / "logs")))
    if not logs_dir.is_absolute():
        logs_dir = (resolved_cwd / logs_dir).resolve()

    raw_months = stor_raw.get("retention_months", stor_raw.get("retentionMonths"))
    retention_months = int(raw_months) if raw_months is not None else None
    if retention_months is not None and retention_months <= 0:
        raise ValueError("storage.retention_months must be positive.")
    raw_ret = stor_raw.get("retention")
    retention_str = str(raw_ret) if raw_ret is not None else (f"{retention_months}mo" if retention_months else "7d")
    retention_ms = (
        retention_months * 30 * 86400 * 1000
        if (raw_ret is None and retention_months is not None)
        else parse_duration_ms(retention_str)
    )
    persist_logs = bool(stor_raw.get("persist_logs", stor_raw.get("persistLogs", True)))

    perf_raw = merged.get("performance") or {}
    srv_raw = merged.get("server") or {}
    sec_raw = merged.get("security") or {}

    dt_raw = dash_raw.get("devtools") or {}
    trace_headers = bool(dt_raw.get("trace_headers", dt_raw.get("traceHeaders", True)))
    auto_gen_secret = bool(dt_raw.get("auto_generate_secret", dt_raw.get("autoGenerateSecret", False)))
    env_secret = resolve_secret_from_env()
    dt_secret = (str(dt_raw.get("secret")).strip() if dt_raw.get("secret") else None) or env_secret

    auth_raw = dict(dash_raw.get("auth") or {}) if dash_raw.get("auth") else {}
    explicit_api_key = str(auth_raw.get("api_key") or auth_raw.get("apiKey") or "").strip() or None
    if auto_gen_secret and not explicit_api_key and not dt_secret:
        gen = ensure_dotenv_secret(resolved_cwd)
        dt_secret = str(gen["secret"])
    effective_api_key = explicit_api_key or dt_secret
    if effective_api_key:
        auth_raw["api_key"] = effective_api_key
    resolved_auth = auth_raw if auth_raw else None

    return {
        "cwd": str(resolved_cwd),
        "config_file_path": str(file_path) if file_path else None,
        "app": {
            "name": app_name,
            "environment": environment,
            "project_id": project_id,
            "server_id": server_id,
        },
        "dashboard": {
            "enabled": bool(dash_raw.get("enabled", True)),
            "mode": str(dash_raw.get("mode", "builtin")),
            "base_path": base_path,
            "host": str(dash_raw.get("host", "127.0.0.1")),
            "port": dash_raw.get("port"),
            "watermark": str(dash_raw.get("watermark", "powered by pyivance - Raithatha Harsh")),
            "auth": resolved_auth,
            "devtools": {
                "trace_headers": trace_headers,
                "auto_generate_secret": auto_gen_secret,
                "secret": dt_secret or explicit_api_key,
            },
        },
        "monitoring": monitoring,
        "database": merged.get("database") or {},
        "server": {
            "poll_interval_ms": int(srv_raw.get("poll_interval_ms", srv_raw.get("pollIntervalMs", 5000))),
            "disk_path": str(srv_raw.get("disk_path", srv_raw.get("diskPath", "/"))),
        },
        "storage": {
            "type": str(stor_raw.get("type", "sqlite")),
            "path": str(stor_path),
            "logs_dir": str(logs_dir),
            "retention": retention_str,
            "retention_months": retention_months,
            "retention_ms": retention_ms,
            "persist_logs": persist_logs,
        },
        "performance": {
            "max_queue_size": int(perf_raw.get("max_queue_size", perf_raw.get("maxQueueSize", 5000))),
            "flush_interval_ms": int(perf_raw.get("flush_interval_ms", perf_raw.get("flushIntervalMs", 500))),
            "batch_size": int(perf_raw.get("batch_size", perf_raw.get("batchSize", 100))),
            "slow_request_ms": float(perf_raw.get("slow_request_ms", perf_raw.get("slowRequestMs", 500))),
            "health_interval_ms": int(perf_raw.get("health_interval_ms", perf_raw.get("healthIntervalMs", 15000))),
        },
        "security": {
            "capture_ip_hash": bool(sec_raw.get("capture_ip_hash", sec_raw.get("captureIpHash", True))),
            "detect_suspicious_requests": bool(sec_raw.get("detect_suspicious_requests", sec_raw.get("detectSuspiciousRequests", True))),
        },
    }
