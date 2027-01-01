"""Imports network reports and summarises them. Shows only what the reports say.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import hashlib
import json
from collections import Counter, defaultdict
from collections.abc import Iterator
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.errors import Invalid, NotFound
from app.core.time import utcnow
from app.models import AffiliateProduct, AffiliateRecord, AffiliateReport
from app.services.settings import load_settings
from app.services.tabular import Table, parse_currency, parse_date, parse_money, plain, text_value

REPORT_FIELDS = {
    "orders": {
        "order_id": "Mã đơn hàng",
        "occurred_at": "Thời gian đặt hàng",
        "status": "Trạng thái",
        "commission": "Hoa hồng",
        "order_value": "Giá trị đơn",
        "item_id": "Mã sản phẩm",
        "item_name": "Tên sản phẩm",
        "sub_id": "Sub ID",
        "currency": "Loại tiền",
    },
    "clicks": {
        "occurred_at": "Thời gian",
        "clicks": "Số lượt nhấp",
        "item_id": "Mã sản phẩm",
        "item_name": "Tên sản phẩm",
        "sub_id": "Sub ID",
    },
}
REQUIRED = {"orders": ["order_id"], "clicks": ["occurred_at"]}
REPORT_ALIASES = {
    "orders": {
        "order_id": ["order id", "ma don hang", "id don hang", "order sn", "ma don"],
        "occurred_at": [
            "order time",
            "thoi gian dat hang",
            "purchase time",
            "ngay dat hang",
            "thoi gian",
            "date",
            "ngay",
        ],
        "status": [
            "order status",
            "trang thai dat hang",
            "trang thai don hang",
            "conversion status",
            "trang thai",
            "status",
        ],
        "commission": [
            "affiliate net commission",
            "hoa hong rong tiep thi lien ket",
            "tong hoa hong",
            "total commission",
            "commission",
            "hoa hong",
        ],
        "order_value": ["purchase value", "gia tri don hang", "order value", "actual amount", "gia tri", "amount"],
        "item_id": ["item id", "id san pham", "ma san pham", "product id"],
        "item_name": ["item name", "ten san pham", "ten item", "product name"],
        "sub_id": ["sub id", "sub id1", "sub id 1", "subid"],
        "currency": ["currency", "loai tien", "tien te", "don vi tien"],
    },
    "clicks": {
        "occurred_at": ["click time", "thoi gian nhap", "thoi gian click", "thoi gian", "date", "ngay", "time"],
        "clicks": ["clicks", "so luot nhap", "luot nhap", "luot click", "so click"],
        "item_id": ["item id", "id san pham", "ma san pham", "product id"],
        "item_name": ["item name", "ten san pham", "product name"],
        "sub_id": ["sub id", "sub id1", "sub id 1", "subid"],
    },
}
STATUSES = {
    "pending": "Đang chờ",
    "completed": "Đã xác nhận",
    "paid": "Đã thanh toán",
    "cancelled": "Đã hủy",
    "unknown": "Chưa rõ",
}
# Orders that can still earn money. Unknown wording is neither valid nor cancelled until the user decides.
VALID = {"pending", "completed", "paid"}
_STATUS_WORDS = [
    ("cancelled", ["cancel", "huy", "invalid", "khong hop le", "refund", "hoan tien", "tra hang", "reject", "tu choi"]),
    ("paid", ["commission paid", "paid out", "da thanh toan hoa hong", "da tra hoa hong", "settled"]),
    ("pending", ["pending", "cho", "dang", "unpaid", "chua", "processing", "to ship", "shipped"]),
    ("completed", ["complete", "hoan thanh", "validated", "approved", "da xac nhan", "confirmed"]),
]


def group_status(text: str) -> str:
    """Our grouping of the network's wording. Unrecognised wording stays `unknown`, never `completed`.

    A bare "paid" is unknown on purpose: it may mean that the buyer paid, not that you were paid.
    """
    words = f" {plain(text)} "
    for status, needles in _STATUS_WORDS:
        for needle in needles:
            if f" {needle}" in words:
                return status
    return "unknown"


def status_wordings(table: Table, mapping: dict[str, str]) -> list[dict[str, Any]]:
    """Every distinct status text in the file with our suggestion, for the user to confirm."""
    if "status" not in mapping:
        return []
    counts = Counter(text_value(r.get(mapping["status"]), 100) for r in table.rows)
    return [{"text": t, "count": n, "status": group_status(t)} for t, n in counts.most_common(50)]


def _row_key(*parts: Any) -> str:
    return hashlib.sha256("\x1f".join(str(p) for p in parts).encode()).hexdigest()


def import_report(
    session: Session,
    table: Table,
    mapping: dict[str, str],
    *,
    kind: str,
    network: str,
    filename: str,
    currency: str = "VND",
    status_map: dict[str, str] | None = None,
    file_sha256: str = "",
) -> dict[str, Any]:
    """Store the file as a new batch. Lines seen in earlier files are superseded, not overwritten."""
    if missing := [REPORT_FIELDS[kind][f] for f in REQUIRED[kind] if f not in mapping]:
        raise Invalid(f"Hãy chọn cột cho: {', '.join(missing)}.")
    status_map = status_map or {}
    choices = json.dumps([kind, network, currency, mapping, status_map], ensure_ascii=False, sort_keys=True)
    fingerprint = _row_key(file_sha256, choices) if file_sha256 else ""
    if fingerprint and (same := _active_duplicate(session, AffiliateReport.fingerprint == fingerprint)):
        # Importing it again on top of newer files would bring old statuses back.
        return {**_result(same.id, 0, 0, [], 0), "duplicate_of": same.id}
    zone = ZoneInfo(load_settings(session).timezone)
    products = list(session.scalars(select(AffiliateProduct).where(AffiliateProduct.network == network)))
    by_id = {p.external_id: p.id for p in products if p.external_id}
    by_name = {plain(p.name): p.id for p in products}
    report = AffiliateReport(
        kind=kind,
        network=network,
        filename=filename,
        mapping=mapping,
        currency=currency,
        status_map=status_map,
        file_sha256=file_sha256,
        fingerprint=fingerprint,
    )
    session.add(report)
    session.flush()

    records: dict[str, dict[str, Any]] = {}
    seen: dict[str, int] = defaultdict(int)
    skipped: list[dict[str, Any]] = []
    for number, row in enumerate(table.rows, 1):
        raw = {f: row.get(h) for f, h in mapping.items()}
        text = {f: text_value(raw.get(f), 500) for f in ("order_id", "item_id", "item_name", "sub_id", "status")}
        when = parse_date(raw.get("occurred_at"), zone)
        money = parse_currency(raw["currency"]) if raw.get("currency") not in (None, "") else currency
        if reason := _reject_reason(kind, text, raw, when, money):
            skipped.append({"row": number, "reason": reason})
            continue
        assert money
        values = {
            "report_id": report.id,
            "row_number": number,
            "kind": kind,
            "network": network,
            "currency": money,
            "occurred_at": when,
            "order_id": text["order_id"][:100],
            "item_id": text["item_id"][:100],
            "item_name": text["item_name"],
            "sub_id": text["sub_id"][:300],
            "product_id": by_id.get(text["item_id"]) or by_name.get(plain(text["item_name"])),
        }
        if kind == "orders":
            identity: tuple[Any, ...] = (kind, network, text["order_id"], text["item_id"] or text["item_name"])
            wording = text["status"][:100]
            values |= {
                "status_text": wording,
                "status": status_map.get(wording) or group_status(wording),
                "order_value": parse_money(raw.get("order_value"), money),
                "commission": parse_money(raw.get("commission"), money),
                "clicks": 0,
            }
        else:
            # Without a count column every row is one click.
            count = parse_money(raw.get("clicks")) if "clicks" in mapping else 1
            identity = (kind, network, when, text["item_id"] or text["item_name"], text["sub_id"])
            values |= {"clicks": max(count or 0, 0)}
        base = _row_key(*identity)
        # Identical lines inside one file are separate rows (two units, two clicks in one second).
        seen[base] += 1
        records[_row_key(base, seen[base])] = values

    known: set[str] = set()
    for chunk in _chunks(list(records)):
        known |= set(
            session.scalars(
                select(AffiliateRecord.row_key).where(AffiliateRecord.row_key.in_(chunk), AffiliateRecord.is_current)
            )
        )
        session.add_all(AffiliateRecord(row_key=key, **records[key]) for key in chunk)
        session.flush()
    _mark_current(session, report.id)
    report.row_count, report.skipped, report.rejected = len(records), len(skipped), skipped[:500]
    session.commit()
    unmatched = sum(1 for v in records.values() if v["product_id"] is None)
    return {**_result(report.id, len(records) - len(known), len(known), skipped, unmatched), "duplicate_of": None}


def _reject_reason(kind: str, text: dict[str, str], raw: dict[str, Any], when: datetime | None, money: Any) -> str:
    if kind == "orders" and not text["order_id"]:
        return "Thiếu mã đơn hàng."
    if raw.get("occurred_at") not in (None, "") and when is None:
        return f"Không hiểu thời gian “{text_value(raw['occurred_at'], 60)}”."
    if kind == "clicks" and when is None:
        return "Thiếu thời gian."
    if money is None:
        return f"Chưa hỗ trợ loại tiền “{text_value(raw['currency'], 20)}”."
    for field in ("commission", "order_value"):
        written = text_value(raw.get(field), 40).strip()
        if written.strip("-–/ ") and written.lower() not in {"n/a", "null"} and parse_money(raw[field], money) is None:
            return f"Không hiểu số tiền “{written}”."
    return ""


def _result(report_id: int, added: int, updated: int, skipped: list[Any], unmatched: int) -> dict[str, Any]:
    return {
        "report_id": report_id,
        "added": added,
        "updated": updated,
        "skipped_count": len(skipped),
        "skipped": skipped[:50],
        "unmatched_products": unmatched,
    }


def _chunks(keys: list[str], size: int = 500) -> Iterator[list[str]]:
    for start in range(0, len(keys), size):
        yield keys[start : start + size]


def _active_duplicate(session: Session, condition: Any) -> AffiliateReport | None:
    query = select(AffiliateReport).where(condition, AffiliateReport.reverted_at.is_(None))
    return session.scalars(query.order_by(AffiliateReport.id.desc())).first()


def imported_before(session: Session, file_sha256: str) -> AffiliateReport | None:
    return _active_duplicate(session, AffiliateReport.file_sha256 == file_sha256)


def _mark_current(session: Session, report_id: int) -> None:
    """Recompute which row speaks for every order line that appears in this batch."""
    session.flush()
    touched = select(AffiliateRecord.row_key).where(AffiliateRecord.report_id == report_id)
    newest = (
        select(func.max(AffiliateRecord.id))
        .join(AffiliateReport, AffiliateReport.id == AffiliateRecord.report_id)
        .where(AffiliateReport.reverted_at.is_(None), AffiliateRecord.row_key.in_(touched))
        .group_by(AffiliateRecord.row_key)
    )
    ids = list(session.scalars(newest))
    options = {"synchronize_session": False}
    session.execute(
        update(AffiliateRecord).where(AffiliateRecord.row_key.in_(touched)).values(is_current=False),
        execution_options=options,
    )
    for start in range(0, len(ids), 500):
        chunk = ids[start : start + 500]
        session.execute(
            update(AffiliateRecord).where(AffiliateRecord.id.in_(chunk)).values(is_current=True),
            execution_options=options,
        )
    session.expire_all()


def list_reports(session: Session) -> list[AffiliateReport]:
    return list(session.scalars(select(AffiliateReport).order_by(AffiliateReport.id.desc()).limit(200)))


def set_reverted(session: Session, report_id: int, reverted: bool) -> AffiliateReport:
    """Undo or redo an import. Lines fall back to the previous file that contained them."""
    report = session.get(AffiliateReport, report_id)
    if report is None:
        raise NotFound("Không tìm thấy báo cáo.")
    if (report.reverted_at is not None) != reverted:
        report.reverted_at = utcnow() if reverted else None
        _mark_current(session, report_id)
        session.commit()
    return report


def analytics(
    session: Session,
    since: datetime | None,
    until: datetime | None,
    network: str = "",
    product_id: int | None = None,
    sub_id: str = "",
    currency: str = "",
) -> dict[str, Any]:
    """Counts cover every currency; money covers one, because adding đồng to dollars means nothing."""
    query = select(AffiliateRecord).where(AffiliateRecord.is_current)
    if since:
        query = query.where(AffiliateRecord.occurred_at >= since)
    if until:
        query = query.where(AffiliateRecord.occurred_at < until)
    if network:
        query = query.where(AffiliateRecord.network == network)
    if product_id:
        query = query.where(AffiliateRecord.product_id == product_id)
    if sub_id:
        query = query.where(AffiliateRecord.sub_id == sub_id)
    records = list(session.scalars(query))
    orders = [r for r in records if r.kind == "orders"]
    used = Counter(r.currency for r in orders)
    currency = currency or (used.most_common(1)[0][0] if used else "VND")
    click_rows = [r for r in records if r.kind == "clicks"]
    clicks = sum(r.clicks for r in click_rows)
    names: dict[int, str] = {i: n for i, n in session.execute(select(AffiliateProduct.id, AffiliateProduct.name))}
    zone = ZoneInfo(load_settings(session).timezone)

    def order_ids(rows: list[AffiliateRecord]) -> int:
        return len({(r.network, r.order_id) for r in rows})

    def total(rows: list[AffiliateRecord], field: str) -> int | None:
        """None when the reports never contained this number, so it is not shown as zero."""
        values = [getattr(r, field) for r in rows if r.currency == currency and getattr(r, field) is not None]
        return sum(values) if values else None

    by_status = {}
    for status in STATUSES:
        rows = [r for r in orders if r.status == status]
        by_status[status] = {
            "orders": order_ids(rows),
            "commission": total(rows, "commission"),
            "order_value": total(rows, "order_value"),
            "wording": sorted({r.status_text for r in rows if r.status_text}),
        }
    valid = [r for r in orders if r.status in VALID]

    def rate(order_rows: list[AffiliateRecord], click_count: int) -> float | None:
        return round(order_ids(order_rows) / click_count, 4) if click_count and orders else None

    def breakdown(key: Any) -> list[dict[str, Any]]:
        groups: dict[Any, list[AffiliateRecord]] = defaultdict(list)
        for r in records:
            groups[key(r)].append(r)
        result = []
        for name, rows in groups.items():
            group_orders = [r for r in rows if r.kind == "orders" and r.status in VALID]
            group_clicks = sum(r.clicks for r in rows)
            result.append(
                {
                    "name": name,
                    "clicks": group_clicks if click_rows else None,
                    "orders": order_ids(group_orders) if orders else None,
                    "commission_completed": total([r for r in group_orders if r.status == "completed"], "commission"),
                    "commission_paid": total([r for r in group_orders if r.status == "paid"], "commission"),
                    "commission_pending": total([r for r in group_orders if r.status == "pending"], "commission"),
                    "conversion_rate": rate(group_orders, group_clicks),
                }
            )
        return result

    def day(r: AffiliateRecord) -> str:
        return r.occurred_at.astimezone(zone).strftime("%Y-%m-%d") if r.occurred_at else ""

    def product(r: AffiliateRecord) -> str:
        return names.get(r.product_id or 0) or r.item_name or "Không xác định"

    def weight(row: dict[str, Any]) -> tuple[int, int, int]:
        earned = (row["commission_completed"] or 0) + (row["commission_paid"] or 0)
        return (earned, row["orders"] or 0, row["clicks"] or 0)

    reason = ""
    if not clicks or not orders:
        missing = [n for n, present in (("lượt nhấp", clicks), ("đơn hàng", orders)) if not present]
        reason = f"Chưa có dữ liệu {' và '.join(missing)} trong khoảng này."
    return {
        "has_data": bool(records),
        "currency": currency,
        "currencies": sorted(used),
        "clicks": clicks if click_rows else None,
        "orders": order_ids(orders) if orders else None,
        "by_status": by_status,
        "conversion_rate": rate(valid, clicks),
        "conversion_note": reason or "Đơn đang chờ, đã xác nhận hoặc đã thanh toán, chia cho lượt nhấp đã nhập.",
        "by_product": sorted(breakdown(product), key=weight, reverse=True)[:50],
        "by_sub_id": sorted(breakdown(lambda r: r.sub_id or "(trống)"), key=weight, reverse=True)[:50],
        "by_day": sorted((d for d in breakdown(day) if d["name"]), key=lambda d: d["name"]),
        "undated_rows": sum(1 for r in records if r.occurred_at is None),
        "last_import": session.scalar(
            select(func.max(AffiliateReport.created_at)).where(AffiliateReport.reverted_at.is_(None))
        ),
    }
