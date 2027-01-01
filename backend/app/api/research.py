"""Research, ideas, planning and AI tasks.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as s
from app.core.db import get_session
from app.models import Idea, Niche, Reference
from app.services import ai_tasks
from app.services import research as service

router = APIRouter(prefix="/api", tags=["research"])
Db = Annotated[Session, Depends(get_session)]
Text = Annotated[str, Query(max_length=300)]


@router.get("/niches")
def niches(db: Db) -> list[s.NicheOut]:
    return [s.NicheOut.model_validate(n) for n in db.scalars(select(Niche).order_by(Niche.name))]


@router.post("/niches", status_code=201)
def create_niche(body: s.NicheIn, db: Db) -> s.NicheOut:
    return s.NicheOut.model_validate(service.create(db, Niche, [body.model_dump()])[0])


@router.put("/niches/{item_id}")
def save_niche(item_id: int, body: s.NicheIn, db: Db) -> s.NicheOut:
    return s.NicheOut.model_validate(service.update(db, service.get(db, Niche, item_id), body.model_dump()))


@router.delete("/niches/{item_id}", status_code=204)
def delete_niche(item_id: int, db: Db) -> None:
    service.delete(db, service.get(db, Niche, item_id))


@router.get("/references")
def references(
    db: Db, niche_id: int | None = None, kind: Text = "", tag: Text = "", search: Text = ""
) -> list[s.ReferenceOut]:
    return [s.ReferenceOut.model_validate(r) for r in service.list_references(db, niche_id, kind, tag, search)]


@router.post("/references", status_code=201)
def create_reference(body: s.ReferenceIn, db: Db) -> s.ReferenceOut:
    return s.ReferenceOut.model_validate(service.create(db, Reference, [body.model_dump()])[0])


@router.put("/references/{item_id}")
def save_reference(item_id: int, body: s.ReferenceIn, db: Db) -> s.ReferenceOut:
    row = service.update(db, service.get(db, Reference, item_id), body.model_dump())
    return s.ReferenceOut.model_validate(row)


@router.delete("/references/{item_id}", status_code=204)
def delete_reference(item_id: int, db: Db) -> None:
    service.delete(db, service.get(db, Reference, item_id))


def idea_out(db: Session, idea: Idea) -> dict[str, Any]:
    return service.view_ideas(db, [idea])[0]


@router.get("/ideas")
def ideas(
    db: Db,
    platform: Text = "",
    account_id: int | None = None,
    niche_id: int | None = None,
    product_id: int | None = None,
    campaign_id: Text = "",
    series: Text = "",
    stage: Text = "",
    search: Text = "",
    since: date | None = None,
    until: date | None = None,
    archived: bool = False,
) -> dict[str, Any]:
    items = service.list_ideas(
        db,
        platform=platform,
        account_id=account_id,
        niche_id=niche_id,
        product_id=product_id,
        campaign_id=campaign_id,
        series=series,
        stage=stage,
        search=search.strip(),
        since=since,
        until=until,
        archived=archived,
    )
    names = db.scalars(select(Idea.series).where(Idea.series != "").distinct())
    return {"items": items, "stages": service.STAGES, "manual_stages": service.MANUAL_STAGES, "series": sorted(names)}


@router.post("/ideas", status_code=201)
def create_ideas(body: s.IdeasIn, db: Db) -> list[dict[str, Any]]:
    """One idea or a reviewed batch. All or nothing."""
    return service.view_ideas(db, service.create(db, Idea, [i.model_dump() for i in body.items]))


@router.post("/ideas/plan")
def propose_plan(body: s.PlanIn, db: Db) -> dict[str, Any]:
    return service.propose_plan(db, body.start, body.days, body.weekdays, body.per_day, body.idea_ids)


@router.post("/ideas/plan/apply")
def apply_plan(body: s.PlanApplyIn, db: Db) -> dict[str, int]:
    """Writes planned dates only. Posts are still scheduled one by one from approved content."""
    return {"saved": service.apply_plan(db, [i.model_dump() for i in body.items])}


@router.patch("/ideas/{item_id}")
def update_idea(item_id: int, body: s.IdeaUpdate, db: Db) -> dict[str, Any]:
    nullable = {"account_id", "niche_id", "episode", "planned_on", "deadline"}
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None or k in nullable}
    return idea_out(db, service.update(db, service.get(db, Idea, item_id), changes))


@router.post("/ideas/{item_id}/video")
def link_video(item_id: int, body: s.IdeaVideoIn, db: Db) -> dict[str, Any]:
    return idea_out(db, service.link_video(db, item_id, body.video_id, body.copy_text))


@router.delete("/ideas/{item_id}", status_code=204)
def delete_idea(item_id: int, db: Db) -> None:
    service.delete(db, service.get(db, Idea, item_id))


# AI tasks


@router.get("/ai/tasks")
def tasks() -> list[dict[str, Any]]:
    return ai_tasks.catalog()


@router.post("/ai/tasks/{task_id}/prompt")
def task_prompt(task_id: str, body: s.TaskPromptIn, db: Db) -> dict[str, Any]:
    return ai_tasks.build_prompt(db, task_id, **body.model_dump())


@router.post("/ai/tasks/{task_id}/answer")
def task_answer(task_id: str, body: s.TaskAnswerIn, db: Db) -> dict[str, Any]:
    """Check an answer from any AI. Saves nothing."""
    return ai_tasks.read_answer(db, task_id, body.text, body.video_id)
