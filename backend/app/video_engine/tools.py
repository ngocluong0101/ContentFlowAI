"""Locates FFmpeg and runs it with argument lists only (never through a shell).

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import os
import shutil
import subprocess
import sys
import threading
from collections import deque
from collections.abc import Callable
from pathlib import Path

from app.core.config import PROJECT_DIR, get_settings
from app.core.errors import Unavailable

NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class TaskCancelled(Exception):
    """The user asked to stop the running task."""


class FFmpegError(Exception):
    pass


def find_tool(name: str) -> str | None:
    settings = get_settings()
    configured = settings.ffmpeg_path if name == "ffmpeg" else settings.ffprobe_path
    if configured:
        return configured if Path(configured).is_file() else None
    bundled = PROJECT_DIR / "tools" / "ffmpeg" / "bin" / (f"{name}.exe" if sys.platform == "win32" else name)
    return str(bundled) if bundled.is_file() else shutil.which(name)


def require_tool(name: str) -> str:
    path = find_tool(name)
    if path is None:
        raise Unavailable(
            f"Chưa tìm thấy {name}.",
            code="ffmpeg_missing",
            hint="Cài FFmpeg theo docs/INSTALL.md rồi khởi động lại ứng dụng.",
        )
    return path


def tool_version(name: str) -> str | None:
    path = find_tool(name)
    if path is None:
        return None
    try:
        out = subprocess.run([path, "-version"], capture_output=True, text=True, timeout=10, creationflags=NO_WINDOW)
        return out.stdout.split(" Copyright")[0].removeprefix(f"{name} version ").strip() or None
    except (OSError, subprocess.SubprocessError):
        return None


def run_text(command: list[str]) -> str:
    """Output of a short informational command, or empty when it cannot run."""
    try:
        out = subprocess.run(command, capture_output=True, text=True, timeout=10, creationflags=NO_WINDOW)
    except (OSError, subprocess.SubprocessError):
        return ""
    return out.stdout + out.stderr


def ensure_disk_space(directory: Path, needed: int, reserve_mb: int) -> None:
    free = shutil.disk_usage(directory).free
    if free < needed + reserve_mb * 1024 * 1024:
        raise Unavailable(
            f"Không đủ dung lượng đĩa: còn {free / 1e9:.1f} GB, cần khoảng {needed / 1e9:.1f} GB "
            f"và giữ lại {reserve_mb} MB dự phòng.",
            code="disk_full",
            hint="Xóa bớt tệp hoặc giảm mức dự phòng trong Cài đặt.",
        )


def run_ffmpeg(
    args: list[str],
    duration: float,
    on_progress: Callable[[float], None],
    should_cancel: Callable[[], bool],
    cwd: Path | None = None,
) -> None:
    """Run FFmpeg, reporting real progress parsed from its `-progress` stream."""
    command = [
        require_tool("ffmpeg"),
        "-hide_banner",
        "-nostdin",
        "-y",
        "-progress",
        "pipe:1",
        "-nostats",
        *args,
    ]
    process = subprocess.Popen(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        cwd=cwd,
        env=os.environ.copy(),
        creationflags=NO_WINDOW,
    )
    assert process.stdout and process.stderr
    tail: deque[str] = deque(maxlen=25)
    stderr = process.stderr
    reader = threading.Thread(target=lambda: tail.extend(stderr), daemon=True)
    reader.start()
    try:
        for line in process.stdout:
            key, _, value = line.strip().partition("=")
            if key == "out_time_us" and value.lstrip("-").isdigit() and duration > 0:
                on_progress(min(max(int(value) / 1e6 / duration, 0), 0.99))
            if key == "progress" and should_cancel():
                raise TaskCancelled
        code = process.wait()
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        reader.join(2)
    if code != 0:
        raise FFmpegError("".join(tail).strip()[-1500:] or f"FFmpeg thoát với mã {code}")
