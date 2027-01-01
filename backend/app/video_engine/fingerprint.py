"""A rough look of a video, to notice copies that differ only by encoding, size or sound.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import subprocess
from pathlib import Path

from app.video_engine.tools import NO_WINDOW, require_tool

POINTS = (0.1, 0.25, 0.4, 0.55, 0.7, 0.85)
# Frames with less structure than this (black, plain colour) match everything, so they are ignored.
MIN_BITS = 6
MAX_DISTANCE = 8


def fingerprint(path: Path, duration: float) -> list[str]:
    """One 64-bit gradient hash per sampled frame. An empty text marks a frame that says nothing."""
    return [_frame(path, duration * point) for point in POINTS]


def _frame(path: Path, at: float) -> str:
    command = [require_tool("ffmpeg"), "-hide_banner", "-nostdin", "-v", "error", "-ss", f"{at:.3f}"]
    command += ["-i", f"file:{path}", "-frames:v", "1", "-vf", "scale=9:8:flags=area,format=gray"]
    try:
        out = subprocess.run(
            [*command, "-f", "rawvideo", "-"], capture_output=True, timeout=30, creationflags=NO_WINDOW
        )
    except subprocess.TimeoutExpired:
        return ""
    pixels = out.stdout
    if len(pixels) != 72:
        return ""
    bits = 0
    for row in range(8):
        for column in range(8):
            left, right = pixels[row * 9 + column], pixels[row * 9 + column + 1]
            bits = bits << 1 | (left > right + 2)
    return f"{bits:016x}" if MIN_BITS <= bits.bit_count() else ""


def similar(a: list[str], b: list[str]) -> bool:
    """True when at least three frames can be compared and nearly all look the same."""
    pairs = [(int(x, 16), int(y, 16)) for x, y in zip(a, b, strict=False) if x and y]
    close = sum((x ^ y).bit_count() <= MAX_DISTANCE for x, y in pairs)
    return len(pairs) >= 3 and close >= len(pairs) - 1
