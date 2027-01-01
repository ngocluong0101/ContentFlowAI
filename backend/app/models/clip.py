"""Clips cut from a source video, and the brand kits applied to them.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Any

from sqlalchemy import JSON, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin


class BrandKit(Base, IdMixin, TimestampMixin):
    """Look and wording shared by the clips of some Pages and channels."""

    __tablename__ = "brand_kits"

    name: Mapped[str] = mapped_column(String(200))
    color: Mapped[str] = mapped_column(String(7), default="#FFFFFF")
    logo_asset_id: Mapped[int | None] = mapped_column(ForeignKey("media_assets.id", ondelete="SET NULL"))
    # Position, size and opacity of the logo.
    logo_options: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    subtitle_style: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    intro_asset_id: Mapped[int | None] = mapped_column(ForeignKey("media_assets.id", ondelete="SET NULL"))
    outro_asset_id: Mapped[int | None] = mapped_column(ForeignKey("media_assets.id", ondelete="SET NULL"))
    cta: Mapped[str] = mapped_column(Text, default="")
    language: Mapped[str] = mapped_column(String(20), default="")
    tone: Mapped[str] = mapped_column(String(300), default="")
    account_ids: Mapped[list[Any]] = mapped_column(JSON, default=list)


class Clip(Base, IdMixin, TimestampMixin):
    """An editing recipe. The source file is never changed; rendering creates a separate library video."""

    __tablename__ = "clips"

    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    # What the clip is for: intro, tutorial, comparison, pros, cons, review or empty.
    kind: Mapped[str] = mapped_column(String(20), default="")
    # [{"start": 1.5, "end": 9}], in source seconds and in playing order.
    ranges: Mapped[list[Any]] = mapped_column(JSON, default=list)
    # ProcessSpec without segments.
    recipe: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    brand_kit_id: Mapped[int | None] = mapped_column(ForeignKey("brand_kits.id", ondelete="SET NULL"))
    # Text handed to the content of the new video the first time: title, hook, caption, cta.
    draft: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    product_ids: Mapped[list[Any]] = mapped_column(JSON, default=list)
    # Where the idea came from: manual, detected or ai.
    source: Mapped[str] = mapped_column(String(20), default="manual")
    reason: Mapped[str] = mapped_column(Text, default="")
    revision: Mapped[int] = mapped_column(default=1)

    task_id: Mapped[int | None] = mapped_column(ForeignKey("processing_tasks.id", ondelete="SET NULL"))
    output_video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="SET NULL"), index=True)
    rendered_revision: Mapped[int | None] = mapped_column()
