from __future__ import annotations

import base64
import hmac
from typing import Any


def _timing_safe_eq(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def is_authorized_request(
    headers: dict[str, str],
    query_api_key: str | None,
    auth: dict[str, Any] | None,
    devtools: dict[str, Any] | None = None,
) -> tuple[bool, bool]:
    api_key = (auth or {}).get("api_key") or (auth or {}).get("apiKey")
    dt_secret = (devtools or {}).get("secret")
    candidate_secrets = [str(s) for s in (api_key, dt_secret) if s]

    has_basic = bool(auth and auth.get("username") and auth.get("password"))
    if not candidate_secrets and not has_basic:
        return True, False

    norm = {k.lower(): v for k, v in headers.items()}
    for hdr_name in ("x-ivance-secret", "x-ivance-key", "x-pyivance-key", "x-nodewatch-key"):
        val = norm.get(hdr_name)
        if val and any(_timing_safe_eq(val, sec) for sec in candidate_secrets):
            return True, False

    if query_api_key and any(_timing_safe_eq(query_api_key, sec) for sec in candidate_secrets):
        return True, False

    auth_hdr = norm.get("authorization", "")
    if auth_hdr:
        low = auth_hdr.lower()
        if candidate_secrets and low.startswith("bearer "):
            tok = auth_hdr[7:].strip()
            if any(_timing_safe_eq(tok, sec) for sec in candidate_secrets):
                return True, False
        if has_basic and auth and low.startswith("basic "):
            try:
                decoded = base64.b64decode(auth_hdr[6:].strip()).decode("utf-8")
                user, pwd = decoded.split(":", 1)
                if _timing_safe_eq(user, str(auth["username"])) and _timing_safe_eq(pwd, str(auth["password"])):
                    return True, False
            except Exception:
                pass

    challenge_basic = bool(has_basic and not candidate_secrets)
    return False, challenge_basic
