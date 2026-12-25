"""Optional speech-to-text with Faster Whisper (CPU INT8). Imported lazily.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import importlib.util
from collections.abc import Callable
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.errors import Unavailable
from app.video_engine.tools import TaskCancelled

# Approximate download sizes in MB, shown before the user agrees to download.
MODEL_SIZES = {"tiny": 75, "base": 145, "small": 485, "medium": 1530, "large-v3": 3100}


def is_installed() -> bool:
    return importlib.util.find_spec("faster_whisper") is not None


def model_dir(name: str) -> Path:
    return get_settings().storage_dir / "models" / f"whisper-{name}"


def is_downloaded(name: str) -> bool:
    return (model_dir(name) / "model.bin").is_file()


def require_ready(name: str) -> None:
    if not is_installed():
        raise Unavailable(
            "Faster Whisper chưa được cài.",
            code="whisper_missing",
            hint="Chạy lại script cài đặt với tùy chọn Whisper (xem docs/INSTALL.md), hoặc nhập phụ đề thủ công.",
        )
    if not is_downloaded(name):
        raise Unavailable(
            f"Mô hình Whisper “{name}” chưa được tải về.",
            code="whisper_model_missing",
            hint=f"Vào Cài đặt > Phụ đề để tải (khoảng {MODEL_SIZES[name]} MB).",
        )


def download_model(name: str) -> None:
    from faster_whisper import download_model as fetch

    fetch(name, output_dir=str(model_dir(name)))


def transcribe(
    source: Path,
    model_name: str,
    language: str | None,
    on_progress: Callable[[float], None],
    should_cancel: Callable[[], bool],
) -> tuple[list[dict[str, Any]], str]:
    require_ready(model_name)
    from faster_whisper import WhisperModel

    model = WhisperModel(str(model_dir(model_name)), device="cpu", compute_type="int8", local_files_only=True)
    segments, info = model.transcribe(str(source), language=language or None, vad_filter=True)
    result = []
    for segment in segments:
        if should_cancel():
            raise TaskCancelled
        text = segment.text.strip()
        if text and segment.end > segment.start:
            result.append({"start": round(segment.start, 2), "end": round(segment.end, 2), "text": text})
        if info.duration:
            on_progress(min(segment.end / info.duration, 0.99))
    return result, info.language
