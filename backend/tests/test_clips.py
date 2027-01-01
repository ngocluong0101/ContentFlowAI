"""Clips: suggestions, AI answers, rendering with real FFmpeg, and brand kits.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import subprocess
from itertools import pairwise
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core import db
from app.core.config import get_settings
from app.models import ProcessingTask, Video
from app.scheduler import media
from app.scheduler.media import run_task
from app.services.storage import sha256_file, storage_path
from app.video_engine.analyse import suggest
from app.video_engine.probe import probe
from app.video_engine.subtitles import SubtitleSegment, parse_srt, remap, to_vtt
from app.video_engine.tools import FFmpegError, find_tool

Json = dict[str, Any]
RED, GREEN, BLUE = (254, 0, 0), (0, 128, 0), (0, 0, 254)
TALK = [
    {"start": 0.2, "end": 1.4, "text": "Bình này giữ nóng được 12 giờ không?"},
    {"start": 1.5, "end": 2.8, "text": "Mình thử rót nước sôi."},
    {"start": 3.2, "end": 5.6, "text": "Nắp đậy khá kín."},
    {"start": 6.2, "end": 8.8, "text": "Bỏ túi xe vừa."},
]


@pytest.fixture(scope="module")
def coloured(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Red, green and blue for three seconds each. Sound pauses from 2.5 to 3.5."""
    ffmpeg = find_tool("ffmpeg")
    if ffmpeg is None:
        pytest.skip("FFmpeg is not installed")
    path = tmp_path_factory.mktemp("clips") / "colours.mp4"
    inputs: list[str] = []
    for name in ("red", "green", "blue"):
        inputs += ["-f", "lavfi", "-i", f"color={name}:size=640x360:rate=30:duration=3"]
    sound = "sine=frequency=440:duration=9,volume=0:enable='between(t,2.5,3.5)'"
    graph = "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]"
    args = [ffmpeg, "-v", "error", "-y", *inputs, "-f", "lavfi", "-i", sound, "-filter_complex", graph]
    args += ["-map", "[v]", "-map", "3:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(path)]
    subprocess.run(args, check=True)
    return path


@pytest.fixture
def video(client: TestClient, coloured: Path) -> Json:
    response = client.post("/api/videos/import?filename=nguon.mp4", content=coloured.read_bytes())
    assert response.status_code == 201, response.text
    data: Json = response.json()
    return data


def talk(client: TestClient, video: Json) -> None:
    assert client.put(f"/api/videos/{video['id']}/subtitles", json={"segments": TALK}).status_code == 200


def add(client: TestClient, video: Json, *ranges: tuple[float, float], **fields: Any) -> Json:
    body = {"name": "Clip thử", "ranges": [{"start": a, "end": b} for a, b in ranges], **fields}
    response = client.post(f"/api/videos/{video['id']}/clips", json={"clips": [body]})
    assert response.status_code == 201, response.text
    clip: Json = response.json()[0]
    return clip


def work() -> None:
    with db.session_scope() as session:
        waiting = list(session.scalars(select(ProcessingTask.id).where(ProcessingTask.status == "queued")))
    for task_id in waiting:
        run_task(task_id)


def render(client: TestClient, *clips: Json) -> list[Json]:
    response = client.post("/api/clips/render", json={"ids": [c["id"] for c in clips]})
    assert response.status_code == 202, response.text
    assert {c["status"] for c in response.json()} == {"queued"}
    work()
    listed = client.get(f"/api/videos/{clips[0]['video_id']}/clips").json()
    return [next(c for c in listed if c["id"] == clip["id"]) for clip in clips]


def output(client: TestClient, clip: Json) -> tuple[Json, Path]:
    made = client.get(f"/api/videos/{clip['output_video_id']}").json()
    return made, storage_path(made["versions"][-1]["path"])


def colour(path: Path, at: float, x: str = "iw/2", y: str = "ih/2") -> tuple[int, ...]:
    ffmpeg = find_tool("ffmpeg")
    assert ffmpeg
    args = [ffmpeg, "-v", "error", "-ss", str(at), "-i", str(path), "-frames:v", "1"]
    args += ["-vf", f"crop=2:2:{x}:{y},scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    return tuple(subprocess.run(args, check=True, capture_output=True).stdout[:3])


def close(seen: tuple[int, ...], wanted: tuple[int, ...]) -> bool:
    return all(abs(a - b) < 40 for a, b in zip(seen, wanted, strict=True))


PLAIN = {"preset": "custom"}


class TestRender:
    def test_two_vertical_clips_from_one_source(self, client: TestClient, video: Json) -> None:
        source = client.get(f"/api/videos/{video['id']}").json()
        before = sha256_file(storage_path(source["path"]))
        one = add(client, video, (0.5, 2.5), name="Đỏ")
        two = add(client, video, (6.5, 8.5), name="Xanh")
        done = render(client, one, two)
        assert [c["status"] for c in done] == ["succeeded", "succeeded"]
        for clip, wanted in zip(done, (RED, BLUE), strict=True):
            made, path = output(client, clip)
            info, _ = probe(path)
            assert (info.width, info.height, info.fps) == (1080, 1920, 30)
            assert info.duration == pytest.approx(2, abs=0.1)
            assert made["parent_video_id"] == video["id"]
            assert close(colour(path, 0.1), wanted) and close(colour(path, 1.8), wanted)
        assert sha256_file(storage_path(source["path"])) == before
        assert not list((get_settings().storage_dir / "tmp").iterdir())

    def test_ranges_are_joined_in_the_chosen_order(self, client: TestClient, video: Json) -> None:
        [clip] = render(client, add(client, video, (6.5, 8), (0.5, 2), recipe=PLAIN))
        _, path = output(client, clip)
        info, _ = probe(path)
        assert info.duration == pytest.approx(3, abs=0.1)
        assert info.audio_codec == "aac"
        assert close(colour(path, 0.5), BLUE) and close(colour(path, 2.5), RED)

    def test_speed_fade_and_text(self, client: TestClient, video: Json) -> None:
        recipe = {
            **PLAIN,
            "speed": 2,
            "volume": 0.5,
            "fade_in": 0.5,
            "fade_out": 0.5,
            "normalize_loudness": True,
            "texts": [{"text": "███", "position": "middle", "size": 300, "end": 1, "color": "#FFFFFF"}],
        }
        [clip] = render(client, add(client, video, (6, 9), (6, 9), recipe=recipe))
        assert clip["status"] == "succeeded", clip["error"]
        _, path = output(client, clip)
        assert probe(path)[0].duration == pytest.approx(3, abs=0.1)
        assert sum(colour(path, 0)) < 60
        assert close(colour(path, 2), BLUE)
        assert not close(colour(path, 0.8), BLUE), "the text should cover the middle"

    def test_intro_outro_with_and_without_sound(self, client: TestClient, video: Json, make_video: Any) -> None:
        def asset(name: str, **options: Any) -> int:
            content = make_video(name, **options).read_bytes()
            return int(client.post(f"/api/assets?filename={name}.mp4", content=content).json()["id"])

        intro, outro = asset("in", seconds=1, audio=False), asset("out", seconds=1.5, size="300x200")
        kit = client.post("/api/brand-kits", json={"name": "K", "intro_asset_id": intro, "outro_asset_id": outro})
        assert kit.status_code == 201, kit.text
        talk(client, video)
        [clip] = render(client, add(client, video, (3.2, 5.2), brand_kit_id=kit.json()["id"], recipe=PLAIN))
        assert clip["status"] == "succeeded", clip["error"]
        made, path = output(client, clip)
        info, _ = probe(path)
        assert info.duration == pytest.approx(4.5, abs=0.15)
        assert (info.width, info.height) == (640, 360)
        assert close(colour(path, 2), GREEN)
        # Subtitles that were not burned in follow the picture, after the intro.
        assert made["segments"] == [{"start": 1.0, "end": 3.0, "text": "Nắp đậy khá kín."}]

    def test_rerender_adds_a_version_and_keeps_the_approved_file(self, client: TestClient, video: Json) -> None:
        [clip] = render(client, add(client, video, (0.5, 2), recipe=PLAIN))
        content = client.post(f"/api/videos/{clip['output_video_id']}/content").json()
        approved = client.post(f"/api/content/{content['id']}/approve", json={"revision": content["revision"]}).json()
        changed = client.patch(f"/api/clips/{clip['id']}", json={"ranges": [{"start": 3.5, "end": 5}]}).json()
        assert changed["status"] == "outdated"
        [again] = render(client, clip)
        assert (again["status"], again["output_video_id"]) == ("succeeded", clip["output_video_id"])
        made, path = output(client, again)
        assert len(made["versions"]) == 2
        assert close(colour(path, 0.5), GREEN)
        now = client.get(f"/api/content/{content['id']}").json()
        assert (now["status"], now["version_id"]) == ("approved", approved["version_id"])

    def test_draft_and_brand_reach_the_new_content_once(self, client: TestClient, video: Json, page: Json) -> None:
        product = client.post("/api/affiliate/products", json={"name": "Bình"}).json()
        kit = {"name": "Kênh A", "cta": "Theo dõi nhé", "tone": "vui", "account_ids": [page["id"], 999]}
        kit = client.post("/api/brand-kits", json=kit).json()
        assert kit["account_ids"] == [page["id"]]
        draft = {"title": "Giữ nóng 12 giờ", "hook": "Thật không?", "caption": "Thử ngay"}
        clip = add(client, video, (0.5, 2), draft=draft, brand_kit_id=kit["id"], product_ids=[product["id"]])
        [clip] = render(client, clip)
        content = client.post(f"/api/videos/{clip['output_video_id']}/content").json()
        assert (content["title"], content["caption"], content["hook"]) == tuple(
            draft[k] for k in ("title", "caption", "hook")
        )
        assert (content["cta"], content["tone"]) == ("Theo dõi nhé", "vui")
        assert content["target_account_ids"] == [page["id"]] and content["product_ids"] == [product["id"]]
        assert content["status"] == "editing", "rendering never approves anything"

    def test_failure_keeps_the_clip_and_can_be_retried(
        self, client: TestClient, video: Json, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def broken(*_: Any, **__: Any) -> None:
            raise FFmpegError("no space")

        good, bad = add(client, video, (0.5, 2)), add(client, video, (3.5, 5))
        with monkeypatch.context() as patch:
            patch.setattr(media, "run_ffmpeg", broken)
            [failed] = render(client, bad)
        assert failed["status"] == "failed" and "no space" in failed["error"]
        assert failed["ranges"] == bad["ranges"]
        assert client.post(f"/api/tasks/{failed['task_id']}/retry").status_code == 200
        work()
        [ok] = render(client, good)
        assert ok["status"] == "succeeded"
        listed = client.get(f"/api/videos/{video['id']}/clips").json()
        assert [c["status"] for c in listed] == ["succeeded", "succeeded"]

    def test_cancel(self, client: TestClient, video: Json) -> None:
        clip = add(client, video, (0.5, 2))
        queued = client.post("/api/clips/render", json={"ids": [clip["id"]]}).json()[0]
        assert client.post("/api/clips/render", json={"ids": [clip["id"]]}).status_code == 409
        assert client.delete(f"/api/clips/{clip['id']}").status_code == 409
        client.post(f"/api/tasks/{queued['task_id']}/cancel")
        assert client.get(f"/api/videos/{video['id']}/clips").json()[0]["status"] == "cancelled"
        assert client.delete(f"/api/clips/{clip['id']}").status_code == 204

    def test_interrupted_after_saving_does_not_duplicate(
        self, client: TestClient, video: Json, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def crash(*_: Any) -> None:
            raise RuntimeError("power cut")

        clip = add(client, video, (0.5, 2), recipe=PLAIN)
        with monkeypatch.context() as patch:
            patch.setattr(media.clips, "finish_render", crash)
            [stopped] = render(client, clip)
        assert (stopped["status"], stopped["output_video_id"]) == ("failed", None)
        client.post(f"/api/tasks/{stopped['task_id']}/retry")
        work()
        [done] = client.get(f"/api/videos/{video['id']}/clips").json()
        assert done["status"] == "succeeded"
        with db.session_scope() as session:
            assert session.query(Video).count() == 2

    def test_graphics_card_problem_falls_back(
        self, client: TestClient, video: Json, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        used, real = [], media.run_ffmpeg

        def pretend(args: list[str], *rest: Any, **named: Any) -> None:
            used.append("h264_nvenc" in args)
            if used[-1]:
                raise FFmpegError("No capable devices found")
            real(args, *rest, **named)

        assert client.patch("/api/settings", json={"video_encoder": "nvidia"}).status_code == 200
        monkeypatch.setattr(media, "run_ffmpeg", pretend)
        [clip] = render(client, add(client, video, (0.5, 2)))
        assert clip["status"] == "succeeded" and used == [True, False]


class TestEditing:
    @pytest.mark.parametrize(
        "fields",
        [
            {"ranges": [{"start": 8, "end": 60}]},
            {"ranges": [{"start": 20, "end": 22}]},
            {"ranges": [{"start": 2, "end": 1}]},
            {"ranges": []},
            {"brand_kit_id": 999},
            {"recipe": {"burn_subtitles": True}},
            {"recipe": {"texts": [{"text": "x", "start": 50}]}},
            {"recipe": {"crop": {"x": 0, "y": 0, "width": 9000, "height": 100}}},
            {"recipe": {"intro_asset_id": 77}},
        ],
    )
    def test_impossible_clips_are_refused(self, client: TestClient, video: Json, fields: Json) -> None:
        good = {"name": "ok", "ranges": [{"start": 0, "end": 2}]}
        response = client.post(f"/api/videos/{video['id']}/clips", json={"clips": [good, {**good, **fields}]})
        assert response.status_code in {400, 404, 422}, response.text
        assert client.get(f"/api/videos/{video['id']}/clips").json() == [], "a list is added whole or not at all"

    def test_refused_update_changes_nothing(self, client: TestClient, video: Json) -> None:
        clip = add(client, video, (0, 2))
        assert client.patch(f"/api/clips/{clip['id']}", json={"ranges": [{"start": 0, "end": 99}]}).status_code >= 400
        assert client.get(f"/api/videos/{video['id']}/clips").json() == [clip]

    def test_split(self, client: TestClient, video: Json) -> None:
        clip = add(client, video, (1, 3), (5, 8))
        assert client.post(f"/api/clips/{clip['id']}/split", json={"at": 4}).status_code >= 400
        first, second = client.post(f"/api/clips/{clip['id']}/split", json={"at": 6}).json()
        assert first["ranges"] == [{"start": 1, "end": 3}, {"start": 5, "end": 6}]
        assert second["ranges"] == [{"start": 6, "end": 8}]
        assert first["id"] == clip["id"]

    def test_deleting_a_clip_keeps_its_video(self, client: TestClient, video: Json) -> None:
        [clip] = render(client, add(client, video, (0, 2)))
        assert client.delete(f"/api/clips/{clip['id']}").status_code == 204
        assert client.get(f"/api/videos/{clip['output_video_id']}").status_code == 200

    def test_deleting_the_video_frees_the_clip(self, client: TestClient, video: Json) -> None:
        [clip] = render(client, add(client, video, (0, 2)))
        assert client.delete(f"/api/videos/{clip['output_video_id']}").status_code == 204
        [left] = client.get(f"/api/videos/{video['id']}/clips").json()
        assert (left["status"], left["output_video_id"]) == ("draft", None)
        [again] = render(client, left)
        assert again["status"] == "succeeded" and again["output_video_id"]

    def test_brand_kit_change_marks_clips_outdated(self, client: TestClient, video: Json) -> None:
        kit = client.post("/api/brand-kits", json={"name": "A"}).json()
        render(client, add(client, video, (0, 2), brand_kit_id=kit["id"]))
        body = {k: v for k, v in kit.items() if k != "id"}
        client.put(f"/api/brand-kits/{kit['id']}", json={**body, "cta": "Mua ngay"})
        assert client.get(f"/api/videos/{video['id']}/clips").json()[0]["status"] == "succeeded"
        style = {**body["subtitle_style"], "size": 90}
        client.put(f"/api/brand-kits/{kit['id']}", json={**body, "subtitle_style": style})
        assert client.get(f"/api/videos/{video['id']}/clips").json()[0]["status"] == "outdated"
        assert client.delete(f"/api/brand-kits/{kit['id']}").status_code == 204
        assert client.get(f"/api/videos/{video['id']}/clips").json()[0]["brand_kit_id"] is None

    def test_deleting_a_logo_empties_it_in_the_kit(self, client: TestClient, video: Json, make_video: Any) -> None:
        asset = client.post("/api/assets?filename=in.mp4", content=make_video("in", seconds=1).read_bytes()).json()
        kit = client.post("/api/brand-kits", json={"name": "A", "intro_asset_id": asset["id"]}).json()
        clip = add(client, video, (0, 2), brand_kit_id=kit["id"])
        assert client.delete(f"/api/assets/{asset['id']}").status_code == 204
        assert client.get("/api/brand-kits").json()[0]["intro_asset_id"] is None
        assert render(client, clip)[0]["status"] == "succeeded"


class TestSuggestions:
    def test_measured_breaks(self, client: TestClient, video: Json) -> None:
        url = f"/api/videos/{video['id']}"
        empty = client.get(f"{url}/clip-suggestions").json()
        assert empty == {"analysed": False, "has_transcript": False, "items": []}
        assert client.post(f"{url}/analyse").status_code == 202
        assert client.post(f"{url}/analyse").status_code == 409
        work()
        with db.session_scope() as session:
            found = session.get_one(Video, video["id"]).details.analysis
        # FFmpeg compares brightness, which red and green nearly share; only green to blue is a clear cut.
        assert found["scenes"] == pytest.approx([6], abs=0.1)
        [[start, end]] = found["silences"]
        assert (start, end) == (pytest.approx(2.5, abs=0.1), pytest.approx(3.5, abs=0.1))
        items = client.get(f"{url}/clip-suggestions?target=5").json()["items"]
        assert items and all(0 <= i["start"] < i["end"] <= video["duration"] and i["reasons"] for i in items)

    @pytest.mark.parametrize("audio", [True, False])
    def test_one_scene_with_or_without_sound(self, client: TestClient, import_video: Any, audio: bool) -> None:
        silent = import_video("s", audio=audio)
        client.post(f"/api/videos/{silent['id']}/analyse")
        work()
        [task] = client.get(f"/api/tasks?video_id={silent['id']}").json()
        assert task["status"] == "succeeded", task["error"]
        with db.session_scope() as session:
            assert session.get_one(Video, silent["id"]).details.analysis["scenes"] == []

    def test_transcript_decides_where_clips_begin_and_end(self) -> None:
        lines = [SubtitleSegment(start=i * 10, end=i * 10 + 9, text=f"Câu {i}.") for i in range(60)]
        found = suggest(600, [], [], lines, 30, 5)
        assert len(found) == 5
        starts, ends = {s.start for s in lines}, {s.end for s in lines}
        assert all(f.start in starts and f.end in ends for f in found)
        assert all(a.end <= b.start for a, b in pairwise(found))

    def test_question_is_preferred_and_explained(self) -> None:
        lines = [SubtitleSegment(start=i * 10, end=i * 10 + 9, text="Nói chuyện") for i in range(12)]
        lines[6] = SubtitleSegment(start=60, end=69, text="Có nên mua không?")
        [best] = suggest(120, [], [], lines, 30, 1)
        assert best.start in {50, 60} and "mở đầu bằng câu hỏi" in best.reasons

    def test_long_input_is_fast(self) -> None:
        lines = [SubtitleSegment(start=i * 2, end=i * 2 + 1.5, text="chữ") for i in range(5000)]
        quiet = [(i * 2 + 1.5, i * 2 + 2.0) for i in range(5000)]
        assert len(suggest(10_000, quiet, [float(i * 5) for i in range(2000)], lines, 30, 20)) == 20


class TestAiAnswer:
    def ask(self, client: TestClient, video: Json) -> tuple[str, str]:
        prompt = client.get(f"/api/videos/{video['id']}/clip-prompt?count=3").json()["prompt"]
        return prompt, prompt.split('"ref": "')[1][:8]

    def read(self, client: TestClient, video: Json, text: str) -> Any:
        return client.post(f"/api/videos/{video['id']}/clip-answer", json={"text": text})

    def test_needs_a_transcript(self, client: TestClient, video: Json) -> None:
        response = client.get(f"/api/videos/{video['id']}/clip-prompt")
        assert response.status_code >= 400 and "SRT" in response.json()["error"]["hint"]

    def test_line_numbers_become_measured_times(self, client: TestClient, video: Json) -> None:
        talk(client, video)
        prompt, ref = self.ask(client, video)
        assert "[1] (1s) Bình này giữ nóng được 12 giờ không?" in prompt
        assert str(video["id"]) not in prompt.split("<data>")[0].split("JSON")[0]
        answer = {
            "ref": ref,
            "clips": [
                {"from_line": 1, "to_line": 2, "name": "Thử nóng", "kind": "review", "caption": "Xem nhé", "x": 1},
                {"from_line": 3, "to_line": 40},
                {"from_line": 2, "to_line": 1},
                {"start": 5, "end": 500},
                {"from_line": True, "to_line": "4"},
                "chữ",
            ],
        }
        result = self.read(client, video, f"Đây ạ:\n```json\n{json.dumps(answer)}\n```").json()
        [clip] = result["clips"]
        assert clip["ranges"] == [{"start": 0.2, "end": 2.8}]
        assert (clip["kind"], clip["draft"]["caption"]) == ("review", "Xem nhé")
        assert [r["position"] for r in result["rejected"]] == [2, 3, 4, 5, 6]
        assert client.get(f"/api/videos/{video['id']}/clips").json() == [], "reading never saves"
        created = client.post(f"/api/videos/{video['id']}/clips", json={"clips": result["clips"]})
        assert created.status_code == 201, created.text

    def test_answer_for_another_transcript_is_refused(self, client: TestClient, video: Json) -> None:
        talk(client, video)
        _, ref = self.ask(client, video)
        client.put(f"/api/videos/{video['id']}/subtitles", json={"segments": TALK[1:]})
        answer = json.dumps({"ref": ref, "clips": [{"from_line": 1, "to_line": 2}]})
        assert self.read(client, video, answer).json()["error"]["code"] == "stale_answer"

    @pytest.mark.parametrize("text", ["không có gì", '{"clips": ', "[1, 2]"])
    def test_unreadable_answer(self, client: TestClient, video: Json, text: str) -> None:
        talk(client, video)
        assert self.read(client, video, text).status_code in {400, 422}


class TestFiles:
    def test_vtt_round_trip_and_tags(self, client: TestClient, video: Json) -> None:
        segments = [SubtitleSegment(**x) for x in TALK]
        assert parse_srt(to_vtt(segments)) == segments
        text = "WEBVTT\n\nNOTE bỏ qua\n\n1\n00:01.000 --> 00:02.500 align:start\n<v An>Xin <b>chào</b></v>\n"
        assert parse_srt(text) == [SubtitleSegment(start=1, end=2.5, text="Xin chào")]
        talk(client, video)
        response = client.get(f"/api/videos/{video['id']}/subtitles.vtt")
        assert response.headers["content-type"].startswith("text/vtt") and response.text.startswith("WEBVTT")

    def test_subtitles_follow_joined_ranges_and_speed(self) -> None:
        lines = [SubtitleSegment(start=0, end=2, text="a"), SubtitleSegment(start=10, end=12, text="b")]
        moved = remap(lines, [(10, 12), (1, 2)], speed=2)
        assert [(s.start, s.end, s.text) for s in moved] == [(0, 1, "b"), (1, 1.5, "a")]

    def test_full_size_frame(self, client: TestClient, video: Json, tmp_path: Path) -> None:
        url = f"/api/videos/{video['id']}/frame"
        response = client.get(f"{url}?at=4")
        assert response.headers["content-type"] == "image/jpeg"
        path = tmp_path / "f.jpg"
        path.write_bytes(response.content)
        assert close(colour(path, 0), GREEN)
        assert client.get(f"{url}?at=99").status_code >= 400

    def test_own_presets(self, client: TestClient, video: Json) -> None:
        preset = {"name": "Vuông", "width": 720, "height": 720}
        saved = client.patch("/api/settings", json={"video_presets": [preset]})
        assert saved.status_code == 200, saved.text
        presets = client.get("/api/presets").json()
        own = next(p for p in presets if p["name"] == "Vuông")
        assert own["id"].startswith("own_") and presets[-1]["id"] == "custom"
        assert client.patch("/api/settings", json={"video_presets": [{**preset, "width": 721}]}).status_code == 422
