"""What the management centers keep about Pages and channels. Comment texts and reports are never stored.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin


class PlatformPost(Base, IdMixin, TimestampMixin):
    """A post read from the platform's API. YouTube rows live at most 29 days without a new sync."""

    __tablename__ = "platform_posts"
    __table_args__ = (UniqueConstraint("account_id", "remote_id"),)

    account_id: Mapped[int] = mapped_column(ForeignKey("social_accounts.id", ondelete="CASCADE"), index=True)
    platform: Mapped[str] = mapped_column(String(20), index=True)
    remote_id: Mapped[str] = mapped_column(String(100))
    title: Mapped[str] = mapped_column(Text, default="")
    text: Mapped[str] = mapped_column(Text, default="")
    permalink: Mapped[str] = mapped_column(Text, default="")
    thumbnail_url: Mapped[str] = mapped_column(Text, default="")
    privacy: Mapped[str] = mapped_column(String(20), default="")
    duration: Mapped[float | None] = mapped_column()
    published_at: Mapped[datetime | None] = mapped_column(index=True)
    fetched_at: Mapped[datetime] = mapped_column(index=True)
    # Set by the user, so it survives deleting the platform's data.
    campaign_id: Mapped[str] = mapped_column(String(20), default="")


class PlatformAction(Base, IdMixin, TimestampMixin):
    """One write the user confirmed: a reply, playlist change, caption track or thumbnail. Kept as evidence."""

    __tablename__ = "platform_actions"

    account_id: Mapped[int] = mapped_column(ForeignKey("social_accounts.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    # The comment or video acted on. Empty when creating a playlist.
    target_id: Mapped[str] = mapped_column(String(200), default="", index=True)
    params: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # running, succeeded, failed, or unknown when the answer was lost after sending.
    status: Mapped[str] = mapped_column(String(20), default="running", index=True)
    remote_id: Mapped[str] = mapped_column(String(200), default="")
    error: Mapped[str] = mapped_column(Text, default="")


class HandledComment(Base, IdMixin, TimestampMixin):
    """Only the id and the mark. The comment itself is read live."""

    __tablename__ = "handled_comments"
    __table_args__ = (UniqueConstraint("account_id", "remote_id"),)

    account_id: Mapped[int] = mapped_column(ForeignKey("social_accounts.id", ondelete="CASCADE"), index=True)
    remote_id: Mapped[str] = mapped_column(String(200))
    # handled or replied
    state: Mapped[str] = mapped_column(String(20), default="handled")
    seen_at: Mapped[datetime] = mapped_column()
