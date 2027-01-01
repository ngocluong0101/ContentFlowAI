"""Research notes and the idea backlog. Everything here is typed or confirmed by the user.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import date
from typing import Any

from sqlalchemy import JSON, Date, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin


class Niche(Base, IdMixin, TimestampMixin):
    __tablename__ = "niches"

    name: Mapped[str] = mapped_column(String(200))
    # vn or global
    market: Mapped[str] = mapped_column(String(20), default="vn")
    language: Mapped[str] = mapped_column(String(20), default="vi")
    audience: Mapped[str] = mapped_column(Text, default="")
    pillars: Mapped[list[str]] = mapped_column(JSON, default=list)
    goal: Mapped[str] = mapped_column(Text, default="")
    needs: Mapped[str] = mapped_column(Text, default="")
    product_ids: Mapped[list[Any]] = mapped_column(JSON, default=list)
    account_ids: Mapped[list[Any]] = mapped_column(JSON, default=list)
    notes: Mapped[str] = mapped_column(Text, default="")


class Reference(Base, IdMixin, TimestampMixin):
    """A Page, channel or video the user studies. The app never visits the address."""

    __tablename__ = "research_references"

    niche_id: Mapped[int | None] = mapped_column(ForeignKey("niches.id", ondelete="SET NULL"), index=True)
    # page, channel, video or other
    kind: Mapped[str] = mapped_column(String(20), default="video")
    name: Mapped[str] = mapped_column(String(300))
    url: Mapped[str] = mapped_column(Text, default="")
    hook: Mapped[str] = mapped_column(Text, default="")
    format: Mapped[str] = mapped_column(String(300), default="")
    topic: Mapped[str] = mapped_column(String(500), default="")
    cta: Mapped[str] = mapped_column(Text, default="")
    lesson: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    # manual, or the AI tool whose answer the user pasted
    source: Mapped[str] = mapped_column(String(50), default="manual")


class Idea(Base, IdMixin, TimestampMixin):
    """A planned video. Once a video is linked, later stages are read from its content and jobs."""

    __tablename__ = "ideas"

    title: Mapped[str] = mapped_column(String(300))
    topic: Mapped[str] = mapped_column(String(500), default="")
    hook: Mapped[str] = mapped_column(Text, default="")
    format: Mapped[str] = mapped_column(String(300), default="")
    script: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    # manual, ollama, chatgpt, claude, gemini or other
    source: Mapped[str] = mapped_column(String(50), default="manual")
    # facebook, youtube_shorts, youtube_long or empty
    platform: Mapped[str] = mapped_column(String(20), default="", index=True)
    account_id: Mapped[int | None] = mapped_column(ForeignKey("social_accounts.id", ondelete="SET NULL"))
    niche_id: Mapped[int | None] = mapped_column(ForeignKey("niches.id", ondelete="SET NULL"), index=True)
    product_ids: Mapped[list[Any]] = mapped_column(JSON, default=list)
    campaign_id: Mapped[str] = mapped_column(String(20), default="", index=True)
    series: Mapped[str] = mapped_column(String(200), default="")
    episode: Mapped[int | None] = mapped_column()
    # low, normal or high
    priority: Mapped[str] = mapped_column(String(10), default="normal")
    # idea, research, script, media_ready or editing; set by the user
    stage: Mapped[str] = mapped_column(String(20), default="idea", index=True)
    planned_on: Mapped[date | None] = mapped_column(Date, index=True)
    deadline: Mapped[date | None] = mapped_column(Date)
    video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="SET NULL"), index=True)
    archived: Mapped[bool] = mapped_column(default=False, index=True)
