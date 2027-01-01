"""Affiliate products, manual tagging tasks, report import and analytics.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app import schemas as s
from app.api.publishing import jobs_out
from app.core.db import get_session
from app.core.errors import Invalid, NotFound
from app.core.time import UtcInput
from app.models import AffiliateProduct, AffiliateRecord, ApprovalSnapshot, MediaAsset, PublishingJob, VideoProduct
from app.services import affiliate as service
from app.services import affiliate_reports as reports
from app.services import campaigns, workflow
from app.services.content import compose_comment, links_for
from app.services.storage import sha256_file, storage_path
from app.services.tabular import MAX_BYTES, Table, read_table, suggest_mapping
from app.services.videos import receive_file

router = APIRouter(prefix="/api/affiliate", tags=["affiliate"])
Db = Annotated[Session, Depends(get_session)]
Target = Literal["products", "orders", "clicks"]


def products_out(db: Session, products: list[AffiliateProduct]) -> list[s.ProductOut]:
    counts: dict[int, int] = {
        p: n for p, n in db.execute(select(VideoProduct.product_id, func.count()).group_by(VideoProduct.product_id))
    }
    result = []
    for product in products:
        out = s.ProductOut.model_validate(product)
        out.video_count = counts.get(product.id, 0)
        result.append(out)
    return result


@router.get("/meta")
def meta(db: Db) -> dict[str, Any]:
    categories = db.scalars(
        select(AffiliateProduct.category)
        .where(AffiliateProduct.category != "")
        .distinct()
        .order_by(AffiliateProduct.category)
    )
    return {
        "networks": service.NETWORKS,
        "categories": list(categories),
        "fields": {"products": service.PRODUCT_FIELDS, **reports.REPORT_FIELDS},
        "required": {"products": ["name"], **reports.REQUIRED},
    }


@router.get("/products")
def list_products(
    db: Db,
    search: str = "",
    category: str = "",
    network: str = "",
    active: bool | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 24,
) -> s.Page[s.ProductOut]:
    items, total = service.list_products(
        db, search=search, category=category, network=network, active=active, page=page, page_size=page_size
    )
    return s.Page(items=products_out(db, items), total=total, page=page, page_size=page_size)


def _values(db: Session, body: s.ProductIn) -> dict[str, Any]:
    if body.image_asset_id is not None and db.get(MediaAsset, body.image_asset_id) is None:
        raise Invalid("Không tìm thấy ảnh đã tải lên.")
    return body.model_dump()


@router.post("/products", status_code=201)
def create_product(body: s.ProductIn, db: Db) -> s.ProductOut:
    return products_out(db, [service.create_product(db, _values(db, body))])[0]


@router.get("/products/{product_id}")
def get_product(product_id: int, db: Db) -> dict[str, Any]:
    product = service.get_product(db, product_id)
    videos = service.product_videos(db, product_id)
    return {
        "product": products_out(db, [product])[0],
        "videos": [{"id": v.id, "name": v.name, "status": v.status} for v in videos],
    }


@router.put("/products/{product_id}")
def update_product(product_id: int, body: s.ProductIn, db: Db) -> s.ProductOut:
    """Changing the name or affiliate link withdraws approvals that quote them."""
    product = service.update_product(db, service.get_product(db, product_id), _values(db, body))
    return products_out(db, [product])[0]


@router.delete("/products/{product_id}", status_code=204)
def delete_product(product_id: int, db: Db) -> None:
    service.delete_product(db, product_id)


# Table import: upload once, look at the columns, then import with a confirmed mapping.


@router.post("/import/preview")
async def preview_import(
    request: Request, filename: Annotated[str, Query(min_length=1, max_length=300)], target: Target, db: Db
) -> dict[str, Any]:
    """The body is the raw file. Nothing is saved to the database yet."""
    declared = request.headers.get("content-length", "0")
    length = int(declared) if declared.isdigit() else 0
    path, _ = await receive_file(request.stream(), filename, length, MAX_BYTES // 1024 // 1024, 100)

    def build() -> dict[str, Any]:
        try:
            table = read_table(path)
        except BaseException:
            path.unlink(missing_ok=True)
            raise
        aliases = service.PRODUCT_ALIASES if target == "products" else reports.REPORT_ALIASES[target]
        mapping = suggest_mapping(table.headers, aliases)
        before = reports.imported_before(db, sha256_file(path)) if target != "products" else None
        return {
            "upload_id": path.name,
            "filename": filename,
            "headers": table.headers,
            "sample": [{h: "" if v is None else str(v)[:200] for h, v in r.items()} for r in table.rows[:5]],
            "total": len(table.rows),
            "mapping": mapping,
            "statuses": reports.status_wordings(table, mapping) if target == "orders" else [],
            "already_imported": before and {"id": before.id, "created_at": before.created_at},
        }

    return await run_in_threadpool(build)


def _uploaded(upload_id: str, mapping: dict[str, str], fields: dict[str, str]) -> tuple[Path, Table]:
    if not re.fullmatch(r"[0-9a-f]{32}\.[a-z0-9]{1,8}", upload_id):
        raise Invalid("Mã tệp không hợp lệ.")
    path = storage_path(f"tmp/{upload_id}")
    if not path.is_file():
        raise NotFound("Tệp tạm đã hết hạn. Hãy chọn lại tệp.")
    table = read_table(path)
    if unknown := [f for f in mapping if f not in fields]:
        raise Invalid(f"Trường không hợp lệ: {', '.join(unknown)}.")
    if absent := [h for h in mapping.values() if h not in table.headers]:
        raise Invalid(f"Không có cột: {', '.join(absent)}.")
    return path, table


@router.post("/products/import")
def import_products(body: s.ProductImportIn, db: Db) -> dict[str, Any]:
    path, table = _uploaded(body.upload_id, body.mapping, service.PRODUCT_FIELDS)
    result = service.import_products(db, table, body.mapping, body.network, body.update_existing)
    path.unlink(missing_ok=True)
    return result


@router.get("/reports")
def list_reports(db: Db) -> list[s.ReportOut]:
    counts = select(AffiliateRecord.report_id, func.count()).where(AffiliateRecord.is_current)
    current = {i: n for i, n in db.execute(counts.group_by(AffiliateRecord.report_id))}
    result = []
    for report in reports.list_reports(db):
        out = s.ReportOut.model_validate(report)
        out.current_rows = current.get(report.id, 0)
        result.append(out)
    return result


class StatusesIn(s.Input):
    upload_id: str
    column: str


@router.post("/import/statuses")
def report_statuses(body: StatusesIn, db: Db) -> list[dict[str, Any]]:
    """Status wording of an uploaded file, after the user picked another status column."""
    _, table = _uploaded(body.upload_id, {"status": body.column}, reports.REPORT_FIELDS["orders"])
    return reports.status_wordings(table, {"status": body.column})


@router.post("/reports/import")
def import_report(body: s.ReportImportIn, db: Db) -> dict[str, Any]:
    path, table = _uploaded(body.upload_id, body.mapping, reports.REPORT_FIELDS[body.kind])
    result = reports.import_report(
        db,
        table,
        body.mapping,
        kind=body.kind,
        network=body.network,
        filename=body.filename,
        currency=body.currency,
        status_map=dict(body.status_map),
        file_sha256=sha256_file(path),
    )
    path.unlink(missing_ok=True)
    return result


@router.delete("/reports/{report_id}", status_code=204)
def delete_report(report_id: int, db: Db) -> None:
    """Same as reverting: the rows stop counting but stay on record."""
    reports.set_reverted(db, report_id, True)


@router.post("/reports/{report_id}/revert")
def revert_report(report_id: int, db: Db) -> s.ReportOut:
    return s.ReportOut.model_validate(reports.set_reverted(db, report_id, True))


@router.post("/reports/{report_id}/restore")
def restore_report(report_id: int, db: Db) -> s.ReportOut:
    return s.ReportOut.model_validate(reports.set_reverted(db, report_id, False))


@router.get("/analytics")
def analytics(
    db: Db,
    since: UtcInput | None = None,
    until: UtcInput | None = None,
    network: str = "",
    product_id: int | None = None,
    sub_id: str = "",
    currency: str = "",
) -> dict[str, Any]:
    return reports.analytics(db, since, until, network, product_id, sub_id, currency)


@router.get("/manual-tasks")
def manual_tasks(db: Db, done: bool = False) -> list[dict[str, Any]]:
    """Published posts with steps that only Facebook's own interface offers, or a comment needing attention."""
    query = select(PublishingJob).where(PublishingJob.status.in_([workflow.PUBLISHED, workflow.UPLOADED_PRIVATE]))
    if done:
        query = query.where(PublishingJob.manual_status == "done")
    else:
        query = query.where(
            or_(PublishingJob.manual_status == "todo", PublishingJob.comment_status.in_(["failed", "unknown"]))
        )
    jobs = list(db.scalars(query.order_by(PublishingJob.published_at.desc()).limit(100)))
    result = []
    for job, out in zip(jobs, jobs_out(db, jobs), strict=True):
        payload = db.get_one(ApprovalSnapshot, job.snapshot_id).payload
        result.append(
            {
                "job": out,
                "products": links_for(payload, job.account_id),
                "needs_product_tag": payload.get("needs_product_tag", False),
                "needs_paid_partnership": payload.get("needs_paid_partnership", False),
                "comment": compose_comment(payload, job.account_id),
            }
        )
    return result


@router.get("/campaigns/{campaign_id}")
def campaign_overview(campaign_id: str, db: Db) -> dict[str, Any]:
    """Everything linked to one campaign on every platform. Money comes only from imported reports."""
    return campaigns.overview(db, campaign_id)


@router.get("/products/{product_id}/links")
def product_links(product_id: int, db: Db) -> dict[str, Any]:
    return campaigns.product_links(db, product_id)
