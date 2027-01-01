"""FFprobe wrapper and media facts.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import subprocess
from dataclasses import asdict, dataclass
from fractions import Fraction
from pathlib import Path
from typing import Any

from app.core.errors import Invalid
from app.video_engine.tools import NO_WINDOW, FFmpegError, require_tool


@dataclass(frozen=True)
class MediaInfo:
    size: int
    container: str
    duration: float
    width: int
    height: int
    aspect_ratio: str
    fps: float
    video_codec: str
    audio_codec: str

    def as_dict(self) -> dict[str, Any]:
        return asdict(self)


def _aspect(width: int, height: int) -> str:
    if not width or not height:
        return ""
    for w, h in ((9, 16), (16, 9), (1, 1), (4, 5), (4, 3), (3, 4), (21, 9)):
        if abs(width / height - w / h) < 0.01:
            return f"{w}:{h}"
    ratio = Fraction(width, height).limit_denominator(50)
    return f"{ratio.numerator}:{ratio.denominator}"


def _rate(value: str) -> float:
    try:
        return round(float(Fraction(value)), 3)
    except (ValueError, ZeroDivisionError):
        return 0.0


def _rotation(stream: dict[str, Any]) -> int:
    for item in stream.get("side_data_list", []):
        if "rotation" in item:
            return int(item["rotation"])
    return int(stream.get("tags", {}).get("rotate", 0))


def probe(path: Path) -> tuple[MediaInfo, dict[str, Any]]:
    """Read media facts from the file content, so a wrong extension or MIME type does not matter."""
    # The "file:" prefix stops FFprobe from interpreting the name as another protocol.
    args = ["-v", "error", "-show_format", "-show_streams", "-of", "json", f"file:{path}"]
    try:
        out = subprocess.run(
            [require_tool("ffprobe"), "-protocol_whitelist", "file", *args],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
            creationflags=NO_WINDOW,
        )
    except subprocess.TimeoutExpired as exc:
        raise Invalid("FFprobe đọc tệp quá lâu.", code="not_a_video") from exc
    data: dict[str, Any] = json.loads(out.stdout or "{}") if out.returncode == 0 else {}
    streams = data.get("streams", [])
    video = next(
        (s for s in streams if s.get("codec_type") == "video" and not s.get("disposition", {}).get("attached_pic")),
        None,
    )
    duration = float(data.get("format", {}).get("duration") or (video or {}).get("duration") or 0)
    if video is None or duration <= 0:
        raise Invalid(
            "Tệp không phải video hợp lệ hoặc đã hỏng.",
            code="not_a_video",
            hint="Hãy thử mở tệp bằng trình phát video, hoặc xuất lại từ phần mềm dựng.",
        )
    width, height = int(video.get("width", 0)), int(video.get("height", 0))
    if abs(_rotation(video)) % 180 == 90:
        width, height = height, width
    audio: dict[str, Any] = next((s for s in streams if s.get("codec_type") == "audio"), {})
    info = MediaInfo(
        size=path.stat().st_size,
        container=data["format"].get("format_name", ""),
        duration=round(duration, 3),
        width=width,
        height=height,
        aspect_ratio=_aspect(width, height),
        fps=_rate(video.get("avg_frame_rate", "0/1")) or _rate(video.get("r_frame_rate", "0/1")),
        video_codec=video.get("codec_name", ""),
        audio_codec=audio.get("codec_name", ""),
    )
    data["format"].pop("filename", None)
    return info, data


def make_thumbnail(source: Path, target: Path, at: float, width: int | None = 480) -> None:
    """One JPEG frame. `width=None` keeps the full size."""
    command = [require_tool("ffmpeg"), "-hide_banner", "-nostdin", "-v", "error", "-y", "-ss", f"{at:.3f}"]
    command += [
        "-i",
        f"file:{source}",
        "-frames:v",
        "1",
        *(["-vf", f"scale={width}:-2", "-q:v", "4"] if width else ["-q:v", "2"]),
        f"file:{target}",
    ]
    out = subprocess.run(
        command, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60, creationflags=NO_WINDOW
    )
    if out.returncode != 0 or not target.exists():
        raise FFmpegError(out.stderr.strip()[-500:] or "Không tạo được ảnh thu nhỏ.")
