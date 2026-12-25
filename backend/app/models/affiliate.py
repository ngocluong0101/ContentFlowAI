"""Affiliate products, their links to videos, and imported network reports.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, BigInteger, ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin


class AffiliateProduct(Base, IdMixin, TimestampMixin):
    __tablename__ = "affiliate_products"

    name: Mapped[str] = mapped_column(String(500), index=True)
    category: Mapped[str] = mapped_column(String(200), default="", index=True)
    network: Mapped[str] = mapped_column(String(30), default="shopee")
    # The network's own item id, used to match report rows.
    external_id: Mapped[str] = mapped_column(String(100), default="", index=True)
    price_vnd: Mapped[int | None] = mapped_column(BigInteger)
    commission_rate: Mapped[float | None] = mapped_column()
    description: Mapped[str] = mapped_column(Text, default="")
    benefits: Mapped[str] = mapped_column(Text, default="")
    target_audience: Mapped[str] = mapped_column(String(500), default="")
    image_url: Mapped[str] = mapped_column(Text, default="")
    image_asset_id: Mapped[int | None] = mapped_column(ForeignKey("media_assets.id", ondelete="SET NULL"))
    product_url: Mapped[str] = mapped_column(Text, default="")
    # Stored and published byte for byte: tracking parameters earn the commission.
    affiliate_url: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    is_active: Mapped[bool] = mapped_column(default=True)


class VideoProduct(Base):
    __tablename__ = "video_products"

    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True)
    product_id: Mapped[int] = mapped_column(
        ForeignKey("affiliate_products.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    position: Mapped[int] = mapped_column(default=0)


class AffiliateReport(Base, IdMixin, TimestampMixin):
    """One imported file. Deleting it removes the rows that came from it."""

    __tablename__ = "affiliate_reports"

    kind: Mapped[str] = mapped_column(String(10))
    network: Mapped[str] = mapped_column(String(30))
    filename: Mapped[str] = mapped_column(String(300))
    row_count: Mapped[int] = mapped_column(default=0)
    skipped: Mapped[int] = mapped_column(default=0)
    mapping: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class AffiliateRecord(Base, IdMixin, TimestampMixin):
    """A row exactly as the network reported it. Nothing here is estimated."""

    __tablename__ = "affiliate_records"
    __table_args__ = (UniqueConstraint("row_key"), Index("ix_affiliate_records_kind_time", "kind", "occurred_at"))

    report_id: Mapped[int] = mapped_column(ForeignKey("affiliate_reports.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    network: Mapped[str] = mapped_column(String(30))
    row_key: Mapped[str] = mapped_column(String(64))
    occurred_at: Mapped[datetime | None] = mapped_column()
    order_id: Mapped[str] = mapped_column(String(100), default="")
    item_id: Mapped[str] = mapped_column(String(100), default="")
    item_name: Mapped[str] = mapped_column(String(500), default="")
    sub_id: Mapped[str] = mapped_column(String(300), default="")
    # `status_text` is the network's wording; `status` is our grouping of it.
    status_text: Mapped[str] = mapped_column(String(100), default="")
    status: Mapped[str] = mapped_column(String(20), default="unknown", index=True)
    clicks: Mapped[int] = mapped_column(default=0)
    order_value: Mapped[int | None] = mapped_column(BigInteger)
    commission: Mapped[int | None] = mapped_column(BigInteger)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("affiliate_products.id", ondelete="SET NULL"), index=True)
