"""FastAPI application factory. Also serves the built frontend when it exists.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api import affiliate, ai, channels, clips, content, operations, publishing, research, revenue, system, videos
from app.core.config import get_settings
from app.core.db import session_scope
from app.core.errors import NotFound, install_error_handlers
from app.core.http_guard import OriginGuard
from app.core.logging import setup_logging
from app.services.seed import seed_prompts

logger = logging.getLogger("contentflow.frontend")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    setup_logging()
    with session_scope() as session:
        seed_prompts(session)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="ContentFlow AI", version="0.1.0", lifespan=lifespan, docs_url="/api/docs", redoc_url=None)
    app.add_middleware(OriginGuard, allowed_origins=settings.allowed_origins)
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.allowed_origins, allow_methods=["*"], allow_headers=["content-type"]
    )
    # Rejects DNS-rebinding: a foreign hostname pointing at 127.0.0.1.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", settings.host])
    install_error_handlers(app)
    for module in (videos, clips, content, ai, publishing, channels, research, affiliate, revenue, operations, system):
        app.include_router(module.router)
    _serve_frontend(app)
    return app


def _serve_frontend(app: FastAPI) -> None:
    dist = get_settings().frontend_dist
    if missing := get_settings().missing_frontend():
        logger.warning("The interface is not built, missing: %s", missing[0])

    @app.get("/api/{path:path}", include_in_schema=False)
    def unknown_api(path: str) -> None:
        raise NotFound("Endpoint không tồn tại.")

    if (dist / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str) -> FileResponse:
        """Client-side routes all return index.html."""
        if not (dist / "index.html").is_file():
            raise NotFound("Giao diện chưa được build.", hint="Chạy npm run build trong thư mục frontend.")
        static = (dist / path).resolve()
        if path and static.is_file() and static.is_relative_to(dist.resolve()):
            return FileResponse(static)
        return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})
