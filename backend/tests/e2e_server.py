"""The real API and worker with a fake Meta, a fake Google and a throwaway data folder, for browser tests.

Run from `backend/`: `python -m tests.e2e_server`. It refuses every other network host, so it can never
reach a real Page, and it never touches the user's data.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import os
import shutil
import sys
import tempfile
import threading
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(tempfile.mkdtemp(prefix="contentflow-e2e-"))
PORT = os.environ.get("E2E_PORT", "8795")
os.environ.update(
    CONTENTFLOW_PORT=PORT,
    CONTENTFLOW_DATA_DIR=str(ROOT / "data"),
    CONTENTFLOW_STORAGE_DIR=str(ROOT / "storage"),
    CONTENTFLOW_BACKUP_DIR=str(ROOT / "backups"),
    CONTENTFLOW_SECRET_BACKEND="file",
    CONTENTFLOW_FACEBOOK_APP_ID="",
    # Where "start at sign-in" writes its file, so the tests never touch the real one.
    XDG_CONFIG_HOME=str(ROOT / "config"),
    APPDATA=str(ROOT / "config"),
)


def main() -> None:
    from app.core.config import get_settings

    settings = get_settings()
    print(f"Interface: {settings.frontend_dist}", file=sys.stderr, flush=True)
    if missing := settings.missing_frontend():
        # The API would still look healthy, and every browser test would fail for an unrelated reason.
        shutil.rmtree(ROOT, ignore_errors=True)
        sys.exit(f"The interface is not built, missing {missing[0]}. Run `npm run build` in frontend/.")
    from app.cli import migrate, serve
    from app.core.db import session_scope
    from app.integrations import registry
    from app.integrations.facebook.client import GraphClient
    from app.integrations.youtube.client import YouTubeClient
    from app.integrations.youtube.oauth import GoogleOAuth
    from app.services import accounts, desktop, quota
    from app.services.settings import save_settings
    from app.worker import Worker
    from tests.conftest import FakeMeta
    from tests.fake_youtube import ALL_SCOPES, ANALYTICS, ENGAGE, REVENUE, FakeYouTube

    fake = FakeMeta()
    google = FakeYouTube()
    google.scopes = [*ALL_SCOPES, ENGAGE, ANALYTICS, REVENUE]
    fake.scopes += ["pages_read_user_content", "read_insights"]
    fake.threads[fake.posts[-1]["id"]] = [
        {"id": "9_1", "message": "Giá bao nhiêu vậy shop?", "created_time": "2026-12-20T02:00:00+0000"},
        {"id": "9_2", "message": "Hay quá", "created_time": "2026-12-20T03:00:00+0000"},
    ]
    google.add_thread("t-old", google.add_old_video("Video cũ trên kênh"), "Mua ở đâu vậy bạn?")

    def offline(*_: Any, **__: Any) -> None:
        raise httpx.ConnectError("The test server has no network")

    httpx.HTTPTransport.handle_request = offline  # type: ignore[method-assign, assignment]
    httpx.AsyncHTTPTransport.handle_async_request = offline  # type: ignore[method-assign, assignment]

    desktop._reachable = lambda host: host == "graph.facebook.com"  # type: ignore[assignment]

    def make_client(version: str) -> GraphClient:
        return GraphClient(version, transport=httpx.MockTransport(fake))

    registry.make_graph_client = make_client  # type: ignore[assignment]
    accounts.make_graph_client = make_client  # type: ignore[assignment]
    registry.make_youtube_client = lambda: YouTubeClient(  # type: ignore[assignment]
        meter=quota.record, transport=httpx.MockTransport(google)
    )
    registry.make_google_oauth = lambda client: GoogleOAuth(  # type: ignore[assignment]
        client, transport=httpx.MockTransport(google)
    )
    migrate()
    with session_scope() as session:
        save_settings(session, {"safety_min_gap_minutes": 0})
    worker = Worker()
    threading.Thread(target=worker.run, daemon=True).start()
    try:
        serve()
    finally:
        worker.stop.set()
        shutil.rmtree(ROOT, ignore_errors=True)


if __name__ == "__main__":
    main()
