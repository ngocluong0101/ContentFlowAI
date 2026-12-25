"""Prompt library: templates, versions, import/export, rendering with video context.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Any

from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.orm import Session

from app.ai_engine.template import VARIABLES, Rendered, find_variables, render
from app.core.db import fold
from app.core.errors import Invalid, NotFound
from app.models import ContentContext, ContentProject, PromptTemplate, PromptVersion, SocialAccount, Video
from app.services.affiliate import prompt_values

CATEGORIES = {
    "caption": "Viết caption Facebook",
    "title": "Viết tiêu đề video",
    "hashtag": "Tạo hashtag",
    "video_analysis": "Phân tích nội dung video",
    "script": "Viết kịch bản",
    "hook": "Tạo hook",
    "cta": "Tạo CTA",
    "translate": "Dịch nội dung",
    "audience": "Phân tích đối tượng khách hàng",
    "topic": "Gợi ý chủ đề",
    "performance": "Phân tích hiệu suất",
    "affiliate": "Quảng bá sản phẩm",
}
EXPORT_FORMAT = "contentflow-prompts/1"


def get_template(session: Session, template_id: int) -> PromptTemplate:
    template = session.get(PromptTemplate, template_id)
    if template is None:
        raise NotFound("Không tìm thấy prompt.")
    return template


def current_version(template: PromptTemplate) -> PromptVersion:
    return next(v for v in template.versions if v.version == template.current_version)


def list_templates(session: Session, search: str, category: str, favorite: bool) -> list[PromptTemplate]:
    query = select(PromptTemplate).order_by(PromptTemplate.is_favorite.desc(), PromptTemplate.name)
    if category:
        query = query.where(PromptTemplate.category == category)
    if favorite:
        query = query.where(PromptTemplate.is_favorite)
    templates = list(session.scalars(query))
    # The searched body lives in a version row, so match in Python; the library is small.
    term = fold(search.strip())
    if not term:
        return templates
    return [t for t in templates if term in fold(f"{t.name} {t.description} {current_version(t).body}")]


def _check(category: str, body: str, required: list[str]) -> None:
    if category not in CATEGORIES:
        raise Invalid("Danh mục prompt không hợp lệ.")
    if unknown := [v for v in required if v not in VARIABLES]:
        raise Invalid(f"Biến bắt buộc không tồn tại: {', '.join(unknown)}.")
    if unused := [v for v in required if v not in find_variables(body)]:
        raise Invalid(f"Biến bắt buộc chưa xuất hiện trong prompt: {', '.join(unused)}.")


def create_template(
    session: Session, *, body: str, required_variables: list[str], commit: bool = True, **fields: Any
) -> PromptTemplate:
    _check(fields["category"], body, required_variables)
    template = PromptTemplate(**fields, current_version=1)
    template.versions = [PromptVersion(version=1, body=body, required_variables=required_variables)]
    session.add(template)
    if commit:
        session.commit()
    return template


def update_template(session: Session, template_id: int, changes: dict[str, Any]) -> PromptTemplate:
    """Changing the body or its required variables adds a version; older versions stay readable."""
    template = get_template(session, template_id)
    current = current_version(template)
    body = changes.pop("body", None) or current.body
    required = changes.pop("required_variables", None)
    required = current.required_variables if required is None else required
    note = changes.pop("note", "")
    _check(changes.get("category", template.category), body, required)
    if body != current.body or required != current.required_variables:
        number = max(v.version for v in template.versions) + 1
        template.versions.append(PromptVersion(version=number, body=body, required_variables=required, note=note))
        template.current_version = number
    for key, value in changes.items():
        setattr(template, key, value)
    session.commit()
    return template


def restore_version(session: Session, template_id: int, version: int) -> PromptTemplate:
    template = get_template(session, template_id)
    if version not in [v.version for v in template.versions]:
        raise NotFound("Không tìm thấy phiên bản prompt.")
    template.current_version = version
    session.commit()
    return template


def duplicate_template(session: Session, template_id: int) -> PromptTemplate:
    source = get_template(session, template_id)
    version = current_version(source)
    return create_template(
        session,
        name=f"{source.name} (bản sao)"[:200],
        category=source.category,
        description=source.description,
        body=version.body,
        required_variables=list(version.required_variables),
    )


def export_templates(session: Session, ids: list[int] | None) -> dict[str, Any]:
    templates = [t for t in list_templates(session, "", "", False) if not ids or t.id in ids]
    return {
        "format": EXPORT_FORMAT,
        "prompts": [
            {
                "name": t.name,
                "category": t.category,
                "description": t.description,
                "body": current_version(t).body,
                "required_variables": current_version(t).required_variables,
            }
            for t in templates
        ],
    }


def import_templates(session: Session, prompts: list[dict[str, Any]]) -> tuple[int, int]:
    """Returns (created, skipped). Identical prompts are skipped so re-importing is harmless."""
    existing = {(t.name, current_version(t).body) for t in session.scalars(select(PromptTemplate))}
    created = 0
    for item in prompts:
        if (item["name"], item["body"]) in existing:
            continue
        create_template(session, **item, commit=False)
        created += 1
    session.commit()
    return created, len(prompts) - created


def _duration_text(seconds: float) -> str:
    minutes, rest = divmod(round(seconds), 60)
    return f"{minutes} phút {rest} giây" if minutes else f"{rest} giây"


LANGUAGES = {"vi": "Tiếng Việt", "en": "Tiếng Anh"}


def gather_values(
    session: Session, video_id: int | None, account_id: int | None, context_ids: list[int], product_ids: list[int]
) -> dict[str, str]:
    """Variable values taken from the video, its content, the Page and the selected contexts."""
    values = {"platform": "Facebook Reels"}
    if video_id is not None and (video := session.get(Video, video_id)):
        values["video_title"] = video.name
        values["video_duration"] = _duration_text(video.duration)
        values["video_transcript"] = " ".join(s["text"] for s in video.details.segments)
        content = session.scalar(select(ContentProject).where(ContentProject.video_id == video_id))
        if content:
            values |= {
                "video_title": content.title or video.name,
                "topic": content.topic,
                "audience": content.audience,
                "tone": content.tone,
                "language": LANGUAGES.get(content.language, content.language),
                "custom_instruction": content.custom_instruction,
                "caption": content.caption,
            }
    parts: list[str] = []
    if account_id is not None and (account := session.get(SocialAccount, account_id)):
        values["page_context"] = account.page_context
    # Contexts pinned to the video or Page always apply; library ones only when selected.
    scopes: list[ColumnElement[bool]] = [ContentContext.id.in_(context_ids)]
    if video_id is not None:
        scopes.append((ContentContext.scope == "video") & (ContentContext.video_id == video_id))
    if account_id is not None:
        scopes.append((ContentContext.scope == "page") & (ContentContext.account_id == account_id))
    for context in session.scalars(select(ContentContext).where(or_(*scopes)).order_by(ContentContext.id)):
        parts.append(f"[{context.name}]\n{context.content}")
    values["external_context"] = "\n\n".join(parts)
    values |= prompt_values(session, product_ids, video_id)
    # A product may not define its own audience.
    values["target_audience"] = values.get("target_audience") or values.get("audience", "")
    return values


def render_prompt(
    session: Session,
    *,
    body: str,
    required: list[str],
    video_id: int | None,
    account_id: int | None,
    context_ids: list[int],
    product_ids: list[int],
    overrides: dict[str, str],
) -> Rendered:
    values = gather_values(session, video_id, account_id, context_ids, product_ids)
    if "{{" in body and "analytics_data" in find_variables(body):
        from app.services.analytics import summary_text

        values["analytics_data"] = summary_text(session)
    values |= {k: v for k, v in overrides.items() if v.strip()}
    return render(body, values, required)
