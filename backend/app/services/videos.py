"""Video library: import, metadata edits, deletion, media tasks.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import hashlib
import logging
import os
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.db import matches
from app.core.errors import Conflict, Invalid, NotFound
from app.models import (
    ApprovalSnapshot,
    ContentProject,
    MediaAsset,
    ProcessingTask,
    PublishingJob,
    Video,
    VideoMetadata,
    VideoVersion,
)
from app.services import workflow
from app.services.settings import load_settings
from app.services.storage import display_name, new_file, remove_files, safe_suffix, sha256_file, storage_path
from app.services.upload_sessions import forget_sessions
from app.video_engine.command import IMAGE_SUFFIXES, estimate_size
from app.video_engine.probe import MediaInfo, make_thumbnail, probe
from app.video_engine.spec import PRESETS, ProcessSpec
from app.video_engine.tools import FFmpegError, ensure_disk_space, require_tool

logger = logging.getLogger("contentflow.videos")


async def receive_file(
    chunks: AsyncIterator[bytes], filename: str, declared: int, limit_mb: int, reserve_mb: int
) -> tuple[Path, str]:
    """Stream a request body to a temporary file while hashing it. Returns (path, sha256)."""
    limit = limit_mb * 1024 * 1024
    if declared > limit:
        raise Invalid(f"Tệp vượt giới hạn {limit_mb} MB.", code="file_too_large", hint="Đổi giới hạn trong Cài đặt.")
    tmp_dir = get_settings().storage_dir / "tmp"
    ensure_disk_space(tmp_dir, declared, reserve_mb)
    target, _ = new_file("tmp", safe_suffix(filename) or ".bin")
    digest, received = hashlib.sha256(), 0
    try:
        with target.open("wb") as handle:
            async for chunk in chunks:
                received += len(chunk)
                if received > limit:
                    raise Invalid(f"Tệp vượt giới hạn {limit_mb} MB.", code="file_too_large")
                digest.update(chunk)
                await run_in_threadpool(handle.write, chunk)
        if received == 0:
            raise Invalid("Tệp rỗng.", code="empty_file")
        if declared and received != declared:
            raise Invalid("Tệp tải lên bị thiếu dữ liệu. Hãy thử lại.", code="incomplete_upload")
    except BaseException:
        target.unlink(missing_ok=True)
        raise
    return target, digest.hexdigest()


def register_video(
    session: Session,
    temp: Path,
    sha256: str,
    filename: str,
    *,
    folder: str = "",
    parent_id: int | None = None,
    name: str | None = None,
    destination: str = "originals",
    params: dict[str, Any] | None = None,
) -> Video:
    """Validate a finished temporary file and move it into the library."""
    try:
        duplicate = session.scalar(select(Video).where(Video.sha256 == sha256))
        if duplicate:
            raise Conflict(
                f"Video này đã có trong thư viện với tên “{duplicate.name}”.",
                code="duplicate_video",
                details={"video_id": duplicate.id},
            )
        info, raw = probe(temp)
        clean = display_name(filename)
        target, relative = new_file(destination, safe_suffix(clean) or ".mp4")
        thumbnail = _thumbnail(temp, info)
        os.replace(temp, target)
    except BaseException:
        temp.unlink(missing_ok=True)
        raise
    video = Video(
        name=name or Path(clean).stem or clean,
        original_filename=clean,
        sha256=sha256,
        folder=folder.strip(),
        thumbnail_path=thumbnail,
        parent_video_id=parent_id,
        path=relative,
        tags=[],
        **info.as_dict(),
    )
    video.versions = [
        VideoVersion(
            kind="original", label="Bản gốc", sha256=sha256, path=relative, params=params or {}, **info.as_dict()
        )
    ]
    video.details = VideoMetadata(probe=raw)
    session.add(video)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        remove_files(relative, thumbnail)
        raise Conflict("Video này đã có trong thư viện.", code="duplicate_video") from exc
    return video


def _thumbnail(source: Path, info: MediaInfo, at: float | None = None) -> str | None:
    target, relative = new_file("thumbnails", ".jpg")
    try:
        make_thumbnail(source, target, min(info.duration * 0.1, 3) if at is None else at)
        return relative
    except FFmpegError as exc:
        logger.warning("Thumbnail failed: %s", exc)
        return None


def get_video(session: Session, video_id: int) -> Video:
    video = session.get(Video, video_id)
    if video is None:
        raise NotFound("Không tìm thấy video.")
    return video


def get_version(session: Session, video_id: int, version_id: int | None) -> VideoVersion:
    video = get_video(session, video_id)
    if version_id is None:
        return video.versions[0]
    version = session.get(VideoVersion, version_id)
    if version is None or version.video_id != video_id:
        raise NotFound("Không tìm thấy phiên bản video.")
    return version


SORTS = {
    "created_at": Video.created_at,
    "name": func.lower(Video.name),
    "duration": Video.duration,
    "size": Video.size,
    "updated_at": Video.updated_at,
}


def list_videos(
    session: Session,
    *,
    search: str = "",
    status: str = "",
    folder: str | None = None,
    tag: str = "",
    orientation: str = "",
    sort: str = "created_at",
    descending: bool = True,
    page: int = 1,
    page_size: int = 24,
) -> tuple[list[Video], int]:
    query = select(Video)
    if search:
        query = query.where(matches(search, Video.name, Video.original_filename))
    if status:
        query = query.where(Video.status.in_(status.split(",")))
    if folder is not None:
        query = query.where(Video.folder == folder)
    if tag:
        each = func.json_each(Video.tags).table_valued("value")
        query = query.where(select(each.c.value).where(each.c.value == tag).exists())
    if orientation == "vertical":
        query = query.where(Video.height > Video.width)
    elif orientation == "horizontal":
        query = query.where(Video.width > Video.height)
    elif orientation == "square":
        query = query.where(Video.width == Video.height)
    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    column = SORTS.get(sort, Video.created_at)
    query = query.options(selectinload(Video.versions))
    query = query.order_by(column.desc() if descending else column.asc(), Video.id.desc())
    return list(session.scalars(query.offset((page - 1) * page_size).limit(page_size))), total


def set_thumbnail(session: Session, video: Video, at: float) -> None:
    source = storage_path(video.path)
    if at >= video.duration:
        raise Invalid("Thời điểm nằm ngoài thời lượng video.")
    target, relative = new_file("thumbnails", ".jpg")
    try:
        make_thumbnail(source, target, at)
    except FFmpegError as exc:
        raise Invalid("Không tạo được ảnh thu nhỏ ở thời điểm này.", details=str(exc)) from exc
    old, video.thumbnail_path = video.thumbnail_path, relative
    session.commit()
    remove_files(old)


def _busy_versions(session: Session, version_ids: list[int]) -> bool:
    """True when a pending post still needs one of these files."""
    pending = workflow.OCCUPYING - {workflow.PUBLISHED, workflow.UPLOADED_PRIVATE}
    query = (
        select(PublishingJob.id)
        .join(ApprovalSnapshot, ApprovalSnapshot.id == PublishingJob.snapshot_id)
        .where(ApprovalSnapshot.version_id.in_(version_ids), PublishingJob.status.in_(pending))
    )
    return session.scalar(query.limit(1)) is not None


def delete_video(session: Session, video_id: int) -> None:
    """Deletes the library copies. The file the user imported from is never touched."""
    video = get_video(session, video_id)
    if _busy_versions(session, [v.id for v in video.versions]):
        raise Conflict("Video đang có bài chờ đăng. Hãy hủy các bài đó trước khi xóa.", code="video_in_use")
    running = select(ProcessingTask.id).where(
        ProcessingTask.video_id == video_id, ProcessingTask.status.in_(["queued", "running"])
    )
    if session.scalar(running.limit(1)):
        raise Conflict("Video đang được xử lý. Hãy hủy tác vụ trước khi xóa.", code="video_in_use")
    files = [video.path, video.thumbnail_path, *(v.path for v in video.versions)]
    jobs = select(PublishingJob).join(ContentProject, ContentProject.id == PublishingJob.content_id)
    forget_sessions(session, jobs.where(ContentProject.video_id == video_id))
    session.flush()
    session.expunge_all()
    session.execute(delete(Video).where(Video.id == video_id))
    session.commit()
    remove_files(*files)


def delete_version(session: Session, video_id: int, version_id: int) -> None:
    version = get_version(session, video_id, version_id)
    if version.kind == "original":
        raise Conflict("Không thể xóa bản gốc. Hãy xóa cả video nếu không cần nữa.")
    if session.scalar(select(ContentProject.id).where(ContentProject.version_id == version_id)):
        raise Conflict("Phiên bản này đang được chọn để đăng. Hãy chọn phiên bản khác trước.", code="version_in_use")
    content = session.scalar(select(ContentProject).where(ContentProject.video_id == video_id))
    if content and any(o.get("version_id") == version_id for o in content.page_overrides.values()):
        raise Conflict("Phiên bản này đang được chọn riêng cho một tài khoản.", code="version_in_use")
    snapshots = session.scalars(
        select(ApprovalSnapshot).where(ApprovalSnapshot.content_id == (content.id if content else 0))
    )
    used = {f["version_id"] for s in snapshots for f in s.payload.get("target_files", {}).values()}
    if version_id in used or session.scalar(
        select(ApprovalSnapshot.id).where(ApprovalSnapshot.version_id == version_id).limit(1)
    ):
        raise Conflict("Phiên bản này đã từng được duyệt nên cần giữ lại để đối chiếu.", code="version_in_use")
    path = version.path
    session.execute(delete(VideoVersion).where(VideoVersion.id == version_id))
    session.commit()
    remove_files(path)


# Background tasks


def enqueue(session: Session, kind: str, video_id: int | None, params: dict[str, Any]) -> ProcessingTask:
    task = ProcessingTask(kind=kind, video_id=video_id, params=params, result={})
    session.add(task)
    if video_id is not None:
        workflow.refresh_video_status(session, video_id)
    session.commit()
    return task


def all_presets(session: Session) -> list[dict[str, Any]]:
    """Built-in sizes, then the user's own, then "custom"."""
    return [*PRESETS[:-1], *(p.model_dump() for p in load_settings(session).video_presets), PRESETS[-1]]


def output_size(version: VideoVersion, spec: ProcessSpec) -> int:
    """Rough number of bytes one render needs."""
    length = sum(s.end - s.start for s in spec.segments) or version.duration
    return estimate_size(version.size, version.duration, length / spec.speed, spec.video_bitrate_kbps)


def check_space(session: Session, needed: int) -> None:
    ensure_disk_space(get_settings().storage_dir, needed, load_settings(session).min_free_disk_mb)


def enqueue_processing(session: Session, video_id: int, version_id: int | None, spec: ProcessSpec) -> ProcessingTask:
    require_tool("ffmpeg")
    version = get_version(session, video_id, version_id)
    check_spec(session, version, spec)
    check_space(session, output_size(version, spec))
    spec.label = spec.label or next((p["name"] for p in all_presets(session) if p["id"] == spec.preset), "")
    return enqueue(session, "process", video_id, {"version_id": version.id, "spec": spec.model_dump()})


def check_spec(session: Session, version: VideoVersion, spec: ProcessSpec) -> None:
    """Reject what FFmpeg could not do with this file, before anything is queued."""
    video = version.video
    for segment in spec.segments:
        if segment.start >= version.duration or segment.end > version.duration + 0.5:
            raise Invalid(f"Đoạn {segment.start:g}–{segment.end:g} giây vượt quá thời lượng video.")
    if spec.crop and (spec.crop.x + spec.crop.width > version.width or spec.crop.y + spec.crop.height > version.height):
        raise Invalid(f"Vùng cắt vượt ra ngoài khung hình {version.width}×{version.height}.")
    if spec.burn_subtitles and not video.details.segments:
        raise Invalid("Video chưa có phụ đề để ghi vào hình.", hint="Tạo hoặc nhập phụ đề trước.")
    if spec.burn_subtitles and version.kind != "original":
        raise Invalid(
            "Chỉ ghi phụ đề từ bản gốc để thời gian luôn khớp.", hint="Chọn “Bản gốc” làm nguồn rồi xử lý một lần."
        )
    wanted = (spec.background_asset_id, spec.logo.asset_id if spec.logo else None, spec.intro_asset_id)
    for asset_id in (*wanted, spec.outro_asset_id):
        if asset_id is not None and session.get(MediaAsset, asset_id) is None:
            raise NotFound("Không tìm thấy tệp nền, logo, mở đầu hoặc kết thúc.")


def enqueue_transcription(session: Session, video_id: int, language: str) -> ProcessingTask:
    from app.video_engine import whisper

    video = get_video(session, video_id)
    if not video.audio_codec:
        raise Invalid("Video không có âm thanh để nhận dạng.")
    model = load_settings(session).whisper_model
    whisper.require_ready(model)
    return enqueue(session, "transcribe", video_id, {"model": model, "language": language})


def enqueue_analysis(session: Session, video_id: int) -> ProcessingTask:
    require_tool("ffmpeg")
    get_video(session, video_id)
    pending = select(ProcessingTask.id).where(
        ProcessingTask.kind == "analyse",
        ProcessingTask.video_id == video_id,
        ProcessingTask.status.in_(["queued", "running"]),
    )
    if session.scalar(pending.limit(1)):
        raise Conflict("Video này đang được phân tích.")
    return enqueue(session, "analyse", video_id, {})


def save_frame(session: Session, video_id: int, version_id: int | None, at: float) -> Path:
    """One full-size frame as JPEG. Kept with the exports, so it is cleaned up later."""
    version = get_version(session, video_id, version_id)
    if at >= version.duration:
        raise Invalid("Thời điểm nằm ngoài thời lượng video.")
    target, _ = new_file("exports", ".jpg")
    try:
        make_thumbnail(storage_path(version.path), target, at, width=None)
    except FFmpegError as exc:
        raise Invalid("Không lấy được khung hình ở thời điểm này.", details=str(exc)) from exc
    return target


def enqueue_single(session: Session, kind: str, params: dict[str, Any]) -> ProcessingTask:
    """Queue a task of which only one may run at a time."""
    pending = select(ProcessingTask.id).where(
        ProcessingTask.kind == kind, ProcessingTask.status.in_(["queued", "running"])
    )
    if session.scalar(pending.limit(1)):
        raise Conflict("Tác vụ này đang chạy.")
    return enqueue(session, kind, None, params)


def enqueue_whisper_download(session: Session, model: str) -> ProcessingTask:
    from app.video_engine import whisper

    if not whisper.is_installed():
        whisper.require_ready(model)
    if whisper.is_downloaded(model):
        raise Conflict("Mô hình này đã được tải.")
    pending = select(ProcessingTask.id).where(
        ProcessingTask.kind == "whisper_download", ProcessingTask.status.in_(["queued", "running"])
    )
    if session.scalar(pending.limit(1)):
        raise Conflict("Đang có một lượt tải mô hình.")
    settings = load_settings(session)
    size = whisper.MODEL_SIZES[model] * 1024 * 1024
    ensure_disk_space(get_settings().storage_dir, size, settings.min_free_disk_mb)
    return enqueue(session, "whisper_download", None, {"model": model})


def get_task(session: Session, task_id: int) -> ProcessingTask:
    task = session.get(ProcessingTask, task_id)
    if task is None:
        raise NotFound("Không tìm thấy tác vụ.")
    return task


def cancel_task(session: Session, task_id: int) -> ProcessingTask:
    task = get_task(session, task_id)
    if task.status == "queued":
        task.status = "cancelled"
        if task.video_id:
            workflow.refresh_video_status(session, task.video_id)
    elif task.status == "running":
        if task.kind == "whisper_download":
            raise Conflict("Không thể dừng giữa chừng khi đang tải mô hình.")
        task.cancel_requested = True
    else:
        raise Conflict("Tác vụ đã kết thúc.")
    session.commit()
    return task


def retry_task(session: Session, task_id: int) -> ProcessingTask:
    task = get_task(session, task_id)
    if task.status not in {"failed", "cancelled"}:
        raise Conflict("Chỉ chạy lại được tác vụ đã lỗi hoặc đã hủy.")
    task.status, task.progress, task.error, task.message = "queued", 0, "", ""
    task.cancel_requested, task.started_at, task.finished_at = False, None, None
    if task.video_id:
        workflow.refresh_video_status(session, task.video_id)
    session.commit()
    return task


# Assets


def register_asset(session: Session, temp: Path, filename: str) -> MediaAsset:
    suffix = safe_suffix(filename)
    try:
        info, _ = probe_asset(temp, suffix)
        target, relative = new_file("assets", suffix or ".bin")
        os.replace(temp, target)
    except BaseException:
        temp.unlink(missing_ok=True)
        raise
    asset = MediaAsset(name=display_name(filename), kind=info, path=relative, size=target.stat().st_size)
    session.add(asset)
    session.commit()
    return asset


def probe_asset(path: Path, suffix: str) -> tuple[str, MediaInfo | None]:
    if suffix in IMAGE_SUFFIXES:
        head = path.read_bytes()[:16] if path.stat().st_size < 50_000_000 else b""
        known = (b"\x89PNG", b"\xff\xd8\xff", b"BM")
        if head.startswith(known) or (head[:4] == b"RIFF" and head[8:12] == b"WEBP"):
            return "image", None
        raise Invalid("Tệp ảnh không hợp lệ. Hỗ trợ PNG, JPG, WEBP, BMP dưới 50 MB.")
    return "video", probe(path)[0]


def file_unchanged(version: VideoVersion) -> bool:
    path = storage_path(version.path)
    return path.is_file() and sha256_file(path) == version.sha256
