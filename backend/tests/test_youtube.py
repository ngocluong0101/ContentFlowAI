"""YouTube: connecting, resumable upload, schedules, quota and data retention. Google is always a fake.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import socket
import sqlite3
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from contextlib import closing
from datetime import timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core import db
from app.core.secrets import EncryptedFileStore, get_secret_store
from app.core.time import utcnow
from app.integrations.youtube.client import check_session_url
from app.integrations.youtube.publisher import YouTubePublisher, tags_length
from app.models import AnalyticsSnapshot, PublishHistory, PublishingJob, SocialAccount
from app.scheduler import queue
from app.services import analytics, backup, maintenance, quota
from app.services import youtube as service
from app.services.upload_sessions import forget_idle_sessions
from tests.conftest import Clock, FakeMeta
from tests.fake_youtube import ALL_SCOPES, CHANNEL_ID, CLIENT_JSON, REFRESH, FakeYouTube

KIB = 1024


def visit(url: str) -> tuple[int, str]:
    """What the browser does after Google redirects it."""
    try:
        with urllib.request.urlopen(url, timeout=5) as response:
            return response.status, response.read().decode()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode()


def redirect_of(flow: dict[str, Any], **query: str) -> str:
    sent = {k: v[0] for k, v in parse_qs(urlparse(flow["auth_url"]).query).items()}
    values = {"state": sent["state"], "code": "4/testcode", **query}
    return f"{sent['redirect_uri']}/?" + "&".join(f"{k}={v}" for k, v in values.items())


def settle(client: TestClient, flow_id: str) -> dict[str, Any]:
    for _ in range(50):
        flow: dict[str, Any] = client.get(f"/api/youtube/connect/{flow_id}").json()
        if flow["status"] != "waiting":
            return flow
        time.sleep(0.05)
    raise AssertionError("flow did not settle")


def connect(client: TestClient, fake: FakeYouTube, manage: bool = False) -> dict[str, Any]:
    fake.scopes = ALL_SCOPES if manage else ALL_SCOPES[:2]
    return connect_channel(client, manage)


def connect_channel(client: TestClient, manage: bool = False) -> dict[str, Any]:
    """Connect with whatever scopes the fake currently grants."""
    assert client.put("/api/youtube/client", json={"config": CLIENT_JSON}).status_code == 200
    flow = client.post("/api/youtube/connect", json={"manage": manage}).json()
    assert visit(redirect_of(flow))[0] == 200
    assert settle(client, flow["id"])["status"] == "choose"
    response = client.post(f"/api/youtube/connect/{flow['id']}/confirm", json={"channel_id": CHANNEL_ID})
    assert response.status_code == 200, response.text
    account: dict[str, Any] = response.json()
    return account


@pytest.fixture
def channel(client: TestClient, youtube: FakeYouTube) -> dict[str, Any]:
    return connect(client, youtube)


Approve = Callable[..., dict[str, Any]]


@pytest.fixture
def ready(client: TestClient, channel: dict[str, Any], import_video: Callable[..., dict[str, Any]]) -> Approve:
    """An approved post for the channel."""

    def build(name: str = "a", extra_targets: tuple[int, ...] = (), **options: Any) -> dict[str, Any]:
        video = import_video(name)
        content = client.post(f"/api/videos/{video['id']}/content").json()
        form = {"made_for_kids": False, **options}
        body = {
            "title": f"Video {name}",
            "caption": "Nội dung",
            "hashtags": ["AI"],
            "target_account_ids": [channel["id"], *extra_targets],
            "page_overrides": {str(channel["id"]): {"title": f"Shorts {name}", "youtube": form}},
        }
        content = client.patch(f"/api/content/{content['id']}", json=body).json()
        response = client.post(f"/api/content/{content['id']}/approve", json={"revision": content["revision"]})
        assert response.status_code == 200, response.text
        data: dict[str, Any] = response.json()
        return data

    return build


@pytest.fixture
def small_chunks(monkeypatch: pytest.MonkeyPatch) -> None:
    """The sample video is about 1 MB, so real chunk handling needs the smallest allowed chunk."""
    monkeypatch.setattr(YouTubePublisher, "chunk_size", 256 * KIB)


def publish(client: TestClient, content: dict[str, Any], account_id: int) -> int:
    body = {"content_id": content["id"], "account_ids": [account_id], "confirm": True}
    response = client.post("/api/publishing/now", json=body)
    assert response.status_code == 201, response.text
    return int(response.json()[0]["id"])


def schedule_native(client: TestClient, content: dict[str, Any], account_id: int, hours: float = 5) -> httpx.Response:
    when = (utcnow() + timedelta(hours=hours)).isoformat()
    body = {"content_id": content["id"], "account_id": account_id, "mode": "native", "scheduled_at": when}
    return client.post("/api/jobs/schedule", json=body)


def stage_of(job_id: int) -> tuple[str, str, str]:
    with db.session_scope() as session:
        job = session.get_one(PublishingJob, job_id)
        return job.status, job.stage, job.upload_url


def run_once(clock: Clock, job_id: int) -> None:
    clock.due_now(job_id)
    clock.step()


# Connecting


def test_connect_asks_for_the_channel_and_stores_nothing_before(client: TestClient, youtube: FakeYouTube) -> None:
    client.put("/api/youtube/client", json={"config": CLIENT_JSON})
    flow = client.post("/api/youtube/connect", json={}).json()
    query = {k: v[0] for k, v in parse_qs(urlparse(flow["auth_url"]).query).items()}
    assert query["code_challenge_method"] == "S256"
    assert query["scope"].split() == ALL_SCOPES[:2]
    assert "select_account" in query["prompt"]
    assert "GOCSPX" not in flow["auth_url"]
    visit(redirect_of(flow))
    shown = settle(client, flow["id"])
    assert shown["channels"][0]["name"] == "Kênh Thử"
    assert client.get("/api/accounts").json()["items"] == []
    client.delete(f"/api/youtube/connect/{flow['id']}")
    assert client.get("/api/accounts").json()["items"] == []
    assert client.get(f"/api/youtube/connect/{flow['id']}").status_code == 404


def test_connected_account_never_exposes_secrets(client: TestClient, channel: dict[str, Any], env: Path) -> None:
    assert channel["platform"] == "youtube"
    assert channel["handle"] == "@kenhthu"
    assert channel["missing_permissions"] == []
    text = client.get("/api/accounts").text + client.get("/api/youtube/quota").text
    for secret in (REFRESH, "GOCSPX", "ya29."):
        assert secret not in text
        assert secret.encode() not in (env / "data" / "contentflow.db").read_bytes()


def test_wrong_state_is_refused_and_the_flow_keeps_waiting(client: TestClient, youtube: FakeYouTube) -> None:
    client.put("/api/youtube/client", json={"config": CLIENT_JSON})
    flow = client.post("/api/youtube/connect", json={}).json()
    assert visit(redirect_of(flow, state="forged"))[0] == 400
    assert client.get(f"/api/youtube/connect/{flow['id']}").json()["status"] == "waiting"
    assert youtube.calls == []
    service.cancel_flow()


@pytest.mark.parametrize(
    ("arrange", "query", "expected"),
    [
        (lambda f: None, {"error": "access_denied"}, "từ chối"),
        (lambda f: setattr(f, "scopes", ALL_SCOPES[:1]), {}, "chưa cấp đủ quyền"),
        (lambda f: f.fail("channels.list", 403, "accessNotConfigured"), {}, "chưa được bật"),
        (lambda f: f.fail("channels.list", 403, "quotaExceeded"), {}, "hết hạn mức"),
        (lambda f: f.drop("token", httpx.ConnectError), {}, "Không kết nối được"),
    ],
)
def test_connect_failures_are_explained(
    client: TestClient,
    youtube: FakeYouTube,
    arrange: Callable[[FakeYouTube], None],
    query: dict[str, str],
    expected: str,
) -> None:
    client.put("/api/youtube/client", json={"config": CLIENT_JSON})
    arrange(youtube)
    flow = client.post("/api/youtube/connect", json={}).json()
    visit(redirect_of(flow, **query))
    result = settle(client, flow["id"])
    assert result["status"] == "error"
    assert expected in result["message"]
    assert client.get("/api/accounts").json()["items"] == []


def test_reconnecting_refuses_another_channel(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any]
) -> None:
    youtube.channel = {"id": "UCother00000000000000000", "title": "Kênh Khác", "customUrl": "@khac"}
    flow = client.post("/api/youtube/connect", json={"account_id": channel["id"]}).json()
    visit(redirect_of(flow))
    result = settle(client, flow["id"])
    assert result["status"] == "error"
    assert "Kênh Khác" in result["message"]


@pytest.mark.parametrize(
    "config", ["not json at all", '{"web": {"client_id": "x"}}', '{"installed": {"client_id": "x"}}']
)
def test_bad_client_file(client: TestClient, config: str) -> None:
    assert client.put("/api/youtube/client", json={"config": config}).status_code == 422


def test_expired_authorization_marks_the_account(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any]
) -> None:
    service.forget_access_tokens()
    youtube.refresh_ok = False
    account = client.post(f"/api/accounts/{channel['id']}/test").json()
    assert account["status"] == "error"
    assert "Testing" in account["last_error"]


def test_network_trouble_does_not_mark_the_account(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any]
) -> None:
    youtube.drop("channels.list", httpx.ConnectError)
    assert client.post(f"/api/accounts/{channel['id']}/test").json()["status"] == "connected"


# Approval and metadata


def test_approval_needs_an_answer_about_children(
    client: TestClient, channel: dict[str, Any], import_video: Callable[..., dict[str, Any]]
) -> None:
    video = import_video("a")
    content = client.post(f"/api/videos/{video['id']}/content").json()
    body = {"title": "T", "caption": "C", "target_account_ids": [channel["id"]]}
    content = client.patch(f"/api/content/{content['id']}", json=body).json()
    form = content["page_overrides"][str(channel["id"])]["youtube"]
    assert form["privacy"] == "private"
    assert form["made_for_kids"] is None
    response = client.post(f"/api/content/{content['id']}/approve", json={"revision": content["revision"]})
    assert response.status_code == 422
    assert "trẻ em" in response.json()["error"]["message"]


@pytest.mark.parametrize(
    "change", [{"title": "x" * 101}, {"title": "a <b>"}, {"caption": "x" * 5001}, {"youtube": {"tags": ["y" * 99] * 6}}]
)
def test_documented_limits(client: TestClient, channel: dict[str, Any], ready: Approve, change: dict[str, Any]) -> None:
    content = ready()
    override = content["page_overrides"][str(channel["id"])]
    override.pop("version_id", None)
    merged = {**override, **change, "youtube": {**override["youtube"], **change.get("youtube", {})}}
    updated = client.patch(
        f"/api/content/{content['id']}", json={"page_overrides": {str(channel["id"]): merged}}
    ).json()
    response = client.post(f"/api/content/{content['id']}/approve", json={"revision": updated["revision"]})
    assert response.json()["error"]["code"] == "youtube_incomplete"


def test_tags_are_counted_like_youtube() -> None:
    assert tags_length(["ab", "c d"]) == 2 + 1 + 5


# Upload


def test_upload_sends_the_approved_form_and_ends_private(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    content = ready(paid_promotion=True, synthetic_media=True, tags=["ai", "mẹo hay"])
    job = clock.run_until_idle(client, publish(client, content, channel["id"]))
    assert job["status"] == "uploaded_private"
    assert job["visibility"] == "private"
    assert job["published_at"] is None
    assert job["permalink"].startswith("https://www.youtube.com/watch?v=")
    (session,) = youtube.sessions.values()
    assert session["params"]["notifySubscribers"] == "false"
    assert session["body"]["snippet"]["title"] == "Shorts a"
    assert session["body"]["snippet"]["tags"] == ["ai", "mẹo hay"]
    assert session["body"]["status"] == {
        "privacyStatus": "private",
        "selfDeclaredMadeForKids": False,
        "containsSyntheticMedia": True,
    }
    assert session["body"]["paidProductPlacementDetails"] == {"hasPaidProductPlacement": True}
    assert youtube.public == []
    (row,) = client.get("/api/publishing/history").json()["items"]
    assert (row["visibility"], row["source"]) == ("private", "api")


def test_public_upload_is_published(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job = clock.run_until_idle(client, publish(client, ready(privacy="public"), channel["id"]))
    assert job["status"] == "published"
    assert len(youtube.public) == 1


def test_session_address_is_secret_and_removed(
    client: TestClient,
    youtube: FakeYouTube,
    channel: dict[str, Any],
    ready: Approve,
    clock: Clock,
    small_chunks: None,
    env: Path,
) -> None:
    job_id = publish(client, ready(), channel["id"])
    youtube.fail("chunk", 503)
    run_once(clock, job_id)
    status, stage, reference = stage_of(job_id)
    assert (status, stage) == ("scheduled", "started")
    assert reference.startswith("secret:")
    key = reference.removeprefix("secret:")
    assert "upload_id=" in (get_secret_store().get(key) or "")
    visible = client.get(f"/api/jobs/{job_id}").text + client.get("/api/logs").text
    for path in (env / "data").glob("contentflow.db*"):
        visible += path.read_bytes().decode("latin-1")
    assert "upload_id=" not in visible
    clock.run_until_idle(client, job_id)
    assert get_secret_store().get(key) is None


@pytest.mark.parametrize("fault", ["server", "lost_before", "lost_after"])
def test_interrupted_chunk_resumes_at_the_confirmed_byte(
    client: TestClient,
    youtube: FakeYouTube,
    channel: dict[str, Any],
    ready: Approve,
    clock: Clock,
    small_chunks: None,
    fault: str,
) -> None:
    job_id = publish(client, ready(), channel["id"])
    if fault == "server":
        youtube.fail("chunk", 503)
    else:
        youtube.drop("chunk", after=fault == "lost_after")
    job = clock.run_until_idle(client, job_id)
    assert job["status"] == "uploaded_private"
    assert youtube.calls.count("open") == 1
    assert "probe" in youtube.calls
    assert len(youtube.videos) == 1


@pytest.mark.parametrize("after", [True, False])
def test_lost_answer_to_the_last_chunk_never_duplicates(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock, after: bool
) -> None:
    job_id = publish(client, ready(), channel["id"])
    youtube.drop("last_chunk", after=after)
    run_once(clock, job_id)
    assert stage_of(job_id)[:2] == ("platform_processing", "finishing")
    job = clock.run_until_idle(client, job_id)
    assert job["status"] == "uploaded_private"
    assert youtube.calls.count("open") == 1
    assert len(youtube.videos) == 1


def test_unknown_outcome_waits_for_the_user_who_links_the_video(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = publish(client, ready(), channel["id"])
    youtube.drop("last_chunk", after=True)
    run_once(clock, job_id)
    youtube.sessions.clear()
    run_once(clock, job_id)
    job = client.get(f"/api/jobs/{job_id}").json()["job"]
    assert (job["status"], job["error_code"]) == ("needs_review", "outcome_unknown")
    # Retrying asks again and still refuses to upload a second copy.
    client.post(f"/api/jobs/{job_id}/retry")
    assert clock.run_until_idle(client, job_id)["status"] == "needs_review"
    assert youtube.calls.count("open") == 1
    (video_id,) = youtube.videos
    youtube.videos["foreign0000"] = {"snippet": {"channelId": "UCx"}, "status": {"privacyStatus": "public"}, "polls": 9}
    bad = client.post(f"/api/jobs/{job_id}/remote/link", json={"url": "https://youtu.be/foreign0000"})
    assert bad.json()["error"]["code"] == "wrong_channel"
    good = client.post(f"/api/jobs/{job_id}/remote/link", json={"url": f"https://youtube.com/shorts/{video_id}"})
    assert good.status_code == 200, good.text
    assert clock.run_until_idle(client, job_id)["status"] == "uploaded_private"


def test_expired_session_before_the_end_starts_again(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock, small_chunks: None
) -> None:
    job_id = publish(client, ready(), channel["id"])
    youtube.fail("chunk", 503)
    run_once(clock, job_id)
    youtube.sessions.clear()
    assert clock.run_until_idle(client, job_id)["status"] == "uploaded_private"
    assert youtube.calls.count("open") == 2
    assert len(youtube.videos) == 1


def test_worker_crash_during_the_last_chunk(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = publish(client, ready(), channel["id"])
    youtube.drop("last_chunk", after=True)
    run_once(clock, job_id)
    with db.session_scope() as session:
        job = session.get_one(PublishingJob, job_id)
        job.status, job.locked_by, job.heartbeat_at = "uploading", "dead", utcnow() - timedelta(hours=1)
    with db.session_scope() as session:
        queue.recover_interrupted(session)
    assert stage_of(job_id)[0] == "platform_processing"
    assert clock.run_until_idle(client, job_id)["status"] == "uploaded_private"
    assert len(youtube.videos) == 1


def test_changed_file_is_never_resumed(
    client: TestClient,
    youtube: FakeYouTube,
    channel: dict[str, Any],
    ready: Approve,
    clock: Clock,
    small_chunks: None,
    env: Path,
) -> None:
    job_id = publish(client, ready(), channel["id"])
    youtube.fail("chunk", 503)
    run_once(clock, job_id)
    for path in (env / "storage").rglob("*.mp4"):
        path.write_bytes(path.read_bytes() + b"x")
    run_once(clock, job_id)
    assert client.get(f"/api/jobs/{job_id}").json()["job"]["error_code"] == "file_changed"
    assert youtube.videos == {}


def test_untrusted_upload_address(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    youtube.location = "https://evil.example/upload/youtube/v3/videos?upload_id={id}"
    job = clock.run_until_idle(client, publish(client, ready(), channel["id"]))
    assert (job["status"], job["error_code"]) == ("failed", "untrusted_upload_host")


@pytest.mark.parametrize(
    "url",
    [
        "http://www.googleapis.com/upload/youtube/v3/videos",
        "https://www.googleapis.com.evil.io/upload/youtube/v3/videos",
        "https://www.googleapis.com/other",
        "https://a@www.googleapis.com/upload/youtube/v3/videos",
        "",
    ],
)
def test_session_allowlist(url: str) -> None:
    from app.integrations.base import PlatformRejected

    with pytest.raises(PlatformRejected):
        check_session_url(url)


def test_long_upload_gets_a_fresh_token(
    client: TestClient,
    youtube: FakeYouTube,
    channel: dict[str, Any],
    ready: Approve,
    clock: Clock,
    small_chunks: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    job_id = publish(client, ready(), channel["id"])
    send = YouTubePublisher.send_chunk

    def slow(self: YouTubePublisher, *args: Any) -> Any:
        service.forget_access_tokens()
        return send(self, *args)

    monkeypatch.setattr(YouTubePublisher, "send_chunk", slow)
    assert clock.run_until_idle(client, job_id)["status"] == "uploaded_private"
    used = {r.headers["authorization"] for r in youtube.requests if "upload_id" in str(r.url)}
    assert len(used) > 1


def test_cancel_between_chunks(
    client: TestClient,
    youtube: FakeYouTube,
    channel: dict[str, Any],
    ready: Approve,
    clock: Clock,
    small_chunks: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    job_id = publish(client, ready(), channel["id"])
    send = YouTubePublisher.send_chunk

    def and_cancel(self: YouTubePublisher, *args: Any) -> Any:
        assert client.post(f"/api/jobs/{job_id}/cancel").status_code == 200
        return send(self, *args)

    monkeypatch.setattr(YouTubePublisher, "send_chunk", and_cancel)
    run_once(clock, job_id)
    assert stage_of(job_id) == ("cancelled", "started", "")
    assert youtube.videos == {}


def test_rejected_video_is_a_failure(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = publish(client, ready(), channel["id"])
    run_once(clock, job_id)
    (video,) = youtube.videos.values()
    video["status"].update(uploadStatus="rejected", rejectionReason="copyright")
    job = clock.run_until_idle(client, job_id)
    assert job["status"] == "failed"
    assert "bản quyền" in job["error"]


# Schedules


def test_native_schedule_runs_on_youtube(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    response = schedule_native(client, ready(privacy="public"), channel["id"])
    assert response.status_code == 201, response.text
    job_id = response.json()["id"]
    clock.step()
    (video,) = youtube.videos.values()
    assert video["status"]["privacyStatus"] == "private"
    assert video["status"]["publishAt"].endswith("Z")
    clock.due_now(job_id)
    clock.step()
    clock.due_now(job_id)
    clock.step()
    job = client.get(f"/api/jobs/{job_id}").json()["job"]
    assert job["status"] == "remote_scheduled"
    assert youtube.public == []
    # The computer was off at the publish time; YouTube published by itself.
    youtube.now = lambda: utcnow() + timedelta(hours=6)
    clock.due_now(job_id)
    clock.step()
    job = client.get(f"/api/jobs/{job_id}").json()["job"]
    assert job["status"] == "published"
    assert len(youtube.public) == 1


def test_native_needs_public_approval_and_time(client: TestClient, channel: dict[str, Any], ready: Approve) -> None:
    content = ready()
    assert schedule_native(client, content, channel["id"]).json()["error"]["code"] == "native_needs_public"
    public = ready("b", privacy="public")
    assert schedule_native(client, public, channel["id"], hours=0.1).json()["error"]["code"] == "native_too_soon"


def test_native_upload_that_misses_its_time_is_not_published_early(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = schedule_native(client, ready(privacy="public"), channel["id"]).json()["id"]
    with db.session_scope() as session:
        session.get_one(PublishingJob, job_id).scheduled_at = utcnow() + timedelta(seconds=20)
    clock.step()
    job = client.get(f"/api/jobs/{job_id}").json()["job"]
    assert (job["status"], job["error_code"]) == ("failed", "publish_time_passed")
    assert youtube.videos == {}


def test_native_upload_starts_late_but_local_does_not(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = schedule_native(client, ready(privacy="public"), channel["id"]).json()["id"]
    with db.session_scope() as session:
        session.get_one(PublishingJob, job_id).next_attempt_at = utcnow() - timedelta(hours=2)
    with db.session_scope() as session:
        assert queue.mark_missed(session) == 0
    clock.step()
    assert len(youtube.videos) == 1


def test_schedule_refused_by_youtube_is_reported(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    youtube.accept_schedule = False
    job_id = schedule_native(client, ready(privacy="public"), channel["id"]).json()["id"]
    job = clock.run_until_idle(client, job_id)
    assert (job["status"], job["error_code"]) == ("uploaded_private", "schedule_not_set")


def make_remote(client: TestClient, clock: Clock, content: dict[str, Any], account_id: int) -> int:
    job_id = int(schedule_native(client, content, account_id).json()["id"])
    for _ in range(4):
        run_once(clock, job_id)
    assert stage_of(job_id)[0] == "remote_scheduled"
    return job_id


def test_moving_and_removing_the_schedule_on_youtube(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = make_remote(client, clock, ready(privacy="public"), channel["id"])
    (video,) = youtube.videos.values()
    when = (utcnow() + timedelta(days=2)).replace(microsecond=0)
    change = {"scheduled_at": when.isoformat(), "confirm": True}
    denied = client.post(f"/api/jobs/{job_id}/remote/schedule", json=change)
    assert denied.json()["error"]["code"] == "yt_scope"
    connect(client, youtube, manage=True)
    moved = client.post(f"/api/jobs/{job_id}/remote/schedule", json=change)
    assert moved.status_code == 200, moved.text
    assert moved.json()["scheduled_at"][:19] == when.isoformat()[:19]
    assert video["status"]["embeddable"] is True
    assert client.post(f"/api/jobs/{job_id}/cancel").status_code == 409
    assert client.post(f"/api/jobs/{job_id}/remote/unschedule", json={}).status_code == 422
    removed = client.post(f"/api/jobs/{job_id}/remote/unschedule", json={"confirm": True})
    assert removed.json()["status"] == "uploaded_private"
    assert removed.json()["error"] == ""
    assert removed.json()["scheduled_at"] is None
    assert "publishAt" not in video["status"]
    assert youtube.public == []


def test_failed_remote_change_keeps_the_known_state(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = make_remote(client, clock, ready(privacy="public"), channel["id"])
    connect(client, youtube, manage=True)
    youtube.drop("videos.update")
    assert client.post(f"/api/jobs/{job_id}/remote/unschedule", json={"confirm": True}).status_code == 409
    assert stage_of(job_id)[0] == "remote_scheduled"


def test_expired_login_does_not_lose_a_remote_schedule(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = make_remote(client, clock, ready(privacy="public"), channel["id"])
    service.forget_access_tokens()
    youtube.refresh_ok = False
    run_once(clock, job_id)
    job = client.get(f"/api/jobs/{job_id}").json()["job"]
    assert job["status"] == "remote_scheduled"
    assert "Chưa kiểm tra lại được" in job["error"]


def test_global_pause_stops_the_upload_but_says_nothing_about_youtube(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    remote = make_remote(client, clock, ready(privacy="public"), channel["id"])
    client.patch("/api/settings", json={"publishing_paused": True, "safety_mode": False})
    waiting = schedule_native(client, ready("b", privacy="public"), channel["id"], hours=9).json()["id"]
    assert clock.step() is None
    assert stage_of(waiting)[0] == "scheduled"
    assert stage_of(remote)[0] == "remote_scheduled"


def test_deleted_on_youtube(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = make_remote(client, clock, ready(privacy="public"), channel["id"])
    youtube.videos.clear()
    job = client.post(f"/api/jobs/{job_id}/remote/refresh").json()
    assert (job["status"], job["error_code"]) == ("needs_review", "remote_missing")


# Quota


def test_quota_is_counted_and_exhaustion_stops_retries(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    client.patch("/api/settings", json={"safety_mode": False})
    first, second = ready(), ready("b")
    youtube.fail("open", 403, "quotaExceeded")
    job = clock.run_until_idle(client, publish(client, first, channel["id"]))
    assert (job["status"], job["error_code"], job["attempts"]) == ("failed", "yt_quota", 1)
    before = youtube.calls.count("open")
    job = clock.run_until_idle(client, publish(client, second, channel["id"]))
    assert job["error_code"] == "yt_quota"
    assert youtube.calls.count("open") == before, "no call after Google said the quota is empty"
    buckets = {b["id"]: b for b in client.get("/api/youtube/quota").json()["buckets"]}
    assert buckets["upload"]["state"] == "exhausted"
    assert buckets["upload"]["used"] == 1
    assert buckets["default"]["used"] >= 1


def test_native_post_waits_for_the_quota_reset(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    youtube.fail("open", 403, "quotaExceeded")
    job_id = schedule_native(client, ready(privacy="public"), channel["id"], hours=72).json()["id"]
    clock.step()
    with db.session_scope() as session:
        job = session.get_one(PublishingJob, job_id)
        assert job.status == "scheduled"
        assert job.next_attempt_at is not None
        assert job.next_attempt_at > quota.next_reset()


def test_quota_day_follows_pacific_time() -> None:
    from datetime import UTC, datetime

    assert quota.quota_day(datetime(2027, 1, 2, 7, 59, tzinfo=UTC)) == "2027-01-01"
    assert quota.next_reset(datetime(2027, 1, 2, 7, 59, tzinfo=UTC)) == datetime(2027, 1, 2, 8, 0, tzinfo=UTC)


# Several platforms


def test_one_target_failing_never_touches_the_other(
    client: TestClient,
    youtube: FakeYouTube,
    meta: FakeMeta,
    channel: dict[str, Any],
    page: dict[str, Any],
    ready: Approve,
    clock: Clock,
) -> None:
    content = ready(extra_targets=(page["id"],))
    texts = {p["platform"]: p for p in content["previews"]}
    assert texts["youtube"]["title"] == "Shorts a"
    assert texts["facebook"]["title"] == "Video a"
    body = {"content_id": content["id"], "account_ids": [page["id"], channel["id"]], "confirm": True}
    jobs = {j["platform"]: j["id"] for j in client.post("/api/publishing/now", json=body).json()}
    assert set(jobs) == {"facebook", "youtube"}
    youtube.fail("open", 400, "invalidTitle")
    for _ in range(8):
        for job_id in jobs.values():
            if stage_of(job_id)[0] in {"scheduled", "platform_processing"}:
                run_once(clock, job_id)
    assert stage_of(jobs["facebook"])[0] == "published"
    assert stage_of(jobs["youtube"])[0] == "failed"
    assert client.post(f"/api/jobs/{jobs['youtube']}/retry").status_code == 200
    assert clock.run_until_idle(client, jobs["youtube"])["status"] == "uploaded_private"
    assert len(meta.published) == 1
    assert len(youtube.videos) == 1


def test_each_target_can_use_its_own_version(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock, env: Path
) -> None:
    from app.models import VideoVersion

    content = ready()
    with db.session_scope() as session:
        original = session.get_one(VideoVersion, content["version_id"])
        source = env / "storage" / original.path
        copy = source.with_name("short.mp4")
        copy.write_bytes(source.read_bytes() + b"\0" * 64)
        import hashlib

        values = {c.name: getattr(original, c.name) for c in VideoVersion.__table__.columns if c.name != "id"}
        values.update(
            path=str(Path(original.path).with_name("short.mp4")),
            kind="processed",
            size=copy.stat().st_size,
            sha256=hashlib.sha256(copy.read_bytes()).hexdigest(),
        )
        if "mtime_ns" in values:
            values["mtime_ns"] = copy.stat().st_mtime_ns
        version = VideoVersion(**values)
        session.add(version)
        session.flush()
        version_id = version.id
    override = {**content["page_overrides"][str(channel["id"])], "version_id": version_id}
    updated = client.patch(
        f"/api/content/{content['id']}", json={"page_overrides": {str(channel["id"]): override}}
    ).json()
    approved = client.post(f"/api/content/{content['id']}/approve", json={"revision": updated["revision"]})
    assert approved.status_code == 200, approved.text
    clock.run_until_idle(client, publish(client, content, channel["id"]))
    (session_state,) = youtube.sessions.values()
    assert session_state["size"] == copy.stat().st_size
    assert client.delete(f"/api/videos/{content['video_id']}/versions/{version_id}").status_code == 409


def test_affiliate_links_stay_out_of_youtube_by_default(
    client: TestClient, channel: dict[str, Any], page: dict[str, Any], ready: Approve
) -> None:
    product = client.post(
        "/api/affiliate/products",
        json={"name": "Máy xay", "network": "shopee", "affiliate_url": "https://s.shopee.vn/abc"},
    ).json()
    content = ready(extra_targets=(page["id"],))
    content = client.patch(
        f"/api/content/{content['id']}", json={"product_ids": [product["id"]], "affiliate_placement": "both"}
    ).json()
    texts = {p["platform"]: p["text"] for p in content["previews"]}
    assert "s.shopee.vn" in texts["facebook"]
    assert "s.shopee.vn" not in texts["youtube"]
    assert "s.shopee.vn" in content["comment_preview"]
    override = content["page_overrides"][str(channel["id"])]
    override["youtube"]["links_in_description"] = True
    content = client.patch(
        f"/api/content/{content['id']}", json={"page_overrides": {str(channel["id"]): override}}
    ).json()
    shown = next(p for p in content["previews"] if p["platform"] == "youtube")
    assert "s.shopee.vn" in shown["text"]
    assert any("không bấm được" in i["message"] for i in shown["issues"])


@pytest.mark.parametrize(
    ("platform", "url", "ok"),
    [
        ("tiktok", "https://www.tiktok.com/@me/video/7300000000000000000?x=1", True),
        ("instagram", "https://www.instagram.com/reel/Cabc123/", True),
        ("youtube", "https://youtu.be/abcdefghijk", True),
        ("tiktok", "https://tiktok.com.evil.io/@me/video/1", False),
        ("instagram", "http://instagram.com/reel/abc", False),
        ("youtube", "https://www.youtube.com/@channel", False),
    ],
)
def test_manual_posts(client: TestClient, platform: str, url: str, ok: bool) -> None:
    body = {"platform": platform, "url": url, "title": "Đăng tay", "published_at": utcnow().isoformat()}
    response = client.post("/api/publishing/history/manual", json=body)
    assert response.status_code == (201 if ok else 422), response.text
    if not ok:
        return
    assert response.json()["source"] == "manual"
    assert client.post("/api/publishing/history/manual", json=body).json()["error"]["code"] == "duplicate_post"
    assert client.get("/api/analytics", params={"platform": "facebook"}).json()["items"] == []
    assert client.delete(f"/api/publishing/history/{response.json()['id']}").status_code == 204


# Numbers and retention


def test_youtube_numbers_stay_separate_and_raw(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    clock.run_until_idle(client, publish(client, ready(privacy="public"), channel["id"]))
    assert client.post("/api/analytics/sync", params={"platform": "youtube"}).json()["updated"] == 1
    data = client.get("/api/analytics", params={"platform": "youtube"}).json()
    assert data["items"][0]["metrics"] == {"views": 12, "reactions": 3}
    assert "comments" in data["items"][0]["unavailable"]
    assert data["trend"] == {}
    assert client.get("/api/analytics").json()["items"] == []
    youtube.videos.clear()
    client.post("/api/analytics/sync", params={"platform": "youtube"})
    assert client.get("/api/analytics", params={"platform": "youtube"}).json()["items"][0]["metrics"] == {}


def test_disconnect_revokes_and_deletes_api_data(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock, env: Path
) -> None:
    clock.run_until_idle(client, publish(client, ready(privacy="public"), channel["id"]))
    client.post("/api/analytics/sync")
    from app.services.maintenance import backup_database

    with sqlite3.connect(backup_database(3)) as copy:
        assert copy.execute("SELECT count(*) FROM analytics_snapshots").fetchone()[0] == 0
        assert copy.execute("SELECT response FROM publish_history").fetchone()[0] == "{}"
    account = client.post(f"/api/accounts/{channel['id']}/disconnect").json()
    assert account["status"] == "disconnected"
    assert youtube.revoked == [REFRESH]
    assert get_secret_store().get(f"youtube-channel-{CHANNEL_ID}") is None
    with db.session_scope() as session:
        assert session.query(AnalyticsSnapshot).count() == 0
        assert session.query(PublishHistory).one().response == {}


def test_disconnect_offline_says_that_google_was_not_told(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any]
) -> None:
    youtube.drop("revoke", httpx.ConnectError)
    account = client.post(f"/api/accounts/{channel['id']}/disconnect").json()
    assert account["status"] == "disconnected"
    assert "myaccount.google.com/permissions" in account["last_error"]


def test_unverified_channel_loses_its_data_before_30_days(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    clock.run_until_idle(client, publish(client, ready(privacy="public"), channel["id"]))
    client.post("/api/analytics/sync")
    service.forget_access_tokens()
    youtube.refresh_ok = False
    for days, left in ((8, 1), (30, 0)):
        with db.session_scope() as session:
            session.get_one(SocialAccount, channel["id"]).token_checked_at = utcnow() - timedelta(days=days)
        with db.session_scope() as session:
            assert service.verify_due(session) == 1
        with db.session_scope() as session:
            assert session.query(AnalyticsSnapshot).count() == left


def age_numbers(days: int) -> None:
    with db.session_scope() as session:
        for snapshot in session.query(AnalyticsSnapshot):
            snapshot.created_at = utcnow() - timedelta(days=days)


def test_numbers_are_confirmed_again_within_30_days(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    clock.run_until_idle(client, publish(client, ready(privacy="public"), channel["id"]))
    client.post("/api/analytics/sync", params={"platform": "youtube"})

    def numbers() -> int:
        with db.session_scope() as session:
            analytics.reverify_youtube(session)
            return session.query(AnalyticsSnapshot).count()

    age_numbers(10)
    assert numbers() == 1
    age_numbers(26)
    assert numbers() == 2
    # Google cannot be reached: kept until the 30 days run out, then deleted.
    age_numbers(26)
    youtube.drop("videos.list", httpx.ConnectError)
    assert numbers() == 2
    age_numbers(30)
    youtube.drop("videos.list", httpx.ConnectError)
    assert numbers() == 0


def test_numbers_of_a_deleted_video_are_removed(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    clock.run_until_idle(client, publish(client, ready(privacy="public"), channel["id"]))
    client.post("/api/analytics/sync", params={"platform": "youtube"})
    age_numbers(26)
    youtube.videos.clear()
    with db.session_scope() as session:
        analytics.reverify_youtube(session)
        assert session.query(AnalyticsSnapshot).count() == 0


def test_raw_answers_are_not_stored(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock, env: Path
) -> None:
    clock.run_until_idle(client, publish(client, ready(privacy="public"), channel["id"]))
    with db.session_scope() as session:
        assert session.query(PublishHistory).one().response == {}
    dump = "\n".join(sqlite3.connect(env / "data" / "contentflow.db").iterdump())
    assert "uploadStatus" not in dump


def test_restore_removes_numbers_from_the_database_it_sets_aside(
    client: TestClient,
    youtube: FakeYouTube,
    channel: dict[str, Any],
    ready: Approve,
    clock: Clock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clock.run_until_idle(client, publish(client, ready(privacy="public"), channel["id"]))
    client.post("/api/analytics/sync", params={"platform": "youtube"})
    copy = maintenance.backup_database(keep=3)
    monkeypatch.setattr(backup, "app_is_running", lambda: False)
    aside = Path(backup.apply_restore(copy)["previous_data"]) / "database" / "contentflow.db"
    with closing(sqlite3.connect(aside)) as old:
        assert old.execute("SELECT count(*) FROM publish_history").fetchone() == (1,)
        assert old.execute("SELECT count(*) FROM analytics_snapshots").fetchone() == (0,)


# Upload addresses


def interrupted(client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock) -> int:
    """A post whose upload stopped half way, with its address in the secret store."""
    job_id = publish(client, ready(), channel["id"])
    youtube.drop("last_chunk", httpx.ConnectError)
    clock.step()
    assert len(upload_secrets()) == 1
    return job_id


def upload_secrets() -> list[str]:
    store = get_secret_store()
    assert isinstance(store, EncryptedFileStore)
    return [key for key in store._load() if key.startswith("upload-session-")]


def test_disconnect_forgets_upload_addresses(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    interrupted(client, youtube, channel, ready, clock)
    assert client.post(f"/api/accounts/{channel['id']}/disconnect").status_code == 200
    assert upload_secrets() == []


def test_deleting_the_video_forgets_upload_addresses(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = interrupted(client, youtube, channel, ready, clock)
    with db.session_scope() as session:
        job = session.get_one(PublishingJob, job_id)
        job.status = "failed"
    video_id = client.get(f"/api/jobs/{job_id}").json()["job"]["video_id"]
    response = client.delete(f"/api/videos/{video_id}")
    assert response.status_code == 204, response.text
    assert upload_secrets() == []


def test_abandoned_upload_addresses_expire_without_a_second_video(
    client: TestClient, youtube: FakeYouTube, channel: dict[str, Any], ready: Approve, clock: Clock
) -> None:
    job_id = interrupted(client, youtube, channel, ready, clock)
    with db.session_scope() as session:
        session.get_one(PublishingJob, job_id).status = "failed"
    with db.session_scope() as session:
        assert forget_idle_sessions(session) == 0
        assert forget_idle_sessions(session, timedelta(0)) == 1
    assert upload_secrets() == []
    assert client.post(f"/api/jobs/{job_id}/retry").status_code == 200
    assert clock.run_until_idle(client, job_id)["status"] == "uploaded_private"
    assert len(youtube.videos) == 1


# Loopback


def test_silent_connection_does_not_block_the_answer(client: TestClient, youtube: FakeYouTube) -> None:
    """Chrome opens spare connections and sends nothing on them."""
    client.put("/api/youtube/client", json={"config": CLIENT_JSON})
    flow = client.post("/api/youtube/connect", json={}).json()
    address = urlparse(redirect_of(flow))
    with socket.create_connection((address.hostname or "", address.port or 0)):
        with urllib.request.urlopen(redirect_of(flow), timeout=10) as response:
            assert response.status == 200
    assert settle(client, flow["id"])["status"] == "choose"


def test_unconfirmed_tokens_do_not_stay_in_memory(
    client: TestClient, youtube: FakeYouTube, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "FLOW_SECONDS", 2)
    client.put("/api/youtube/client", json={"config": CLIENT_JSON})
    flow = client.post("/api/youtube/connect", json={}).json()
    pending = service.get_flow(flow["id"])
    visit(redirect_of(flow))
    assert pending.tokens is not None
    deadline = time.monotonic() + 10
    while pending.tokens is not None and time.monotonic() < deadline:
        time.sleep(0.1)
    assert pending.tokens is None
    assert client.get(f"/api/youtube/connect/{flow['id']}").status_code == 404


def test_platform_matrix(client: TestClient) -> None:
    platforms = {p["id"]: p for p in client.get("/api/platforms").json()}
    keys = {frozenset(p["capabilities"]) for p in platforms.values()}
    assert len(keys) == 1
    assert platforms["youtube"]["available"]
    assert platforms["youtube"]["capabilities"]["native_schedule"] == "yes"
    assert platforms["facebook"]["capabilities"]["native_schedule"] == "no"
    assert not platforms["tiktok"]["available"]
    assert json.dumps(platforms)
