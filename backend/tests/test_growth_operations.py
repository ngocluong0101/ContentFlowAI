"""Workbench, weekly report, experiments, the check before approval, and running on this computer.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import sys
import time
from collections.abc import Callable
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core import lifecycle
from app.core.db import session_scope
from app.core.time import utcnow
from app.models import AnalyticsSnapshot, PublishHistory, PublishingJob, SocialAccount, Video
from app.services import desktop, operations
from app.video_engine.fingerprint import fingerprint, similar

Json = dict[str, Any]


def post(name: str, days_ago: float = 4, views: int | None = None, platform: str = "facebook", **extra: Any) -> int:
    """A published post with one snapshot taken 72 hours after it went out."""
    with session_scope() as session:
        at = utcnow() - timedelta(days=days_ago)
        row = PublishHistory(
            platform=platform, page_name="Trang Thử", title=name, remote_video_id=name, published_at=at, **extra
        )
        session.add(row)
        session.flush()
        if views is not None:
            taken = at + timedelta(hours=73)
            session.add(
                AnalyticsSnapshot(history_id=row.id, metrics={"views": views}, unavailable={}, created_at=taken)
            )
        return row.id


# Workbench and report


def ids(client: TestClient) -> dict[str, Json]:
    return {i["id"]: i for i in client.get("/api/workbench").json()["items"]}


def test_workbench_lists_only_real_work(client: TestClient, approved: Callable[..., Json], page: Json) -> None:
    content = approved()
    when = (utcnow() + timedelta(hours=3)).isoformat()
    body = {"content_id": content["id"], "account_id": page["id"], "scheduled_at": when}
    job = client.post("/api/jobs/schedule", json=body).json()
    assert "missed" not in ids(client)
    with session_scope() as session:
        session.get_one(PublishingJob, job["id"]).status = "missed"
        session.get_one(SocialAccount, page["id"]).status = "error"
    found = ids(client)
    assert found["missed"]["count"] == 1 and "đăng bù" in found["missed"]["hint"]
    assert found["accounts"]["hint"] == "Trang Thử"
    levels = [i["level"] for i in client.get("/api/workbench").json()["items"]]
    assert levels == sorted(levels, key=["urgent", "today", "info"].index)


def test_workbench_is_empty_on_a_new_install(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(operations, "disk_status", lambda: {"free": 50 * 10**9, "total": 100 * 10**9})
    assert client.get("/api/workbench").json()["items"] == []
    monkeypatch.setattr(operations, "disk_status", lambda: {"free": 10**9, "total": 100 * 10**9})
    assert list(ids(client)) == ["disk"]


def test_weekly_report_counts_and_exports(client: TestClient, import_video: Callable[..., Json]) -> None:
    import_video()
    post("trong kỳ", 2)
    post("=HYPERLINK(1)", 1, source="manual", account_id=None)
    post("ngoài kỳ", 12)
    data = client.get("/api/operations/report").json()
    assert data["imported"] == 1 and sum(p["count"] for p in data["posts"]) == 2
    assert data["affiliate"]["has_data"] is False
    earlier = (utcnow() - timedelta(days=9)).date().isoformat()
    assert sum(p["count"] for p in client.get(f"/api/operations/report?until={earlier}").json()["posts"]) == 1
    sheet = client.get("/api/operations/report.csv")
    assert sheet.text.startswith("\ufeffMục") and "attachment" in sheet.headers["content-disposition"]
    assert client.get("/api/operations/report?days=400").status_code == 422


# Experiments


def body(first: list[int], second: list[int], **extra: Any) -> Json:
    arms = [{"label": "Câu hỏi", "history_ids": first}, {"label": "Con số", "history_ids": second}]
    return {"name": "Hook nào giữ người xem", "arms": arms, "status": "running", **extra}


def test_experiment_compares_posts_at_the_same_age(client: TestClient) -> None:
    data = body([post("a", views=100), post("b", views=300)], [post("c", 1), post("d", 20)])
    shown = client.post("/api/experiments", json=data).json()
    first, second = shown["arms"]
    assert (first["average"], first["measured"]) == (200, 2)
    assert (second["average"], second["measured"]) == (None, 0)
    assert [p["reason"] for p in second["posts"]] == ["Chưa đủ tuổi", "Không có số liệu đúng mốc này"]
    assert any("ngẫu nhiên" in n for n in shown["notes"]) and any("nguyên nhân" in n for n in shown["notes"])


def test_youtube_numbers_are_listed_but_never_averaged(client: TestClient) -> None:
    data = body([post("a", views=10, platform="youtube"), post("b", views=30, platform="youtube")], [])
    shown = client.post("/api/experiments", json={**data, "platform": "youtube"}).json()
    assert shown["arms"][0]["average"] is None
    assert [p["value"] for p in shown["arms"][0]["posts"]] == [10, 30]
    # A metric only Facebook has, and posts of another platform.
    assert client.post("/api/experiments", json={**data, "platform": "youtube", "metric": "reach"}).status_code == 422
    assert client.post("/api/experiments", json=data).status_code == 422


def test_experiment_needs_a_conclusion_and_separate_groups(client: TestClient) -> None:
    a, b = post("a", views=1), post("b", views=2)
    assert client.post("/api/experiments", json=body([a], [a])).status_code == 422
    assert client.post("/api/experiments", json=body([a], [999])).status_code == 422
    saved = client.post("/api/experiments", json=body([a], [b])).json()
    url = f"/api/experiments/{saved['id']}"
    assert client.put(url, json=body([a], [b], status="done")).status_code == 409
    done = client.put(url, json=body([a], [b], status="done", conclusion="Chưa rõ, cần thêm bài")).json()
    assert done["status"] == "done"
    assert client.delete(url).status_code == 204 and client.get("/api/experiments").json() == []


# Check before approval


def quality(client: TestClient, content_id: int) -> dict[str, list[str]]:
    data = client.get(f"/api/content/{content_id}/quality").json()
    return {level: [i["text"] for i in data["items"] if i["level"] == level] for level in ("error", "warning", "info")}


def test_quality_names_every_problem(client: TestClient, page: Json, import_video: Callable[..., Json]) -> None:
    video = import_video("ngắn", seconds=2, audio=False)
    content = client.post(f"/api/videos/{video['id']}/content").json()
    url = f"/api/content/{content['id']}"
    client.patch(url, json={"title": "", "target_account_ids": [page["id"]]})
    found = quality(client, content["id"])
    assert any("3–90 giây" in t for t in found["error"])
    assert "Cần có ít nhất tiêu đề hoặc caption." in found["error"]
    assert "Video không có âm thanh." in found["warning"]
    assert "Chưa ghi nguồn và quyền sử dụng video." in found["warning"]
    with session_scope() as session:
        session.get_one(Video, video["id"]).details.segments = [
            {"start": 0, "end": 1.5, "text": "một"},
            {"start": 1, "end": 2, "text": "hai"},
        ]
    client.patch(url, json={"caption": "Giá {{gia}}", "hashtags": ["#123"]})
    found = quality(client, content["id"])
    assert any("chồng thời gian" in t for t in found["warning"])
    assert any("chỗ trống" in t for t in found["warning"])
    assert any("#123" in t for t in found["warning"])


def test_quality_of_a_ready_post_has_no_errors_and_changes_nothing(
    client: TestClient, approved: Callable[..., Json]
) -> None:
    content = approved()
    assert quality(client, content["id"])["error"] == []
    after = client.get(f"/api/content/{content['id']}").json()
    assert (after["status"], after["revision"]) == ("approved", content["revision"])


def test_quality_reports_a_dead_connection(client: TestClient, approved: Callable[..., Json], page: Json) -> None:
    content = approved()
    with session_scope() as session:
        account = session.get_one(SocialAccount, page["id"])
        account.token_expires_at, account.permissions = utcnow() - timedelta(days=1), ["pages_show_list"]
    errors = quality(client, content["id"])["error"]
    assert "Token đã hết hạn." in errors and any(t.startswith("Thiếu quyền") for t in errors)


def test_copies_look_alike(
    client: TestClient, make_video: Callable[..., Path], import_video: Callable[..., Json]
) -> None:
    same, other = make_video("x", size="540x960"), make_video("y", size="360x640")
    a, b = fingerprint(same, 4), fingerprint(other, 4)
    assert similar(a, b)
    assert not similar(a, [f"{int(x, 16) ^ 0xFFFF0000FFFF0000:016x}" for x in a if x])
    assert not similar(["", "", ""], ["", "", ""])
    first, second = import_video("x"), import_video("y", size="360x640")
    content = client.post(f"/api/videos/{second['id']}/content").json()
    assert any(f"“{first['name']}”" in t for t in quality(client, content["id"])["warning"])


# This computer


def test_stop_request_reaches_only_processes_started_before_it(env: Path) -> None:
    lifecycle.request_stop()
    time.sleep(0.05)
    stopped: list[int] = []
    thread = lifecycle.on_stop_request(lambda: stopped.append(1), poll=0.02)
    time.sleep(0.1)
    assert stopped == [] and thread.is_alive()
    lifecycle.request_stop()
    thread.join(2)
    assert stopped == [1]


def test_stop_endpoint_refuses_other_sites(client: TestClient, env: Path) -> None:
    flag = env / "data" / "stop-request"
    assert client.post("/api/system/stop", headers={"origin": "https://evil.example"}).status_code == 403
    assert not flag.exists()
    assert client.post("/api/system/stop").status_code == 202 and flag.exists()


@pytest.mark.parametrize("platform", ["linux", "win32"])
def test_autostart_is_off_until_chosen(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, platform: str
) -> None:
    monkeypatch.setattr(sys, "platform", platform)
    monkeypatch.setenv("APPDATA", str(tmp_path / "roaming"))
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "config"))
    monkeypatch.setattr(desktop, "PROJECT_DIR", tmp_path / "Dự án 100%")
    assert client.get("/api/system/autostart").json()["enabled"] is False
    info = client.put("/api/system/autostart", json={"enabled": True}).json()
    text = Path(info["path"]).read_bytes().decode()
    assert info["enabled"] and "NO_BROWSER=1" in text and "Dự án 100%%" in text
    assert ("start.ps1" in text and "\r\n" in text) if platform == "win32" else 'bash "' in text
    assert client.put("/api/system/autostart", json={"enabled": False}).json()["enabled"] is False
    assert not Path(info["path"]).exists()


def test_storage_and_network(client: TestClient, import_video: Callable[..., Json], monkeypatch: Any) -> None:
    video = import_video()
    sizes = {r["id"]: r for r in client.get("/api/system/storage").json()}
    assert sizes["originals"]["size"] == video["size"] and sizes["tmp"]["cleanable"]
    asked: list[str] = []
    monkeypatch.setattr(desktop, "_reachable", lambda host: bool(asked.append(host)))
    assert {r["ok"] for r in client.post("/api/system/network").json()} == {False}
    assert asked == ["graph.facebook.com", "www.googleapis.com"]


def test_doctor_is_readable_from_the_interface(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    import httpx

    from app.services import doctor

    def refuse(*_: Any, **__: Any) -> None:
        raise httpx.ConnectError("off")

    monkeypatch.setattr(doctor.httpx, "get", refuse)
    names = {c["name"]: c["level"] for c in client.get("/api/system/doctor").json()}
    assert names["Python"] == "ok" and names["Worker"] == "warn"
