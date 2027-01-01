"""Prompt library, external AI import, and local generation over Server-Sent Events.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app import schemas as s
from app.ai_engine.base import GenerationRequest
from app.ai_engine.ollama import OllamaProvider
from app.ai_engine.result_parser import parse_result
from app.ai_engine.template import VARIABLES, find_variables
from app.core.db import get_session, session_scope
from app.core.errors import AppError, Invalid
from app.core.time import utcnow
from app.models import PromptRun, PromptTemplate, Video
from app.services import prompts as service
from app.services.settings import load_settings

router = APIRouter(prefix="/api", tags=["ai"])
Db = Annotated[Session, Depends(get_session)]


def make_provider(url: str) -> OllamaProvider:
    return OllamaProvider(url)


def prompt_out(template: PromptTemplate) -> s.PromptOut:
    version = service.current_version(template)
    data = {c.name: getattr(template, c.name) for c in PromptTemplate.__table__.columns}
    return s.PromptOut(
        **data, body=version.body, required_variables=version.required_variables, variables=find_variables(version.body)
    )


@router.get("/prompts")
def list_prompts(db: Db, search: str = "", category: str = "", favorite: bool = False) -> list[s.PromptOut]:
    return [prompt_out(t) for t in service.list_templates(db, search, category, favorite)]


@router.get("/prompts/meta")
def prompt_meta() -> dict[str, Any]:
    return {"categories": service.CATEGORIES, "variables": VARIABLES}


@router.post("/prompts", status_code=201)
def create_prompt(body: s.PromptIn, db: Db) -> s.PromptOut:
    return prompt_out(service.create_template(db, **body.model_dump()))


@router.post("/prompts/render")
def render_prompt(body: s.RenderIn, db: Db) -> s.RenderOut:
    """Preview the final prompt. `body` allows previewing unsaved edits."""
    required: list[str] = []
    text = body.body
    if body.template_id is not None:
        version = service.current_version(service.get_template(db, body.template_id))
        required = version.required_variables
        text = text if text is not None else version.body
    if text is None:
        raise Invalid("Hãy chọn prompt hoặc nhập nội dung.")
    result = service.render_prompt(
        db,
        body=text,
        required=required,
        video_id=body.video_id,
        account_id=body.account_id,
        context_ids=body.context_ids,
        product_ids=body.product_ids,
        overrides=body.variables,
    )
    return s.RenderOut.model_validate(result)


@router.get("/prompts/export")
def export_prompts(db: Db, ids: Annotated[list[int] | None, Query()] = None) -> dict[str, Any]:
    return service.export_templates(db, ids)


@router.post("/prompts/import")
def import_prompts(body: s.PromptImport, db: Db) -> dict[str, int]:
    created, skipped = service.import_templates(db, [p.model_dump() for p in body.prompts])
    return {"created": created, "skipped": skipped}


@router.patch("/prompts/{prompt_id}")
def update_prompt(prompt_id: int, body: s.PromptUpdate, db: Db) -> s.PromptOut:
    changes = body.model_dump(exclude_unset=True)
    nullable = {"account_id", "video_id"}
    changes = {k: v for k, v in changes.items() if v is not None or k in nullable}
    return prompt_out(service.update_template(db, prompt_id, changes))


@router.delete("/prompts/{prompt_id}", status_code=204)
def delete_prompt(prompt_id: int, db: Db) -> None:
    db.delete(service.get_template(db, prompt_id))
    db.commit()


@router.post("/prompts/{prompt_id}/duplicate", status_code=201)
def duplicate_prompt(prompt_id: int, db: Db) -> s.PromptOut:
    return prompt_out(service.duplicate_template(db, prompt_id))


@router.get("/prompts/{prompt_id}/versions")
def prompt_versions(prompt_id: int, db: Db) -> list[s.PromptVersionOut]:
    versions = service.get_template(db, prompt_id).versions
    return [s.PromptVersionOut.model_validate(v) for v in reversed(versions)]


@router.post("/prompts/{prompt_id}/versions/{version}/restore")
def restore_version(prompt_id: int, version: int, db: Db) -> s.PromptOut:
    return prompt_out(service.restore_version(db, prompt_id, version))


@router.post("/ai/import-result")
def import_result(body: s.ParseIn) -> s.ParseOut:
    """Parse text from an external AI. Returns a preview only; saving is a separate content update."""
    return s.ParseOut.model_validate(parse_result(body.text))


def _provider() -> OllamaProvider:
    with session_scope() as session:
        return make_provider(load_settings(session).ollama_url)


@router.get("/ai/models")
async def list_models() -> dict[str, Any]:
    """Never fails: an unreachable Ollama is a normal state."""
    provider = await run_in_threadpool(_provider)
    try:
        return {"available": True, "models": await provider.list_models(), "message": "", "hint": ""}
    except AppError as exc:
        return {"available": False, "models": [], "message": exc.message, "hint": exc.hint}


@router.get("/ai/runs")
def list_runs(
    db: Db, video_id: int | None = None, conversation: str = "", limit: Annotated[int, Query(ge=1, le=100)] = 20
) -> list[s.RunOut]:
    query = select(PromptRun).order_by(PromptRun.id.desc()).limit(limit)
    if video_id is not None:
        query = query.where(PromptRun.video_id == video_id)
    if conversation:
        query = query.where(PromptRun.conversation == conversation)
    return [s.RunOut.model_validate(r) for r in db.scalars(query)]


@router.get("/ai/conversations")
def list_conversations(db: Db, limit: Annotated[int, Query(ge=1, le=200)] = 50) -> list[dict[str, Any]]:
    """Saved chats, newest first, named after their first question."""
    group = (
        select(
            PromptRun.conversation,
            func.min(PromptRun.id).label("first"),
            func.max(PromptRun.created_at).label("last_at"),
            func.count().label("turns"),
        )
        .where(PromptRun.conversation != "")
        .group_by(PromptRun.conversation)
        .order_by(func.max(PromptRun.id).desc())
        .limit(limit)
    )
    found = db.execute(group).all()
    first = {r.id: r for r in db.scalars(select(PromptRun).where(PromptRun.id.in_([f.first for f in found])))}
    return [
        {
            "id": f.conversation,
            "title": " ".join(first[f.first].prompt.split())[:80],
            "video_id": first[f.first].video_id,
            "model": first[f.first].model,
            "turns": f.turns,
            "last_at": f.last_at,
        }
        for f in found
    ]


@router.delete("/ai/conversations/{conversation}", status_code=204)
def delete_conversation(conversation: str, db: Db) -> None:
    db.execute(delete(PromptRun).where(PromptRun.conversation == conversation, PromptRun.conversation != ""))
    db.commit()


def _template_version(session: Session, template_id: int | None) -> int | None:
    template = session.get(PromptTemplate, template_id) if template_id else None
    return template.current_version if template else None


@router.post("/ai/runs", status_code=201)
def record_external_run(body: s.RunIn, db: Db) -> s.RunOut:
    if body.video_id is not None and db.get(Video, body.video_id) is None:
        raise Invalid("Video không tồn tại.")
    version = _template_version(db, body.template_id)
    run = PromptRun(
        **{**body.model_dump(), "template_id": body.template_id if version else None},
        template_version=version,
        mode="external",
        status="succeeded" if body.result else "prepared",
        parsed={},
        finished_at=utcnow(),
    )
    db.add(run)
    db.commit()
    return s.RunOut.model_validate(run)


@router.post("/ai/generate")
async def generate(body: s.GenerateIn) -> StreamingResponse:
    """Streams `token`, `done` and `error` events. Closing the connection stops the generation."""

    def prepare() -> tuple[int | None, OllamaProvider, GenerationRequest]:
        with session_scope() as session:
            settings = load_settings(session)
            model = body.model or settings.ollama_model
            if not model:
                raise Invalid("Chưa chọn mô hình.", hint="Chọn một mô hình đã cài trong Ollama.")
            request = GenerationRequest(
                model=model,
                prompt=body.prompt,
                system=settings.ai_system_prompt if body.system is None else body.system,
                temperature=settings.ai_temperature if body.temperature is None else body.temperature,
                json_output=body.json_output,
                context_tokens=settings.ai_context_tokens,
                timeout=settings.ai_timeout_seconds,
                history=tuple((turn.role, turn.content) for turn in body.history),
            )
            if not body.keep:
                return None, make_provider(settings.ollama_url), request
            version = _template_version(session, body.template_id)
            run = PromptRun(
                template_id=body.template_id if version else None,
                template_version=version,
                video_id=body.video_id if body.video_id and session.get(Video, body.video_id) else None,
                mode="local",
                conversation=body.conversation,
                provider="ollama",
                model=model,
                temperature=request.temperature,
                prompt=body.prompt,
                parsed={},
            )
            session.add(run)
            session.flush()
            return run.id, make_provider(settings.ollama_url), request

    run_id, provider, request = await run_in_threadpool(prepare)
    return StreamingResponse(
        _events(run_id, provider, request),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


def _finish_run(run_id: int, status: str, text: str, error: str) -> None:
    with session_scope() as session:
        run = session.get(PromptRun, run_id)
        if run:
            run.status, run.result, run.error, run.finished_at = status, text, error, utcnow()


async def _events(run_id: int | None, provider: OllamaProvider, request: GenerationRequest) -> AsyncIterator[str]:
    def event(name: str, data: Any) -> str:
        return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    pieces: list[str] = []
    status, error = "cancelled", ""
    stream = provider.stream(request)
    try:
        yield event("start", {"run_id": run_id, "model": request.model})
        async for piece in stream:
            pieces.append(piece)
            yield event("token", piece)
        status = "succeeded"
        yield event("done", {"run_id": run_id})
    except AppError as exc:
        status, error = "failed", exc.message
        yield event("error", {"code": exc.code, "message": exc.message, "hint": exc.hint})
    finally:
        # Reached on client disconnect too; shield so the record is still written.
        if run_id is not None:
            await asyncio.shield(run_in_threadpool(_finish_run, run_id, status, "".join(pieces), error))
