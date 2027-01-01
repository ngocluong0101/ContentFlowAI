"""Job state machine and the derived status shown in the video library.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import Conflict
from app.models import ContentProject, ProcessingTask, PublishingJob, Video

DRAFT = "draft"
SCHEDULED = "scheduled"
UPLOADING = "uploading"
PLATFORM_PROCESSING = "platform_processing"
PUBLISHED = "published"
# The platform holds the video and publishes it at the agreed time, even when this computer is off.
REMOTE_SCHEDULED = "remote_scheduled"
# Uploaded and confirmed, visible only to the channel owner.
UPLOADED_PRIVATE = "uploaded_private"
FAILED = "failed"
NEEDS_REVIEW = "needs_review"
MISSED = "missed"
CANCELLED = "cancelled"

TRANSITIONS: dict[str, set[str]] = {
    DRAFT: {SCHEDULED, CANCELLED},
    SCHEDULED: {UPLOADING, MISSED, NEEDS_REVIEW, FAILED, CANCELLED, SCHEDULED, DRAFT},
    UPLOADING: {PLATFORM_PROCESSING, PUBLISHED, FAILED, NEEDS_REVIEW, SCHEDULED, MISSED, CANCELLED},
    PLATFORM_PROCESSING: {PUBLISHED, REMOTE_SCHEDULED, UPLOADED_PRIVATE, FAILED, NEEDS_REVIEW, SCHEDULED},
    REMOTE_SCHEDULED: {REMOTE_SCHEDULED, PUBLISHED, UPLOADED_PRIVATE, PLATFORM_PROCESSING, FAILED, NEEDS_REVIEW},
    UPLOADED_PRIVATE: {UPLOADED_PRIVATE, REMOTE_SCHEDULED, PUBLISHED, PLATFORM_PROCESSING, FAILED, NEEDS_REVIEW},
    # Retrying always reconciles with the platform before sending anything.
    FAILED: {SCHEDULED, CANCELLED},
    NEEDS_REVIEW: {SCHEDULED, PLATFORM_PROCESSING, PUBLISHED, CANCELLED},
    MISSED: {SCHEDULED, CANCELLED},
    PUBLISHED: set(),
    CANCELLED: {SCHEDULED},
}
IN_FLIGHT = {UPLOADING, PLATFORM_PROCESSING}
# The video exists on the platform but is not public yet.
REMOTE = {REMOTE_SCHEDULED, UPLOADED_PRIVATE}
# States in which another post of the same video to the same Page would be a duplicate.
OCCUPYING = {SCHEDULED, UPLOADING, PLATFORM_PROCESSING, NEEDS_REVIEW, MISSED, PUBLISHED, *REMOTE}


def transition(job: PublishingJob, target: str) -> None:
    if target not in TRANSITIONS[job.status]:
        raise Conflict(f"Không thể chuyển bài từ trạng thái “{job.status}” sang “{target}”.", code="invalid_transition")
    job.status = target
    job.paused = False
    if target not in IN_FLIGHT:
        job.locked_by = None
        job.heartbeat_at = None


# The job state that most needs the user's attention wins.
_JOB_PRIORITY = [
    UPLOADING,
    PLATFORM_PROCESSING,
    NEEDS_REVIEW,
    MISSED,
    FAILED,
    SCHEDULED,
    REMOTE_SCHEDULED,
    PUBLISHED,
    UPLOADED_PRIVATE,
]


def refresh_video_status(session: Session, video_id: int) -> None:
    session.flush()
    video = session.get(Video, video_id)
    if video is None:
        return
    busy = session.scalar(
        select(ProcessingTask.id)
        .where(ProcessingTask.video_id == video_id, ProcessingTask.status.in_(["queued", "running"]))
        .limit(1)
    )
    content = session.scalar(select(ContentProject).where(ContentProject.video_id == video_id))
    jobs: set[str] = set()
    if content:
        jobs = set(session.scalars(select(PublishingJob.status).where(PublishingJob.content_id == content.id)))
    active = next((s for s in _JOB_PRIORITY if s in jobs), None)
    # An edit after publishing reopens the video; the old publication stays in the history.
    if active in {PUBLISHED, UPLOADED_PRIVATE} and content and content.status != "approved":
        active = None
    if busy and active not in IN_FLIGHT:
        video.status = "processing"
    elif active:
        video.status = active
    elif content:
        video.status = content.status
    else:
        video.status = "imported"
