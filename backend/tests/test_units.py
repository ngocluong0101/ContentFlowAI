"""Pure logic: parser, templates, subtitles, FFmpeg arguments, redaction.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import time
from dataclasses import replace
from pathlib import Path, PurePosixPath, PureWindowsPath

import pytest
from pydantic import ValidationError

from app.ai_engine.result_parser import normalize_hashtags, parse_result
from app.ai_engine.template import render
from app.core.redact import mask_token, redact, redact_text
from app.video_engine.command import Source, build_args
from app.video_engine.spec import Logo, ProcessSpec, Segment
from app.video_engine.subtitles import SubtitleSegment, SubtitleStyle, clip, parse_srt, to_ass, to_srt

FULL = {"title": "T", "caption": "C", "hashtags": ["#a", "b c"], "hook": "H", "cta": "X", "language": "vi"}


class TestParser:
    @pytest.mark.parametrize(
        "text",
        [
            json.dumps(FULL),
            f"Đây là kết quả:\n```json\n{json.dumps(FULL, indent=2)}\n```\nChúc bạn thành công!",
            f"Kết quả: {json.dumps(FULL)} hết.",
        ],
    )
    def test_json_forms(self, text: str) -> None:
        result = parse_result(text)
        assert result.format == "json" and not result.warnings
        assert result.fields["title"] == "T"
        assert result.fields["hashtags"] == ["#a", "#bc"]

    def test_repairs_common_mistakes_and_says_so(self) -> None:
        result = parse_result('{"title": "A", "caption": "dòng 1\ndòng 2", "hashtags": ["#x",],}')
        assert result.fields == {"title": "A", "caption": "dòng 1\ndòng 2", "hashtags": ["#x"]}
        assert "tự sửa" in result.warnings[0]

    def test_comma_before_brace_inside_string_is_kept(self) -> None:
        assert parse_result('{"title": "a, }", "cta": "b",}').fields["title"] == "a, }"

    def test_broken_json_reports_position_and_no_fields(self) -> None:
        result = parse_result('{"title": "A" "caption": "B"}')
        assert result.format == "invalid_json" and result.fields == {}
        assert "dòng 1" in result.json_error

    def test_truncated_json(self) -> None:
        assert parse_result('```json\n{"title": "A", "caption": "chưa xong').format == "invalid_json"

    def test_vietnamese_keys_and_unknown_keys(self) -> None:
        result = parse_result('{"Tiêu đề": "A", "__class__": "x", "score": {"a": 1}}')
        assert result.fields == {"title": "A"}
        assert "__class__" in result.warnings[0]

    def test_labelled_text(self) -> None:
        text = (
            "**Tiêu đề:** Học AI\n\n**Caption:**\nDòng một\nDòng hai: có dấu hai chấm\n\n"
            "Hashtag: #AI #hoc_tap\nCTA: Theo dõi"
        )
        fields = parse_result(text).fields
        assert fields["title"] == "Học AI"
        assert fields["caption"] == "Dòng một\nDòng hai: có dấu hai chấm"
        assert fields["hashtags"] == ["#AI", "#hoc_tap"]
        assert fields["cta"] == "Theo dõi"

    def test_plain_text_becomes_caption(self) -> None:
        assert parse_result("Một đoạn văn.\n\n#AI #vui").fields == {
            "caption": "Một đoạn văn.",
            "hashtags": ["#AI", "#vui"],
        }

    def test_code_is_never_executed(self, tmp_path: Path) -> None:
        marker = tmp_path / "x"
        parse_result(f'{{"title": __import__("pathlib").Path("{marker}").touch()}}')
        assert not marker.exists()

    @pytest.mark.parametrize("text", ['{"a":' * 40_000, "{" * 200_000, '{"a": 1,' + "," * 190_000, "a " * 100_000])
    def test_hostile_input_is_fast(self, text: str) -> None:
        start = time.perf_counter()
        parse_result(text)
        assert time.perf_counter() - start < 3

    def test_hashtags(self) -> None:
        assert normalize_hashtags("#Công_nghệ, ai AI ##x!") == ["#Công_nghệ", "#ai", "#x"]


class TestTemplate:
    def test_render_and_missing(self) -> None:
        result = render("{{topic}} / {{ tone }} / {{audience}} / {{nope}}", {"topic": "AI"}, ["topic", "audience"])
        assert result.text == "AI / (chưa cung cấp) / {{audience}} / {{nope}}"
        assert result.missing_required == ["audience"]
        assert result.missing_optional == ["tone"]
        assert result.unknown == ["nope"]

    def test_data_cannot_inject_variables(self) -> None:
        result = render("{{external_context}}", {"external_context": "{{topic}}", "topic": "BÍ MẬT"}, [])
        assert "BÍ MẬT" not in result.text
        assert result.text == '<data name="external_context">\n{{topic}}\n</data>'


class TestSubtitles:
    SEGMENTS = [
        SubtitleSegment(start=1, end=2.5, text="Một"),
        SubtitleSegment(start=3661.2, end=3662, text="Hai\ndòng"),
    ]

    def test_srt_round_trip(self) -> None:
        text = to_srt(self.SEGMENTS)
        assert "00:00:01,000 --> 00:00:02,500" in text and "01:01:01,200" in text
        assert parse_srt(text.replace("\n", "\r\n")) == self.SEGMENTS

    def test_clip_shifts_times(self) -> None:
        assert clip(self.SEGMENTS, 2, 10) == [SubtitleSegment(start=0, end=0.5, text="Một")]

    def test_ass_escapes_override_codes(self) -> None:
        text = to_ass([SubtitleSegment(start=0, end=1, text=r"{\fs200}x")], SubtitleStyle(), 1080, 1920)
        assert "(/fs200)x" in text and "{" not in text

    def test_style_rejects_injection(self) -> None:
        with pytest.raises(ValidationError):
            SubtitleStyle(font="Arial,99")


class TestCommand:
    SOURCE = Source(Path("/v/in put;rm -rf.mp4"), 1920, 1080, 10, 25, True)

    def args(self, spec: ProcessSpec, segment: Segment | None = None, **extra: object) -> list[str]:
        return build_args(self.SOURCE, spec, [segment] if segment else [], Path("/o/out.mp4"), **extra)  # type: ignore[arg-type]

    # Both kinds of path are checked on every system, against the exact text FFmpeg must receive.
    @pytest.mark.parametrize(
        ("path", "argument"),
        [
            (PurePosixPath("/v/in put;rm -rf.mp4"), "file:/v/in put;rm -rf.mp4"),
            (PureWindowsPath("C:/v/in put;rm -rf.mp4"), r"file:C:\v\in put;rm -rf.mp4"),
        ],
    )
    def test_filename_stays_one_argument(self, path: Path, argument: str) -> None:
        args = build_args(replace(self.SOURCE, path=path), ProcessSpec(), [], Path("out.mp4"))
        assert args[args.index("-i") + 1] == argument
        assert sum("in put" in a or "-rf" in a for a in args) == 1

    def test_trim_and_bounds(self) -> None:
        args = self.args(ProcessSpec(), Segment(start=2, end=50))
        assert args[:4] == ["-ss", "2.000", "-t", "8.000"]

    @pytest.mark.parametrize(
        ("fit", "needle"), [("blur", "gblur"), ("crop", "increase,crop"), ("pad", "pad=1080:1920")]
    )
    def test_fit(self, fit: str, needle: str) -> None:
        args = self.args(ProcessSpec(width=1080, height=1920, fit=fit))  # type: ignore[arg-type]
        assert needle in args[args.index("-filter_complex") + 1]

    def test_mute_and_logo(self) -> None:
        spec = ProcessSpec(audio="mute", logo=Logo(asset_id=1, position="bottom_left"))
        args = self.args(spec, logo=Path("/l/logo.png"))
        assert "-an" in args and "overlay=40:H-h-40" in args[args.index("-filter_complex") + 1]

    def test_spec_rules(self) -> None:
        with pytest.raises(ValidationError):
            ProcessSpec(width=101, height=200)
        with pytest.raises(ValidationError):
            Segment(start=3, end=3)
        two = [Segment(start=0, end=1), Segment(start=1, end=2)]
        assert ProcessSpec(segments=two).output == "video"


class TestRedaction:
    TOKEN = "EAABsbCS1234567890abcdefXYZW"

    def test_text(self) -> None:
        text = f"GET https://g/me?access_token={self.TOKEN}&x=1 Authorization: OAuth {self.TOKEN} raw {self.TOKEN}"
        assert self.TOKEN not in redact_text(text) and "&x=1" in redact_text(text)

    def test_nested(self) -> None:
        data = redact({"access_token": "abc", "list": [{"note": f"t {self.TOKEN}"}], "id": 5})
        assert data == {"access_token": "***", "list": [{"note": "t ***"}], "id": 5}

    def test_mask(self) -> None:
        assert mask_token(self.TOKEN) == "••••XYZW"
        assert mask_token("short") == "••••"
