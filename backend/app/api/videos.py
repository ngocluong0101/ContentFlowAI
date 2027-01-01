"""Video library, media tasks and assets.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from collections.abc import Callable
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app import schemas as s
from app.core.db import get_session, session_scope
from app.core.errors import AppError, Conflict, NotFound
from app.models import MediaAsset, ProcessingTask, Video
from app.services import videos as service
from app.services.settings import load_settings
from app.services.storage import download_name, existing_file, remove_files
from app.video_engine.spec import ProcessSpec
from app.video_engine.subtitles import SubtitleSegment, SubtitleStyle, parse_srt, to_srt, to_vtt

router = APIRouter(prefix="/api", tags=["videos"])
Db = Annotated[Session, Depends(get_session)]


def video_out(video: Video) -> s.VideoOut:
    data = {c.name: getattr(video, c.name) for c in Video.__table__.columns}
    return s.VideoOut(**data, has_thumbnail=video.thumbnail_path is not None, version_count=len(video.versions))


def video_detail(video: Video) -> s.VideoDetail:
    return s.VideoDetail(
        **video_out(video).model_dump(),
        versions=[s.VersionOut.model_validate(v) for v in video.versions],
        segments=video.details.segments,
        subtitle_style=SubtitleStyle.model_validate(video.details.subtitle_style or {}),
        transcript_language=video.details.transcript_language,
    )


@router.get("/videos")
def list_videos(
    db: Db,
    search: str = "",
    status: str = "",
    folder: str | None = None,
    tag: str = "",
    orientation: Literal["", "vertical", "horizontal", "square"] = "",
    sort: Literal["created_at", "updated_at", "name", "duration", "size"] = "created_at",
    order: Literal["asc", "desc"] = "desc",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 24,
) -> s.Page[s.VideoOut]:
    items, total = service.list_videos(
        db,
        search=search,
        status=status,
        folder=folder,
        tag=tag,
        orientation=orientation,
        sort=sort,
        descending=order == "desc",
        page=page,
        page_size=page_size,
    )
    return s.Page(items=[video_out(v) for v in items], total=total, page=page, page_size=page_size)


@router.get("/videos/facets")
def facets(db: Db) -> dict[str, Any]:
    """Folders, tags and status counts for the library filters."""
    folders = db.execute(select(Video.folder, func.count()).where(Video.folder != "").group_by(Video.folder)).all()
    statuses = db.execute(select(Video.status, func.count()).group_by(Video.status)).all()
    tags = sorted({t for row in db.scalars(select(Video.tags)) for t in row}, key=str.casefold)
    return {
        "folders": [{"name": n, "count": c} for n, c in folders],
        "statuses": {n: c for n, c in statuses},
        "tags": tags,
    }


async def _receive(request: Request, filename: str) -> tuple[Any, str]:
    def limits() -> tuple[int, int]:
        with session_scope() as session:
            settings = load_settings(session)
            return settings.max_upload_mb, settings.min_free_disk_mb

    limit, reserve = await run_in_threadpool(limits)
    declared = request.headers.get("content-length", "0")
    length = int(declared) if declared.isdigit() else 0
    return await service.receive_file(request.stream(), filename, length, limit, reserve)


@router.post("/videos/import", status_code=201)
async def import_video(
    request: Request, filename: Annotated[str, Query(min_length=1, max_length=300)], folder: str = ""
) -> s.VideoOut:
    """The request body is the raw file, streamed to disk. Use `application/octet-stream`."""
    temp, digest = await _receive(request, filename)

    def register() -> s.VideoOut:
        with session_scope() as session:
            return video_out(service.register_video(session, temp, digest, filename, folder=folder[:200]))

    return await run_in_threadpool(register)


@router.post("/videos/bulk-update")
def bulk_update(body: s.BulkVideoUpdate, db: Db) -> dict[str, int]:
    videos = list(db.scalars(select(Video).where(Video.id.in_(body.ids))))
    for video in videos:
        if body.folder is not None:
            video.folder = body.folder
        if body.add_tags:
            video.tags = list(dict.fromkeys([*video.tags, *body.add_tags]))
    db.commit()
    return {"updated": len(videos)}


@router.post("/videos/bulk-delete")
def bulk_delete(body: s.Ids, db: Db) -> dict[str, Any]:
    """Deletes what can be deleted and reports the rest with reasons."""
    deleted, failed = [], []
    for video_id in body.ids:
        try:
            service.delete_video(db, video_id)
            deleted.append(video_id)
        except AppError as exc:
            failed.append({"id": video_id, "message": exc.message})
    return {"deleted": deleted, "failed": failed}


@router.get("/videos/{video_id}")
def get_video(video_id: int, db: Db) -> s.VideoDetail:
    return video_detail(service.get_video(db, video_id))


@router.patch("/videos/{video_id}")
def update_video(video_id: int, body: s.VideoUpdate, db: Db) -> s.VideoDetail:
    video = service.get_video(db, video_id)
    changes = body.model_dump(exclude_none=True)
    if "tags" in changes:
        changes["tags"] = list(dict.fromkeys(changes["tags"]))
    for key, value in changes.items():
        setattr(video, key, value)
    db.commit()
    return video_detail(video)


@router.delete("/videos/{video_id}", status_code=204)
def delete_video(video_id: int, db: Db) -> None:
    service.delete_video(db, video_id)


@router.get("/videos/{video_id}/file")
def video_file(video_id: int, db: Db, version_id: int | None = None, download: bool = False) -> FileResponse:
    """Supports HTTP Range, so the browser can seek."""
    version = service.get_version(db, video_id, version_id)
    path = existing_file(version.path)
    media = {".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/mp4", ".webm": "video/webm"}
    suffix = path.suffix.lower()
    name = download_name(service.get_video(db, video_id).name, path.suffix) if download else None
    return FileResponse(path, media_type=media.get(suffix, "application/octet-stream"), filename=name)


@router.delete("/videos/{video_id}/versions/{version_id}", status_code=204)
def delete_version(video_id: int, version_id: int, db: Db) -> None:
    service.delete_version(db, video_id, version_id)


@router.get("/videos/{video_id}/thumbnail")
def thumbnail(video_id: int, db: Db) -> FileResponse:
    path = existing_file(service.get_video(db, video_id).thumbnail_path)
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "no-cache"})


@router.post("/videos/{video_id}/thumbnail")
def set_thumbnail(video_id: int, body: s.ThumbnailIn, db: Db) -> s.VideoDetail:
    video = service.get_video(db, video_id)
    service.set_thumbnail(db, video, body.at)
    return video_detail(video)


@router.get("/videos/{video_id}/frame")
def frame(video_id: int, db: Db, at: Annotated[float, Query(ge=0)], version_id: int | None = None) -> FileResponse:
    """A full-size frame to use as a cover candidate."""
    path = service.save_frame(db, video_id, version_id, at)
    name = download_name(f"{service.get_video(db, video_id).name} {at:.2f}s", ".jpg")
    return FileResponse(path, media_type="image/jpeg", filename=name)


@router.get("/presets")
def presets(db: Db) -> list[dict[str, Any]]:
    return service.all_presets(db)


@router.post("/videos/{video_id}/process", status_code=202)
def process(video_id: int, body: ProcessSpec, db: Db, version_id: int | None = None) -> s.TaskOut:
    return s.TaskOut.model_validate(service.enqueue_processing(db, video_id, version_id, body))


@router.post("/videos/{video_id}/transcribe", status_code=202)
def transcribe(video_id: int, body: s.TranscribeIn, db: Db) -> s.TaskOut:
    return s.TaskOut.model_validate(service.enqueue_transcription(db, video_id, body.language))


@router.put("/videos/{video_id}/subtitles")
def save_subtitles(video_id: int, body: s.SubtitlesIn, db: Db) -> s.VideoDetail:
    video = service.get_video(db, video_id)
    video.details.segments = [x.model_dump() for x in sorted(body.segments, key=lambda x: x.start)]
    if body.style:
        video.details.subtitle_style = body.style.model_dump()
    db.commit()
    return video_detail(video)


@router.post("/videos/{video_id}/subtitles/import")
def import_subtitles(video_id: int, body: s.SrtIn, db: Db) -> s.VideoDetail:
    video = service.get_video(db, video_id)
    video.details.segments = [x.model_dump() for x in parse_srt(body.text)]
    db.commit()
    return video_detail(video)


@router.get("/videos/{video_id}/subtitles.srt")
def export_srt(video_id: int, db: Db) -> Response:
    return _subtitle_file(db, video_id, ".srt", "application/x-subrip", to_srt)


@router.get("/videos/{video_id}/subtitles.vtt")
def export_vtt(video_id: int, db: Db) -> Response:
    return _subtitle_file(db, video_id, ".vtt", "text/vtt", to_vtt)


def _subtitle_file(
    db: Session, video_id: int, suffix: str, media: str, write: Callable[[list[SubtitleSegment]], str]
) -> Response:
    video = service.get_video(db, video_id)
    if not video.details.segments:
        raise NotFound("Video chưa có phụ đề.")
    text = write([SubtitleSegment.model_validate(x) for x in video.details.segments])
    from urllib.parse import quote

    name = quote(download_name(video.name, suffix))
    headers = {"Content-Disposition": f"attachment; filename*=utf-8''{name}"}
    return Response(text, media_type=f"{media}; charset=utf-8", headers=headers)


@router.get("/tasks")
def list_tasks(
    db: Db, video_id: int | None = None, active: bool = False, limit: Annotated[int, Query(ge=1, le=100)] = 30
) -> list[s.TaskOut]:
    query = select(ProcessingTask).order_by(ProcessingTask.id.desc()).limit(limit)
    if video_id is not None:
        query = query.where(ProcessingTask.video_id == video_id)
    if active:
        query = query.where(ProcessingTask.status.in_(["queued", "running"]))
    return [s.TaskOut.model_validate(t) for t in db.scalars(query)]


@router.post("/tasks/{task_id}/cancel")
def cancel_task(task_id: int, db: Db) -> s.TaskOut:
    return s.TaskOut.model_validate(service.cancel_task(db, task_id))


@router.post("/tasks/{task_id}/retry")
def retry_task(task_id: int, db: Db) -> s.TaskOut:
    return s.TaskOut.model_validate(service.retry_task(db, task_id))


@router.get("/assets")
def list_assets(db: Db) -> list[s.AssetOut]:
    return [s.AssetOut.model_validate(a) for a in db.scalars(select(MediaAsset).order_by(MediaAsset.id.desc()))]


@router.post("/assets", status_code=201)
async def upload_asset(request: Request, filename: Annotated[str, Query(min_length=1, max_length=300)]) -> s.AssetOut:
    temp, _ = await _receive(request, filename)

    def register() -> s.AssetOut:
        with session_scope() as session:
            return s.AssetOut.model_validate(service.register_asset(session, temp, filename))

    return await run_in_threadpool(register)


@router.get("/assets/{asset_id}/file")
def asset_file(asset_id: int, db: Db) -> FileResponse:
    asset = db.get(MediaAsset, asset_id)
    if asset is None:
        raise NotFound("Không tìm thấy tệp.")
    return FileResponse(existing_file(asset.path))


@router.delete("/assets/{asset_id}", status_code=204)
def delete_asset(asset_id: int, db: Db) -> None:
    asset = db.get(MediaAsset, asset_id)
    if asset is None:
        raise NotFound("Không tìm thấy tệp.")
    if db.scalar(select(ProcessingTask.id).where(ProcessingTask.status.in_(["queued", "running"])).limit(1)):
        raise Conflict("Đang có tác vụ xử lý video. Hãy chờ xong rồi xóa.")
    db.delete(asset)
    db.commit()
    remove_files(asset.path)
