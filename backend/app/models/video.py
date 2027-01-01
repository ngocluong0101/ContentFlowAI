"""Videos, their derived versions, and background media tasks.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, IdMixin, MediaMixin, TimestampMixin


class Video(Base, IdMixin, TimestampMixin, MediaMixin):
    __tablename__ = "videos"

    name: Mapped[str] = mapped_column(String(300), index=True)
    original_filename: Mapped[str] = mapped_column(String(300))
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    folder: Mapped[str] = mapped_column(String(200), default="", index=True)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    # Derived by services.workflow.refresh_video_status; stored so the library can filter on it.
    status: Mapped[str] = mapped_column(String(30), default="imported", index=True)
    thumbnail_path: Mapped[str | None] = mapped_column(String(500))
    parent_video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="SET NULL"), index=True)

    versions: Mapped[list["VideoVersion"]] = relationship(
        back_populates="video", cascade="all, delete-orphan", order_by="VideoVersion.id"
    )
    details: Mapped["VideoMetadata"] = relationship(cascade="all, delete-orphan", uselist=False)


class VideoVersion(Base, IdMixin, TimestampMixin, MediaMixin):
    """One publishable file. The row with kind `original` points at the untouched import."""

    __tablename__ = "video_versions"

    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20), default="processed")
    label: Mapped[str] = mapped_column(String(200), default="")
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    params: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)

    video: Mapped[Video] = relationship(back_populates="versions")


class VideoMetadata(Base, IdMixin, TimestampMixin):
    __tablename__ = "video_metadata"

    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), unique=True)
    probe: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    transcript_language: Mapped[str] = mapped_column(String(20), default="")
    segments: Mapped[list[Any]] = mapped_column(JSON, default=list)
    subtitle_style: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # Measured silences and scene changes: {"silences": [[start, end]], "scenes": [time]}. Empty until asked for.
    analysis: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, server_default="{}")
    # Look of a few frames, to notice almost identical videos in the user's own library.
    fingerprint: Mapped[list[Any]] = mapped_column(JSON, default=list, server_default="[]")


class MediaAsset(Base, IdMixin, TimestampMixin):
    """User-provided backgrounds and logos."""

    __tablename__ = "media_assets"

    name: Mapped[str] = mapped_column(String(300))
    kind: Mapped[str] = mapped_column(String(20))
    path: Mapped[str] = mapped_column(String(500))
    size: Mapped[int] = mapped_column()


class ProcessingTask(Base, IdMixin, TimestampMixin):
    __tablename__ = "processing_tasks"
    __table_args__ = (Index("ix_processing_tasks_queue", "status", "id"),)

    kind: Mapped[str] = mapped_column(String(30))
    video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    params: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="queued")
    progress: Mapped[float] = mapped_column(default=0)
    message: Mapped[str] = mapped_column(String(300), default="")
    error: Mapped[str] = mapped_column(Text, default="")
    result: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    cancel_requested: Mapped[bool] = mapped_column(default=False)
    attempts: Mapped[int] = mapped_column(default=0)
    locked_by: Mapped[str | None] = mapped_column(String(100))
    heartbeat_at: Mapped[datetime | None] = mapped_column()
    started_at: Mapped[datetime | None] = mapped_column()
    finished_at: Mapped[datetime | None] = mapped_column()
