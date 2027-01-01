"""Social accounts, the persistent publishing queue, history and analytics.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, ForeignKey, Index, String, Text, UniqueConstraint, false, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin


class SocialAccount(Base, IdMixin, TimestampMixin):
    """A connected Page. The token itself lives in the secret store under `secret_key`."""

    __tablename__ = "social_accounts"
    __table_args__ = (UniqueConstraint("platform", "external_id"),)

    platform: Mapped[str] = mapped_column(String(20), default="facebook")
    external_id: Mapped[str] = mapped_column(String(100))
    name: Mapped[str] = mapped_column(String(300))
    avatar_url: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="connected")
    secret_key: Mapped[str] = mapped_column(String(200), default="")
    token_hint: Mapped[str] = mapped_column(String(20), default="")
    token_expires_at: Mapped[datetime | None] = mapped_column()
    token_checked_at: Mapped[datetime | None] = mapped_column()
    # None means the platform did not let us read the permission list.
    permissions: Mapped[list[str] | None] = mapped_column(JSON)
    last_error: Mapped[str] = mapped_column(Text, default="")
    page_context: Mapped[str] = mapped_column(Text, default="")
    # Public name such as @channel, on platforms that have one.
    handle: Mapped[str] = mapped_column(String(100), default="", server_default="")
    preferences: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    is_default: Mapped[bool] = mapped_column(default=False)


class PublishingJob(Base, IdMixin, TimestampMixin):
    __tablename__ = "publishing_jobs"
    __table_args__ = (
        Index("ix_publishing_jobs_due", "status", "next_attempt_at"),
        # A failed or cancelled job frees its key; every other state blocks a duplicate.
        Index(
            "uq_publishing_jobs_idempotency",
            "idempotency_key",
            unique=True,
            sqlite_where=text("status NOT IN ('cancelled', 'failed') AND idempotency_key IS NOT NULL"),
        ),
    )

    platform: Mapped[str] = mapped_column(String(20), default="facebook")
    account_id: Mapped[int] = mapped_column(ForeignKey("social_accounts.id", ondelete="CASCADE"), index=True)
    content_id: Mapped[int] = mapped_column(ForeignKey("content_projects.id", ondelete="CASCADE"), index=True)
    snapshot_id: Mapped[int | None] = mapped_column(ForeignKey("approval_snapshots.id"))
    status: Mapped[str] = mapped_column(String(30), default="scheduled", index=True)
    # How far the remote flow got: "", started, uploaded, finishing, finished.
    stage: Mapped[str] = mapped_column(String(20), default="")
    # draft, now, schedule (this computer posts at the time) or native (uploaded now, the platform publishes it).
    mode: Mapped[str] = mapped_column(String(20), default="schedule")
    scheduled_at: Mapped[datetime | None] = mapped_column(index=True)
    next_attempt_at: Mapped[datetime | None] = mapped_column()
    idempotency_key: Mapped[str | None] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(default=0)
    progress: Mapped[float] = mapped_column(default=0)
    cancel_requested: Mapped[bool] = mapped_column(default=False)
    # Held by the user. Only meaningful while the job is `scheduled`.
    paused: Mapped[bool] = mapped_column(default=False, server_default=false())
    locked_by: Mapped[str | None] = mapped_column(String(100))
    heartbeat_at: Mapped[datetime | None] = mapped_column()
    remote_video_id: Mapped[str | None] = mapped_column(String(100))
    # Either an upload address that is useless without the token, or "secret:<key>" into the secret store.
    upload_url: Mapped[str] = mapped_column(Text, default="")
    # Who can see the remote video, as last reported by the platform. Empty when unknown.
    visibility: Mapped[str] = mapped_column(String(20), default="", server_default="")
    finished_upload_at: Mapped[datetime | None] = mapped_column()
    error_code: Mapped[str] = mapped_column(String(60), default="")
    error: Mapped[str] = mapped_column(Text, default="")
    published_at: Mapped[datetime | None] = mapped_column()
    permalink: Mapped[str] = mapped_column(Text, default="")
    # The single approved affiliate comment: "", pending, posting, posted, failed or unknown.
    comment_status: Mapped[str] = mapped_column(String(10), default="", server_default="")
    comment_id: Mapped[str] = mapped_column(String(100), default="", server_default="")
    comment_error: Mapped[str] = mapped_column(Text, default="", server_default="")
    comment_attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    comment_next_at: Mapped[datetime | None] = mapped_column()
    # Manual steps on Facebook: "", todo or done.
    manual_status: Mapped[str] = mapped_column(String(10), default="", server_default="", index=True)
    manual_done_at: Mapped[datetime | None] = mapped_column()


class PublishingAttempt(Base, IdMixin, TimestampMixin):
    __tablename__ = "publishing_attempts"

    job_id: Mapped[int] = mapped_column(ForeignKey("publishing_jobs.id", ondelete="CASCADE"), index=True)
    number: Mapped[int] = mapped_column()
    outcome: Mapped[str] = mapped_column(String(30), default="running")
    stage: Mapped[str] = mapped_column(String(20), default="")
    error_code: Mapped[str] = mapped_column(String(60), default="")
    error: Mapped[str] = mapped_column(Text, default="")
    responses: Mapped[list[Any]] = mapped_column(JSON, default=list)
    finished_at: Mapped[datetime | None] = mapped_column()


class PublishHistory(Base, IdMixin, TimestampMixin):
    """Confirmed uploads and publications. Survives deletion of the video or the account."""

    __tablename__ = "publish_history"

    job_id: Mapped[int | None] = mapped_column(ForeignKey("publishing_jobs.id", ondelete="SET NULL"), unique=True)
    account_id: Mapped[int | None] = mapped_column(ForeignKey("social_accounts.id", ondelete="SET NULL"), index=True)
    video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="SET NULL"), index=True)
    platform: Mapped[str] = mapped_column(String(20))
    page_name: Mapped[str] = mapped_column(String(300))
    title: Mapped[str] = mapped_column(String(300), default="")
    topic: Mapped[str] = mapped_column(String(500), default="")
    text: Mapped[str] = mapped_column(Text, default="")
    duration: Mapped[float] = mapped_column(default=0)
    remote_video_id: Mapped[str] = mapped_column(String(100))
    post_id: Mapped[str] = mapped_column(String(100), default="")
    permalink: Mapped[str] = mapped_column(Text, default="")
    published_at: Mapped[datetime] = mapped_column(index=True)
    # "api" when the platform confirmed it, "manual" when the user recorded a post made by hand.
    source: Mapped[str] = mapped_column(String(10), default="api", server_default="api")
    visibility: Mapped[str] = mapped_column(String(20), default="", server_default="")
    response: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class AnalyticsSnapshot(Base, IdMixin, TimestampMixin):
    __tablename__ = "analytics_snapshots"

    history_id: Mapped[int] = mapped_column(ForeignKey("publish_history.id", ondelete="CASCADE"), index=True)
    metrics: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # {"metric": "why it is unavailable"}
    unavailable: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class ApiUsage(Base, IdMixin, TimestampMixin):
    """Calls this app made, per platform quota bucket and quota day. An estimate: other apps are not seen."""

    __tablename__ = "api_usage"
    __table_args__ = (UniqueConstraint("bucket", "day"),)

    bucket: Mapped[str] = mapped_column(String(30))
    day: Mapped[str] = mapped_column(String(10))
    calls: Mapped[int] = mapped_column(default=0)
    units: Mapped[int] = mapped_column(default=0)
    # The platform itself said the bucket is empty.
    exhausted: Mapped[bool] = mapped_column(default=False)
