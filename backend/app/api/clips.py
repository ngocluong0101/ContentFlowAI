"""Clips of a video and brand kits.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as s
from app.core.db import get_session
from app.models import BrandKit, Clip
from app.services import clips as service
from app.services.videos import enqueue_analysis

router = APIRouter(prefix="/api", tags=["clips"])
Db = Annotated[Session, Depends(get_session)]


def clip_out(db: Session, clip: Clip) -> s.ClipOut:
    return s.ClipOut.model_validate(service.view(db, clip))


@router.get("/videos/{video_id}/clips")
def list_clips(video_id: int, db: Db) -> list[s.ClipOut]:
    return [clip_out(db, c) for c in service.list_clips(db, video_id)]


@router.post("/videos/{video_id}/clips", status_code=201)
def create_clips(video_id: int, body: s.ClipsIn, db: Db) -> list[s.ClipOut]:
    return [clip_out(db, c) for c in service.create_clips(db, video_id, [c.model_dump() for c in body.clips])]


@router.post("/videos/{video_id}/analyse", status_code=202)
def analyse(video_id: int, db: Db) -> s.TaskOut:
    """Measure silences and scene changes in the background."""
    return s.TaskOut.model_validate(enqueue_analysis(db, video_id))


@router.get("/videos/{video_id}/clip-suggestions")
def suggestions(
    video_id: int,
    db: Db,
    target: Annotated[float, Query(ge=5, le=600)] = 30,
    limit: Annotated[int, Query(ge=1, le=20)] = 6,
) -> dict[str, Any]:
    return service.suggestions(db, video_id, target, limit)


@router.get("/videos/{video_id}/clip-prompt")
def clip_prompt(
    video_id: int,
    db: Db,
    count: Annotated[int, Query(ge=1, le=20)] = 5,
    seconds: Annotated[int, Query(ge=5, le=600)] = 30,
    wish: Annotated[str, Query(max_length=1000)] = "",
) -> dict[str, Any]:
    """A prompt for any AI, local or not. It holds only the transcript and the user's wish."""
    return service.build_prompt(db, video_id, count, seconds, wish)


@router.post("/videos/{video_id}/clip-answer")
def clip_answer(video_id: int, body: s.ClipAnswerIn, db: Db) -> dict[str, Any]:
    """Check an AI answer and return proposals. Saves nothing."""
    return service.read_answer(db, video_id, body.text)


@router.post("/clips/render", status_code=202)
def render(body: s.Ids, db: Db) -> list[s.ClipOut]:
    return [clip_out(db, c) for c in service.enqueue_renders(db, body.ids)]


@router.patch("/clips/{clip_id}")
def update_clip(clip_id: int, body: s.ClipUpdate, db: Db) -> s.ClipOut:
    changes = body.model_dump(exclude_unset=True)
    changes = {k: v for k, v in changes.items() if v is not None or k == "brand_kit_id"}
    return clip_out(db, service.update_clip(db, clip_id, changes))


@router.delete("/clips/{clip_id}", status_code=204)
def delete_clip(clip_id: int, db: Db) -> None:
    service.delete_clip(db, clip_id)


@router.post("/clips/{clip_id}/split")
def split_clip(clip_id: int, body: s.SplitIn, db: Db) -> list[s.ClipOut]:
    return [clip_out(db, c) for c in service.split_clip(db, clip_id, body.at)]


@router.get("/brand-kits")
def list_kits(db: Db) -> list[s.BrandKitOut]:
    return [s.BrandKitOut.model_validate(k) for k in db.scalars(select(BrandKit).order_by(BrandKit.name))]


@router.post("/brand-kits", status_code=201)
def create_kit(body: s.BrandKitIn, db: Db) -> s.BrandKitOut:
    return s.BrandKitOut.model_validate(service.save_kit(db, BrandKit(), body.model_dump()))


@router.put("/brand-kits/{kit_id}")
def update_kit(kit_id: int, body: s.BrandKitIn, db: Db) -> s.BrandKitOut:
    return s.BrandKitOut.model_validate(service.save_kit(db, service.get_kit(db, kit_id), body.model_dump()))


@router.delete("/brand-kits/{kit_id}", status_code=204)
def delete_kit(kit_id: int, db: Db) -> None:
    db.delete(service.get_kit(db, kit_id))
    db.commit()
