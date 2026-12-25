"""Publishing flow against the fake Meta: happy path, lost responses, crashes, retries, guards.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import threading
from collections.abc import Callable
from datetime import timedelta
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.db import session_scope
from app.core.time import utcnow
from app.models import PublishingJob, SystemLog
from app.scheduler import queue
from tests.conftest import PAGE_TOKEN, Clock, FakeMeta

Approved = Callable[..., dict[str, Any]]
Json = dict[str, Any]


def later(minutes: float = 60) -> str:
    return (utcnow() + timedelta(minutes=minutes)).isoformat()


def publish_now(client: TestClient, content: Json, expect: int = 201, **extra: Any) -> Json:
    body = {"content_id": content["id"], "account_ids": content["target_account_ids"], "confirm": True, **extra}
    response = client.post("/api/publishing/facebook", json=body)
    assert response.status_code == expect, response.text
    data = response.json()
    return data[0] if expect == 201 else data["error"]


def schedule(client: TestClient, content: Json, minutes: float = 60, expect: int = 201, **extra: Any) -> Json:
    body = {"content_id": content["id"], "account_id": content["target_account_ids"][0], "scheduled_at": later(minutes)}
    response = client.post("/api/jobs/schedule", json={**body, **extra})
    assert response.status_code == expect, response.text
    data: Json = response.json()
    return data if expect == 201 else data["error"]


def set_job(job_id: int, **values: Any) -> None:
    with session_scope() as session:
        job = session.get_one(PublishingJob, job_id)
        for key, value in values.items():
            setattr(job, key, value)


class TestHappyPath:
    def test_publish_now(self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock) -> None:
        content = approved()
        job = publish_now(client, content)
        assert clock.step() == "run"
        # Upload and finish both returned HTTP 200, yet the post is not confirmed.
        assert client.get(f"/api/jobs/{job['id']}").json()["job"]["status"] == "platform_processing"
        assert client.get("/api/publishing/history").json()["total"] == 0
        done = clock.run_until_idle(client, job["id"])
        assert done["status"] == "published"
        assert done["permalink"].startswith("https://www.facebook.com/reel/")
        assert [c for c in meta.calls if c in {"start", "upload", "finish"}] == ["start", "upload", "finish"]
        history = client.get("/api/publishing/history").json()["items"][0]
        assert history["text"] == "Nội dung\n\n#AI" == meta.videos["9000"]["text"]
        assert history["post_id"] == "777"
        assert client.get(f"/api/videos/{content['video_id']}").json()["status"] == "published"

    def test_scheduled_job_waits_for_its_time(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        job = schedule(client, approved())
        assert clock.step() is None and "start" not in meta.calls
        assert clock.run_until_idle(client, job["id"])["status"] == "published"

    def test_token_never_leaks(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock, env: Any
    ) -> None:
        meta.fail("finish", code=100, message=f"bad access_token={PAGE_TOKEN}")
        job = publish_now(client, approved())
        clock.run_until_idle(client, job["id"])
        pages = ["/api/accounts/facebook", f"/api/jobs/{job['id']}", "/api/logs", "/api/settings", "/api/health"]
        assert all(PAGE_TOKEN not in client.get(p).text for p in pages)
        files = [f for f in (env / "data").rglob("*") if f.is_file()]
        assert files and all(PAGE_TOKEN.encode() not in f.read_bytes() for f in files)


class TestLostResponses:
    """After each failure a real Page must show exactly one post."""

    def finish_job(self, client: TestClient, clock: Clock, meta: FakeMeta, job: Json) -> None:
        assert clock.run_until_idle(client, job["id"])["status"] == "published"
        assert len(meta.published) == 1
        assert client.get("/api/publishing/history").json()["total"] == 1

    def test_finish_processed_but_reply_lost(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        meta.drop("finish", after=True)
        self.finish_job(client, clock, meta, publish_now(client, approved()))
        assert meta.calls.count("finish") == 1 and meta.calls.count("start") == 1

    def test_finish_never_arrived(self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock) -> None:
        meta.drop("finish")
        job = publish_now(client, approved())
        clock.step()
        clock.due_now(job["id"])
        clock.step()
        assert meta.calls.count("finish") == 1, "must wait before asking again"
        set_job(job["id"], finished_upload_at=utcnow() - timedelta(minutes=5))
        self.finish_job(client, clock, meta, job)
        assert meta.calls.count("finish") == 2 and meta.calls.count("start") == 1

    def test_upload_resumes_at_offset(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        def partial(request: httpx.Request) -> httpx.Response:
            video = meta.videos["9000"]
            video["bytes"], video["size"] = 1000, int(request.headers["file_size"])
            raise httpx.ReadError("cut", request=request)

        meta.faults.append(("upload", partial))
        self.finish_job(client, clock, meta, publish_now(client, approved()))
        assert meta.calls.count("start") == 1
        offsets = [r.headers["offset"] for r in meta.requests if r.url.host == "rupload.facebook.com"]
        assert offsets == ["0", "1000"]

    @pytest.mark.parametrize("stage", ["finishing", "finished"])
    def test_worker_killed_after_finish(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock, stage: str
    ) -> None:
        job = publish_now(client, approved())
        clock.step()
        set_job(
            job["id"], status="uploading", stage=stage, locked_by="dead", heartbeat_at=utcnow() - timedelta(hours=9)
        )
        with session_scope() as session:
            assert queue.recover_interrupted(session) == 1
            assert queue.mark_missed(session) == 0
        self.finish_job(client, clock, meta, job)
        assert meta.calls.count("finish") == 1

    def test_worker_killed_during_upload(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        meta.drop("upload")
        job = publish_now(client, approved())
        clock.step()
        set_job(job["id"], status="uploading", locked_by="dead", heartbeat_at=utcnow() - timedelta(minutes=2))
        with session_scope() as session:
            queue.recover_interrupted(session)
        self.finish_job(client, clock, meta, job)

    def test_own_jobs_survive_sleep(self, client: TestClient, approved: Approved, clock: Clock) -> None:
        job = publish_now(client, approved())
        set_job(job["id"], status="uploading", locked_by="me", heartbeat_at=utcnow() - timedelta(hours=1))
        with session_scope() as session:
            assert queue.recover_interrupted(session, "me") == 0


class TestFailures:
    def test_rate_limit_respects_retry_after(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        meta.fail("start", code=613, **{"retry-after": "900"})
        job = publish_now(client, approved())
        clock.step()
        state = client.get(f"/api/jobs/{job['id']}").json()["job"]
        assert state["status"] == "scheduled" and state["error_code"] == "fb_613"
        with session_scope() as session:
            wait = session.get_one(PublishingJob, job["id"]).next_attempt_at - utcnow()  # type: ignore[operator]
        assert wait > timedelta(seconds=890)

    def test_retries_are_bounded(self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock) -> None:
        for _ in range(20):
            meta.fail("start", status=500, code=2)
        job = publish_now(client, approved())
        assert clock.run_until_idle(client, job["id"])["status"] == "failed"
        assert meta.calls.count("start") == 5
        assert len(client.get(f"/api/jobs/{job['id']}").json()["attempts"]) == 5

    def test_expired_token_stops_and_flags_page(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        meta.fail("start", code=190)
        job = publish_now(client, approved())
        assert clock.run_until_idle(client, job["id"])["status"] == "failed"
        assert meta.calls.count("start") == 1
        assert client.get("/api/accounts/facebook").json()["items"][0]["status"] == "error"

    def test_offline_past_grace_is_missed(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        meta.drop("start", httpx.ConnectError)
        job = publish_now(client, approved())
        set_job(job["id"], scheduled_at=utcnow() - timedelta(minutes=30))
        clock.step()
        assert client.get(f"/api/jobs/{job['id']}").json()["job"]["status"] == "missed"

    def test_untrusted_upload_host_gets_nothing(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        meta.upload_url = "https://rupload.facebook.com.evil.example/{id}"
        job = publish_now(client, approved())
        done = clock.run_until_idle(client, job["id"])
        assert done["status"] == "failed" and done["error_code"] == "untrusted_upload_host"
        assert {r.url.host for r in meta.requests} == {"graph.facebook.com"}

    def test_platform_rejects_then_manual_retry_uses_new_session(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        job = publish_now(client, approved())
        clock.step()
        error = {"video_status": "error", "processing_phase": {"status": "error", "errors": [{"message": "codec"}]}}
        meta.faults.append(("status", lambda _: httpx.Response(200, json={"status": error})))
        done = clock.run_until_idle(client, job["id"])
        assert done["status"] == "failed" and "codec" in done["error"]
        meta.videos.clear()
        assert client.post(f"/api/jobs/{job['id']}/retry").status_code == 200
        assert clock.run_until_idle(client, job["id"])["status"] == "published"
        assert meta.calls.count("start") == 2


class TestQueue:
    def test_overdue_jobs_are_never_published_in_a_burst(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        ids = [schedule(client, approved(n), 60 + 30 * i)["id"] for i, n in enumerate("abc")]
        for job_id in ids:
            set_job(job_id, next_attempt_at=utcnow() - timedelta(hours=3))
        assert clock.step() is None, "claiming must skip overdue jobs even before the sweep"
        with session_scope() as session:
            assert queue.mark_missed(session) == 3
        assert "start" not in meta.calls
        assert (
            client.post(f"/api/jobs/{ids[0]}/reschedule", json={"scheduled_at": later(5)}).json()["status"]
            == "scheduled"
        )

    def test_claim_is_atomic(self, client: TestClient, approved: Approved) -> None:
        publish_now(client, approved())
        claimed: list[int | None] = []
        barrier = threading.Barrier(8)

        def worker(name: str) -> None:
            barrier.wait()
            with session_scope() as session:
                claimed.append(queue.claim_publishing_job(session, name))

        threads = [threading.Thread(target=worker, args=(f"w{i}",)) for i in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        assert len(claimed) == 8 and len([c for c in claimed if c]) == 1

    def test_pause_and_resume(self, client: TestClient, approved: Approved, clock: Clock) -> None:
        job = publish_now(client, approved())
        client.patch("/api/settings", json={"publishing_paused": True})
        assert clock.step() is None
        client.patch("/api/settings", json={"publishing_paused": False})
        assert clock.step() == "run"
        assert clock.run_until_idle(client, job["id"])["status"] == "published"

    def test_pause_during_upload_stops_before_publishing(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        def pause(_: httpx.Request) -> None:
            client.patch("/api/settings", json={"publishing_paused": True})

        meta.faults.append(("upload", pause))
        job = publish_now(client, approved())
        clock.step()
        assert "finish" not in meta.calls
        client.patch("/api/settings", json={"publishing_paused": False})
        assert clock.run_until_idle(client, job["id"])["status"] == "published"
        assert meta.calls.count("start") == 1

    def test_cancel_during_upload(self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock) -> None:
        job = publish_now(client, approved())

        def cancel(_: httpx.Request) -> None:
            assert client.post(f"/api/jobs/{job['id']}/cancel").json()["cancel_requested"]

        meta.faults.append(("upload", cancel))
        clock.step()
        assert client.get(f"/api/jobs/{job['id']}").json()["job"]["status"] == "cancelled"
        assert "finish" not in meta.calls

    def test_cannot_cancel_after_publish_request(self, client: TestClient, approved: Approved, clock: Clock) -> None:
        job = publish_now(client, approved())
        clock.step()
        assert client.post(f"/api/jobs/{job['id']}/cancel").status_code == 409

    def test_jobs_survive_restart(self, client: TestClient, approved: Approved, clock: Clock) -> None:
        from app.core.db import get_engine

        job = schedule(client, approved())
        get_engine().dispose()
        get_engine.cache_clear()
        assert client.get(f"/api/jobs/{job['id']}").json()["job"]["status"] == "scheduled"


class TestGuards:
    def test_confirmation_is_required(self, client: TestClient, approved: Approved) -> None:
        content = approved()
        body = {"content_id": content["id"], "account_ids": content["target_account_ids"]}
        assert client.post("/api/publishing/facebook", json=body).status_code == 422
        assert client.post("/api/publishing/facebook", json={**body, "confirm": False}).status_code == 422

    def test_unapproved_content_cannot_be_queued(
        self, client: TestClient, page: Json, import_video: Callable[..., Json]
    ) -> None:
        content = client.post(f"/api/videos/{import_video()['id']}/content").json()
        assert schedule(client, content, expect=409)["code"] == "not_approved"

    def test_edit_after_approval_stops_the_job(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        content = approved()
        job = schedule(client, content)
        client.patch(f"/api/content/{content['id']}", json={"notes": "chỉ ghi chú"})
        assert client.get(f"/api/jobs/{job['id']}").json()["job"]["status"] == "scheduled"
        edited = client.patch(f"/api/content/{content['id']}", json={"caption": "Khác"}).json()
        assert edited["status"] == "editing"
        state = client.get(f"/api/jobs/{job['id']}").json()["job"]
        assert (state["status"], state["error_code"]) == ("needs_review", "approval_revoked")
        assert client.post(f"/api/jobs/{job['id']}/retry").json()["error"]["code"] == "not_approved"
        client.post(f"/api/content/{content['id']}/approve", json={"revision": edited["revision"]})
        client.post(f"/api/jobs/{job['id']}/reschedule", json={"scheduled_at": later()})
        clock.run_until_idle(client, job["id"])
        assert meta.videos["9000"]["text"].startswith("Khác")

    def test_stale_approval_is_rejected(self, client: TestClient, approved: Approved) -> None:
        content = approved()
        client.patch(f"/api/content/{content['id']}", json={"caption": "Khác"})
        response = client.post(f"/api/content/{content['id']}/approve", json={"revision": content["revision"]})
        assert response.json()["error"]["code"] == "stale_revision"

    def test_file_changed_on_disk(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock, env: Any
    ) -> None:
        content = approved()
        job = publish_now(client, content)
        path = env / "storage" / client.get(f"/api/videos/{content['video_id']}").json()["path"]
        path.write_bytes(path.read_bytes() + b"x")
        done = clock.run_until_idle(client, job["id"])
        assert done["error_code"] == "file_changed" and "start" not in meta.calls

    def test_duplicates(self, client: TestClient, approved: Approved, clock: Clock, meta: FakeMeta) -> None:
        content = approved()
        job = publish_now(client, content)
        assert publish_now(client, content, expect=409)["details"]["index"] == 0
        assert schedule(client, content, 600, expect=409)["code"] == "duplicate_job"
        clock.run_until_idle(client, job["id"])
        assert schedule(client, content, 600, expect=409)["code"] == "already_published"
        assert schedule(client, content, 600, expect=409, allow_repost=True)["code"] == "already_published"
        client.patch("/api/settings", json={"safety_mode": False})
        assert schedule(client, content, 600, expect=409)["code"] == "already_published"
        assert schedule(client, content, 600, allow_repost=True)["status"] == "scheduled"

    def test_duplicate_guard_in_database(self, client: TestClient, approved: Approved) -> None:
        """The unique index holds even if the service check is bypassed."""
        from sqlalchemy.exc import IntegrityError

        job = schedule(client, approved())
        with session_scope() as session:
            row = session.get_one(PublishingJob, job["id"])
            copy = PublishingJob(
                account_id=row.account_id,
                content_id=row.content_id,
                idempotency_key=row.idempotency_key,
                status="missed",
            )
            session.add(copy)
            with pytest.raises(IntegrityError):
                session.flush()
            session.rollback()

    def test_unknown_outcome_blocks_new_session(
        self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock
    ) -> None:
        """Published for real, but the app never learned it; edits must not cause a second post."""
        content = approved()
        job = publish_now(client, content)
        clock.step()
        set_job(job["id"], status="needs_review", stage="finished")
        edited = client.patch(f"/api/content/{content['id']}", json={"caption": "Khác"}).json()
        client.post(f"/api/content/{content['id']}/approve", json={"revision": edited["revision"]})
        response = client.post(f"/api/jobs/{job['id']}/reschedule", json={"scheduled_at": later()})
        assert response.json()["error"]["code"] == "unknown_outcome"
        assert client.post(f"/api/jobs/{job['id']}/retry").json()["status"] == "platform_processing"
        assert clock.run_until_idle(client, job["id"])["status"] == "published"
        assert len(meta.published) == 1

    def test_safety_mode_pace(self, client: TestClient, approved: Approved) -> None:
        contents = [approved(n) for n in "abc"]
        schedule(client, contents[0], 60)
        assert schedule(client, contents[1], 65, expect=409)["code"] == "too_close"
        client.patch("/api/settings", json={"safety_daily_cap": 2})
        schedule(client, contents[1], 90)
        assert schedule(client, contents[2], 120, expect=409)["code"] == "daily_limit"

    def test_bulk_is_all_or_nothing(self, client: TestClient, approved: Approved) -> None:
        contents = [approved(n) for n in "ab"]
        items = [
            {"content_id": c["id"], "account_id": c["target_account_ids"][0], "scheduled_at": later(60 + i)}
            for i, c in enumerate(contents)
        ]
        response = client.post("/api/jobs/schedule-bulk", json={"items": items, "confirm": True})
        assert response.status_code == 409 and response.json()["error"]["message"].startswith("Mục 2")
        assert client.get("/api/jobs").json()["total"] == 0
        items[1]["scheduled_at"] = later(120)
        assert client.post("/api/jobs/schedule-bulk", json={"items": items, "confirm": True}).status_code == 201

    def test_drafts_and_duplicate(self, client: TestClient, approved: Approved) -> None:
        job = schedule(client, approved(), mode="draft")
        assert job["status"] == "draft"
        assert client.post(f"/api/jobs/{job['id']}/activate").json()["status"] == "scheduled"
        copy = client.post(f"/api/jobs/{job['id']}/duplicate", json={}).json()
        assert copy["status"] == "draft"
        assert client.post(f"/api/jobs/{copy['id']}/activate").json()["error"]["code"] == "duplicate_job"

    def test_naive_and_past_times(self, client: TestClient, approved: Approved) -> None:
        content = approved()
        body = {"content_id": content["id"], "account_id": content["target_account_ids"][0]}
        naive = client.post("/api/jobs/schedule", json={**body, "scheduled_at": "2030-01-01T10:00:00"})
        assert naive.status_code == 422
        assert schedule(client, content, -30, expect=422)["code"] == "time_in_past"

    def test_page_override_changes_only_that_page(self, client: TestClient, approved: Approved, page: Json) -> None:
        content = approved()
        overrides = {str(page["id"]): {"caption": "Riêng cho Page"}}
        out = client.patch(f"/api/content/{content['id']}", json={"page_overrides": overrides}).json()
        assert out["previews"][0]["text"] == "Riêng cho Page\n\n#AI"
        assert out["caption"] == "Nội dung"

    def test_failure_is_logged(self, client: TestClient, approved: Approved, meta: FakeMeta, clock: Clock) -> None:
        meta.fail("start", code=200)
        clock.run_until_idle(client, publish_now(client, approved())["id"])
        with session_scope() as session:
            assert any(log.source == "publishing" and log.level == "error" for log in session.query(SystemLog))
