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
) -> tuple[bool, bool]:
    if not auth or (not auth.get("api_key") and not (auth.get("username") and auth.get("password"))):
        return True, False

    api_key = auth.get("api_key") or auth.get("apiKey")
    norm = {k.lower(): v for k, v in headers.items()}
    x_key = norm.get("x-pyivance-key") or norm.get("x-nodewatch-key")
    if api_key and x_key and _timing_safe_eq(x_key, str(api_key)):
        return True, False
    if api_key and query_api_key and _timing_safe_eq(query_api_key, str(api_key)):
        return True, False

    auth_hdr = norm.get("authorization", "")
    if auth_hdr:
        low = auth_hdr.lower()
        if api_key and low.startswith("bearer "):
            if _timing_safe_eq(auth_hdr[7:].strip(), str(api_key)):
                return True, False
        if auth.get("username") and auth.get("password") and low.startswith("basic "):
            try:
                decoded = base64.b64decode(auth_hdr[6:].strip()).decode("utf-8")
                user, pwd = decoded.split(":", 1)
                if _timing_safe_eq(user, str(auth["username"])) and _timing_safe_eq(pwd, str(auth["password"])):
                    return True, False
            except Exception:
                pass

    challenge_basic = bool(auth.get("username") and auth.get("password") and not api_key)
    return False, challenge_basic
