"""Health, dashboard, settings, logs, backup and cleanup.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import schemas as s
from app.api.publishing import jobs_out
from app.core.config import get_settings
from app.core.db import get_session, matches
from app.core.logging import log_event
from app.core.secrets import get_secret_store
from app.core.time import utcnow
from app.models import SystemLog
from app.services import backup, maintenance, system
from app.services.settings import UserSettings, load_settings, save_settings
from app.services.videos import enqueue_single, enqueue_whisper_download

router = APIRouter(prefix="/api", tags=["system"])
Db = Annotated[Session, Depends(get_session)]


@router.get("/health")
def health(db: Db) -> dict[str, Any]:
    """`status` covers what the app itself needs; optional components are listed separately."""
    ffmpeg, worker = system.ffmpeg_status(), system.worker_status(db)
    return {
        "status": "ok" if ffmpeg["ok"] and worker["ok"] else "degraded",
        "time": utcnow(),
        "database": {"ok": True},
        "ffmpeg": ffmpeg,
        "worker": worker,
        "facebook": system.facebook_status(db),
        "youtube": system.youtube_status(db),
        "whisper": system.whisper_status(db),
        "disk": system.disk_status(),
        "publishing_paused": load_settings(db).publishing_paused,
    }


@router.get("/dashboard")
def dashboard(db: Db) -> dict[str, Any]:
    data = system.dashboard(db)
    recent = db.scalars(select(SystemLog).order_by(SystemLog.id.desc()).limit(8))
    return {
        **data,
        "upcoming": jobs_out(db, data["upcoming"]),
        "activity": [s.LogOut.model_validate(log) for log in recent],
    }


@router.get("/settings")
def get_user_settings(db: Db) -> dict[str, Any]:
    settings = get_settings()
    return {
        "values": load_settings(db),
        "environment": {
            "storage_dir": str(settings.storage_dir),
            "database": str(settings.database_path),
            "backup_dir": str(settings.backup_dir),
            "secret_store": get_secret_store().name,
            "facebook_app_configured": bool(
                settings.facebook_app_id and settings.facebook_app_secret.get_secret_value()
            ),
        },
    }


@router.patch("/settings")
def update_settings(changes: dict[str, Any], db: Db) -> UserSettings:
    from fastapi.exceptions import RequestValidationError
    from pydantic import ValidationError

    try:
        saved = save_settings(db, changes)
    except ValidationError as exc:
        raise RequestValidationError([{**e, "loc": ("body", *e["loc"])} for e in exc.errors()]) from exc
    if "publishing_paused" in changes:
        state = "Tạm dừng" if saved.publishing_paused else "Tiếp tục"
        log_event("info", "publishing", f"{state} toàn bộ hoạt động đăng bài")
    return saved


@router.get("/logs")
def list_logs(
    db: Db,
    level: str = "",
    source: str = "",
    search: str = "",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
) -> s.Page[s.LogOut]:
    query = select(SystemLog)
    if level:
        query = query.where(SystemLog.level.in_(level.split(",")))
    if source:
        query = query.where(SystemLog.source == source)
    if search:
        query = query.where(matches(search, SystemLog.message))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    items = db.scalars(query.order_by(SystemLog.id.desc()).offset((page - 1) * page_size).limit(page_size))
    return s.Page(items=[s.LogOut.model_validate(x) for x in items], total=total, page=page, page_size=page_size)


@router.get("/backups")
def list_backups() -> list[dict[str, Any]]:
    """Newest first. `database` copies hold no media; `full` archives can be restored on another machine."""
    return [
        {"name": p.name, "size": p.stat().st_size, "kind": kind}
        for kind, files in (("full", backup.list_full()), ("database", maintenance.list_backup_files()))
        for p in files
    ]


@router.post("/backups/full", status_code=202)
def create_full_backup(db: Db) -> s.TaskOut:
    """Database and media in one archive. Runs in the worker."""
    return s.TaskOut.model_validate(enqueue_single(db, "backup_full", {}))


@router.post("/backups/{name}/verify", status_code=202)
def verify_backup(name: str, db: Db) -> s.TaskOut:
    """Restore rehearsal: reads the whole archive and checks every file, without writing anything."""
    backup.full_path(name)
    return s.TaskOut.model_validate(enqueue_single(db, "backup_verify", {"name": name}))


@router.post("/backups", status_code=201)
def create_backup(db: Db) -> dict[str, Any]:
    path = maintenance.backup_database(load_settings(db).backup_keep)
    log_event("info", "maintenance", f"Đã sao lưu cơ sở dữ liệu: {path.name}")
    return {"name": path.name, "size": path.stat().st_size}


@router.post("/cleanup")
def cleanup() -> dict[str, Any]:
    result = maintenance.cleanup()
    log_event("info", "maintenance", f"Đã dọn {result['files_removed']} tệp tạm", **result)
    return result


@router.post("/whisper/download", status_code=202)
def download_whisper(body: s.WhisperDownloadIn, db: Db) -> s.TaskOut:
    """Downloads a model only after the user confirmed its size in the UI."""
    return s.TaskOut.model_validate(enqueue_whisper_download(db, body.model))
