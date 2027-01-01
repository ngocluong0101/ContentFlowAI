"""Content projects, contexts, approval and manual export.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import schemas as s
from app.core.db import get_session
from app.core.errors import Invalid, NotFound
from app.integrations.registry import get_publisher
from app.integrations.youtube.publisher import check_post
from app.models import ContentContext, ContentProject, SocialAccount, Video, VideoVersion
from app.services import content as service
from app.services.affiliate import link_issues, products_of
from app.services.settings import load_settings
from app.services.storage import download_name, existing_file

router = APIRouter(prefix="/api", tags=["content"])
Db = Annotated[Session, Depends(get_session)]


def _facebook_target(db: Session, content: ContentProject) -> int | None:
    """The comment preview belongs to a platform on which the app comments."""
    targets = content.target_account_ids
    found = db.scalar(
        select(SocialAccount.id).where(SocialAccount.id.in_(targets), SocialAccount.platform == "facebook").limit(1)
    )
    return found or next(iter(targets), None)


def content_out(db: Session, content: ContentProject) -> s.ContentOut:
    out = s.ContentOut.model_validate(content)
    if content.status == "approved" and (snapshot := service.current_snapshot(db, content)):
        out.snapshot = s.SnapshotOut.model_validate(snapshot)
    payload = service.build_payload(db, content)
    products = products_of(db, content.video_id)
    out.product_ids = [p.id for p in products]
    out.comment_preview = service.compose_comment(payload, _facebook_target(db, content))
    accounts = {a.id: a for a in db.scalars(select(SocialAccount))}
    version_name = load_settings(db).graph_api_version
    for account_id in content.target_account_ids or [None]:
        post = service.compose_post(payload, account_id)
        account = accounts.get(account_id) if account_id else None
        platform = account.platform if account else "facebook"
        own = content.page_overrides.get(str(account_id), {}).get("version_id")
        version = db.get(VideoVersion, own or content.version_id)
        found = get_publisher(platform, version_name).validate(service.media_facts(version)) if version else []
        found += check_post(post) if platform == "youtube" else []
        issues = [{"level": i.level, "message": i.message} for i in found]
        name = account.name if account else ""
        out.previews.append(
            s.PostPreview(
                account_id=account_id,
                page_name=name,
                platform=platform,
                title=post.title,
                text=post.text,
                issues=issues,
            )
        )
        prefix = f"{name}: " if len(content.target_account_ids) > 1 else ""
        out.issues += [{"level": i.level, "message": prefix + i.message} for i in found]
    written = "\n".join(
        [content.caption, content.cta, *(o.get("caption", "") for o in content.page_overrides.values())]
    )
    stored = [x for page in content.target_account_ids or [None] for x in service.links_for(payload, page)]
    out.issues += [{"level": "warning", "message": m} for m in link_issues(written, stored)]
    if service.is_affiliate(payload) and any(not p.is_active for p in products):
        out.issues.append({"level": "warning", "message": "Có sản phẩm đã ngừng dùng trong bài này."})
    return out


@router.get("/content")
def list_content(
    db: Db,
    status: str = "",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
) -> dict[str, Any]:
    """Compact list for the bulk scheduling dialog."""
    from sqlalchemy import func

    query = select(ContentProject, Video).join(Video, Video.id == ContentProject.video_id)
    if status:
        query = query.where(ContentProject.status.in_(status.split(",")))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(
        query.order_by(ContentProject.updated_at.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    items = [
        {
            "id": c.id,
            "video_id": v.id,
            "video_name": v.name,
            "title": c.title,
            "status": c.status,
            "duration": v.duration,
            "target_account_ids": c.target_account_ids,
            "has_thumbnail": v.thumbnail_path is not None,
        }
        for c, v in rows
    ]
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post("/videos/{video_id}/content")
def open_content(video_id: int, db: Db) -> s.ContentOut:
    """Return the video's content project, creating it on first use."""
    return content_out(db, service.get_or_create_content(db, video_id))


@router.get("/content/{content_id}")
def get_content(content_id: int, db: Db) -> s.ContentOut:
    return content_out(db, service.get_content(db, content_id))


@router.patch("/content/{content_id}")
def update_content(content_id: int, body: s.ContentUpdate, db: Db) -> s.ContentOut:
    changes = body.model_dump(exclude_unset=True)
    if any(v is None for k, v in changes.items() if k != "prompt_template_id"):
        raise Invalid("Giá trị không được để trống kiểu null.")
    return content_out(db, service.update_content(db, service.get_content(db, content_id), changes))


@router.post("/content/{content_id}/status")
def set_status(content_id: int, body: s.ContentStatusIn, db: Db) -> s.ContentOut:
    return content_out(db, service.set_draft_status(db, service.get_content(db, content_id), body.status))


@router.post("/content/{content_id}/approve")
def approve(content_id: int, body: s.ApproveIn, db: Db) -> s.ContentOut:
    """`revision` is the one the user looked at; a newer one is rejected."""
    content = service.get_content(db, content_id)
    service.approve(db, content, body.revision)
    return content_out(db, content)


@router.post("/content/{content_id}/export")
def export(content_id: int, db: Db) -> dict[str, str]:
    """Build a ZIP for posting by hand. Nothing is marked as published."""
    relative = service.export_content(db, service.get_content(db, content_id))
    return {"url": f"/api/content/{content_id}/export/{relative.rsplit('/', 1)[-1]}"}


@router.get("/content/{content_id}/export/{name}")
def download_export(content_id: int, name: str, db: Db) -> FileResponse:
    content = service.get_content(db, content_id)
    video = db.get_one(Video, content.video_id)
    if "/" in name or "\\" in name or not name.endswith(".zip"):
        raise NotFound("Không tìm thấy tệp xuất.")
    return FileResponse(existing_file(f"exports/{name}"), filename=download_name(video.name, ".zip"))


@router.get("/contexts")
def list_contexts(
    db: Db, video_id: int | None = None, account_id: int | None = None, scope: str = ""
) -> list[s.ContextOut]:
    query = select(ContentContext).order_by(ContentContext.id.desc())
    if scope:
        query = query.where(ContentContext.scope == scope)
    if video_id is not None:
        query = query.where(ContentContext.video_id == video_id)
    if account_id is not None:
        query = query.where(ContentContext.account_id == account_id)
    return [s.ContextOut.model_validate(c) for c in db.scalars(query)]


def _context_values(db: Session, body: s.ContextIn) -> dict[str, Any]:
    if body.scope == "video" and (body.video_id is None or db.get(Video, body.video_id) is None):
        raise Invalid("Hãy chọn video cho ngữ cảnh này.")
    if body.scope == "page" and (body.account_id is None or db.get(SocialAccount, body.account_id) is None):
        raise Invalid("Hãy chọn Page cho ngữ cảnh này.")
    values = body.model_dump()
    values["video_id"] = body.video_id if body.scope == "video" else None
    values["account_id"] = body.account_id if body.scope == "page" else None
    return values


@router.post("/contexts", status_code=201)
def create_context(body: s.ContextIn, db: Db) -> s.ContextOut:
    context = ContentContext(**_context_values(db, body))
    db.add(context)
    db.commit()
    return s.ContextOut.model_validate(context)


@router.put("/contexts/{context_id}")
def update_context(context_id: int, body: s.ContextIn, db: Db) -> s.ContextOut:
    context = db.get(ContentContext, context_id)
    if context is None:
        raise NotFound("Không tìm thấy ngữ cảnh.")
    for key, value in _context_values(db, body).items():
        setattr(context, key, value)
    db.commit()
    return s.ContextOut.model_validate(context)


@router.delete("/contexts/{context_id}", status_code=204)
def delete_context(context_id: int, db: Db) -> None:
    context = db.get(ContentContext, context_id)
    if context is None:
        raise NotFound("Không tìm thấy ngữ cảnh.")
    db.delete(context)
    db.commit()
