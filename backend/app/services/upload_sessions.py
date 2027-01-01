"""Addresses of unfinished resumable uploads. The database holds only a reference to the secret store.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.sql import Select

from app.core.secrets import get_secret_store
from app.core.time import utcnow
from app.models import PublishingJob
from app.services import workflow

# Marks a value of `PublishingJob.upload_url` that names a secret instead of holding an address.
SECRET_PREFIX = "secret:"


def forget_session(job: PublishingJob) -> None:
    """Upload addresses of some platforms work like passwords, so they are removed as soon as possible."""
    if job.upload_url.startswith(SECRET_PREFIX):
        get_secret_store().delete(job.upload_url.removeprefix(SECRET_PREFIX))
    job.upload_url = ""


def forget_sessions(session: Session, jobs: Select[PublishingJob]) -> int:
    """Drop the addresses of the matching jobs. Facebook's are not secret and are needed to resume, so they stay."""
    found = list(session.scalars(jobs.where(PublishingJob.upload_url.startswith(SECRET_PREFIX))))
    for job in found:
        forget_session(job)
    return len(found)


def forget_idle_sessions(session: Session, older_than: timedelta = timedelta(days=7)) -> int:
    """Uploads the user never went back to. A later retry starts again, or asks when the outcome is unknown."""
    idle = select(PublishingJob).where(
        PublishingJob.status.in_([workflow.FAILED, workflow.NEEDS_REVIEW, workflow.MISSED, workflow.CANCELLED]),
        PublishingJob.updated_at < utcnow() - older_than,
    )
    count = forget_sessions(session, idle)
    session.commit()
    return count
