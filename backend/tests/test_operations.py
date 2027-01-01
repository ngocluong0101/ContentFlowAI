"""Backup, restore, environment check, per-post pause and the dry run.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import stat
import zipfile
from datetime import timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.db import session_scope
from app.core.errors import AppError
from app.core.time import utcnow
from app.models import PublishHistory, PublishingJob, SocialAccount
from app.scheduler import queue
from app.scheduler.media import run_task
from app.services import backup, doctor
from app.services.analytics import sync_due
from tests.conftest import PAGE_TOKEN, Clock, FakeMeta
from tests.test_publishing import schedule

Json = dict[str, Any]


def rewrite(source: Path, change: Any) -> Path:
    """Copy an archive while letting `change(name, data)` tamper with it."""
    target = source.with_name("contentflow-full-20200101-000000.zip")
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, "w") as new:
        for name in old.namelist():
            for item in change(name, old.read(name)):
                new.writestr(*item)
    return target


class TestBackup:
    def test_round_trip(
        self, client: TestClient, page: Json, import_video: Any, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        video = import_video("a")
        response = client.post("/api/backups/full")
        assert response.status_code == 202, response.text
        run_task(response.json()["id"])
        listed = [b for b in client.get("/api/backups").json() if b["kind"] == "full"]
        assert len(listed) == 1
        archive = backup.full_path(listed[0]["name"])
        assert PAGE_TOKEN.encode() not in archive.read_bytes()
        names = zipfile.ZipFile(archive).namelist()
        assert not any("secret" in n or ".env" in n for n in names)
        assert any(n.startswith("storage/originals/") for n in names)

        client.delete(f"/api/videos/{video['id']}")
        assert client.get(f"/api/videos/{video['id']}").status_code == 404
        monkeypatch.setattr(backup, "app_is_running", lambda: False)
        result = backup.apply_restore(archive)
        assert client.get(f"/api/videos/{video['id']}").json()["name"] == video["name"]
        backup.hold_publishing()
        assert client.get("/api/health").json()["publishing_paused"] is True
        media = get_settings().storage_dir / "originals"
        assert any(media.rglob("*.mp4"))
        assert (Path(result["previous_data"]) / "database" / "contentflow.db").is_file()

    def test_refuses_while_running(self, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        archive = backup.create_full()
        monkeypatch.setattr(backup, "app_is_running", lambda: True)
        with pytest.raises(AppError, match="tắt ContentFlow"):
            backup.apply_restore(archive)

    def test_restore_to_separate_folder(self, client: TestClient, env: Path) -> None:
        result = backup.restore_to(backup.create_full(), env / "elsewhere")
        assert result["files"] == 1 and (env / "elsewhere" / backup.DATABASE).is_file()
        with pytest.raises(AppError, match="phải trống"):
            backup.restore_to(backup.create_full(), env / "elsewhere")

    def test_damaged_content(self, client: TestClient, import_video: Any, env: Path) -> None:
        import_video("a")
        good = backup.create_full()
        bad = rewrite(good, lambda n, d: [(n, d[:-1] + bytes([d[-1] ^ 1]) if "originals" in n else d)])
        with pytest.raises(AppError, match="bị hỏng"):
            backup.verify(bad)
        with pytest.raises(AppError, match="bị hỏng"):
            backup.restore_to(bad, env / "out")
        assert not (env / "out").exists()

    @pytest.mark.parametrize("name", ["../evil.txt", "/etc/evil", "storage/../../evil", "storage\\..\\evil", "C:/evil"])
    def test_traversal(self, client: TestClient, env: Path, name: str) -> None:
        bad = rewrite(backup.create_full(), lambda n, d: [(n, d), (name, b"x")] if n == backup.MANIFEST else [(n, d)])
        with pytest.raises(AppError, match="không an toàn"):
            backup.restore_to(bad, env / "out")

    def test_symlink(self, client: TestClient) -> None:
        link = zipfile.ZipInfo("storage/assets/link")
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        bad = rewrite(
            backup.create_full(), lambda n, d: [(n, d), (link, b"/etc/passwd")] if n == backup.MANIFEST else [(n, d)]
        )
        with pytest.raises(AppError, match="không an toàn"):
            backup.verify(bad)

    def test_newer_version_is_refused(self, client: TestClient) -> None:
        def newer(name: str, data: bytes) -> list[tuple[str, bytes]]:
            return [
                (
                    name,
                    json.dumps({**json.loads(data), "schema_revision": "9999"}).encode()
                    if name == backup.MANIFEST
                    else data,
                )
            ]

        with pytest.raises(AppError, match="mới hơn"):
            backup.verify(rewrite(backup.create_full(), newer))

    def test_old_copies_go_only_after_a_valid_new_one(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        folder = get_settings().backup_dir
        for day in (1, 2, 3):
            (folder / f"contentflow-full-2025010{day}-000000.zip").write_bytes(b"old")

        def broken(*_: Any, **__: Any) -> None:
            raise AppError("hỏng")

        with monkeypatch.context() as patch:
            patch.setattr(backup, "verify", broken)
            with pytest.raises(AppError):
                backup.create_full(keep=2)
        assert len(backup.list_full()) == 3 and not list(folder.glob("*.partial"))
        backup.create_full(keep=2)
        assert len(backup.list_full()) == 2

    def test_name_cannot_leave_the_folder(self, client: TestClient) -> None:
        assert client.post("/api/backups/..%2F..%2Fx.zip/verify").status_code in {404, 405, 422}
        assert client.post("/api/backups/x.zip/verify").status_code == 422

    def test_doctor(self, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
        def offline(*_: Any, **__: Any) -> None:
            raise httpx.ConnectError("offline")

        monkeypatch.setattr(httpx, "get", offline)
        names = {name for _, name, _ in doctor.run()}
        assert {"FFmpeg", "Cơ sở dữ liệu", "Worker", "Ổ đĩa"} <= names


class TestPauseOneJob:
    def test_paused_job_is_not_claimed(self, client: TestClient, approved: Any, clock: Clock, meta: FakeMeta) -> None:
        job = schedule(client, approved())
        assert client.post(f"/api/jobs/{job['id']}/pause").json()["paused"] is True
        clock.due_now(job["id"])
        assert clock.step() is None and meta.published == []

    def test_resume_before_time(self, client: TestClient, approved: Any, clock: Clock) -> None:
        job = schedule(client, approved())
        client.post(f"/api/jobs/{job['id']}/pause")
        assert client.post(f"/api/jobs/{job['id']}/resume").json()["paused"] is False
        assert clock.run_until_idle(client, job["id"])["status"] == "published"

    def test_resume_after_time_needs_a_new_time(self, client: TestClient, approved: Any, clock: Clock) -> None:
        job = schedule(client, approved())
        client.post(f"/api/jobs/{job['id']}/pause")
        clock.due_now(job["id"])
        assert client.post(f"/api/jobs/{job['id']}/resume").json()["error"]["code"] == "time_in_past"

    def test_overdue_paused_job_says_why(self, client: TestClient, approved: Any) -> None:
        job = schedule(client, approved())
        client.post(f"/api/jobs/{job['id']}/pause")
        with session_scope() as session:
            row = session.get_one(PublishingJob, job["id"])
            row.next_attempt_at = row.scheduled_at = utcnow() - timedelta(days=1)
        with session_scope() as session:
            queue.mark_missed(session)
        found = client.get(f"/api/jobs/{job['id']}").json()["job"]
        assert found["status"] == "missed" and "tạm dừng" in found["error"]


class TestDryRun:
    def test_shows_exact_text_and_sends_nothing(
        self, client: TestClient, approved: Any, page: Json, meta: FakeMeta
    ) -> None:
        content, before = approved(), len(meta.calls)
        result = client.post("/api/jobs/preflight", json={"content_id": content["id"], "account_id": page["id"]}).json()
        assert result["ok"] and "Nội dung" in result["text"] and result["page_id"] == page["external_id"]
        assert len(meta.calls) == before and client.get("/api/jobs").json()["total"] == 0

    def test_unapproved(self, client: TestClient, page: Json, import_video: Any) -> None:
        content = client.post(f"/api/videos/{import_video('a')['id']}/content").json()
        result = client.post("/api/jobs/preflight", json={"content_id": content["id"], "account_id": page["id"]}).json()
        assert not result["ok"]
        assert "approval" in {c["id"] for c in result["checks"] if not c["ok"]}

    def test_token_expiring_before_the_post(self, client: TestClient, approved: Any, page: Json) -> None:
        content = approved()
        with session_scope() as session:
            session.get_one(SocialAccount, page["id"]).token_expires_at = utcnow() + timedelta(hours=1)
        body = {"content_id": content["id"], "account_id": page["id"]}
        later = (utcnow() + timedelta(hours=5)).isoformat()
        result = client.post("/api/jobs/preflight", json={**body, "scheduled_at": later}).json()
        assert [c["id"] for c in result["checks"] if not c["ok"]] == ["account"]


class TestMetrics:
    @pytest.fixture
    def posts(self, client: TestClient, page: Json, meta: FakeMeta, monkeypatch: pytest.MonkeyPatch) -> Any:
        def insights(_: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"data": [{"name": "blue_reels_play_count", "values": [{"value": 200}]}]})

        monkeypatch.setattr(meta, "_insights", insights, raising=False)
        monkeypatch.setattr(meta, "_unknown", lambda _: httpx.Response(200, json={}))

        def add(count: int, hours: float) -> None:
            with session_scope() as session:
                for n in range(count):
                    session.add(
                        PublishHistory(
                            account_id=page["id"],
                            platform="facebook",
                            page_name="",
                            remote_video_id=f"{hours}-{n}",
                            published_at=utcnow() - timedelta(hours=hours),
                        )
                    )

        return add

    def test_every_post_is_reached(self, client: TestClient, posts: Any) -> None:
        posts(120, 500)
        updated, cursor, calls = 0, None, 0
        while calls < 5:
            result = client.post("/api/analytics/sync", params={"before_id": cursor} if cursor else {}).json()
            updated, cursor, calls = updated + result["updated"], result["next_id"], calls + 1
            if cursor is None:
                break
        assert (updated, calls) == (120, 3)
        items = client.get("/api/analytics").json()["items"]
        assert all(r["metrics"] and r["at_age"] == {} for r in items), "late numbers are not shown as an early age"

    def test_rate_limit_stops_the_walk(self, client: TestClient, posts: Any, meta: FakeMeta) -> None:
        posts(60, 500)
        meta.fail("insights", code=4)
        result = client.post("/api/analytics/sync").json()
        assert result["next_id"] is None and result["updated"] == 0 and result["errors"]

    def test_milestones_are_collected_once(self, client: TestClient, posts: Any) -> None:
        for hours in (3, 25, 50, 73, 169, 400):
            posts(1, hours)
        with session_scope() as session:
            assert sync_due(session) == 3
            assert sync_due(session) == 0
        ages = [set(r["at_age"]) for r in client.get("/api/analytics").json()["items"]]
        assert ages == [set(), {"24h"}, set(), {"72h"}, {"7d"}, set()]
