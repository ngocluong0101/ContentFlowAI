"""Shared fixtures: isolated storage and database, sample videos, and a stateful fake of Meta.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import shutil
import subprocess
from collections.abc import Callable, Iterator
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from alembic.config import Config
from fastapi.testclient import TestClient

from alembic import command
from app.core import config, db, secrets
from app.core.config import BACKEND_DIR
from app.core.time import utcnow
from app.integrations.facebook.client import GraphClient
from app.scheduler.publishing import PublishRunner
from app.video_engine.tools import find_tool
from tests.fake_youtube import FakeYouTube

PAGE_ID = "1000"
PAGE_TOKEN = "EAATestPageToken0123456789abcdWXYZ"
USER_TOKEN = "EAATestUserToken0123456789abcdUSER"


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Any real HTTP call in a test is a bug."""

    def blocked(*_: Any, **__: Any) -> None:
        raise AssertionError("Real network access attempted")

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", blocked)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", blocked)


@pytest.fixture(scope="session")
def migrated_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    path = tmp_path_factory.mktemp("schema") / "contentflow.db"
    alembic = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic.attributes["url"] = f"sqlite:///{path}"
    command.upgrade(alembic, "head")
    return path


@pytest.fixture
def env(tmp_path: Path, migrated_db: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
    monkeypatch.setenv("CONTENTFLOW_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("CONTENTFLOW_STORAGE_DIR", str(tmp_path / "storage"))
    monkeypatch.setenv("CONTENTFLOW_BACKUP_DIR", str(tmp_path / "backups"))
    monkeypatch.setenv("CONTENTFLOW_FRONTEND_DIST", str(tmp_path / "dist"))
    monkeypatch.setenv("CONTENTFLOW_SECRET_BACKEND", "file")
    monkeypatch.setenv("CONTENTFLOW_FACEBOOK_APP_ID", "")
    caches = (config.get_settings, db.get_engine, secrets.get_secret_store)
    for cached in caches:
        cached.cache_clear()
    settings = config.get_settings()
    shutil.copy(migrated_db, settings.database_path)
    yield tmp_path
    db.get_engine().dispose()
    for cached in caches:
        cached.cache_clear()


@pytest.fixture
def client(env: Path) -> Iterator[TestClient]:
    from app.main import create_app

    with TestClient(create_app(), base_url="http://127.0.0.1:8790") as test_client:
        yield test_client


# Media


@pytest.fixture(scope="session")
def make_video(tmp_path_factory: pytest.TempPathFactory) -> Callable[..., Path]:
    """Real files made by FFmpeg, cached for the whole session."""
    ffmpeg = find_tool("ffmpeg")
    if ffmpeg is None:
        pytest.skip("FFmpeg is not installed")
    folder = tmp_path_factory.mktemp("media")

    def build(
        name: str = "a", size: str = "540x960", seconds: float = 4, fps: int = 30, audio: bool = True, ext: str = "mp4"
    ) -> Path:
        path = folder / f"{name}-{size}-{seconds}-{fps}-{audio}.{ext}"
        if path.exists():
            return path
        args = [ffmpeg, "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc2=size={size}:rate={fps}:duration={seconds}"]
        if audio:
            args += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}", "-c:a", "aac"]
        args += ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-metadata", f"title={name}"]
        subprocess.run([*args, str(path)], check=True)
        return path

    return build


@pytest.fixture
def import_video(client: TestClient, make_video: Callable[..., Path]) -> Callable[..., dict[str, Any]]:
    def run(name: str = "a", **options: Any) -> dict[str, Any]:
        path = make_video(name, **options)
        response = client.post(f"/api/videos/import?filename={name}.mp4", content=path.read_bytes())
        assert response.status_code == 201, response.text
        data: dict[str, Any] = response.json()
        return data

    return run


# Fake Meta


class FakeMeta:
    """Implements the documented Reels flow and counts what a real Page would show."""

    def __init__(self) -> None:
        self.videos: dict[str, dict[str, Any]] = {}
        self.calls: list[str] = []
        self.requests: list[httpx.Request] = []
        self.published: list[str] = []
        self.comments: list[str] = []
        # Handlers consulted first, one use each: (call name, action).
        self.faults: list[tuple[str, Callable[[httpx.Request], httpx.Response | None]]] = []
        self.upload_url = "https://rupload.facebook.com/video-upload/v27.0/{id}"
        self.scopes = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "pages_manage_engagement"]
        self.polls_until_published = 1
        # Posts on the Page that were not made by the app. Reels are missing, as in the real API.
        self.posts = [
            {
                "id": f"{PAGE_ID}_{n}",
                "message": f"Bài cũ {n}",
                "created_time": f"2026-12-{n:02}T03:00:00+0000",
                "permalink_url": f"https://www.facebook.com/{PAGE_ID}/posts/{n}",
            }
            for n in range(1, 4)
        ]
        # object id -> comments as the API returns them
        self.threads: dict[str, list[dict[str, Any]]] = {}
        self.page_metrics = {"page_media_view": [10, 20], "page_follows": [100, 101]}

    def fail(self, call: str, status: int = 400, code: int = 100, message: str = "boom", **headers: str) -> None:
        body = {"error": {"code": code, "message": message}}
        self.faults.append((call, lambda _: httpx.Response(status, json=body, headers=headers)))

    def drop(self, call: str, exc: type[httpx.TransportError] = httpx.ReadTimeout, after: bool = False) -> None:
        """Lose the connection before the request is processed, or after (`after=True`)."""

        def action(request: httpx.Request) -> httpx.Response | None:
            if after:
                self._route(call, request)
            raise exc("dropped", request=request)

        self.faults.append((call, action))

    @staticmethod
    def _name(request: httpx.Request) -> str:
        path = request.url.path
        if request.url.host == "rupload.facebook.com":
            return "upload"
        if path.endswith("/video_reels"):
            return str(json.loads(request.content)["upload_phase"])
        if path.endswith("/insights"):
            return "page_insights"
        if path.endswith("/comments") and request.method == "GET":
            return "read_comments"
        if path.endswith("/video_insights"):
            return "insights"
        fields = request.url.params.get("fields", "")
        if fields in {"status", "permalink_url"}:
            return fields.removesuffix("_url")
        return path.rsplit("/", 1)[-1]

    def __call__(self, request: httpx.Request) -> httpx.Response:
        request.read()
        name = self._name(request)
        self.calls.append(name)
        self.requests.append(request)
        for index, (call, action) in enumerate(self.faults):
            if call == name:
                del self.faults[index]
                if (response := action(request)) is not None:
                    return response
                break
        return self._route(name, request)

    def _route(self, name: str, request: httpx.Request) -> httpx.Response:
        return getattr(self, f"_{name}", self._unknown)(request)

    def _unknown(self, request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"error": {"code": 100, "message": f"Unknown {request.url.path}"}})

    def _me(self, request: httpx.Request) -> httpx.Response:
        if request.url.params["access_token"] != PAGE_TOKEN:
            return httpx.Response(400, json={"error": {"code": 100, "message": "nonexisting field (category)"}})
        return httpx.Response(200, json={"id": PAGE_ID, "name": "Trang Thử", "category": "Blog"})

    def _accounts(self, _: httpx.Request) -> httpx.Response:
        page = {"id": PAGE_ID, "name": "Trang Thử", "access_token": PAGE_TOKEN, "tasks": ["CREATE_CONTENT"]}
        return httpx.Response(200, json={"data": [page]})

    def _debug_token(self, _: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data": {"is_valid": True, "expires_at": 0, "scopes": self.scopes}})

    def _start(self, _: httpx.Request) -> httpx.Response:
        video_id = str(9000 + len(self.videos))
        self.videos[video_id] = {"bytes": 0, "size": None, "finished": False, "polls": 0, "text": ""}
        return httpx.Response(200, json={"video_id": video_id, "upload_url": self.upload_url.format(id=video_id)})

    def _upload(self, request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == f"OAuth {PAGE_TOKEN}"
        video = self.videos[request.url.path.rsplit("/", 1)[-1]]
        offset = int(request.headers["offset"])
        assert offset == video["bytes"], "upload resumed at the wrong offset"
        video["size"] = int(request.headers["file_size"])
        video["bytes"] += len(request.content)
        return httpx.Response(200, json={"success": True})

    def _finish(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert body["video_state"] == "PUBLISHED"
        video = self.videos[body["video_id"]]
        assert video["bytes"] == video["size"]
        video.update(finished=True, text=body["description"], body=body)
        return httpx.Response(200, json={"success": True, "post_id": "777"})

    def _status(self, request: httpx.Request) -> httpx.Response:
        video_id = request.url.path.rsplit("/", 1)[-1]
        video = self.videos[video_id]
        done = video["size"] is not None and video["bytes"] == video["size"]
        status: dict[str, Any] = {
            "video_status": "processing" if done else "uploading",
            "uploading_phase": {"status": "complete" if done else "in_progress", "bytes_transfered": video["bytes"]},
            "processing_phase": {"status": "not_started"},
            "publishing_phase": {"status": "not_started"},
        }
        if video["finished"]:
            video["polls"] += 1
            if video["polls"] >= self.polls_until_published:
                if video_id not in self.published:
                    self.published.append(video_id)
                status["video_status"] = "ready"
                status["publishing_phase"] = {"status": "complete", "publish_status": "published"}
            else:
                status["publishing_phase"] = {"status": "in_progress"}
        return httpx.Response(200, json={"id": video_id, "status": status})

    def _published_posts(self, request: httpx.Request) -> httpx.Response:
        start = int(request.url.params.get("after", "0"))
        body: dict[str, Any] = {"data": self.posts[start : start + 2]}
        if start + 2 < len(self.posts):
            body["paging"] = {"cursors": {"after": str(start + 2)}, "next": "https://graph.facebook.com/next"}
        return httpx.Response(200, json=body)

    def _read_comments(self, request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data": self.threads.get(request.url.path.split("/")[-2], [])})

    def _page_insights(self, request: httpx.Request) -> httpx.Response:
        name = request.url.params["metric"]
        if name not in self.page_metrics:
            message = "(#100) The value must be a valid insights metric"
            return httpx.Response(400, json={"error": {"code": 100, "message": message}})
        since = datetime.fromisoformat(request.url.params["since"])
        values = [
            {"value": v, "end_time": f"{since + timedelta(days=n + 1):%Y-%m-%d}T08:00:00+0000"}
            for n, v in enumerate(self.page_metrics[name])
        ]
        return httpx.Response(200, json={"data": [{"name": name, "period": "day", "values": values}]})

    def _comments(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert body["access_token"] == PAGE_TOKEN
        self.comments.append(body["message"])
        return httpx.Response(200, json={"id": f"c{len(self.comments)}"})

    def _permalink(self, request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"permalink_url": f"/reel/{request.url.path.rsplit('/', 1)[-1]}/"})


@pytest.fixture
def meta(env: Path, monkeypatch: pytest.MonkeyPatch) -> FakeMeta:
    fake = FakeMeta()
    from app.integrations import registry
    from app.services import accounts

    def make_client(version: str) -> GraphClient:
        return GraphClient(version, transport=httpx.MockTransport(fake))

    monkeypatch.setattr(registry, "make_graph_client", make_client)
    monkeypatch.setattr(accounts, "make_graph_client", make_client)
    return fake


@pytest.fixture
def youtube(env: Path, monkeypatch: pytest.MonkeyPatch) -> FakeYouTube:
    fake = FakeYouTube()
    from app.integrations import registry
    from app.integrations.youtube.client import YouTubeClient
    from app.integrations.youtube.oauth import GoogleOAuth, OAuthClient
    from app.services import quota
    from app.services import youtube as service

    def make_client() -> YouTubeClient:
        return YouTubeClient(meter=quota.record, transport=httpx.MockTransport(fake))

    def make_oauth(client: OAuthClient) -> GoogleOAuth:
        return GoogleOAuth(client, transport=httpx.MockTransport(fake))

    monkeypatch.setattr(registry, "make_youtube_client", make_client)
    monkeypatch.setattr(registry, "make_google_oauth", make_oauth)
    service.forget_access_tokens()
    return fake


@pytest.fixture
def page(client: TestClient, meta: FakeMeta) -> dict[str, Any]:
    response = client.post("/api/accounts/facebook/connect", json={"token": PAGE_TOKEN})
    assert response.status_code == 201, response.text
    account: dict[str, Any] = response.json()[0]
    return account


@pytest.fixture
def approved(
    client: TestClient, page: dict[str, Any], import_video: Callable[..., dict[str, Any]]
) -> Callable[..., dict[str, Any]]:
    """Import a video, fill its content and approve it."""

    def build(name: str = "a") -> dict[str, Any]:
        video = import_video(name)
        content = client.post(f"/api/videos/{video['id']}/content").json()
        body = {
            "title": f"Tiêu đề {name}",
            "caption": "Nội dung",
            "hashtags": ["AI"],
            "target_account_ids": [page["id"]],
        }
        content = client.patch(f"/api/content/{content['id']}", json=body).json()
        response = client.post(f"/api/content/{content['id']}/approve", json={"revision": content["revision"]})
        assert response.status_code == 200, response.text
        data: dict[str, Any] = response.json()
        return data

    return build


class Clock:
    """Runs the queue by hand instead of a worker process."""

    def __init__(self) -> None:
        self.runner = PublishRunner()

    def due_now(self, job_id: int) -> None:
        from app.models import PublishingJob

        with db.session_scope() as session:
            session.get_one(PublishingJob, job_id).next_attempt_at = utcnow() - timedelta(seconds=1)

    def step(self) -> str | None:
        """Claim and execute one unit of publishing work."""
        from app.scheduler import queue

        with db.session_scope() as session:
            poll, job = queue.claim_poll(session), None
            if poll is None:
                job = queue.claim_publishing_job(session, "test-worker")
        if poll is not None:
            self.runner.poll(poll)
            return "poll"
        if job is not None:
            self.runner.run(job)
            return "run"
        return None

    def run_until_idle(self, client: TestClient, job_id: int, limit: int = 12) -> dict[str, Any]:
        """Skip waiting times and drive one job until nothing is left to do."""
        for _ in range(limit):
            job: dict[str, Any] = client.get(f"/api/jobs/{job_id}").json()["job"]
            if job["status"] not in {"scheduled", "platform_processing"}:
                return job
            self.due_now(job_id)
            self.step()
        raise AssertionError(f"job did not settle: {job}")


@pytest.fixture
def clock(env: Path) -> Clock:
    return Clock()
