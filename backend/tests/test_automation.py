"""Automation runs: real clips and renders, a fake local model, and the gates that keep a person in charge.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
from collections.abc import AsyncIterator, Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.ai_engine.base import GenerationRequest
from app.core.db import session_scope
from app.core.errors import Conflict, Unavailable
from app.models import AutomationRun, ContentProject, ProcessingTask, PublishingJob
from app.scheduler import queue
from app.scheduler.media import run_task
from app.services import automation, generate
from tests.conftest import FakeMeta

Json = dict[str, Any]
SRT = "\n\n".join(
    f"{n + 1}\n00:00:{n * 4:02},000 --> 00:00:{n * 4 + 3:02},500\nCâu số {n + 1} nói về mẹo bếp." for n in range(5)
)


class FakeModel:
    """Answers by looking at what the prompt asks for."""

    name = "fake"

    def __init__(self) -> None:
        self.prompts: list[str] = []
        self.answers: dict[str, str] = {}
        self.down = False

    async def list_models(self) -> list[Json]:
        return []

    async def stream(self, request: GenerationRequest) -> AsyncIterator[str]:
        self.prompts.append(request.prompt)
        if self.down:
            raise Unavailable("Không kết nối được Ollama.", code="ollama_unreachable")
        for marker, answer in self.answers.items():
            if marker in request.prompt:
                yield answer
                return
        yield "không hiểu"


@pytest.fixture
def model(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> FakeModel:
    fake = FakeModel()
    fake.answers = {
        "Facebook Reels": json.dumps({"title": "Mẹo hay", "caption": "AI viết", "hashtags": ["#meobep"], "cta": "Lưu"}),
        "YouTube Shorts": json.dumps({"title_variants": ["Ngắn gọn"], "description": "Mô tả", "tags": ["bếp"]}),
        "ý tưởng video khác nhau": json.dumps({"ideas": [{"title": "Ý một", "hook": "H1"}, {"title": "Ý hai"}]}),
        "kịch bản video dọc": "Cảnh 1: mở hộp",
    }
    monkeypatch.setattr(generate, "make_provider", lambda _: fake)
    client.patch("/api/settings", json={"ollama_model": "thu:1b"})
    return fake


def work(client: TestClient, run_id: int, rounds: int = 40) -> Json:
    """What the worker does: advance, then run queued tasks, until nothing moves."""
    for _ in range(rounds):
        with session_scope() as session:
            automation.advance(session, run_id)
            task_id = queue.claim_task(session, "t")
        if task_id is None:
            break
        run_task(task_id)
    data: Json = client.get(f"/api/automation/runs/{run_id}").json()
    return data


def step(run: Json, name: str) -> Json:
    return next(s for s in run["steps"] if s["id"] == name)


def start(client: TestClient, template: str, **choices: Any) -> Json:
    response = client.post("/api/automation/runs", json={"template": template, **choices})
    assert response.status_code == 201, response.text
    data: Json = response.json()
    return data


def act(client: TestClient, run: Json, action: str, expect: int = 200, **body: Any) -> Json:
    response = client.post(f"/api/automation/runs/{run['id']}/{action}", json=body)
    assert response.status_code == expect, response.text
    data: Json = response.json()
    return data


@pytest.fixture
def long_video(client: TestClient, import_video: Callable[..., Json]) -> Json:
    video = import_video("dai", seconds=20)
    with session_scope() as session:
        from app.models import Video
        from app.video_engine.subtitles import parse_srt

        session.get_one(Video, video["id"]).details.segments = [s.model_dump() for s in parse_srt(SRT)]
    return video


def approve(client: TestClient, video_id: int) -> None:
    content = client.post(f"/api/videos/{video_id}/content").json()
    response = client.post(f"/api/content/{content['id']}/approve", json={"revision": content["revision"]})
    assert response.status_code == 200, response.text


def test_long_video_to_clips(
    client: TestClient, page: Json, meta: FakeMeta, model: FakeModel, long_video: Json
) -> None:
    run = start(client, "clips", video_id=long_video["id"], account_ids=[page["id"]], seconds=8, count=3)
    run = work(client, run["id"])
    assert run["status"] == "waiting" and run["current"] == "Bạn chọn clip"
    assert len(run["proposals"]) >= 2 and run["proposals"][0]["detail"]

    act(client, run, "continue", 422, step="choose", picks=[])
    act(client, run, "continue", 409, step="review", picks=[0])
    act(client, run, "continue", step="choose", picks=[0, 1])
    act(client, run, "continue", 409, step="choose", picks=[0])
    run = work(client, run["id"])
    assert [v["status"] for v in run["videos"]] == ["awaiting_approval"] * 2
    assert run["current"] == "Bạn duyệt"
    for video in run["videos"]:
        content = client.post(f"/api/videos/{video['id']}/content").json()
        assert (content["caption"], content["hashtags"]) == ("AI viết", ["#meobep"])
        # The clip's own name was typed by the run, not by the AI, and stays.
        assert content["target_account_ids"] == [page["id"]]

    act(client, run, "continue", 409, step="review")
    approve(client, run["videos"][0]["id"])
    run = act(client, run, "continue", step="review")
    assert run["current"] == "Bạn lên lịch" and run["status"] == "waiting"
    run = work(client, run["id"])
    # Hours of running change nothing on the Page.
    assert meta.videos == {} and run["status"] == "waiting"
    with session_scope() as session:
        assert session.query(PublishingJob).count() == 0
        content_id = session.query(ContentProject).filter_by(video_id=run["videos"][0]["id"]).one().id
    body = {"content_id": content_id, "account_id": page["id"], "mode": "schedule", "scheduled_at": _later()}
    assert client.post("/api/jobs/schedule", json=body).status_code == 201
    assert work(client, run["id"])["status"] == "succeeded"


def _later() -> str:
    from datetime import timedelta

    from app.core.time import utcnow

    return (utcnow() + timedelta(hours=3)).isoformat()


def test_without_a_model_any_ai_can_answer(client: TestClient, page: Json, long_video: Json) -> None:
    run = start(client, "platforms", video_id=long_video["id"], account_ids=[page["id"]], off=["variants"])
    run = work(client, run["id"])
    item = step(run, "metadata")["items"][0]
    assert run["status"] == "waiting" and item["status"] == "needs_answer"
    prompt = client.get(f"/api/automation/runs/{run['id']}/prompt", params={"item": item["key"]}).json()["prompt"]
    assert "Câu số 1" in prompt
    act(client, run, "answer", 422, item=item["key"], text="không phải JSON")
    run = act(client, run, "answer", item=item["key"], text=json.dumps({"caption": "Từ ChatGPT"}))
    assert step(run, "metadata")["status"] == "done"
    assert client.post(f"/api/videos/{long_video['id']}/content").json()["caption"] == "Từ ChatGPT"


def test_written_and_approved_text_is_never_replaced(
    client: TestClient, page: Json, model: FakeModel, long_video: Json
) -> None:
    content = client.post(f"/api/videos/{long_video['id']}/content").json()
    client.patch(f"/api/content/{content['id']}", json={"caption": "Của tôi", "target_account_ids": [page["id"]]})
    run = start(client, "platforms", video_id=long_video["id"], account_ids=[page["id"]], off=["variants"])
    run = work(client, run["id"])
    after = client.get(f"/api/content/{content['id']}").json()
    assert (after["caption"], after["title"]) == ("Của tôi", "Mẹo hay")
    approve(client, long_video["id"])
    again = {"template": "platforms", "video_id": long_video["id"], "account_ids": [page["id"]]}
    assert client.post("/api/automation/runs", json=again).status_code == 409


def test_one_video_gets_a_file_for_each_platform(
    client: TestClient, page: Json, model: FakeModel, import_video: Callable[..., Json]
) -> None:
    video = import_video("ngang", size="640x360")
    run = start(client, "platforms", video_id=video["id"], account_ids=[page["id"]])
    run = work(client, run["id"])
    assert step(run, "variants")["status"] == "done", run
    detail = client.get(f"/api/videos/{video['id']}").json()
    made = detail["versions"][-1]
    assert (made["width"], made["height"]) == (1080, 1920)
    content = client.post(f"/api/videos/{video['id']}/content").json()
    assert content["page_overrides"][str(page["id"])]["version_id"] == made["id"]
    # A second run finds the file instead of rendering it again.
    act(client, run, "cancel")
    run = work(client, start(client, "platforms", video_id=video["id"], account_ids=[page["id"]])["id"])
    assert len(client.get(f"/api/videos/{video['id']}").json()["versions"]) == 2


def test_products_become_ideas_and_scripts(
    client: TestClient, model: FakeModel, import_video: Callable[..., Json]
) -> None:
    product = client.post("/api/affiliate/products", json={"name": "Máy xay", "network": "shopee"}).json()
    run = work(client, start(client, "products", product_ids=[product["id"]], count=2)["id"])
    assert [p["title"] for p in run["proposals"]] == ["Ý một", "Ý hai"]
    act(client, run, "continue", step="pick_ideas", picks=[1])
    run = work(client, run["id"])
    assert run["current"] == "Bạn gắn video"
    idea = client.get("/api/ideas").json()["items"][0]
    assert (idea["title"], idea["script"], idea["stage"]) == ("Ý hai", "Cảnh 1: mở hộp", "script")
    act(client, run, "continue", 409, step="media")
    video = import_video("quay")
    client.post(f"/api/ideas/{idea['id']}/video", json={"video_id": video["id"], "copy_text": True})
    run = work(client, run["id"])
    assert run["current"] == "Bạn duyệt"
    approve(client, video["id"])
    assert work(client, run["id"])["status"] == "succeeded"


def test_weekly_run_waits_for_the_report(client: TestClient, page: Json) -> None:
    run = work(client, start(client, "weekly")["id"])
    assert step(run, "sync")["message"] == "Đã cập nhật 0 bài" and run["current"] == "Bạn nhập báo cáo Affiliate"
    act(client, run, "skip", step="report")
    run = client.get(f"/api/automation/runs/{run['id']}").json()
    assert run["status"] == "succeeded" and step(run, "summary")["report"]["imported"] == 0
    assert step(run, "recommend")["todo"] == []


def test_failed_step_retries_then_waits_for_the_user(
    client: TestClient, page: Json, long_video: Json, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.scheduler import media

    def broken(*_: Any) -> Any:
        raise Conflict("Ổ đĩa lỗi.")

    original = media._render_clip
    monkeypatch.setattr(media, "_render_clip", broken)
    run = start(client, "clips", video_id=long_video["id"], seconds=8, count=1, off=["metadata"])
    run = work(client, run["id"])
    act(client, run, "continue", step="choose", picks=[0])
    run = work(client, run["id"])
    assert run["status"] == "failed" and "Ổ đĩa lỗi" in run["message"]
    with session_scope() as session:
        assert session.query(ProcessingTask).filter_by(kind="render_clip").count() == 2
    monkeypatch.setattr(media, "_render_clip", original)
    act(client, run, "retry")
    run = work(client, run["id"])
    assert step(run, "render")["status"] == "done" and run["current"] == "Bạn duyệt"


def test_cancel_stops_background_work(client: TestClient, long_video: Json) -> None:
    run = start(client, "clips", video_id=long_video["id"], seconds=8)
    with session_scope() as session:
        assert session.query(ProcessingTask).one().status == "queued"
    act(client, run, "cancel")
    with session_scope() as session:
        assert session.query(ProcessingTask).one().status == "cancelled"
    assert work(client, run["id"])["status"] == "cancelled"
    act(client, run, "retry", 409)
    assert client.delete(f"/api/automation/runs/{run['id']}").status_code == 204


def test_restart_finds_running_work_again(client: TestClient, long_video: Json) -> None:
    run = start(client, "clips", video_id=long_video["id"], seconds=8)
    with session_scope() as session:
        # As if the process died after queueing the task and before saving its number.
        row = session.get_one(AutomationRun, run["id"])
        row.steps = [{**s, "data": {}} for s in row.steps]
    run = work(client, run["id"])
    assert run["current"] == "Bạn chọn clip"
    with session_scope() as session:
        assert session.query(ProcessingTask).filter_by(kind="analyse").count() == 1


def test_gates_cannot_be_switched_off_or_skipped(client: TestClient, long_video: Json) -> None:
    run = start(client, "clips", video_id=long_video["id"], off=["choose", "review", "transcript"])
    assert [s["id"] for s in run["steps"] if s["status"] == "skipped"] == ["transcript"]
    run = work(client, run["id"])
    act(client, run, "skip", 409, step="choose")


def test_a_late_write_loses(client: TestClient, long_video: Json) -> None:
    run = start(client, "clips", video_id=long_video["id"])
    with session_scope() as mine:
        seen = automation.get(mine, run["id"])
        with session_scope() as other:
            automation.get(other, run["id"]).name = "Đổi tên"
        with pytest.raises(Conflict):
            automation._save(mine, seen, [{**s, "status": "done"} for s in seen.steps])


def test_model_down_falls_back_to_pasting(client: TestClient, page: Json, model: FakeModel, long_video: Json) -> None:
    model.down = True
    run = start(client, "platforms", video_id=long_video["id"], account_ids=[page["id"]], off=["variants"], retries=0)
    run = work(client, run["id"])
    assert step(run, "metadata")["items"][0]["error"].startswith("Không kết nối được Ollama")
    model.down = False
    act(client, run, "ask_again")
    assert work(client, run["id"])["current"] == "Bạn duyệt"


def test_wrong_choices_are_refused(client: TestClient) -> None:
    for body in (
        {"template": "clips"},
        {"template": "products"},
        {"template": "platforms", "video_id": 9},
        {"template": "nope"},
        {"template": "weekly", "account_ids": [99]},
    ):
        assert client.post("/api/automation/runs", json=body).status_code in {404, 422}, body
