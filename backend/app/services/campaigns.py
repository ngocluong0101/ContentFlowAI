"""One campaign across platforms: products, links, posts, ideas, money from reports and the steps left to do.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models import AffiliateProduct, SocialAccount, TrackingLink, Video, VideoProduct
from app.services import research, revenue
from app.services.affiliate import get_product
from app.services.channels import list_posts
from app.services.settings import load_settings

# What each platform allows today. `auto` is done by the app, `manual` is a step for the user.
FUNNEL = {
    "facebook": [
        ("auto", "Link trong caption", "Chọn vị trí link trong Studio, thẻ Affiliate."),
        ("auto", "Link trong bình luận đầu tiên", "Cần quyền pages_manage_engagement."),
        ("manual", "Gắn thẻ sản phẩm và nhãn Hợp tác trả phí", "Làm trong ứng dụng Facebook sau khi đăng."),
    ],
    "youtube_shorts": [
        ("manual", "Link ở trang kênh", "Link trong mô tả và bình luận của Shorts không bấm được."),
        ("manual", "Video liên quan", "Đặt trong YouTube Studio, khi kênh đủ điều kiện."),
        ("manual", "YouTube Shopping", "Chỉ khi kênh đã được duyệt. API không có thao tác này."),
    ],
    "youtube_long": [
        ("auto", "Link trong mô tả", "Bật “Đặt link Affiliate trong mô tả” ở biểu mẫu YouTube."),
        ("auto", "Khai báo nội dung được trả tiền", "Bật trong biểu mẫu YouTube khi có hợp tác."),
        ("manual", "Link ở trang kênh", "Đặt trong YouTube Studio."),
    ],
}


def overview(session: Session, campaign_id: str) -> dict[str, Any]:
    campaign = next((c for c in load_settings(session).affiliate_campaigns if c.id == campaign_id), None)
    if campaign is None:
        raise NotFound("Không tìm thấy chiến dịch.")
    accounts = {a.id: a for a in session.scalars(select(SocialAccount))}
    links = list(session.scalars(select(TrackingLink).where(TrackingLink.campaign_id == campaign_id)))
    chosen = [accounts[i] for i in campaign.account_ids if i in accounts]
    platforms = {a.platform for a in chosen} or {"facebook", "youtube"}
    products = session.execute(
        select(AffiliateProduct.id, AffiliateProduct.name).where(AffiliateProduct.id.in_(campaign.product_ids))
    )
    videos = {i: n for i, n in session.execute(select(Video.id, Video.name))}
    posts = {p: list_posts(session, p, campaign_id=campaign_id) for p in ("facebook", "youtube")}
    money = revenue.summary(session, revenue.Filters(campaign_id=campaign_id))
    return {
        "campaign": campaign.model_dump(mode="json"),
        "accounts": [{"id": a.id, "name": a.name, "platform": a.platform} for a in chosen],
        "products": [{"id": i, "name": n} for i, n in products],
        "links": [
            {
                "id": k.id,
                "sub_id": k.sub_id,
                "status": k.status,
                "video_id": k.video_id,
                "video_name": videos.get(k.video_id or 0, ""),
                "account_name": accounts[k.account_id].name if k.account_id in accounts else "",
            }
            for k in links
        ],
        "posts": [
            {k: p[k] for k in ("key", "origin", "title", "account_name", "permalink", "published_at", "video_id")}
            | {"platform": platform}
            for platform, rows in posts.items()
            for p in rows
        ],
        "ideas": research.list_ideas(session, campaign_id=campaign_id, archived=False),
        "revenue": {k: money[k] for k in ("currency", "decimals", "statuses", "orders", "clicks")},
        "funnel": {
            name: [{"kind": k, "label": label, "note": note} for k, label, note in steps]
            for name, steps in FUNNEL.items()
            if name.split("_")[0] in platforms
        },
    }


def product_links(session: Session, product_id: int) -> dict[str, Any]:
    """Videos, campaigns and ideas that use a product."""
    get_product(session, product_id)
    videos = session.execute(
        select(Video.id, Video.name, Video.status)
        .join(VideoProduct, VideoProduct.video_id == Video.id)
        .where(VideoProduct.product_id == product_id)
        .order_by(Video.id.desc())
    )
    campaigns = [c for c in load_settings(session).affiliate_campaigns if product_id in c.product_ids]
    return {
        "videos": [{"id": i, "name": n, "status": s} for i, n, s in videos],
        "campaigns": [{"id": c.id, "name": c.name} for c in campaigns],
        "ideas": [
            {"id": r["id"], "title": r["title"], "stage": r["stage"]}
            for r in research.list_ideas(session, product_id=product_id, archived=False)
        ],
    }
