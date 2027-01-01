"""Tracking links: one affiliate link per video (and Page), so orders can be traced by their Sub ID.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Invalid, NotFound
from app.models import AffiliateProduct, ContentProject, PublicationLink, SocialAccount, TrackingLink, Video
from app.services.affiliate import NETWORKS, check_url, products_of
from app.services.settings import load_settings

# Only used to warn about a probable mix-up; networks may add new short domains.
_HOSTS = {
    "shopee": ("shopee.vn", "shope.ee", "shopee.com", "shp.ee"),
    "lazada": ("lazada.vn", "lazada.com", "lzd.co"),
    "tiktok_shop": ("tiktok.com",),
}
# What the published text, and therefore the meaning of past reports, depends on.
IDENTITY = ("network", "url", "sub_id", "product_id", "video_id", "account_id")


def get_link(session: Session, link_id: int) -> TrackingLink:
    link = session.get(TrackingLink, link_id)
    if link is None:
        raise NotFound("Không tìm thấy link theo dõi.")
    return link


def list_links(session: Session, *, video_id: int | None, product_id: int | None, status: str) -> list[TrackingLink]:
    query = select(TrackingLink).order_by(TrackingLink.id.desc())
    if video_id:
        query = query.where(TrackingLink.video_id == video_id)
    if product_id:
        query = query.where(TrackingLink.product_id == product_id)
    if status:
        query = query.where(TrackingLink.status == status)
    return list(session.scalars(query.limit(1000)))


def published_count(session: Session) -> dict[int, int]:
    query = select(PublicationLink.tracking_link_id, func.count()).where(PublicationLink.tracking_link_id.is_not(None))
    return {i: n for i, n in session.execute(query.group_by(PublicationLink.tracking_link_id)) if i is not None}


def save_link(session: Session, link: TrackingLink | None, values: dict[str, Any]) -> TrackingLink:
    values["url"] = check_url(values["url"], "Affiliate Link")
    if not values["url"]:
        raise Invalid("Hãy dán Affiliate Link.")
    values["sub_id"] = values["sub_id"].strip()
    _check_references(session, values)
    if link is not None and published_count(session).get(link.id):
        if any(getattr(link, key) != values[key] for key in IDENTITY):
            raise Conflict(
                "Link này đã được đăng nên không sửa được.",
                code="link_published",
                hint="Lưu trữ link này rồi tạo link mới. Đơn hàng cũ vẫn được tính đúng.",
            )
    _check_binding(session, link, values)
    before = (link.video_id, _text_key(link)) if link else (None, None)
    if link is None:
        link = TrackingLink(**values)
        session.add(link)
    else:
        for key, value in values.items():
            setattr(link, key, value)
    session.flush()
    if before != (link.video_id, _text_key(link)):
        for video_id in {before[0], link.video_id}:
            if video_id is not None:
                _reopen(session, video_id)
    session.commit()
    return link


def delete_link(session: Session, link_id: int) -> None:
    link = get_link(session, link_id)
    if published_count(session).get(link.id):
        raise Conflict("Link này đã được đăng nên không xóa được.", code="link_published", hint="Hãy lưu trữ link.")
    video_id = link.video_id if link.status == "active" else None
    session.delete(link)
    session.flush()
    if video_id:
        _reopen(session, video_id)
    session.commit()


def _text_key(link: TrackingLink) -> tuple[Any, ...]:
    return (link.status, link.url, link.product_id, link.account_id, link.sub_id)


def _check_references(session: Session, values: dict[str, Any]) -> None:
    for key, model, label in (
        ("product_id", AffiliateProduct, "sản phẩm"),
        ("video_id", Video, "video"),
        ("account_id", SocialAccount, "Page"),
    ):
        if values[key] is not None and session.get(model, values[key]) is None:
            raise Invalid(f"Không tìm thấy {label} đã chọn.")
    if values["campaign_id"] and values["campaign_id"] not in {
        c.id for c in load_settings(session).affiliate_campaigns
    }:
        raise Invalid("Không tìm thấy chiến dịch đã chọn.")
    if values["starts_at"] and values["ends_at"] and values["ends_at"] <= values["starts_at"]:
        raise Invalid("Ngày kết thúc phải sau ngày bắt đầu.")


def _check_binding(session: Session, link: TrackingLink | None, values: dict[str, Any]) -> None:
    """One active link per video, product and Page, so the published text is never a guess."""
    if values["status"] != "active" or values["video_id"] is None or values["product_id"] is None:
        return
    clash = session.scalar(
        select(TrackingLink.id).where(
            TrackingLink.status == "active",
            TrackingLink.video_id == values["video_id"],
            TrackingLink.product_id == values["product_id"],
            TrackingLink.account_id.is_(None)
            if values["account_id"] is None
            else TrackingLink.account_id == values["account_id"],
            TrackingLink.id != (link.id if link else 0),
        )
    )
    if clash:
        raise Conflict(
            "Video và sản phẩm này đã có link đang dùng cho cùng Page.",
            code="duplicate_binding",
            hint="Lưu trữ link cũ trước, hoặc chọn một Page cụ thể.",
            details={"link_id": clash},
        )


def _reopen(session: Session, video_id: int) -> None:
    """The approved text quotes the link that just changed, so it needs a new approval."""
    from app.services.content import reopen_for_edit

    content = session.scalar(
        select(ContentProject).where(ContentProject.video_id == video_id, ContentProject.affiliate_placement != "none")
    )
    if content:
        reopen_for_edit(session, content)


def warnings(link: TrackingLink, others: list[TrackingLink]) -> list[str]:
    result = []
    host = (urlsplit(link.url).hostname or "").lower()
    known = _HOSTS.get(link.network, ())
    if known and not any(host == h or host.endswith(f".{h}") for h in known):
        result.append(f"Tên miền {host} không giống link của {NETWORKS[link.network]}. Hãy kiểm tra lại.")
    if not link.sub_id:
        result.append("Chưa có Sub ID nên không thể quy nguồn đơn hàng về link này.")
    elif any(
        o.id != link.id and (o.network, o.sub_id) == (link.network, link.sub_id) and o.video_id != link.video_id
        for o in others
    ):
        result.append("Sub ID này cũng dùng cho video khác, nên đơn hàng sẽ cần bạn tự xác định nguồn.")
    return result


def affiliate_links(session: Session, video_id: int) -> list[dict[str, Any]]:
    """Link of every product in this video. A tracking link replaces the product's general link."""
    active = session.scalars(
        select(TrackingLink).where(TrackingLink.video_id == video_id, TrackingLink.status == "active")
    ).all()
    result = []
    for product in products_of(session, video_id):
        entry: dict[str, Any] = {"product_id": product.id, "name": product.name, "url": product.affiliate_url}
        for link in active:
            if link.product_id != product.id:
                continue
            own = {"url": link.url, "link_id": link.id, "sub_id": link.sub_id}
            if link.account_id is None:
                entry |= own
            else:
                entry.setdefault("by_account", {})[str(link.account_id)] = own
        result.append(entry)
    return result
