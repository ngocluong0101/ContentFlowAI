"""Imports network reports and summarises them. Shows only what the reports say.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import hashlib
from collections import defaultdict
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.errors import Invalid, NotFound
from app.models import AffiliateProduct, AffiliateRecord, AffiliateReport
from app.services.settings import load_settings
from app.services.tabular import Table, parse_date, parse_money, plain, text_value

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
    },
    "clicks": {
        "occurred_at": ["click time", "thoi gian nhap", "thoi gian click", "thoi gian", "date", "ngay", "time"],
        "clicks": ["clicks", "so luot nhap", "luot nhap", "luot click", "so click"],
        "item_id": ["item id", "id san pham", "ma san pham", "product id"],
        "item_name": ["item name", "ten san pham", "product name"],
        "sub_id": ["sub id", "sub id1", "sub id 1", "subid"],
    },
}
_STATUS_WORDS = [
    ("cancelled", ["cancel", "huy", "invalid", "khong hop le", "refund", "hoan tien", "tra hang", "reject", "tu choi"]),
    ("pending", ["pending", "cho", "dang", "unpaid", "chua", "processing", "to ship", "shipped"]),
    ("completed", ["complete", "hoan thanh", "da thanh toan", "paid", "validated", "approved"]),
]


def group_status(text: str) -> str:
    """Our grouping of the network's wording. Unrecognised wording stays `unknown`, never `completed`."""
    words = f" {plain(text)} "
    for status, needles in _STATUS_WORDS:
        for needle in needles:
            if f" {needle}" in words:
                return status
    return "unknown"


def _row_key(*parts: Any) -> str:
    return hashlib.sha256("\x1f".join(str(p) for p in parts).encode()).hexdigest()


def import_report(
    session: Session, table: Table, mapping: dict[str, str], *, kind: str, network: str, filename: str
) -> dict[str, Any]:
    """Importing a newer export of the same orders updates them instead of counting them twice."""
    if missing := [REPORT_FIELDS[kind][f] for f in REQUIRED[kind] if f not in mapping]:
        raise Invalid(f"Hãy chọn cột cho: {', '.join(missing)}.")
    zone = ZoneInfo(load_settings(session).timezone)
    products = list(session.scalars(select(AffiliateProduct).where(AffiliateProduct.network == network)))
    by_id = {p.external_id: p.id for p in products if p.external_id}
    by_name = {plain(p.name): p.id for p in products}
    report = AffiliateReport(kind=kind, network=network, filename=filename, mapping=mapping)
    session.add(report)
    session.flush()

    records: dict[str, dict[str, Any]] = {}
    seen: dict[str, int] = defaultdict(int)
    skipped: list[dict[str, Any]] = []
    for number, row in enumerate(table.rows, 1):
        raw = {f: row.get(h) for f, h in mapping.items()}
        text = {f: text_value(raw.get(f), 500) for f in ("order_id", "item_id", "item_name", "sub_id", "status")}
        when = parse_date(raw.get("occurred_at"), zone)
        if kind == "orders" and not text["order_id"]:
            skipped.append({"row": number, "reason": "Thiếu mã đơn hàng."})
            continue
        if raw.get("occurred_at") not in (None, "") and when is None:
            skipped.append({"row": number, "reason": f"Không hiểu thời gian “{text_value(raw['occurred_at'], 60)}”."})
            continue
        if kind == "clicks" and when is None:
            skipped.append({"row": number, "reason": "Thiếu thời gian."})
            continue
        values = {
            "report_id": report.id,
            "kind": kind,
            "network": network,
            "occurred_at": when,
            "order_id": text["order_id"][:100],
            "item_id": text["item_id"][:100],
            "item_name": text["item_name"],
            "sub_id": text["sub_id"][:300],
            "product_id": by_id.get(text["item_id"]) or by_name.get(plain(text["item_name"])),
        }
        if kind == "orders":
            identity: tuple[Any, ...] = (kind, network, text["order_id"], text["item_id"] or text["item_name"])
            values |= {
                "status_text": text["status"][:100],
                "status": group_status(text["status"]),
                "order_value": parse_money(raw.get("order_value")),
                "commission": parse_money(raw.get("commission")),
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

    added, updated = _upsert(session, records)
    report.row_count, report.skipped = len(records), len(skipped)
    session.commit()
    return {
        "report_id": report.id,
        "added": added,
        "updated": updated,
        "skipped_count": len(skipped),
        "skipped": skipped[:50],
        "unmatched_products": sum(1 for v in records.values() if v["product_id"] is None),
    }


def _upsert(session: Session, records: dict[str, dict[str, Any]]) -> tuple[int, int]:
    keys = list(records)
    updated = 0
    for start in range(0, len(keys), 500):
        chunk = keys[start : start + 500]
        existing = {
            r.row_key: r for r in session.scalars(select(AffiliateRecord).where(AffiliateRecord.row_key.in_(chunk)))
        }
        for key in chunk:
            if record := existing.get(key):
                for name, value in records[key].items():
                    setattr(record, name, value)
                updated += 1
            else:
                session.add(AffiliateRecord(row_key=key, **records[key]))
        session.flush()
    return len(keys) - updated, updated


def list_reports(session: Session) -> list[AffiliateReport]:
    return list(session.scalars(select(AffiliateReport).order_by(AffiliateReport.id.desc()).limit(200)))


def delete_report(session: Session, report_id: int) -> None:
    if session.get(AffiliateReport, report_id) is None:
        raise NotFound("Không tìm thấy báo cáo.")
    session.execute(delete(AffiliateReport).where(AffiliateReport.id == report_id))
    session.commit()


def analytics(
    session: Session,
    since: datetime | None,
    until: datetime | None,
    network: str = "",
    product_id: int | None = None,
    sub_id: str = "",
) -> dict[str, Any]:
    query = select(AffiliateRecord)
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
    click_rows = [r for r in records if r.kind == "clicks"]
    clicks = sum(r.clicks for r in click_rows)
    names: dict[int, str] = {i: n for i, n in session.execute(select(AffiliateProduct.id, AffiliateProduct.name))}
    zone = ZoneInfo(load_settings(session).timezone)

    def order_ids(rows: list[AffiliateRecord]) -> int:
        return len({(r.network, r.order_id) for r in rows})

    def total(rows: list[AffiliateRecord], field: str) -> int | None:
        """None when the reports never contained this number, so it is not shown as zero."""
        values = [getattr(r, field) for r in rows if getattr(r, field) is not None]
        return sum(values) if values else None

    by_status = {}
    for status in ("completed", "pending", "cancelled", "unknown"):
        rows = [r for r in orders if r.status == status]
        by_status[status] = {
            "orders": order_ids(rows),
            "commission": total(rows, "commission"),
            "order_value": total(rows, "order_value"),
            "wording": sorted({r.status_text for r in rows if r.status_text}),
        }
    valid = [r for r in orders if r.status != "cancelled"]

    def rate(order_rows: list[AffiliateRecord], click_count: int) -> float | None:
        return round(order_ids(order_rows) / click_count, 4) if click_count and orders else None

    def breakdown(key: Any) -> list[dict[str, Any]]:
        groups: dict[Any, list[AffiliateRecord]] = defaultdict(list)
        for r in records:
            groups[key(r)].append(r)
        result = []
        for name, rows in groups.items():
            group_orders = [r for r in rows if r.kind == "orders" and r.status != "cancelled"]
            group_clicks = sum(r.clicks for r in rows)
            result.append(
                {
                    "name": name,
                    "clicks": group_clicks if click_rows else None,
                    "orders": order_ids(group_orders) if orders else None,
                    "commission_completed": total([r for r in group_orders if r.status == "completed"], "commission"),
                    "commission_pending": total([r for r in group_orders if r.status != "completed"], "commission"),
                    "conversion_rate": rate(group_orders, group_clicks),
                }
            )
        return result

    def day(r: AffiliateRecord) -> str:
        return r.occurred_at.astimezone(zone).strftime("%Y-%m-%d") if r.occurred_at else ""

    def product(r: AffiliateRecord) -> str:
        return names.get(r.product_id or 0) or r.item_name or "Không xác định"

    def weight(row: dict[str, Any]) -> tuple[int, int, int]:
        return (row["commission_completed"] or 0, row["orders"] or 0, row["clicks"] or 0)

    reason = ""
    if not clicks or not orders:
        missing = [n for n, present in (("lượt nhấp", clicks), ("đơn hàng", orders)) if not present]
        reason = f"Chưa có dữ liệu {' và '.join(missing)} trong khoảng này."
    return {
        "has_data": bool(records),
        "clicks": clicks if click_rows else None,
        "orders": order_ids(orders) if orders else None,
        "by_status": by_status,
        "conversion_rate": rate(valid, clicks),
        "conversion_note": reason or "Đơn không bị hủy chia cho lượt nhấp, theo các báo cáo đã nhập.",
        "by_product": sorted(breakdown(product), key=weight, reverse=True)[:50],
        "by_sub_id": sorted(breakdown(lambda r: r.sub_id or "(trống)"), key=weight, reverse=True)[:50],
        "by_day": sorted((d for d in breakdown(day) if d["name"]), key=lambda d: d["name"]),
        "undated_rows": sum(1 for r in records if r.occurred_at is None),
        "last_import": session.scalar(select(func.max(AffiliateReport.created_at))),
    }
