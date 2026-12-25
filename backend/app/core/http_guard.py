"""Blocks cross-site writes. The API has no login, so the browser origin is the trust boundary.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.errors import envelope

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


class OriginGuard:
    def __init__(self, app: ASGIApp, allowed_origins: list[str]) -> None:
        self.app = app
        self.allowed = set(allowed_origins)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in SAFE_METHODS:
            headers = {k.decode().lower(): v.decode("latin-1") for k, v in scope["headers"]}
            origin = headers.get("origin")
            cross_site = headers.get("sec-fetch-site") == "cross-site"
            if (origin is not None and origin not in self.allowed) or (origin is None and cross_site):
                body = envelope("origin_not_allowed", "Yêu cầu đến từ nguồn không được phép.")
                await JSONResponse(body, 403)(scope, receive, send)
                return
        await self.app(scope, receive, send)
