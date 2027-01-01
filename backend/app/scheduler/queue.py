"""Atomic claiming, crash recovery and missed-job detection on SQLite.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import timedelta

from sqlalchemy import and_, or_, select, update
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models import ContentProject, ProcessingTask, PublishingJob
from app.services import workflow
from app.services.settings import load_settings

STALE_AFTER = timedelta(seconds=60)
COMMENT_STALE_AFTER = timedelta(minutes=5)
POLL_LEASE = timedelta(minutes=3)


def _refresh(session: Session, job: PublishingJob) -> None:
    content = session.get(ContentProject, job.content_id)
    if content:
        workflow.refresh_video_status(session, content.video_id)


def claim_publishing_job(session: Session, worker_id: str) -> int | None:
    """Take the oldest due job. One UPDATE statement, so two workers can never take the same row."""
    settings = load_settings(session)
    if settings.publishing_paused:
        return None
    now = utcnow()
    # The lower bound matters right after the computer wakes up: overdue jobs must become "missed".
    oldest = now - timedelta(minutes=settings.missed_grace_minutes)
    due = (
        select(PublishingJob.id)
        .where(
            PublishingJob.status == workflow.SCHEDULED,
            PublishingJob.paused.is_(False),
            # A native post may be uploaded at any moment before it goes public, so a late start is fine.
            or_(
                PublishingJob.next_attempt_at.between(oldest, now),
                and_(
                    PublishingJob.mode == "native",
                    PublishingJob.next_attempt_at <= now,
                    PublishingJob.scheduled_at > now,
                ),
            ),
        )
        .order_by(PublishingJob.next_attempt_at, PublishingJob.id)
        .limit(1)
        .scalar_subquery()
    )
    claimed = session.scalar(
        update(PublishingJob)
        .where(PublishingJob.id == due, PublishingJob.status == workflow.SCHEDULED, PublishingJob.paused.is_(False))
        .values(
            status=workflow.UPLOADING,
            locked_by=worker_id,
            heartbeat_at=now,
            attempts=PublishingJob.attempts + 1,
            updated_at=now,
        )
        .returning(PublishingJob.id)
        .execution_options(synchronize_session=False)
    )
    session.commit()
    return claimed


def claim_poll(session: Session) -> int | None:
    """Lease one job that waits for the platform. The lease expires if the worker dies."""
    now = utcnow()
    due = (
        select(PublishingJob.id)
        .where(
            PublishingJob.status.in_([workflow.PLATFORM_PROCESSING, workflow.REMOTE_SCHEDULED]),
            PublishingJob.next_attempt_at <= now,
        )
        .order_by(PublishingJob.next_attempt_at)
        .limit(1)
        .scalar_subquery()
    )
    claimed = session.scalar(
        update(PublishingJob)
        .where(PublishingJob.id == due, PublishingJob.next_attempt_at <= now)
        .values(next_attempt_at=now + POLL_LEASE)
        .returning(PublishingJob.id)
        .execution_options(synchronize_session=False)
    )
    session.commit()
    return claimed


def claim_comment(session: Session) -> int | None:
    """Take one approved affiliate comment that is due."""
    if load_settings(session).publishing_paused:
        return None
    now = utcnow()
    due = (
        select(PublishingJob.id)
        .where(PublishingJob.comment_status == "pending", PublishingJob.comment_next_at <= now)
        .order_by(PublishingJob.comment_next_at)
        .limit(1)
        .scalar_subquery()
    )
    claimed = session.scalar(
        update(PublishingJob)
        .where(PublishingJob.id == due, PublishingJob.comment_status == "pending")
        .values(comment_status="posting", comment_attempts=PublishingJob.comment_attempts + 1, updated_at=now)
        .returning(PublishingJob.id)
        .execution_options(synchronize_session=False)
    )
    session.commit()
    return claimed


def claim_task(session: Session, worker_id: str) -> int | None:
    now = utcnow()
    due = (
        select(ProcessingTask.id)
        .where(ProcessingTask.status == "queued")
        .order_by(ProcessingTask.id)
        .limit(1)
        .scalar_subquery()
    )
    claimed = session.scalar(
        update(ProcessingTask)
        .where(ProcessingTask.id == due, ProcessingTask.status == "queued")
        .values(
            status="running",
            locked_by=worker_id,
            heartbeat_at=now,
            started_at=now,
            attempts=ProcessingTask.attempts + 1,
        )
        .returning(ProcessingTask.id)
        .execution_options(synchronize_session=False)
    )
    session.commit()
    return claimed


def mark_missed(session: Session) -> int:
    """Overdue jobs are never published in a burst; the user decides what to do with each one."""
    grace = timedelta(minutes=load_settings(session).missed_grace_minutes)
    overdue = session.scalars(
        select(PublishingJob).where(
            PublishingJob.status == workflow.SCHEDULED,
            PublishingJob.next_attempt_at < utcnow() - grace,
            or_(PublishingJob.mode != "native", PublishingJob.scheduled_at <= utcnow()),
        )
    ).all()
    for job in overdue:
        held = job.paused
        workflow.transition(job, workflow.MISSED)
        job.error_code = "missed"
        if held:
            job.error = "Bài đang được tạm dừng khi đến giờ đăng."
        elif not job.error:
            job.error = "Ứng dụng không chạy, đang tạm dừng hoặc mất mạng vào giờ đăng."
        _refresh(session, job)
    session.commit()
    return len(overdue)


def recover_interrupted(session: Session, own_id: str = "") -> int:
    """Return work whose worker died to a safe state. Nothing is re-sent without checking first.

    `own_id` is skipped: after sleep the caller's own heartbeats look old although its threads live.
    """
    stale = utcnow() - STALE_AFTER
    jobs = session.scalars(
        select(PublishingJob).where(
            PublishingJob.status == workflow.UPLOADING,
            PublishingJob.heartbeat_at < stale,
            PublishingJob.locked_by != own_id,
        )
    ).all()
    for job in jobs:
        stopped_at = job.heartbeat_at
        if job.stage in {"finishing", "finished"}:
            workflow.transition(job, workflow.PLATFORM_PROCESSING)
            job.next_attempt_at = utcnow()
        else:
            workflow.transition(job, workflow.SCHEDULED)
            # Judged by when it stopped: a long outage turns into "missed" on the next sweep.
            job.next_attempt_at = stopped_at
        job.error_code, job.error = "interrupted", "Tiến trình bị gián đoạn khi đang gửi."
        _refresh(session, job)
    for job in session.scalars(
        select(PublishingJob).where(
            PublishingJob.comment_status == "posting", PublishingJob.updated_at < utcnow() - COMMENT_STALE_AFTER
        )
    ):
        job.comment_status = "unknown"
        job.comment_error = "Bị gián đoạn khi đang gửi bình luận. Hãy kiểm tra trên bài viết."
    tasks = session.scalars(
        select(ProcessingTask).where(
            ProcessingTask.status == "running", ProcessingTask.heartbeat_at < stale, ProcessingTask.locked_by != own_id
        )
    ).all()
    for task in tasks:
        task.status, task.finished_at = "failed", utcnow()
        task.error = "Tiến trình nền dừng đột ngột khi đang xử lý. Bấm Chạy lại để thử lại."
        if task.video_id:
            workflow.refresh_video_status(session, task.video_id)
    session.commit()
    return len(jobs) + len(tasks)
