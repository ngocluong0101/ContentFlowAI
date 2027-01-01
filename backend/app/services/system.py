"""Component health and dashboard numbers.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import shutil
from datetime import timedelta
from functools import lru_cache
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.time import utcnow
from app.models import PublishingJob, SocialAccount, Video, WorkerHeartbeat
from app.services import quota, workflow
from app.services.settings import load_settings
from app.video_engine import whisper
from app.video_engine.tools import find_tool, tool_version

WORKER_TIMEOUT = timedelta(seconds=20)


@lru_cache(maxsize=8)
def _version(name: str, _path: str) -> str | None:
    return tool_version(name)


def ffmpeg_status() -> dict[str, Any]:
    paths = {n: find_tool(n) for n in ("ffmpeg", "ffprobe")}
    versions = {n: _version(n, p) if p else None for n, p in paths.items()}
    return {
        "ok": all(versions.values()),
        "version": versions["ffmpeg"],
        "missing": [n for n in paths if not versions[n]],
    }


def worker_status(session: Session) -> dict[str, Any]:
    newest = session.scalar(select(WorkerHeartbeat).order_by(WorkerHeartbeat.beat_at.desc()).limit(1))
    alive = newest is not None and utcnow() - newest.beat_at < WORKER_TIMEOUT
    return {"ok": alive, "last_seen": newest.beat_at if newest else None}


def facebook_status(session: Session) -> dict[str, Any]:
    return {**_accounts_status(session, "facebook"), "graph_api_version": load_settings(session).graph_api_version}


def youtube_status(session: Session) -> dict[str, Any]:
    return {**_accounts_status(session, "youtube"), "quota": quota.overview(session)}


def _accounts_status(session: Session, platform: str) -> dict[str, Any]:
    accounts = list(
        session.scalars(
            select(SocialAccount).where(SocialAccount.status != "disconnected", SocialAccount.platform == platform)
        )
    )
    problems = [a.name for a in accounts if a.status == "error"]
    checked = [a.token_checked_at for a in accounts if a.token_checked_at]
    return {
        "connected": len(accounts),
        "ok": bool(accounts) and not problems,
        "problems": problems,
        "last_checked": max(checked) if checked else None,
    }


def whisper_status(session: Session) -> dict[str, Any]:
    model = load_settings(session).whisper_model
    return {
        "installed": whisper.is_installed(),
        "model": model,
        "ready": whisper.is_installed() and whisper.is_downloaded(model),
        "models": [
            {"name": n, "size_mb": s, "downloaded": whisper.is_downloaded(n)} for n, s in whisper.MODEL_SIZES.items()
        ],
    }


def disk_status() -> dict[str, int]:
    usage = shutil.disk_usage(get_settings().storage_dir)
    return {"free": usage.free, "total": usage.total}


def dashboard(session: Session) -> dict[str, Any]:
    by_video: dict[str, int] = {
        s: n for s, n in session.execute(select(Video.status, func.count()).group_by(Video.status))
    }
    by_job: dict[str, int] = {
        s: n for s, n in session.execute(select(PublishingJob.status, func.count()).group_by(PublishingJob.status))
    }
    upcoming = session.scalars(
        select(PublishingJob)
        .where(PublishingJob.status.in_([workflow.SCHEDULED, workflow.REMOTE_SCHEDULED]))
        .order_by(PublishingJob.scheduled_at)
        .limit(6)
    )
    return {
        "videos": sum(by_video.values()),
        "processing": by_video.get("processing", 0),
        "awaiting_approval": by_video.get("awaiting_approval", 0),
        "scheduled": by_job.get(workflow.SCHEDULED, 0) + by_job.get(workflow.REMOTE_SCHEDULED, 0),
        "published": by_job.get(workflow.PUBLISHED, 0),
        "failed": by_job.get(workflow.FAILED, 0),
        "attention": by_job.get(workflow.NEEDS_REVIEW, 0) + by_job.get(workflow.MISSED, 0),
        "jobs": by_job,
        "upcoming": list(upcoming),
    }
