"""Subtitle segments to SRT and ASS.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from collections.abc import Sequence
from typing import Literal, Self

from pydantic import BaseModel, Field, model_validator

from app.core.errors import Invalid


class SubtitleSegment(BaseModel):
    start: float = Field(ge=0)
    end: float = Field(gt=0)
    text: str = Field(max_length=1000)

    @model_validator(mode="after")
    def _ordered(self) -> Self:
        if self.end <= self.start:
            raise ValueError("Thời điểm kết thúc phải sau thời điểm bắt đầu.")
        return self


class SubtitleStyle(BaseModel):
    """`size` and `margin` are relative to a 1920-pixel-tall frame."""

    font: str = Field(default="Arial", max_length=80, pattern=r"^[\w \-]+$")
    size: int = Field(default=64, ge=10, le=300)
    color: str = Field(default="#FFFFFF", pattern=r"^#[0-9a-fA-F]{6}$")
    outline_color: str = Field(default="#000000", pattern=r"^#[0-9a-fA-F]{6}$")
    outline: float = Field(default=4, ge=0, le=20)
    bold: bool = True
    position: Literal["top", "middle", "bottom"] = "bottom"
    margin: int = Field(default=320, ge=0, le=1500)


def _stamp(seconds: float, separator: str, digits: int) -> str:
    scale = 10**digits
    total = round(seconds * scale)
    whole, fraction = divmod(total, scale)
    pad = 2 if separator == "," else 1
    return f"{whole // 3600:0{pad}d}:{whole // 60 % 60:02d}:{whole % 60:02d}{separator}{fraction:0{digits}d}"


def to_srt(segments: Sequence[SubtitleSegment]) -> str:
    blocks = [
        f"{i}\n{_stamp(s.start, ',', 3)} --> {_stamp(s.end, ',', 3)}\n{s.text.strip()}\n"
        for i, s in enumerate(sorted(segments, key=lambda s: s.start), 1)
    ]
    return "\n".join(blocks)


def parse_srt(text: str) -> list[SubtitleSegment]:
    pattern = re.compile(r"(\d+):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{2}):(\d{2})[,.](\d{1,3})[^\n]*")
    segments = []
    for block in re.split(r"\n\s*\n", text.replace("\r\n", "\n").lstrip("\ufeff")):
        match = pattern.search(block)
        if not match:
            continue
        g = match.groups()
        start, end = (
            int(h) * 3600 + int(m) * 60 + int(s) + int(f.ljust(3, "0")) / 1000 for h, m, s, f in (g[:4], g[4:])
        )
        body = block[match.end() :].strip()
        if body and end > start:
            segments.append(SubtitleSegment(start=start, end=end, text=body[:1000]))
    if not segments:
        raise Invalid("Không đọc được phụ đề nào từ tệp SRT.", code="invalid_srt")
    return segments


def clip(segments: Sequence[SubtitleSegment], start: float, end: float) -> list[SubtitleSegment]:
    """Segments overlapping [start, end], shifted so the clip begins at zero."""
    return [
        SubtitleSegment(start=max(s.start - start, 0), end=min(s.end, end) - start, text=s.text)
        for s in segments
        if min(s.end, end) - max(s.start, start) > 0.05
    ]


def _ass_color(value: str) -> str:
    return f"&H00{value[5:7]}{value[3:5]}{value[1:3]}".upper()


def to_ass(segments: Sequence[SubtitleSegment], style: SubtitleStyle, width: int, height: int) -> str:
    scale = height / 1920
    alignment = {"bottom": 2, "middle": 5, "top": 8}[style.position]
    fields = [
        "Default",
        style.font,
        max(round(style.size * scale), 8),
        _ass_color(style.color),
        _ass_color(style.outline_color),
        -1 if style.bold else 0,
        1,
        round(style.outline * scale, 2),
        0,
        alignment,
        round(width * 0.06),
        round(width * 0.06),
        round(style.margin * scale),
        1,
    ]
    lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}",
        f"PlayResY: {height}",
        "WrapStyle: 0",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, Bold, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: " + ",".join(str(f) for f in fields),
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Text",
    ]
    for s in segments:
        # Braces and backslashes are ASS override syntax; neutralise them in user text.
        text = s.text.strip().replace("\\", "/").replace("{", "(").replace("}", ")").replace("\n", "\\N")
        lines.append(f"Dialogue: 0,{_stamp(s.start, '.', 2)},{_stamp(s.end, '.', 2)},Default,{text}")
    return "\n".join(lines) + "\n"
