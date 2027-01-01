"""Niches, references and the idea backlog, with the plan that leads to the existing calendar.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from collections import Counter
from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import fold, matches
from app.core.errors import Invalid, NotFound
from app.models import (
    AffiliateProduct,
    AnalyticsSnapshot,
    Base,
    Idea,
    Niche,
    PublishHistory,
    Reference,
    SocialAccount,
    Video,
)
from app.services.content import get_or_create_content, update_content
from app.services.settings import load_settings

# Chosen by the user. From review on, the stage is read from the linked video.
MANUAL_STAGES = ("idea", "research", "script", "media_ready", "editing")
STAGES = {
    "idea": "Ý tưởng",
    "research": "Nghiên cứu",
    "script": "Kịch bản",
    "media_ready": "Có tư liệu",
    "editing": "Đang dựng",
    "review": "Chờ duyệt",
    "approved": "Đã duyệt",
    "scheduled": "Đã lên lịch",
    "published": "Đã đăng",
    "measured": "Đã có số liệu",
}
_FROM_VIDEO = {
    "awaiting_approval": "review",
    "approved": "approved",
    "scheduled": "scheduled",
    "remote_scheduled": "scheduled",
    "uploading": "scheduled",
    "platform_processing": "scheduled",
    "uploaded_private": "scheduled",
    "failed": "scheduled",
    "needs_review": "scheduled",
    "missed": "scheduled",
    "published": "published",
}
_PROBLEMS = {"failed", "needs_review", "missed"}
_PRIORITY = {"high": 0, "normal": 1, "low": 2}


def get(session: Session, model: type[Any], item_id: int) -> Any:
    found = session.get(model, item_id)
    if found is None:
        raise NotFound("Không tìm thấy mục này.")
    return found


def _check(session: Session, values: dict[str, Any]) -> None:
    for key, model, label in (
        ("niche_id", Niche, "ngách"),
        ("account_id", SocialAccount, "tài khoản"),
        ("video_id", Video, "video"),
    ):
        if values.get(key) is not None and session.get(model, values[key]) is None:
            raise Invalid(f"Không tìm thấy {label} đã chọn.")
    for key, listed, label in (("product_ids", AffiliateProduct, "sản phẩm"), ("account_ids", SocialAccount, "kênh")):
        wanted = set(values.get(key) or [])
        if wanted and len(list(session.scalars(select(listed.id).where(listed.id.in_(wanted))))) != len(wanted):
            raise Invalid(f"Có {label} không tồn tại.")
    campaign = values.get("campaign_id")
    if campaign and campaign not in {c.id for c in load_settings(session).affiliate_campaigns}:
        raise Invalid("Không tìm thấy chiến dịch đã chọn.")


def create(session: Session, model: type[Any], items: list[dict[str, Any]]) -> list[Any]:
    """All or nothing."""
    for values in items:
        _check(session, values)
    rows = [model(**values) for values in items]
    session.add_all(rows)
    session.commit()
    return rows


def update(session: Session, row: Base, changes: dict[str, Any]) -> Any:
    _check(session, changes)
    for key, value in changes.items():
        setattr(row, key, value)
    session.commit()
    return row


def delete(session: Session, row: Base) -> None:
    session.delete(row)
    session.commit()


def list_references(session: Session, niche_id: int | None, kind: str, tag: str, search: str) -> list[Reference]:
    query = select(Reference).order_by(Reference.id.desc())
    if niche_id:
        query = query.where(Reference.niche_id == niche_id)
    if kind:
        query = query.where(Reference.kind == kind)
    if search.strip():
        columns = (Reference.name, Reference.topic, Reference.hook, Reference.lesson, Reference.notes)
        query = query.where(matches(search, *columns))
    return [r for r in session.scalars(query) if not tag or fold(tag) in map(fold, r.tags)]


# Ideas


def view_ideas(session: Session, ideas: list[Idea]) -> list[dict[str, Any]]:
    """Ideas with the stage their video has really reached."""
    ids = {i.video_id for i in ideas if i.video_id}
    videos = {v.id: v for v in session.scalars(select(Video).where(Video.id.in_(ids)))}
    measured = set(
        session.scalars(
            select(PublishHistory.video_id)
            .join(AnalyticsSnapshot, AnalyticsSnapshot.history_id == PublishHistory.id)
            .where(PublishHistory.video_id.in_(ids))
        )
    )
    result = []
    for idea in ideas:
        video = videos.get(idea.video_id or 0)
        stage, derived = idea.stage, False
        if video is not None:
            stage, derived = _FROM_VIDEO.get(video.status, "editing"), True
            if stage == "published" and video.id in measured:
                stage = "measured"
        row = {c.name: getattr(idea, c.name) for c in Idea.__table__.columns}
        result.append(
            {
                **row,
                "stage": stage,
                "stage_derived": derived,
                "problem": bool(video and video.status in _PROBLEMS),
                "video_name": video.name if video else "",
            }
        )
    return result


def list_ideas(session: Session, **f: Any) -> list[dict[str, Any]]:
    query = select(Idea).where(Idea.archived == f["archived"])
    for key in ("platform", "account_id", "niche_id", "campaign_id", "series"):
        if f.get(key):
            query = query.where(getattr(Idea, key) == f[key])
    if f.get("since"):
        query = query.where(Idea.planned_on >= f["since"])
    if f.get("until"):
        query = query.where(Idea.planned_on <= f["until"])
    if f.get("search"):
        query = query.where(matches(f["search"], Idea.title, Idea.topic, Idea.hook, Idea.notes, Idea.series))
    rows = view_ideas(session, list(session.scalars(query)))
    if f.get("product_id"):
        rows = [r for r in rows if f["product_id"] in r["product_ids"]]
    if f.get("stage"):
        rows = [r for r in rows if r["stage"] == f["stage"]]
    rows.sort(key=lambda r: (r["planned_on"] or date.max, _PRIORITY.get(r["priority"], 1), -r["id"]))
    return rows


def link_video(session: Session, idea_id: int, video_id: int | None, copy_text: bool) -> Idea:
    """Attach a video. `copy_text` fills empty content fields and never replaces what the user wrote."""
    idea: Idea = get(session, Idea, idea_id)
    if video_id is not None:
        get(session, Video, video_id)
    idea.video_id = video_id
    session.commit()
    if video_id is not None and copy_text:
        content = get_or_create_content(session, video_id)
        wanted = {"topic": idea.topic or idea.title, "hook": idea.hook, "notes": idea.notes}
        changes: dict[str, Any] = {k: v for k, v in wanted.items() if v and not getattr(content, k)}
        if content.title == session.get_one(Video, video_id).name:
            changes["title"] = idea.title
        if idea.product_ids and not _has_products(session, video_id):
            known = session.scalars(select(AffiliateProduct.id).where(AffiliateProduct.id.in_(idea.product_ids)))
            changes["product_ids"] = list(known)
        if idea.account_id and not content.target_account_ids:
            changes["target_account_ids"] = [idea.account_id]
        update_content(session, content, changes)
    return idea


def _has_products(session: Session, video_id: int) -> bool:
    from app.services.affiliate import products_of

    return bool(products_of(session, video_id))


def propose_plan(
    session: Session, start: date, days: int, weekdays: list[int], per_day: int, idea_ids: list[int]
) -> dict[str, Any]:
    """Spread undated ideas over the chosen weekdays. A proposal only: nothing is saved or scheduled."""
    end = start + timedelta(days=days - 1)
    query = select(Idea).where(Idea.archived.is_(False), Idea.planned_on.is_(None))
    if idea_ids:
        query = query.where(Idea.id.in_(idea_ids))
    waiting = [
        r for r in view_ideas(session, list(session.scalars(query))) if r["stage"] not in {"published", "measured"}
    ]
    waiting.sort(key=lambda r: (_PRIORITY.get(r["priority"], 1), r["deadline"] or date.max, r["series"], r["id"]))
    taken = Counter(
        session.scalars(
            select(Idea.planned_on).where(Idea.archived.is_(False), Idea.planned_on >= start, Idea.planned_on <= end)
        )
    )
    free: list[date] = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        if day.weekday() in weekdays:
            free += [day] * max(per_day - taken[day], 0)
    # Episodes of one series keep their order because a stable queue fills the days in order.
    series: dict[str, list[dict[str, Any]]] = {}
    for row in waiting:
        if row["series"]:
            series.setdefault(row["series"], []).append(row)
    for rows in series.values():
        rows.sort(key=lambda r: (r["episode"] is None, r["episode"] or 0, r["id"]))
    queues = {name: iter(rows) for name, rows in series.items()}
    ordered = [next(queues[r["series"]]) if r["series"] else r for r in waiting]
    placed = list(zip(ordered, free, strict=False))
    return {
        "items": [{"idea_id": r["id"], "title": r["title"], "planned_on": d} for r, d in placed],
        "left_over": len(ordered) - len(placed),
        "free_slots": len(free) - len(placed),
        "until": end,
        "late": [r["id"] for r, d in placed if r["deadline"] and d > r["deadline"]],
    }


def apply_plan(session: Session, items: list[dict[str, Any]]) -> int:
    for item in items:
        idea: Idea = get(session, Idea, item["idea_id"])
        idea.planned_on = item["planned_on"]
    session.commit()
    return len(items)
