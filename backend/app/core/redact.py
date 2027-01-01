"""Removes secrets from anything that is logged, stored or shown.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from typing import Any

MASK = "***"
_SECRET_KEYS = re.compile(
    r"(token|secret|authorization|password|api_?key|appsecret_proof|upload_url|code_verifier)", re.I
)
_PATTERNS = [
    re.compile(r"((?:access_token|input_token|fb_exchange_token|client_secret|appsecret_proof)=)[^&\s\"']+", re.I),
    re.compile(r"((?:OAuth|Bearer)\s+)[A-Za-z0-9|._\-]{8,}", re.I),
    re.compile(r"()\bEAA[A-Za-z0-9]{10,}"),
    # Google: access tokens, refresh tokens, client secrets, and resumable upload sessions.
    re.compile(r"()\bya29\.[A-Za-z0-9_\-.]{8,}"),
    re.compile(r"()\b1//[A-Za-z0-9_\-]{10,}"),
    re.compile(r"()\bGOCSPX-[A-Za-z0-9_\-]{8,}"),
    re.compile(r"((?:upload_id|refresh_token|code_verifier|[?&]code)=)[^&\s\"']+", re.I),
]


def redact_text(text: str) -> str:
    for pattern in _PATTERNS:
        text = pattern.sub(lambda m: f"{m.group(1)}{MASK}", text)
    return text


def redact(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: MASK if isinstance(v, str) and _SECRET_KEYS.search(str(k)) else redact(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [redact(v) for v in value]
    return redact_text(value) if isinstance(value, str) else value


def mask_token(token: str) -> str:
    """Short display form. Reveals the last four characters only."""
    return f"••••{token[-4:]}" if len(token) >= 12 else "••••"
