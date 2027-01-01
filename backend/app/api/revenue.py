"""Tracking links and the Revenue Center.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as s
from app.core.db import get_session
from app.core.time import UtcInput
from app.models import AffiliateProduct, SocialAccount, TrackingLink, Video
from app.services import revenue, tracking

router = APIRouter(prefix="/api/affiliate", tags=["revenue"])
Db = Annotated[Session, Depends(get_session)]


def links_out(db: Session, links: list[TrackingLink]) -> list[s.TrackingLinkOut]:
    products = {i: n for i, n in db.execute(select(AffiliateProduct.id, AffiliateProduct.name))}
    videos = {i: n for i, n in db.execute(select(Video.id, Video.name))}
    pages = {i: n for i, n in db.execute(select(SocialAccount.id, SocialAccount.name))}
    published, every = tracking.published_count(db), list(db.scalars(select(TrackingLink)))
    result = []
    for link in links:
        out = s.TrackingLinkOut.model_validate(link)
        out.product_name = products.get(link.product_id or 0, "")
        out.video_name = videos.get(link.video_id or 0, "")
        out.page_name = pages.get(link.account_id or 0, "")
        out.published = published.get(link.id, 0)
        out.warnings = tracking.warnings(link, every)
        result.append(out)
    return result


@router.get("/links")
def list_links(
    db: Db, video_id: int | None = None, product_id: int | None = None, status: str = ""
) -> list[s.TrackingLinkOut]:
    return links_out(db, tracking.list_links(db, video_id=video_id, product_id=product_id, status=status))


@router.post("/links", status_code=201)
def create_link(body: s.TrackingLinkIn, db: Db) -> s.TrackingLinkOut:
    return links_out(db, [tracking.save_link(db, None, body.model_dump())])[0]


@router.put("/links/{link_id}")
def update_link(link_id: int, body: s.TrackingLinkIn, db: Db) -> s.TrackingLinkOut:
    """Once published, only the label, campaign, dates and status can change."""
    return links_out(db, [tracking.save_link(db, tracking.get_link(db, link_id), body.model_dump())])[0]


@router.delete("/links/{link_id}", status_code=204)
def delete_link(link_id: int, db: Db) -> None:
    tracking.delete_link(db, link_id)


def _filters(
    since: UtcInput | None = None,
    until: UtcInput | None = None,
    network: str = "",
    currency: str = "",
    status: str = "",
    account_id: int | None = None,
    product_id: int | None = None,
    campaign_id: str = "",
    video_id: int | None = None,
    state: str = "",
) -> revenue.Filters:
    return revenue.Filters(
        since, until, network, currency, status, account_id, product_id, campaign_id, video_id, state
    )


Filter = Annotated[revenue.Filters, Depends(_filters)]


@router.get("/revenue")
def summary(db: Db, filters: Filter) -> dict[str, Any]:
    return revenue.summary(db, filters)


@router.get("/revenue/rows")
def rows(
    db: Db,
    filters: Filter,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 25,
) -> dict[str, Any]:
    items, total = revenue.rows(db, filters, page, page_size)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/revenue/rows/{row_key}")
def provenance(row_key: str, db: Db) -> dict[str, Any]:
    return revenue.provenance(db, row_key)


@router.get("/revenue/export")
def export(db: Db, filters: Filter) -> Response:
    headers = {"content-disposition": 'attachment; filename="doanh-thu-affiliate.csv"'}
    return Response(revenue.to_csv(db, filters), media_type="text/csv; charset=utf-8", headers=headers)


@router.post("/revenue/attributions", status_code=201)
def decide(body: s.AttributionIn, db: Db) -> dict[str, Any]:
    """The user states where an order came from, with the evidence."""
    revenue.decide(db, body.row_key, body.link_id, body.note)
    return revenue.provenance(db, body.row_key)
