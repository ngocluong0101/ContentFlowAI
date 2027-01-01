"""Revenue Center: credits report lines to videos by exact Sub ID and computes the money metrics.

Nothing is inferred from product names, views or comments. A number that cannot be computed is None
and comes with the reason.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import csv
import io
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Invalid, NotFound
from app.models import (
    AffiliateProduct,
    AffiliateRecord,
    AffiliateReport,
    AnalyticsSnapshot,
    AttributionDecision,
    PublicationLink,
    PublishHistory,
    SocialAccount,
    TrackingLink,
    Video,
)
from app.services.affiliate import NETWORKS
from app.services.affiliate_reports import STATUSES, VALID
from app.services.settings import load_settings
from app.services.tabular import CURRENCIES

EARNING = ("pending", "completed", "paid")
STATES = {
    "matched": "Đã quy nguồn",
    "manual": "Bạn đã xác định",
    "ambiguous": "Trùng Sub ID",
    "unmatched": "Không khớp link nào",
    "no_sub_id": "Không có Sub ID",
}
CREDITED = {"matched", "manual"}


@dataclass(frozen=True)
class Filters:
    since: datetime | None = None
    until: datetime | None = None
    network: str = ""
    currency: str = ""
    status: str = ""
    account_id: int | None = None
    product_id: int | None = None
    campaign_id: str = ""
    video_id: int | None = None
    state: str = ""


@dataclass
class Line:
    """One current report line with what could be proven about its origin."""

    record: Any
    state: str = "unmatched"
    link_id: int | None = None
    video_id: int | None = None
    account_id: int | None = None
    campaign_id: str = ""
    candidates: list[int] = field(default_factory=list)


_COLUMNS = (
    "id row_key row_number report_id kind network occurred_at order_id item_id item_name sub_id "
    "status_text status clicks currency order_value commission product_id"
).split()


def _lines(session: Session, filters: Filters) -> list[Line]:
    query = select(*(getattr(AffiliateRecord, c) for c in _COLUMNS)).where(AffiliateRecord.is_current)
    if filters.since:
        query = query.where(AffiliateRecord.occurred_at >= filters.since)
    if filters.until:
        query = query.where(AffiliateRecord.occurred_at < filters.until)
    if filters.network:
        query = query.where(AffiliateRecord.network == filters.network)
    links = {link.id: link for link in session.scalars(select(TrackingLink))}
    by_sub: dict[tuple[str, str], list[TrackingLink]] = defaultdict(list)
    for link in links.values():
        if link.sub_id:
            by_sub[link.network, link.sub_id].append(link)
    decided = {
        d.row_key: d.link_id for d in session.scalars(select(AttributionDecision).order_by(AttributionDecision.id))
    }
    pages: dict[int, set[int | None]] = defaultdict(set)
    for link_id, account_id in session.execute(
        select(PublicationLink.tracking_link_id, PublishHistory.account_id).join(
            PublishHistory, PublishHistory.id == PublicationLink.history_id
        )
    ):
        if link_id is not None:
            pages[link_id].add(account_id)
    campaigns = {(c.network, c.sub_id): c.id for c in load_settings(session).affiliate_campaigns if c.sub_id}

    result = []
    for record in session.execute(query.order_by(AffiliateRecord.occurred_at.desc(), AffiliateRecord.id.desc())):
        line = Line(record)
        _attribute(line, by_sub, links, decided)
        if line.link_id:
            link = links[line.link_id]
            posted = pages.get(link.id, set())
            line.account_id = link.account_id or (next(iter(posted)) if len(posted) == 1 else None)
            line.campaign_id = link.campaign_id
        if not line.campaign_id and record.sub_id:
            line.campaign_id = campaigns.get((record.network, record.sub_id)) or campaigns.get(("", record.sub_id), "")
        if _wanted(line, filters):
            result.append(line)
    return result


def _attribute(
    line: Line,
    by_sub: dict[tuple[str, str], list[TrackingLink]],
    links: dict[int, TrackingLink],
    decided: dict[str, int | None],
) -> None:
    record = line.record
    if chosen := decided.get(record.row_key):
        line.state, line.link_id, line.video_id = "manual", chosen, links[chosen].video_id
        return
    if not record.sub_id:
        line.state = "no_sub_id"
        return
    found = [k for k in by_sub.get((record.network, record.sub_id), []) if _in_window(k, record.occurred_at)]
    if not found:
        return
    line.candidates = [k.id for k in found]
    if len({k.video_id for k in found}) > 1:
        line.state = "ambiguous"
        return
    # Several links of one video still prove the video; the product tells them apart when it can.
    best = next((k for k in found if k.product_id and k.product_id == record.product_id), found[0])
    line.state, line.link_id, line.video_id = "matched", best.id, best.video_id


def _in_window(link: TrackingLink, when: datetime | None) -> bool:
    if not link.starts_at and not link.ends_at:
        return True
    if when is None:
        return False
    return (not link.starts_at or when >= link.starts_at) and (not link.ends_at or when < link.ends_at)


def _wanted(line: Line, f: Filters) -> bool:
    record = line.record
    return not (
        (f.status and record.kind == "orders" and record.status != f.status)
        or (f.product_id and record.product_id != f.product_id)
        or (f.video_id and line.video_id != f.video_id)
        or (f.account_id and line.account_id != f.account_id)
        or (f.campaign_id and line.campaign_id != f.campaign_id)
        or (f.state and line.state != f.state)
    )


def _order_count(lines: Iterable[Line]) -> int:
    return len({(x.record.network, x.record.order_id) for x in lines})


def _ratio(top: float | None, bottom: float | None, digits: int = 4) -> float | None:
    return None if top is None or not bottom else round(top / bottom, digits)


class _Money:
    """Sums of one currency. None when no line carried the amount."""

    def __init__(self, currency: str) -> None:
        self.currency = currency

    def total(self, lines: Iterable[Line], name: str = "commission") -> int | None:
        values = [getattr(x.record, name) for x in lines if x.record.currency == self.currency]
        known = [v for v in values if v is not None]
        return sum(known) if known else None


def _views(session: Session, account_id: int | None) -> dict[int, int]:
    """Lifetime Facebook views per video. Videos without the metric are absent, not zero."""
    newest = select(func.max(AnalyticsSnapshot.id)).group_by(AnalyticsSnapshot.history_id)
    query = (
        select(PublishHistory.video_id, AnalyticsSnapshot.metrics)
        .join(AnalyticsSnapshot, AnalyticsSnapshot.history_id == PublishHistory.id)
        .where(
            AnalyticsSnapshot.id.in_(newest),
            PublishHistory.video_id.is_not(None),
            # YouTube counts views differently, and its policy forbids mixing its numbers into new metrics.
            PublishHistory.platform == "facebook",
        )
    )
    if account_id:
        query = query.where(PublishHistory.account_id == account_id)
    result: dict[int, int] = defaultdict(int)
    for video_id, metrics in session.execute(query):
        if video_id is not None and metrics.get("views") is not None:
            result[video_id] += metrics["views"]
    return dict(result)


def summary(session: Session, filters: Filters) -> dict[str, Any]:
    lines = _lines(session, filters)
    orders = [x for x in lines if x.record.kind == "orders"]
    click_lines = [x for x in lines if x.record.kind == "clicks"]
    used = Counter(x.record.currency for x in orders)
    currency = filters.currency or (used.most_common(1)[0][0] if used else "VND")
    money = _Money(currency)
    valid = [x for x in orders if x.record.status in VALID]
    views = _views(session, filters.account_id)
    dated = bool(filters.since or filters.until)

    # Rates only make sense where one network reported both sides.
    both = {x.record.network for x in orders} & {x.record.network for x in click_lines}

    def rates(group: list[Line]) -> dict[str, Any]:
        clicks = sum(x.record.clicks for x in group if x.record.kind == "clicks" and x.record.network in both)
        good = [x for x in group if x.record.kind == "orders" and x.record.status in VALID and x.record.network in both]
        if filters.status:
            return {"conversion_rate": None, "epc": None}
        return {
            "conversion_rate": _ratio(_order_count(good), clicks),
            "epc": _ratio(money.total(good), clicks, 2),
        }

    def block(group: list[Line]) -> dict[str, Any]:
        found = [x for x in group if x.record.kind == "orders"]
        by = {s: [x for x in found if x.record.status == s] for s in STATUSES}
        return {
            "orders": _order_count(x for x in found if x.record.status in VALID) if orders else None,
            "clicks": sum(x.record.clicks for x in group if x.record.kind == "clicks") if click_lines else None,
            **{f"commission_{s}": money.total(by[s]) for s in STATUSES},
            "commission": money.total(x for x in found if x.record.status in VALID),
            **rates(group),
        }

    def breakdown(key: Callable[[Line], Any], name: Callable[[Any], str]) -> list[dict[str, Any]]:
        groups: dict[Any, list[Line]] = defaultdict(list)
        for x in lines:
            if (k := key(x)) not in (None, ""):
                groups[k].append(x)
        rows = [{"id": k, "name": name(k), **block(g)} for k, g in groups.items()]
        rows.sort(key=lambda r: (r["commission"] or 0, r["orders"] or 0, r["clicks"] or 0), reverse=True)
        return rows[:100]

    videos = {i: n for i, n in session.execute(select(Video.id, Video.name))}
    products = {i: n for i, n in session.execute(select(AffiliateProduct.id, AffiliateProduct.name))}
    accounts = {i: n for i, n in session.execute(select(SocialAccount.id, SocialAccount.name))}
    campaigns = {c.id: c.name for c in load_settings(session).affiliate_campaigns}
    zone = ZoneInfo(load_settings(session).timezone)

    by_video = breakdown(lambda x: x.video_id, lambda i: videos.get(i, "Video đã xóa"))
    for row in by_video:
        row["views"] = None if dated else views.get(row["id"])
        per_view = _ratio(row["commission"], row["views"], 8)
        row["per_1000_views"] = None if per_view is None or filters.status else round(per_view * 1000, 2)
    with_views = [r for r in by_video if r["views"] and r["commission"] is not None]
    per_view = _ratio(sum(r["commission"] for r in with_views), sum(r["views"] for r in with_views), 8)

    by_day = breakdown(
        lambda x: x.record.occurred_at and x.record.occurred_at.astimezone(zone).strftime("%Y-%m-%d"), str
    )
    overall = block(lines)
    return {
        "has_data": bool(lines),
        "currency": currency,
        "currencies": sorted(used),
        "decimals": CURRENCIES.get(currency, 0),
        "statuses": {
            s: {
                "label": STATUSES[s],
                "orders": _order_count(x for x in orders if x.record.status == s) if orders else None,
                "commission": overall[f"commission_{s}"],
            }
            for s in STATUSES
        },
        "orders": overall["orders"],
        "clicks": overall["clicks"],
        "order_value": money.total(valid, "order_value"),
        "metrics": {
            "conversion_rate": _metric(
                overall["conversion_rate"],
                "Đơn đang chờ, đã xác nhận và đã thanh toán, chia cho lượt nhấp của cùng mạng Affiliate.",
                _rate_reason(filters, bool(orders), bool(click_lines), bool(both)),
            ),
            "epc": _metric(
                overall["epc"],
                "Hoa hồng đang chờ, đã xác nhận và đã thanh toán, chia cho lượt nhấp của cùng mạng Affiliate.",
                _rate_reason(filters, bool(orders), bool(click_lines), bool(both)),
            ),
            "per_1000_views": _metric(
                None if per_view is None or filters.status else round(per_view * 1000, 2),
                f"Tính trên {len(with_views)} video có cả hoa hồng đã quy nguồn và lượt xem Facebook trọn đời.",
                "Lượt xem là số trọn đời, không tách được theo ngày. Chọn Toàn bộ thời gian để xem."
                if dated
                else "Cần video có đơn đã quy nguồn và đã cập nhật lượt xem.",
            ),
            "ctr": _metric(
                None,
                "",
                "Báo cáo Affiliate không có lượt hiển thị link nên không tính được CTR.",
            ),
        },
        "attribution": {
            s: {
                "label": STATES[s],
                "orders": _order_count(x for x in orders if x.state == s),
                "commission": money.total(x for x in orders if x.state == s and x.record.status in VALID),
            }
            for s in STATES
        },
        "by_video": by_video,
        "by_product": breakdown(lambda x: x.record.product_id, lambda i: products.get(i, "Sản phẩm đã xóa")),
        "by_campaign": breakdown(lambda x: x.campaign_id, lambda i: campaigns.get(i, "Chiến dịch đã xóa")),
        "by_page": breakdown(lambda x: x.account_id, lambda i: accounts.get(i, "Page đã xóa")),
        "by_network": breakdown(lambda x: x.record.network, lambda n: NETWORKS.get(n, n)),
        "by_day": sorted(by_day, key=lambda r: str(r["id"])),
        "undated_orders": _order_count(x for x in orders if x.record.occurred_at is None),
        "last_import": session.scalar(
            select(func.max(AffiliateReport.created_at)).where(AffiliateReport.reverted_at.is_(None))
        ),
    }


def _metric(value: float | None, note: str, reason: str) -> dict[str, Any]:
    return {"value": value, "note": note if value is not None else reason}


def _rate_reason(filters: Filters, orders: bool, clicks: bool, both: bool) -> str:
    if filters.status:
        return "Bỏ lọc trạng thái để tính tỷ lệ này."
    missing = [name for name, present in (("lượt nhấp", clicks), ("đơn hàng", orders)) if not present]
    if missing:
        return f"Chưa có báo cáo {' và '.join(missing)} trong phạm vi này."
    return "Lượt nhấp bằng 0." if both else "Chưa có mạng nào có cả báo cáo đơn hàng và lượt nhấp."


def rows(session: Session, filters: Filters, page: int, page_size: int) -> tuple[list[dict[str, Any]], int]:
    lines = [x for x in _lines(session, filters) if x.record.kind == "orders"]
    if filters.currency:
        lines = [x for x in lines if x.record.currency == filters.currency]
    return _rows_out(session, lines[(page - 1) * page_size : page * page_size]), len(lines)


def _rows_out(session: Session, lines: list[Line]) -> list[dict[str, Any]]:
    videos = {i: n for i, n in session.execute(select(Video.id, Video.name))}
    products = {i: n for i, n in session.execute(select(AffiliateProduct.id, AffiliateProduct.name))}
    files = {i: n for i, n in session.execute(select(AffiliateReport.id, AffiliateReport.filename))}
    campaigns = {c.id: c.name for c in load_settings(session).affiliate_campaigns}
    return [
        {
            **{c: getattr(x.record, c) for c in _COLUMNS if c not in {"clicks", "kind"}},
            "state": x.state,
            "state_label": STATES[x.state],
            "link_id": x.link_id,
            "candidates": x.candidates,
            "video_id": x.video_id,
            "video_name": videos.get(x.video_id or 0, ""),
            "product_name": products.get(x.record.product_id or 0) or x.record.item_name,
            "campaign_name": campaigns.get(x.campaign_id, ""),
            "report_name": files.get(x.record.report_id, ""),
        }
        for x in lines
    ]


def decide(session: Session, row_key: str, link_id: int | None, note: str) -> None:
    """Record a manual attribution. Applies to this line in every later import as well."""
    record = session.scalars(select(AffiliateRecord).where(AffiliateRecord.row_key == row_key)).first()
    if record is None:
        raise NotFound("Không tìm thấy dòng báo cáo.")
    if link_id is not None:
        link = session.get(TrackingLink, link_id)
        if link is None:
            raise NotFound("Không tìm thấy link theo dõi.")
        if link.network != record.network:
            raise Invalid("Link thuộc mạng Affiliate khác với dòng báo cáo.")
        if not note.strip():
            raise Invalid("Hãy ghi căn cứ để sau này kiểm tra lại.")
    session.add(AttributionDecision(row_key=row_key, link_id=link_id, note=note.strip()))
    session.commit()


def provenance(session: Session, row_key: str) -> dict[str, Any]:
    """Every version of one line across files, and every manual decision about it."""
    versions = session.execute(
        select(AffiliateRecord, AffiliateReport)
        .join(AffiliateReport, AffiliateReport.id == AffiliateRecord.report_id)
        .where(AffiliateRecord.row_key == row_key)
        .order_by(AffiliateRecord.id.desc())
    ).all()
    decisions = session.scalars(
        select(AttributionDecision)
        .where(AttributionDecision.row_key == row_key)
        .order_by(AttributionDecision.id.desc())
    )
    return {
        "versions": [
            {
                "report_id": report.id,
                "filename": report.filename,
                "imported_at": report.created_at,
                "reverted": report.reverted_at is not None,
                "row_number": record.row_number,
                "status": record.status,
                "status_text": record.status_text,
                "commission": record.commission,
                "currency": record.currency,
                "is_current": record.is_current,
            }
            for record, report in versions
        ],
        "decisions": [{"link_id": d.link_id, "note": d.note, "created_at": d.created_at} for d in decisions],
    }


def amount(value: int | None, currency: str) -> str:
    places = CURRENCIES.get(currency, 0)
    return "" if value is None else f"{value / 10**places:.{places}f}"


def to_csv(session: Session, filters: Filters) -> str:
    from app.services.analytics import safe_cell

    zone = ZoneInfo(load_settings(session).timezone)
    out = io.StringIO()
    writer = csv.writer(out)
    header = "Mã đơn,Thời gian,Mạng,Sản phẩm,Sub ID,Trạng thái trong báo cáo,Nhóm trạng thái,Loại tiền,Giá trị đơn"
    writer.writerow([*header.split(","), "Hoa hồng", "Quy nguồn", "Video", "Chiến dịch", "Tệp báo cáo", "Dòng"])
    items, _ = rows(session, filters, 1, 10**9)
    for r in items:
        when = r["occurred_at"].astimezone(zone).strftime("%Y-%m-%d %H:%M") if r["occurred_at"] else ""
        cells = [r["order_id"], when, NETWORKS.get(r["network"], r["network"]), r["product_name"], r["sub_id"]]
        cells += [r["status_text"], STATUSES[r["status"]], r["currency"]]
        names = [r["state_label"], r["video_name"], r["campaign_name"], r["report_name"]]
        money = [amount(r["order_value"], r["currency"]), amount(r["commission"], r["currency"])]
        writer.writerow([*map(safe_cell, cells), *money, *map(safe_cell, names), r["row_number"]])
    return "\ufeff" + out.getvalue()
