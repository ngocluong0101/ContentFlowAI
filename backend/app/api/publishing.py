"""Accounts, the publishing queue, history and analytics.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import schemas as s
from app.core.db import get_session, matches
from app.core.time import UtcInput
from app.integrations.facebook.publisher import COMMENT_PERMISSION, INSIGHT_PERMISSION, REQUIRED_PERMISSIONS
from app.integrations.registry import PLATFORMS
from app.models import ContentProject, PublishHistory, PublishingJob, SocialAccount
from app.services import accounts, analytics, jobs

router = APIRouter(prefix="/api", tags=["publishing"])
Db = Annotated[Session, Depends(get_session)]


def account_out(account: SocialAccount) -> s.AccountOut:
    data = {c.name: getattr(account, c.name) for c in SocialAccount.__table__.columns}
    return s.AccountOut(**data, missing_permissions=accounts.missing_permissions(account))


def jobs_out(db: Session, items: list[PublishingJob]) -> list[s.JobOut]:
    names = {a.id: a.name for a in db.scalars(select(SocialAccount))}
    ids = {j.content_id for j in items}
    contents = {c.id: c for c in db.scalars(select(ContentProject).where(ContentProject.id.in_(ids)))}
    result = []
    for job in items:
        out = s.JobOut.model_validate(job)
        content = contents[job.content_id]
        out.page_name, out.video_id, out.title = names.get(job.account_id, ""), content.video_id, content.title
        result.append(out)
    return result


def job_out(db: Session, job: PublishingJob) -> s.JobOut:
    return jobs_out(db, [job])[0]


@router.get("/platforms")
def platforms() -> list[dict[str, Any]]:
    return [vars(p) for p in PLATFORMS]


@router.get("/accounts/facebook")
def list_accounts(db: Db) -> dict[str, Any]:
    return {
        "items": [account_out(a) for a in accounts.list_accounts(db)],
        "required_permissions": REQUIRED_PERMISSIONS,
        "insight_permission": INSIGHT_PERMISSION,
        "comment_permission": COMMENT_PERMISSION,
    }


@router.post("/accounts/facebook/discover")
def discover(body: s.DiscoverIn, db: Db) -> list[s.DiscoveredPage]:
    """List Pages behind a user token. Tokens are never returned."""
    pages = accounts.discover_pages(db, body.token)
    return [
        s.DiscoveredPage(id=p.id, name=p.name, avatar_url=p.avatar_url, tasks=p.tasks, has_token=bool(p.token))
        for p in pages
    ]


@router.post("/accounts/facebook/connect", status_code=201)
def connect(body: s.ConnectIn, db: Db) -> list[s.AccountOut]:
    return [account_out(a) for a in accounts.connect(db, body.token, body.token_type, body.page_ids)]


@router.post("/accounts/facebook/{account_id}/test")
def test_account(account_id: int, db: Db) -> s.AccountOut:
    return account_out(accounts.test_account(db, account_id))


@router.patch("/accounts/facebook/{account_id}")
def update_account(account_id: int, body: s.AccountUpdate, db: Db) -> s.AccountOut:
    return account_out(accounts.update_account(db, account_id, body.model_dump(exclude_none=True)))


@router.post("/accounts/facebook/{account_id}/disconnect")
def disconnect(account_id: int, db: Db) -> s.AccountOut:
    return account_out(accounts.disconnect(db, account_id))


@router.get("/jobs")
def list_jobs(
    db: Db,
    status: str = "",
    account_id: int | None = None,
    content_id: int | None = None,
    since: UtcInput | None = None,
    until: UtcInput | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=500)] = 50,
) -> s.Page[s.JobOut]:
    query = select(PublishingJob)
    if status:
        query = query.where(PublishingJob.status.in_(status.split(",")))
    if account_id is not None:
        query = query.where(PublishingJob.account_id == account_id)
    if content_id is not None:
        query = query.where(PublishingJob.content_id == content_id)
    if since is not None:
        query = query.where(PublishingJob.scheduled_at >= since)
    if until is not None:
        query = query.where(PublishingJob.scheduled_at < until)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    query = query.order_by(PublishingJob.scheduled_at.desc(), PublishingJob.id.desc())
    items = list(db.scalars(query.offset((page - 1) * page_size).limit(page_size)))
    return s.Page(items=jobs_out(db, items), total=total, page=page, page_size=page_size)


@router.post("/jobs/schedule", status_code=201)
def schedule(body: s.JobIn, db: Db) -> s.JobOut:
    return job_out(db, jobs.create_job(db, **body.model_dump()))


@router.post("/jobs/schedule-bulk", status_code=201)
def schedule_bulk(body: s.BulkJobsIn, db: Db) -> list[s.JobOut]:
    """All or nothing. The error names the first rejected item."""
    return jobs_out(db, jobs.create_many(db, [i.model_dump() for i in body.items]))


@router.post("/publishing/facebook", status_code=201)
def publish_now(body: s.PublishNowIn, db: Db) -> list[s.JobOut]:
    """Queue for immediate publishing. Requires approved content and `confirm: true`."""
    items = [
        {
            "content_id": body.content_id,
            "account_id": account_id,
            "mode": "now",
            "scheduled_at": None,
            "allow_repost": body.allow_repost,
        }
        for account_id in dict.fromkeys(body.account_ids)
    ]
    return jobs_out(db, jobs.create_many(db, items))


@router.post("/jobs/preflight")
def preflight(body: s.PreflightIn, db: Db) -> dict[str, Any]:
    """Dry run. Writes nothing and never contacts Facebook."""
    return jobs.preflight(db, body.content_id, body.account_id, body.scheduled_at, body.allow_repost)


@router.get("/jobs/{job_id}")
def get_job(job_id: int, db: Db) -> dict[str, Any]:
    job = jobs.get_job(db, job_id)
    attempts = [s.AttemptOut.model_validate(a) for a in jobs.attempts(db, job_id)]
    return {"job": job_out(db, job), "attempts": attempts}


@router.post("/jobs/{job_id}/reschedule")
def reschedule(job_id: int, body: s.RescheduleIn, db: Db) -> s.JobOut:
    return job_out(db, jobs.reschedule(db, job_id, body.scheduled_at, body.allow_repost))


@router.post("/jobs/{job_id}/activate")
def activate(job_id: int, db: Db) -> s.JobOut:
    return job_out(db, jobs.activate_draft(db, job_id))


@router.post("/jobs/{job_id}/cancel")
def cancel(job_id: int, db: Db) -> s.JobOut:
    return job_out(db, jobs.cancel(db, job_id))


@router.post("/jobs/{job_id}/retry")
def retry(job_id: int, db: Db) -> s.JobOut:
    return job_out(db, jobs.retry(db, job_id))


@router.post("/jobs/{job_id}/pause")
def pause(job_id: int, db: Db) -> s.JobOut:
    return job_out(db, jobs.set_paused(db, job_id, True))


@router.post("/jobs/{job_id}/resume")
def resume(job_id: int, db: Db) -> s.JobOut:
    return job_out(db, jobs.set_paused(db, job_id, False))


@router.post("/jobs/{job_id}/comment/retry")
def retry_comment(job_id: int, body: s.CommentRetryIn, db: Db) -> s.JobOut:
    return job_out(db, jobs.retry_comment(db, job_id, body.checked))


@router.post("/jobs/{job_id}/comment/close")
def close_comment(job_id: int, db: Db) -> s.JobOut:
    """The user handled the comment by hand."""
    return job_out(db, jobs.close_comment(db, job_id))


@router.post("/jobs/{job_id}/manual")
def manual_done(job_id: int, body: s.DoneIn, db: Db) -> s.JobOut:
    return job_out(db, jobs.set_manual_done(db, job_id, body.done))


@router.post("/jobs/{job_id}/duplicate", status_code=201)
def duplicate(job_id: int, body: s.DuplicateIn, db: Db) -> s.JobOut:
    return job_out(db, jobs.duplicate(db, job_id, body.scheduled_at))


@router.get("/publishing/history")
def history(
    db: Db,
    search: str = "",
    account_id: int | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 25,
) -> s.Page[s.HistoryOut]:
    query = select(PublishHistory)
    if account_id is not None:
        query = query.where(PublishHistory.account_id == account_id)
    if search:
        query = query.where(matches(search, PublishHistory.title))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    query = query.order_by(PublishHistory.published_at.desc())
    items = db.scalars(query.offset((page - 1) * page_size).limit(page_size))
    return s.Page(items=[s.HistoryOut.model_validate(h) for h in items], total=total, page=page, page_size=page_size)


@router.get("/analytics")
def get_analytics(
    db: Db, account_id: int | None = None, since: UtcInput | None = None, until: UtcInput | None = None
) -> dict[str, Any]:
    rows = analytics.latest_rows(db, account_id, since, until)
    ages = analytics.at_milestones(db, rows)
    for row in rows:
        row["at_age"] = ages[row["history_id"]]
    return {"metrics": analytics.METRICS, "items": rows, "trend": analytics.trend(db, [r["history_id"] for r in rows])}


@router.post("/analytics/sync")
def sync_analytics(db: Db, before_id: int | None = None) -> dict[str, Any]:
    """One batch of up to 50 posts. Repeat with `before_id=next_id` until `next_id` is null."""
    return analytics.sync(db, before_id)


@router.get("/analytics/export.csv")
def export_analytics(
    db: Db, account_id: int | None = None, since: UtcInput | None = None, until: UtcInput | None = None
) -> Response:
    text = analytics.to_csv(db, analytics.latest_rows(db, account_id, since, until))
    headers = {"Content-Disposition": 'attachment; filename="contentflow-analytics.csv"'}
    return Response(text, media_type="text/csv; charset=utf-8", headers=headers)
