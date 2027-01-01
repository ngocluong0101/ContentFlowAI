"""Platforms without an integration, and the links accepted when a post made by hand is recorded.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from urllib.parse import parse_qs, urlparse

MANUAL_ONLY = {
    "oauth": "no",
    "token_refresh": "no",
    "validation": "no",
    "resumable_upload": "no",
    "native_schedule": "no",
    "local_schedule": "no",
    "analytics": "no",
    "comment": "no",
    "affiliate_link": "manual",
    "manual_export": "yes",
}

HOSTS = {
    "facebook": {"facebook.com", "fb.watch"},
    "youtube": {"youtube.com", "youtu.be"},
    "instagram": {"instagram.com"},
    "tiktok": {"tiktok.com"},
}
_PATHS = {
    "facebook": re.compile(r"/(?:reel|[^/]+/videos)/(\d+)"),
    "youtube": re.compile(r"/(?:shorts|live)/([\w-]{11})(?:/|$)"),
    "instagram": re.compile(r"/(?:[^/]+/)?(?:reel|reels|p)/([\w-]+)"),
    "tiktok": re.compile(r"/@[^/]+/video/(\d+)"),
}


def parse_post_url(platform: str, url: str) -> tuple[str, str] | None:
    """(clean https link, remote id). The id is empty for short links. None when the link is not from the platform."""
    parsed = urlparse(url.strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or parsed.username or parsed.port not in (None, 443):
        return None
    if not any(host == h or host.endswith(f".{h}") for h in HOSTS.get(platform, set())):
        return None
    if not parsed.path.strip("/"):
        return None
    found = _PATHS[platform].search(parsed.path)
    remote_id = found.group(1) if found else ""
    query = ""
    watch = parse_qs(parsed.query).get("v", [""])[0]
    if platform == "youtube" and host == "youtu.be":
        remote_id = parsed.path.strip("/").split("/")[0]
    elif platform in {"youtube", "facebook"} and watch and parsed.path.rstrip("/") == "/watch":
        remote_id, query = watch, f"?v={watch}"
    if platform == "youtube" and not re.fullmatch(r"[\w-]{11}", remote_id):
        return None
    return f"https://{host}{parsed.path}{query}", remote_id
