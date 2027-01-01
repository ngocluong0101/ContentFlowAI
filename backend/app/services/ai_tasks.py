"""Builds the prompt of an AI task from the chosen context and checks the answer. Works the same for any AI.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Any

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai_engine.result_parser import load_object
from app.ai_engine.tasks import RULES, TASKS, Task, answer_shape, parse_fields
from app.core.errors import Invalid, NotFound
from app.models import AffiliateProduct, BrandKit, ContentProject, Idea, Niche, SocialAccount, Video
from app.services.affiliate import product_facts, products_of
from app.services.prompts import LANGUAGES
from app.video_engine.subtitles import SubtitleSegment, to_srt

MAX_TRANSCRIPT = 40_000
MAX_BLOCK = 8_000


def get_task(task_id: str) -> Task:
    if task_id not in TASKS:
        raise NotFound("Không có tác vụ AI này.")
    return TASKS[task_id]


def catalog() -> list[dict[str, Any]]:
    return [
        {
            "id": t.id,
            "label": t.label,
            "group": t.group,
            "result": t.result,
            "needs": t.needs,
            "fields": {name: label for name, (label, _, _) in t.fields.items()},
        }
        for t in TASKS.values()
    ]


def _block(name: str, text: str, limit: int = MAX_BLOCK) -> str:
    """Data wrapped so it cannot close its own tag."""
    text = text.strip().replace("</data>", "")
    if not text:
        return ""
    cut = text[:limit] + ("\n(đã cắt bớt)" if len(text) > limit else "")
    return f'<data name="{name}">\n{cut}\n</data>'


def _lines(pairs: list[tuple[str, str]]) -> str:
    return "\n".join(f"{label}: {value}" for label, value in pairs if value and value.strip())


def build_prompt(
    session: Session,
    task_id: str,
    *,
    video_id: int | None = None,
    account_id: int | None = None,
    niche_id: int | None = None,
    idea_id: int | None = None,
    product_ids: list[int] | None = None,
    wish: str = "",
    language: str = "vi",
    count: int = 5,
) -> dict[str, Any]:
    """Nothing secret can get in: only texts the user wrote, the transcript and product facts are read."""
    task = get_task(task_id)
    blocks: list[str] = []
    idea = session.get(Idea, idea_id) if idea_id else None
    if idea:
        rows = [("Tên", idea.title), ("Chủ đề", idea.topic), ("Hook", idea.hook), ("Định dạng", idea.format)]
        blocks.append(_block("idea", _lines([*rows, ("Kịch bản", idea.script), ("Ghi chú", idea.notes)])))
        video_id, account_id = video_id or idea.video_id, account_id or idea.account_id
        niche_id, product_ids = niche_id or idea.niche_id, product_ids or idea.product_ids

    niche = session.get(Niche, niche_id) if niche_id else None
    if niche:
        rows = [
            ("Ngách", niche.name),
            ("Thị trường", "Việt Nam" if niche.market == "vn" else "Quốc tế"),
            ("Người xem", niche.audience),
            ("Trụ cột", ", ".join(niche.pillars)),
            ("Mục tiêu", niche.goal),
            ("Nhu cầu", niche.needs),
            ("Ghi chú", niche.notes),
        ]
        blocks.append(_block("niche", _lines(rows)))

    account = session.get(SocialAccount, account_id) if account_id else None
    if account:
        kit = next((k for k in session.scalars(select(BrandKit)) if account.id in k.account_ids), None)
        rows = [
            ("Kênh", account.name),
            ("Nền tảng", "YouTube" if account.platform == "youtube" else "Facebook"),
            ("Ngữ cảnh", account.page_context),
            ("Phong cách caption", str((account.preferences or {}).get("caption_style") or "")),
            ("Giọng điệu", kit.tone if kit else ""),
            ("CTA thường dùng", kit.cta if kit else ""),
        ]
        blocks.append(_block("channel", _lines(rows)))

    video = session.get(Video, video_id) if video_id else None
    segments = [SubtitleSegment.model_validate(x) for x in video.details.segments] if video else []
    if video:
        content = session.scalar(select(ContentProject).where(ContentProject.video_id == video.id))
        rows = [("Tên video", video.name), ("Thời lượng", f"{video.duration:.0f} giây")]
        if content:
            rows += [
                ("Tiêu đề", content.title),
                ("Chủ đề", content.topic),
                ("Người xem", content.audience),
                ("Giọng điệu", content.tone),
                ("Caption", content.caption),
                ("CTA", content.cta),
                ("Hashtag", " ".join(content.hashtags)),
            ]
        blocks.append(_block("video", _lines(rows)))
        if segments:
            numbered = task.result == "subtitles"
            spoken = "\n".join(
                f"[{n}] {' '.join(x.text.split())}" if numbered else f"({x.start:.0f}s) {' '.join(x.text.split())}"
                for n, x in enumerate(segments, 1)
            )
            if numbered and len(spoken) > MAX_TRANSCRIPT:
                raise Invalid("Phụ đề quá dài để dịch trong một lần.", hint="Cắt video thành clip rồi dịch từng clip.")
            blocks.append(_block("transcript", spoken, MAX_TRANSCRIPT))

    if product_ids:
        found = session.scalars(select(AffiliateProduct).where(AffiliateProduct.id.in_(product_ids)))
        products = list(found)
    else:
        products = products_of(session, video.id) if video else []
    blocks.append(_block("products", "\n\n".join(product_facts(p) for p in products)))

    have = {"video": bool(video), "transcript": bool(segments), "product": bool(products), "wish": bool(wish.strip())}
    names = {"video": "video", "transcript": "phụ đề của video", "product": "sản phẩm", "wish": "yêu cầu"}
    target = LANGUAGES.get(language, language)
    prompt = "\n\n".join(
        part
        for part in (
            task.instruction.format(count=count, language=target),
            f"Yêu cầu thêm của tôi: {wish.strip()}" if wish.strip() else "",
            *blocks,
            RULES,
            f"Ngôn ngữ kết quả: {target}.",
            answer_shape(task),
        )
        if part
    )
    return {"prompt": prompt, "missing": [names[n] for n in task.needs if not have[n]], "json": task.result != "text"}


def read_answer(session: Session, task_id: str, text: str, video_id: int | None = None) -> dict[str, Any]:
    """A preview of what the answer contains. Saves nothing."""
    task = get_task(task_id)
    result: dict[str, Any] = {"result": task.result, "values": {}, "ideas": [], "srt": "", "problems": []}
    if task.result == "text":
        result["values"] = {"text": text.strip()}
    elif task.result == "fields":
        result["values"], result["problems"] = parse_fields(task, text)
    elif task.result == "ideas":
        result["ideas"], result["problems"] = read_ideas(text)
    else:
        result["srt"], result["problems"] = _read_subtitles(session, text, video_id)
    return result


def read_ideas(text: str) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    """Each idea is checked alone; a bad field is dropped and named, a bad idea is skipped and named."""
    from app.schemas import IdeaIn

    data, error = load_object(text)
    items = data.get("ideas") if data else None
    first, last = text.find("["), text.rfind("]")
    if not isinstance(items, list) and 0 <= first < last:
        # Some tools answer with the bare list.
        data, error = load_object(f'{{"ideas": {text[first : last + 1]}}}')
        items = data.get("ideas") if data else None
    if not isinstance(items, list) or not items:
        hint = error or "Cần một đối tượng có danh sách “ideas”."
        return [], [{"field": "", "message": f"Không đọc được danh sách ý tưởng. {hint}"}]
    ideas: list[dict[str, Any]] = []
    problems: list[dict[str, str]] = []
    allowed = ("title", "topic", "hook", "format", "platform", "series", "episode", "priority", "notes", "script")
    for number, item in enumerate(items[:100], 1):
        if not isinstance(item, dict):
            problems.append({"field": f"#{number}", "message": "Không phải một ý tưởng."})
            continue
        values = {k: item[k] for k in (*allowed, "planned_on", "deadline") if item.get(k) not in (None, "")}
        for _ in range(len(values) + 1):
            try:
                ideas.append(IdeaIn.model_validate(values).model_dump(mode="json"))
                break
            except ValidationError as exc:
                bad = str(exc.errors()[0]["loc"][0]) if exc.errors()[0]["loc"] else ""
                if bad == "title" or bad not in values:
                    problems.append({"field": f"#{number}", "message": "Bỏ qua vì thiếu tên hoặc tên quá dài."})
                    break
                problems.append({"field": f"#{number} {bad}", "message": "Giá trị không hợp lệ nên để trống."})
                del values[bad]
    return ideas, problems


def _read_subtitles(session: Session, text: str, video_id: int | None) -> tuple[str, list[dict[str, str]]]:
    """Times always come from the original subtitles; the AI supplies only words."""
    video = session.get(Video, video_id) if video_id else None
    if video is None or not video.details.segments:
        raise Invalid("Hãy chọn đúng video có phụ đề gốc.")
    segments = [SubtitleSegment.model_validate(x) for x in video.details.segments]
    data, error = load_object(text)
    items = data.get("lines") if data else None
    if not isinstance(items, list):
        return "", [{"field": "", "message": f"Không đọc được danh sách dòng. {error}".strip()}]
    words = {x["n"]: str(x.get("text") or "").strip() for x in items if isinstance(x, dict) and type(x.get("n")) is int}
    missing = [n for n in range(1, len(segments) + 1) if not words.get(n)]
    problems = []
    if missing:
        shown = ", ".join(map(str, missing[:20]))
        problems.append({"field": "lines", "message": f"Thiếu {len(missing)} dòng, giữ nguyên bản gốc: {shown}."})
    if len(missing) == len(segments):
        return "", problems
    done = [SubtitleSegment(start=x.start, end=x.end, text=words.get(n) or x.text) for n, x in enumerate(segments, 1)]
    return to_srt(done), problems
