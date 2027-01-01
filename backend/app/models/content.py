"""Editable content, reusable contexts, and immutable approval snapshots.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, ForeignKey, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin


class ContentProject(Base, IdMixin, TimestampMixin):
    """The single editable draft of a video."""

    __tablename__ = "content_projects"

    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), unique=True)
    version_id: Mapped[int] = mapped_column(ForeignKey("video_versions.id"), index=True)
    status: Mapped[str] = mapped_column(String(30), default="editing", index=True)
    revision: Mapped[int] = mapped_column(default=1)

    title: Mapped[str] = mapped_column(String(300), default="")
    caption: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str] = mapped_column(Text, default="")
    hashtags: Mapped[list[str]] = mapped_column(JSON, default=list)
    keywords: Mapped[list[str]] = mapped_column(JSON, default=list)
    hook: Mapped[str] = mapped_column(Text, default="")
    cta: Mapped[str] = mapped_column(Text, default="")
    link: Mapped[str] = mapped_column(String(1000), default="")
    topic: Mapped[str] = mapped_column(String(500), default="")
    audience: Mapped[str] = mapped_column(String(500), default="")
    language: Mapped[str] = mapped_column(String(20), default="vi")
    tone: Mapped[str] = mapped_column(String(300), default="")
    extra_content: Mapped[str] = mapped_column(Text, default="")
    custom_instruction: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    # Search preparation for YouTube: keywords, title variants, chapters and playlist. Never published by itself.
    seo: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, server_default="{}")
    rights_info: Mapped[str] = mapped_column(Text, default="")
    is_ai_generated: Mapped[bool] = mapped_column(default=False)

    target_account_ids: Mapped[list[Any]] = mapped_column(JSON, default=list)
    # {"<account id>": {"title": ..., "caption": ..., "hashtags": [...]}}; missing keys inherit.
    page_overrides: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # Where affiliate links go: none, caption, comment or both.
    affiliate_placement: Mapped[str] = mapped_column(String(10), default="none", server_default="none")
    disclosure_text: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Steps Meta's API does not offer; they become a checklist after publishing.
    needs_product_tag: Mapped[bool] = mapped_column(default=False, server_default=false())
    needs_paid_partnership: Mapped[bool] = mapped_column(default=False, server_default=false())
    prompt_template_id: Mapped[int | None] = mapped_column(ForeignKey("prompt_templates.id", ondelete="SET NULL"))


class ContentContext(Base, IdMixin, TimestampMixin):
    """Reference text supplied by the user. Always treated as data, never as instructions."""

    __tablename__ = "content_contexts"

    name: Mapped[str] = mapped_column(String(300))
    kind: Mapped[str] = mapped_column(String(30), default="manual")
    content: Mapped[str] = mapped_column(Text)
    scope: Mapped[str] = mapped_column(String(20), default="library", index=True)
    video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    account_id: Mapped[int | None] = mapped_column(ForeignKey("social_accounts.id", ondelete="CASCADE"), index=True)


class ApprovalSnapshot(Base, IdMixin, TimestampMixin):
    """What the user approved. Publishing reads only from here."""

    __tablename__ = "approval_snapshots"

    content_id: Mapped[int] = mapped_column(ForeignKey("content_projects.id", ondelete="CASCADE"), index=True)
    version_id: Mapped[int] = mapped_column(ForeignKey("video_versions.id"), index=True)
    revision: Mapped[int] = mapped_column()
    file_sha256: Mapped[str] = mapped_column(String(64))
    payload: Mapped[dict[str, Any]] = mapped_column(JSON)
    content_hash: Mapped[str] = mapped_column(String(64), index=True)
    revoked_at: Mapped[datetime | None] = mapped_column()
