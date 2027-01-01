"""Affiliate products, their links to videos, and imported network reports.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, BigInteger, ForeignKey, Index, String, Text, UniqueConstraint, true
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
    price_checked_at: Mapped[datetime | None] = mapped_column()
    # Where the user saw the rate, for example the network's product page.
    commission_source: Mapped[str] = mapped_column(String(300), default="", server_default="")
    market: Mapped[str] = mapped_column(String(20), default="", server_default="")
    selling_points: Mapped[str] = mapped_column(Text, default="", server_default="")
    # Facts the user checked. AI prompts may quote only these and the description.
    verified_claims: Mapped[str] = mapped_column(Text, default="", server_default="")
    is_active: Mapped[bool] = mapped_column(default=True)


class VideoProduct(Base):
    __tablename__ = "video_products"

    video_id: Mapped[int] = mapped_column(ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True)
    product_id: Mapped[int] = mapped_column(
        ForeignKey("affiliate_products.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    position: Mapped[int] = mapped_column(default=0)


class AffiliateReport(Base, IdMixin, TimestampMixin):
    """One imported file. Its rows are never edited; undoing an import only marks it as reverted."""

    __tablename__ = "affiliate_reports"

    kind: Mapped[str] = mapped_column(String(10))
    network: Mapped[str] = mapped_column(String(30))
    filename: Mapped[str] = mapped_column(String(300))
    row_count: Mapped[int] = mapped_column(default=0)
    skipped: Mapped[int] = mapped_column(default=0)
    mapping: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # Used for money columns when the file has no currency column of its own.
    currency: Mapped[str] = mapped_column(String(3), default="VND", server_default="VND")
    # {"wording in the file": our status}, as confirmed by the user.
    status_map: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, server_default="{}")
    file_sha256: Mapped[str] = mapped_column(String(64), default="", server_default="")
    # File plus every import choice. The same fingerprint again changes nothing.
    fingerprint: Mapped[str] = mapped_column(String(64), default="", server_default="", index=True)
    rejected: Mapped[list[Any]] = mapped_column(JSON, default=list, server_default="[]")
    reverted_at: Mapped[datetime | None] = mapped_column()


class AffiliateRecord(Base, IdMixin, TimestampMixin):
    """A row exactly as one file reported it. Nothing here is estimated.

    The same order line may appear in several files; `is_current` marks the newest one that is not
    reverted. Summaries read current rows only, so history is kept without being counted twice.
    """

    __tablename__ = "affiliate_records"
    __table_args__ = (
        UniqueConstraint("report_id", "row_key"),
        Index("ix_affiliate_records_kind_time", "kind", "occurred_at"),
    )

    report_id: Mapped[int] = mapped_column(ForeignKey("affiliate_reports.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    network: Mapped[str] = mapped_column(String(30))
    row_key: Mapped[str] = mapped_column(String(64), index=True)
    # Data row in the file, counted from 1. 0 for rows imported before this was recorded.
    row_number: Mapped[int] = mapped_column(default=0, server_default="0")
    is_current: Mapped[bool] = mapped_column(default=True, server_default=true(), index=True)
    occurred_at: Mapped[datetime | None] = mapped_column()
    order_id: Mapped[str] = mapped_column(String(100), default="")
    item_id: Mapped[str] = mapped_column(String(100), default="")
    item_name: Mapped[str] = mapped_column(String(500), default="")
    sub_id: Mapped[str] = mapped_column(String(300), default="")
    # `status_text` is the network's wording; `status` is our grouping of it.
    status_text: Mapped[str] = mapped_column(String(100), default="")
    status: Mapped[str] = mapped_column(String(20), default="unknown", index=True)
    clicks: Mapped[int] = mapped_column(default=0)
    # Money is in the smallest unit of `currency`: whole đồng for VND, cents for USD.
    currency: Mapped[str] = mapped_column(String(3), default="VND", server_default="VND")
    order_value: Mapped[int | None] = mapped_column(BigInteger)
    commission: Mapped[int | None] = mapped_column(BigInteger)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("affiliate_products.id", ondelete="SET NULL"), index=True)


class TrackingLink(Base, IdMixin, TimestampMixin):
    """An affiliate link made for one use, so that its Sub ID identifies where an order came from.

    The user creates it with the network's own tool. Nothing is appended to the URL here.
    """

    __tablename__ = "tracking_links"
    __table_args__ = (Index("ix_tracking_links_identity", "network", "sub_id"),)

    network: Mapped[str] = mapped_column(String(30))
    label: Mapped[str] = mapped_column(String(200), default="")
    url: Mapped[str] = mapped_column(Text)
    # Exactly as it appears in the network's reports.
    sub_id: Mapped[str] = mapped_column(String(300), default="")
    product_id: Mapped[int | None] = mapped_column(ForeignKey("affiliate_products.id", ondelete="SET NULL"), index=True)
    video_id: Mapped[int | None] = mapped_column(ForeignKey("videos.id", ondelete="SET NULL"), index=True)
    # None means every Page this video is posted to.
    account_id: Mapped[int | None] = mapped_column(ForeignKey("social_accounts.id", ondelete="SET NULL"))
    # Id of an entry in the `affiliate_campaigns` setting.
    campaign_id: Mapped[str] = mapped_column(String(20), default="")
    status: Mapped[str] = mapped_column(String(10), default="active")
    # Orders outside this window are not credited to the link, for Sub IDs that were used before.
    starts_at: Mapped[datetime | None] = mapped_column()
    ends_at: Mapped[datetime | None] = mapped_column()


class PublicationLink(Base, IdMixin, TimestampMixin):
    """The link that went out with one confirmed post. Written once and never edited."""

    __tablename__ = "publication_links"

    history_id: Mapped[int] = mapped_column(ForeignKey("publish_history.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("affiliate_products.id", ondelete="SET NULL"))
    tracking_link_id: Mapped[int | None] = mapped_column(
        ForeignKey("tracking_links.id", ondelete="SET NULL"), index=True
    )
    product_name: Mapped[str] = mapped_column(String(500), default="")
    url: Mapped[str] = mapped_column(Text)
    sub_id: Mapped[str] = mapped_column(String(300), default="")
    placement: Mapped[str] = mapped_column(String(10))


class AttributionDecision(Base, IdMixin, TimestampMixin):
    """A manual answer for one report line. The newest decision wins; older ones stay as the audit trail."""

    __tablename__ = "attribution_decisions"

    row_key: Mapped[str] = mapped_column(String(64), index=True)
    # None withdraws an earlier decision.
    link_id: Mapped[int | None] = mapped_column(ForeignKey("tracking_links.id", ondelete="CASCADE"))
    note: Mapped[str] = mapped_column(Text, default="")
