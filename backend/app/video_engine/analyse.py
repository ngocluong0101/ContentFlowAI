"""Finds silences and scene changes with FFmpeg, and proposes clips from them.

Every time in the result was measured in the file or taken from its transcript. Nothing is predicted.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from bisect import bisect_left, bisect_right
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from itertools import accumulate
from pathlib import Path

from app.video_engine.subtitles import SubtitleSegment
from app.video_engine.tools import run_ffmpeg

Range = tuple[float, float]
MAX_SCENES = 2000


def measure(
    source: Path,
    duration: float,
    has_audio: bool,
    work: Path,
    on_progress: Callable[[float], None],
    should_cancel: Callable[[], bool],
) -> tuple[list[Range], list[float]]:
    """(silences, scene changes). `work` is a private folder; filters get bare file names."""
    # The first frame always passes: FFmpeg fails when a video with a single scene yields no frame at all.
    graph = ["[0:v]scale=320:-2,select='eq(n,0)+gt(scene,0.3)',metadata=print:file=scenes.txt[v]"]
    outputs = ["-map", "[v]", "-f", "null", "-"]
    if has_audio:
        graph.append("[0:a:0]silencedetect=n=-35dB:d=0.4,ametadata=print:file=silence.txt[a]")
        outputs += ["-map", "[a]", "-f", "null", "-"]
    args = ["-i", f"file:{source}", "-filter_complex", ";".join(graph), *outputs]
    run_ffmpeg(args, duration, on_progress, should_cancel, cwd=work)

    def read(name: str) -> str:
        path = work / name
        return path.read_text(encoding="utf-8") if path.exists() else ""

    scenes = [round(float(t), 2) for t in re.findall(r"frame:[1-9]\d*\s.*pts_time:([\d.]+)", read("scenes.txt"))]
    silences: list[Range] = []
    start: float | None = None
    for edge, value in re.findall(r"lavfi\.silence_(start|end)=([\d.]+)", read("silence.txt")):
        if edge == "start":
            start = float(value)
        elif start is not None:
            silences.append((round(start, 2), round(float(value), 2)))
            start = None
    if start is not None and start < duration:
        silences.append((round(start, 2), round(duration, 2)))
    return silences, scenes[:MAX_SCENES]


@dataclass
class Suggestion:
    start: float
    end: float
    reasons: list[str] = field(default_factory=list)
    text: str = ""


class _Cover:
    """How much of any range is covered by a sorted list of ranges."""

    def __init__(self, ranges: Sequence[Range]) -> None:
        merged: list[list[float]] = []
        for start, end in sorted(ranges):
            if merged and start <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], end)
            else:
                merged.append([start, end])
        self.starts = [m[0] for m in merged]
        self.ends = [m[1] for m in merged]
        self.total = [0.0, *accumulate(e - s for s, e in merged)]

    def _until(self, time: float) -> float:
        index = bisect_right(self.starts, time)
        if index == 0:
            return 0.0
        return self.total[index] - max(self.ends[index - 1] - time, 0)

    def between(self, start: float, end: float) -> float:
        return self._until(end) - self._until(start)


def suggest(
    duration: float,
    silences: Sequence[Range],
    scenes: Sequence[float],
    transcript: Sequence[SubtitleSegment],
    target: float,
    limit: int,
) -> list[Suggestion]:
    """Non-overlapping ranges near the wanted length that begin and end at natural breaks."""
    lines = sorted(transcript, key=lambda s: s.start)
    line_starts = [s.start for s in lines]
    after_pause = {end for _, end in silences if end < duration}
    before_pause = {start for start, _ in silences if start > 0}
    speech_starts, speech_ends = {s.start for s in lines}, {min(s.end, duration) for s in lines}
    cuts = set(scenes)
    # With a transcript, a scene change or a pause inside a sentence is not a good place to begin.
    pauses, changes = sorted(after_pause), sorted(cuts)
    starts = speech_starts or after_pause | cuts | {0.0}
    ends = sorted(speech_ends or before_pause | cuts | {duration})
    if not lines and not silences and not scenes:
        return []
    spoken = _Cover([(s.start, s.end) for s in lines])
    quiet = _Cover(silences)

    def near(time: float, points: list[float]) -> bool:
        index = bisect_left(points, time - 0.6)
        return index < len(points) and points[index] <= time + 0.6

    found: list[tuple[float, Suggestion]] = []
    for start in starts:
        low, high = start + target * 0.6, start + target * 1.3
        options = ends[bisect_left(ends, low) : bisect_right(ends, high)]
        if not options:
            continue
        end = min(options, key=lambda e: abs(e - start - target))
        length = end - start
        reasons, score = [], 1 - abs(length - target) / target
        text = ""
        if lines:
            share = spoken.between(start, end) / length
            score += share
            reasons.append(f"{round(share * 100)}% thời lượng có lời nói")
            first, last = bisect_left(line_starts, start), bisect_left(line_starts, end)
            text = " ".join(s.text.strip() for s in lines[first:last])
            opening = " ".join(s.text for s in lines[first : first + 2])
            if "?" in opening:
                score += 0.4
                reasons.append("mở đầu bằng câu hỏi")
            if re.search(r"\d", opening):
                score += 0.2
                reasons.append("có con số ngay phần đầu")
            if lines[last - 1].text.rstrip().endswith((".", "!", "?", "…")):
                score += 0.2
                reasons.append("kết thúc trọn câu")
        elif silences:
            share = 1 - quiet.between(start, end) / length
            score += share
            reasons.append(f"{round(share * 100)}% thời lượng có âm thanh")
        if near(start, pauses):
            score += 0.3
            reasons.append("bắt đầu sau một khoảng lặng")
        if near(start, changes):
            score += 0.2
            reasons.append("bắt đầu ở chỗ chuyển cảnh")
        found.append((score, Suggestion(round(start, 2), round(end, 2), reasons, text[:600])))
    chosen: list[Suggestion] = []
    for _, item in sorted(found, key=lambda f: (-f[0], f[1].start)):
        if all(item.end <= c.start or item.start >= c.end for c in chosen):
            chosen.append(item)
            if len(chosen) == limit:
                break
    return sorted(chosen, key=lambda c: c.start)
