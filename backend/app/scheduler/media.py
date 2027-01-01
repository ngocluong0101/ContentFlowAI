"""Runs background media tasks: FFmpeg processing, transcription, model download.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
import os
import shutil
import tempfile
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.db import session_scope
from app.core.errors import AppError, Conflict
from app.core.time import utcnow
from app.models import MediaAsset, ProcessingTask, Video, VideoMetadata, VideoVersion
from app.services import backup, workflow
from app.services.settings import load_settings
from app.services.storage import new_file, sha256_file, storage_path
from app.services.videos import register_video
from app.video_engine import whisper
from app.video_engine.command import Source, build_args
from app.video_engine.probe import probe
from app.video_engine.spec import PRESETS, ProcessSpec, Segment
from app.video_engine.subtitles import SubtitleSegment, SubtitleStyle, clip, to_ass
from app.video_engine.tools import FFmpegError, TaskCancelled, run_ffmpeg

logger = logging.getLogger("contentflow.media")


class TaskReporter:
    """Persists progress and reads the cancel flag, at most once per second."""

    def __init__(self, task_id: int) -> None:
        self.task_id = task_id
        self._last = 0.0
        self._cancelled = False

    def progress(self, value: float, message: str | None = None) -> None:
        if message is None and time.monotonic() - self._last < 1:
            return
        self._last = time.monotonic()
        with session_scope() as session:
            task = session.get_one(ProcessingTask, self.task_id)
            task.progress, task.heartbeat_at = round(value, 4), utcnow()
            if message is not None:
                task.message = message
            self._cancelled = task.cancel_requested

    def cancelled(self) -> bool:
        if time.monotonic() - self._last >= 1:
            self._last = time.monotonic()
            with session_scope() as session:
                self._cancelled = session.get_one(ProcessingTask, self.task_id).cancel_requested
        return self._cancelled


def run_task(task_id: int) -> None:
    with session_scope() as session:
        task = session.get_one(ProcessingTask, task_id)
        kind, video_id, params = task.kind, task.video_id, dict(task.params)
    reporter = TaskReporter(task_id)
    handlers: dict[str, Callable[[], dict[str, Any]]] = {
        "process": lambda: _process(reporter, video_id or 0, params),
        "transcribe": lambda: _transcribe(reporter, video_id or 0, params),
        "whisper_download": lambda: _download(reporter, params),
        "backup_full": lambda: _backup_full(reporter),
        "backup_verify": lambda: backup.verify_named(params["name"], reporter.progress, reporter.cancelled),
    }
    status, error, result = "succeeded", "", {}
    try:
        result = handlers[kind]()
    except TaskCancelled:
        status = "cancelled"
    except AppError as exc:
        status, error = "failed", f"{exc.message} {exc.hint}".strip()
    except FFmpegError as exc:
        status, error = "failed", f"FFmpeg báo lỗi:\n{exc}"
    except Exception as exc:
        logger.exception("Task %s crashed", task_id)
        status, error = "failed", f"Lỗi ngoài dự kiến: {type(exc).__name__}: {exc}"
    with session_scope() as session:
        task = session.get_one(ProcessingTask, task_id)
        task.status, task.error, task.result = status, error, result
        task.finished_at, task.locked_by = utcnow(), None
        if status == "succeeded":
            task.progress = 1
        if video_id:
            workflow.refresh_video_status(session, video_id)
    if status == "failed":
        logger.error("Tác vụ #%s (%s) lỗi: %s", task_id, kind, error[:500])


def _backup_full(reporter: TaskReporter) -> dict[str, Any]:
    with session_scope() as session:
        settings = load_settings(session)
    path = backup.create_full(
        reporter.progress,
        reporter.cancelled,
        keep=settings.backup_full_keep,
        min_free_mb=settings.min_free_disk_mb,
    )
    return {"name": path.name, "size": path.stat().st_size}


def _process(reporter: TaskReporter, video_id: int, params: dict[str, Any]) -> dict[str, Any]:
    spec = ProcessSpec.model_validate(params["spec"])
    with session_scope() as session:
        video = session.get_one(Video, video_id)
        version = session.get_one(VideoVersion, params["version_id"])
        details: VideoMetadata = video.details
        subtitles = [SubtitleSegment.model_validate(s) for s in details.segments] if spec.burn_subtitles else []
        style = SubtitleStyle.model_validate(details.subtitle_style or {})
        source = Source(
            path=storage_path(version.path),
            width=version.width,
            height=version.height,
            duration=version.duration,
            fps=version.fps,
            has_audio=bool(version.audio_codec),
        )
        background = session.get(MediaAsset, spec.background_asset_id) if spec.background_asset_id else None
        logo = session.get(MediaAsset, spec.logo.asset_id) if spec.logo else None
        background_path = storage_path(background.path) if background else None
        logo_path = storage_path(logo.path) if logo else None
        video_name, folder = video.name, video.folder

    segments: list[Segment | None] = list(spec.segments) or [None]
    width = spec.width or (spec.crop.width if spec.crop else source.width)
    height = spec.height or (spec.crop.height if spec.crop else source.height)
    created: list[int] = []
    skipped = 0
    tmp_root = get_settings().storage_dir / "tmp"
    for index, segment in enumerate(segments):
        prefix = f"Đoạn {index + 1}/{len(segments)}" if len(segments) > 1 else "Đang xử lý"
        reporter.progress(index / len(segments), prefix)
        length = (segment.end - segment.start) if segment else source.duration
        work = Path(tempfile.mkdtemp(prefix="task-", dir=tmp_root))
        try:
            subtitles_file = None
            if spec.burn_subtitles:
                start, end = (segment.start, segment.end) if segment else (0.0, source.duration)
                subtitles_file = "subtitles.ass"
                text = to_ass(clip(subtitles, start, end), style, width, height)
                (work / subtitles_file).write_text(text, encoding="utf-8")
            output = work / f"output.{spec.container}"
            run_ffmpeg(
                build_args(
                    source,
                    spec,
                    segment,
                    output,
                    subtitles_file=subtitles_file,
                    background=background_path,
                    logo=logo_path,
                ),
                length,
                lambda p, i=index: reporter.progress((i + p) / len(segments)),  # type: ignore[misc]
                reporter.cancelled,
                cwd=work,
            )
            suffix = f" - phần {index + 1}" if len(segments) > 1 else ""
            label = spec.label or next((p["name"] for p in PRESETS if p["id"] == spec.preset), "Đã xử lý")
            if spec.output == "video":
                digest = sha256_file(output)
                filename = f"{video_name}{suffix or f' - {label}'}.{spec.container}"
                try:
                    with session_scope() as session:
                        clip_video = register_video(
                            session,
                            output,
                            digest,
                            filename,
                            folder=folder,
                            parent_id=video_id,
                            name=filename.rsplit(".", 1)[0],
                            destination="processed",
                            params=params["spec"],
                        )
                        created.append(clip_video.id)
                except Conflict:
                    # A retry after partial success reproduces the same bytes.
                    skipped += 1
            else:
                created.append(_save_version(output, video_id, label, params["spec"]))
        finally:
            shutil.rmtree(work, ignore_errors=True)
    key = "video_ids" if spec.output == "video" else "version_ids"
    return {key: created, "skipped_duplicates": skipped}


def _save_version(output: Path, video_id: int, label: str, spec: dict[str, Any]) -> int:
    info, _ = probe(output)
    digest = sha256_file(output)
    target, relative = new_file("processed", output.suffix)
    os.replace(output, target)
    with session_scope() as session:
        version = VideoVersion(
            video_id=video_id,
            kind="processed",
            label=label,
            sha256=digest,
            path=relative,
            params=spec,
            **info.as_dict(),
        )
        session.add(version)
        session.flush()
        return version.id


def _transcribe(reporter: TaskReporter, video_id: int, params: dict[str, Any]) -> dict[str, Any]:
    with session_scope() as session:
        path = storage_path(session.get_one(Video, video_id).path)
    reporter.progress(0, "Đang nhận dạng giọng nói")
    segments, language = whisper.transcribe(
        path, params["model"], params.get("language") or None, reporter.progress, reporter.cancelled
    )
    with session_scope() as session:
        details = session.get_one(Video, video_id).details
        details.segments, details.transcript_language = segments, language
    return {"segments": len(segments), "language": language}


def _download(reporter: TaskReporter, params: dict[str, Any]) -> dict[str, Any]:
    name = params["model"]
    reporter.progress(0, f"Đang tải mô hình {name} (khoảng {whisper.MODEL_SIZES[name]} MB)")
    whisper.download_model(name)
    return {"model": name}
