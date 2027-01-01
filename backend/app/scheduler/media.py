"""Runs background media tasks: FFmpeg processing, transcription, model download.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
import os
import shutil
import tempfile
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import session_scope
from app.core.errors import AppError, Conflict, NotFound
from app.core.time import utcnow
from app.models import Clip, MediaAsset, ProcessingTask, Video, VideoVersion
from app.services import analytics, automation, backup, clips, generate, workflow
from app.services.settings import load_settings
from app.services.storage import new_file, sha256_file, storage_path
from app.services.videos import register_video
from app.video_engine import whisper
from app.video_engine.analyse import measure
from app.video_engine.command import Insert, Source, build_args
from app.video_engine.probe import probe
from app.video_engine.spec import ProcessSpec, Segment
from app.video_engine.subtitles import SubtitleSegment, SubtitleStyle, remap, to_ass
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
        "render_clip": lambda: _render_clip(reporter, video_id or 0, params),
        "analyse": lambda: _analyse(reporter, video_id or 0),
        "transcribe": lambda: _transcribe(reporter, video_id or 0, params),
        "whisper_download": lambda: _download(reporter, params),
        "ai_task": lambda: _ai_task(reporter, params),
        "sync_metrics": lambda: _sync_metrics(reporter),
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


def _ai_task(reporter: TaskReporter, params: dict[str, Any]) -> dict[str, Any]:
    """The prompt is built now, so it uses the newest texts. The answer is checked by whoever asked."""
    with session_scope() as session:
        question = automation.build_prompt(session, params["task"], params["context"])
    reporter.progress(0, "AI trên máy đang viết")
    text = generate.generate(
        question["prompt"],
        json_output=question["json"],
        # The length of the answer is unknown, so the bar only shows that something happens.
        on_text=lambda pieces: reporter.progress(min(pieces / 1000, 0.95)),
        should_cancel=reporter.cancelled,
    )
    return {"text": text}


def _sync_metrics(reporter: TaskReporter) -> dict[str, Any]:
    """Every post whose numbers are older than half a day, in batches, stopping when a platform asks to."""
    reporter.progress(0, "Đang đọc số liệu")
    updated, errors, before = 0, list[str](), None
    while True:
        with session_scope() as session:
            result = analytics.sync(session, before_id=before, stale_hours=12)
        updated, errors, before = updated + result["updated"], errors + result["errors"], result["next_id"]
        if before is None:
            return {"updated": updated, "errors": errors[:20]}
        if reporter.cancelled():
            raise TaskCancelled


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


@dataclass(frozen=True)
class _Job:
    """Everything a render needs from the database, read once."""

    source: Source
    spec: ProcessSpec
    subtitles: list[SubtitleSegment]
    style: SubtitleStyle
    background: Path | None
    logo: Path | None
    intro: Insert | None
    outro: Insert | None
    encoder: str
    name: str
    folder: str


def _load(video_id: int, params: dict[str, Any]) -> _Job:
    spec = ProcessSpec.model_validate(params["spec"])
    with session_scope() as session:
        version = session.get_one(VideoVersion, params["version_id"])
        video = version.video

        def asset(asset_id: int | None) -> Path | None:
            found = session.get(MediaAsset, asset_id) if asset_id else None
            if asset_id and found is None:
                raise NotFound("Một tệp nền, logo, mở đầu hoặc kết thúc đã bị xóa.")
            return storage_path(found.path) if found else None

        def insert(asset_id: int | None) -> Insert | None:
            path = asset(asset_id)
            if path is None:
                return None
            info, _ = probe(path)
            return Insert(path, info.duration, bool(info.audio_codec))

        return _Job(
            source=Source(
                path=storage_path(version.path),
                width=version.width,
                height=version.height,
                duration=version.duration,
                fps=version.fps,
                has_audio=bool(version.audio_codec),
            ),
            spec=spec,
            subtitles=[SubtitleSegment.model_validate(x) for x in video.details.segments],
            style=SubtitleStyle.model_validate(params.get("subtitle_style") or video.details.subtitle_style or {}),
            background=asset(spec.background_asset_id),
            logo=asset(spec.logo.asset_id if spec.logo else None),
            intro=insert(spec.intro_asset_id),
            outro=insert(spec.outro_asset_id),
            encoder=load_settings(session).video_encoder,
            name=video.name,
            folder=video.folder,
        )


def _encode(job: _Job, segments: list[Segment], work: Path, reporter: TaskReporter, base: float, share: float) -> Path:
    """One output file. Progress runs from `base` to `base + share`."""
    spec, source = job.spec, job.source
    ranges = [(s.start, min(s.end, source.duration)) for s in segments] or [(0.0, source.duration)]
    length = sum(b - a for a, b in ranges) / spec.speed
    lines = remap(job.subtitles, ranges, spec.speed) if spec.burn_subtitles else []
    subtitles_file = None
    if spec.burn_subtitles or spec.texts:
        width = spec.width or (spec.crop.width if spec.crop else source.width)
        height = spec.height or (spec.crop.height if spec.crop else source.height)
        subtitles_file = "subtitles.ass"
        text = to_ass(lines, job.style, width, height, spec.texts, length)
        (work / subtitles_file).write_text(text, encoding="utf-8")
    output = work / f"output.{spec.container}"
    total = length + sum(i.duration for i in (job.intro, job.outro) if i)

    def run(encoder: str) -> None:
        args = build_args(
            source,
            spec,
            segments,
            output,
            subtitles_file=subtitles_file,
            background=job.background,
            logo=job.logo,
            intro=job.intro,
            outro=job.outro,
            encoder=encoder,
        )
        run_ffmpeg(args, total, lambda p: reporter.progress(base + p * share), reporter.cancelled, cwd=work)

    try:
        run(job.encoder)
    except FFmpegError as exc:
        if job.encoder == "cpu" or spec.container == "webm":
            raise
        logger.warning("Graphics card encoding failed, using the processor: %s", str(exc)[-300:])
        reporter.progress(base, "Card đồ họa không dùng được, đang dựng bằng CPU")
        run("cpu")
    return output


@contextmanager
def _workspace() -> Iterator[Path]:
    work = Path(tempfile.mkdtemp(prefix="task-", dir=get_settings().storage_dir / "tmp"))
    try:
        yield work
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _process(reporter: TaskReporter, video_id: int, params: dict[str, Any]) -> dict[str, Any]:
    job = _load(video_id, params)
    spec = job.spec
    parts = [spec.segments] if spec.join or not spec.segments else [[s] for s in spec.segments]
    created: list[int] = []
    skipped = 0
    for index, part in enumerate(parts):
        reporter.progress(index / len(parts), f"Đoạn {index + 1}/{len(parts)}" if len(parts) > 1 else "Đang xử lý")
        with _workspace() as work:
            output = _encode(job, part, work, reporter, index / len(parts), 1 / len(parts))
            suffix = f" - phần {index + 1}" if len(parts) > 1 else ""
            label = spec.label or "Đã xử lý"
            if spec.output == "video":
                name = f"{job.name}{suffix or f' - {label}'}"
                try:
                    created.append(_register(output, job, name, video_id, params["spec"]))
                except Conflict:
                    # A retry after partial success reproduces the same bytes.
                    skipped += 1
            else:
                created.append(_save_version(output, video_id, label, params["spec"]))
    key = "video_ids" if spec.output == "video" else "version_ids"
    return {key: created, "skipped_duplicates": skipped}


def _register(output: Path, job: _Job, name: str, parent_id: int, spec: dict[str, Any]) -> int:
    digest = sha256_file(output)
    with session_scope() as session:
        return register_video(
            session,
            output,
            digest,
            f"{name}{output.suffix}",
            folder=job.folder,
            parent_id=parent_id,
            name=name,
            destination="processed",
            params=spec,
        ).id


def _render_clip(reporter: TaskReporter, video_id: int, params: dict[str, Any]) -> dict[str, Any]:
    """The first render adds a library video; later ones add versions to it, so an approved file never changes."""
    clip_id, job = params["clip_id"], _load(video_id, params)
    reporter.progress(0, job.spec.label[:300])
    with _workspace() as work:
        output = _encode(job, job.spec.segments, work, reporter, 0, 1)
        with session_scope() as session:
            target = session.scalar(select(Clip.output_video_id).where(Clip.id == clip_id))
        if target:
            _save_version(output, target, f"Dựng lại lần {params['revision']}", params["spec"])
        else:
            try:
                target = _register(output, job, job.spec.label, video_id, params["spec"])
            except Conflict as exc:
                # The same bytes exist: this clip's own file from an interrupted run, or another clip's.
                target = exc.details.get("video_id") if isinstance(exc.details, dict) else None
                with session_scope() as session:
                    taken = session.scalar(select(Clip.id).where(Clip.output_video_id == target))
                    own = target and session.get_one(Video, target).parent_video_id == video_id
                if taken or not own or not target:
                    raise
    ranges = [(s.start, s.end) for s in job.spec.segments]
    left = [] if job.spec.burn_subtitles else remap(job.subtitles, ranges, job.spec.speed)
    shift = job.intro.duration if job.intro else 0
    subtitles = [{"start": round(s.start + shift, 2), "end": round(s.end + shift, 2), "text": s.text} for s in left]
    with session_scope() as session:
        clips.finish_render(session, clip_id, params["revision"], target, subtitles)
    return {"video_ids": [target]}


def _analyse(reporter: TaskReporter, video_id: int) -> dict[str, Any]:
    with session_scope() as session:
        video = session.get_one(Video, video_id)
        path, duration, sound = storage_path(video.path), video.duration, bool(video.audio_codec)
    reporter.progress(0, "Đang tìm khoảng lặng và chuyển cảnh")
    with _workspace() as work:
        silences, scenes = measure(path, duration, sound, work, reporter.progress, reporter.cancelled)
    with session_scope() as session:
        session.get_one(Video, video_id).details.analysis = {"silences": silences, "scenes": scenes}
    return {"silences": len(silences), "scenes": len(scenes)}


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
