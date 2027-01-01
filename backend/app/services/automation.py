"""Workflow templates that join steps the app already has. They always stop where a person must decide.

A run is advanced by the worker and by the user's choices. Every step can be repeated safely: work that is
already done or still running is found again instead of being started twice. Nothing here approves content,
publishes, or writes to a Page or channel.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
from collections.abc import Callable
from copy import deepcopy
from dataclasses import dataclass
from functools import partial
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.core.errors import AppError, Conflict, Invalid, NotFound
from app.core.time import utcnow
from app.models import (
    AffiliateProduct,
    AffiliateReport,
    AutomationRun,
    BrandKit,
    Clip,
    ContentProject,
    Idea,
    Niche,
    ProcessingTask,
    PublishingJob,
    SocialAccount,
    Video,
    VideoVersion,
)
from app.services import ai_tasks, clips, operations, workflow
from app.services.content import get_or_create_content, media_facts, set_draft_status, update_content
from app.services.settings import load_settings
from app.services.videos import cancel_task, check_spec, enqueue, get_video, retry_task
from app.video_engine import whisper
from app.video_engine.spec import PRESETS, ProcessSpec

logger = logging.getLogger("contentflow.automation")

ACTIVE = ("running", "waiting")
OVER = ("done", "skipped")
MAX_LOG = 200


@dataclass(frozen=True)
class Step:
    id: str
    label: str
    note: str
    # A gate waits for a decision and cannot be switched off.
    gate: bool = False


@dataclass(frozen=True)
class Template:
    id: str
    name: str
    description: str
    needs: str  # video, product or nothing
    steps: tuple[Step, ...]


_REVIEW = Step("review", "Bạn duyệt", "Xem và duyệt từng video trong Studio. Ứng dụng không tự duyệt.", True)
_SCHEDULE = Step("schedule", "Bạn lên lịch", "Chọn giờ cho các video đã duyệt. Ứng dụng không tự đăng.", True)
_METADATA = Step("metadata", "Viết nội dung", "AI điền các ô còn trống. Chữ bạn đã viết được giữ nguyên.")

TEMPLATES: dict[str, Template] = {
    t.id: t
    for t in (
        Template(
            "clips",
            "Video dài thành nhiều clip",
            "Tìm đoạn hay trong một video, dựng clip và chuẩn bị nội dung để bạn duyệt.",
            "video",
            (
                Step("transcript", "Lấy lời thoại", "Dùng phụ đề đã có, hoặc nhận dạng bằng Whisper."),
                Step("suggest", "Tìm đoạn nên cắt", "Dựa vào khoảng lặng, chuyển cảnh và lời thoại."),
                Step("choose", "Bạn chọn clip", "Chỉ những đoạn bạn chọn mới được dựng.", True),
                Step("render", "Dựng clip", "Mỗi clip thành một video riêng trong thư viện.", True),
                _METADATA,
                _REVIEW,
                _SCHEDULE,
            ),
        ),
        Template(
            "products",
            "Sản phẩm thành ý tưởng video",
            "Từ sản phẩm Affiliate ra ý tưởng và kịch bản, rồi chờ bạn quay, gắn video và duyệt.",
            "product",
            (
                Step("ideas", "Nghĩ ý tưởng", "AI chỉ dùng thông tin sản phẩm bạn đã nhập.", True),
                Step("pick_ideas", "Bạn chọn ý tưởng", "Ý tưởng được chọn vào kho Ý tưởng.", True),
                Step("scripts", "Viết kịch bản", "Mỗi ý tưởng một kịch bản nháp."),
                Step("media", "Bạn gắn video", "Quay hoặc nhập video, rồi gắn vào ý tưởng.", True),
                _METADATA,
                _REVIEW,
            ),
        ),
        Template(
            "platforms",
            "Một video cho Facebook và YouTube",
            "Tạo bản video đúng khổ và nội dung riêng cho từng nền tảng.",
            "video",
            (
                Step("variants", "Tạo bản theo nền tảng", "Dựng bản mới khi bản gốc chưa đúng khổ."),
                _METADATA,
                _REVIEW,
                _SCHEDULE,
            ),
        ),
        Template(
            "weekly",
            "Tổng kết tuần",
            "Cập nhật số liệu, nhắc nhập báo cáo Affiliate và lập danh sách việc cần làm.",
            "",
            (
                Step("sync", "Cập nhật số liệu", "Đọc số liệu các bài đã đăng. Không thay đổi gì trên nền tảng."),
                Step("report", "Bạn nhập báo cáo Affiliate", "Tải báo cáo từ trang Affiliate rồi nhập.", True),
                Step("summary", "Tổng kết", "Đếm bài, lỗi, clip và hoa hồng trong 7 ngày qua."),
                Step("recommend", "Việc nên làm tiếp", "Danh sách việc lấy từ dữ liệu trong ứng dụng."),
            ),
        ),
    )
}
# Gates the user may pass without doing them.
SKIPPABLE_GATES = {"report", "schedule", "render"}


class Waiting(Exception):
    """The step needs something from the user before it can go on."""


class Busy(Exception):
    """Background work is still running."""


# Starting and steering a run


def catalog() -> list[dict[str, Any]]:
    return [
        {
            "id": t.id,
            "name": t.name,
            "description": t.description,
            "needs": t.needs,
            "steps": [{"id": s.id, "label": s.label, "note": s.note, "gate": s.gate} for s in t.steps],
        }
        for t in TEMPLATES.values()
    ]


def create(session: Session, template_id: str, name: str, choices: dict[str, Any], off: list[str]) -> AutomationRun:
    template = TEMPLATES.get(template_id)
    if template is None:
        raise NotFound("Không có mẫu quy trình này.")
    _check_input(session, template, choices)
    steps: list[dict[str, Any]] = []
    for step in template.steps:
        skip = step.id in off and not step.gate
        steps.append({"id": step.id, "status": "skipped" if skip else "pending", "message": "Đã tắt" if skip else ""})
    steps = [{**s, "error": "", "attempts": 0, "data": {}} for s in steps]
    run = AutomationRun(
        template=template.id, name=name.strip() or template.name, status="running", input=choices, steps=steps, log=[]
    )
    _log(run, "", "Bắt đầu")
    session.add(run)
    session.commit()
    advance(session, run.id)
    return get(session, run.id)


def _check_input(session: Session, template: Template, x: dict[str, Any]) -> None:
    if template.needs == "video":
        if not x.get("video_id"):
            raise Invalid("Hãy chọn một video.")
        get_video(session, x["video_id"])
        content = session.scalar(select(ContentProject).where(ContentProject.video_id == x["video_id"]))
        if template.id == "platforms" and content and content.status == "approved":
            raise Conflict(
                "Video này đã được duyệt.", hint="Mở lại nội dung trong Studio nếu muốn thay đổi, rồi chạy quy trình."
            )
        if template.id == "platforms" and not x.get("account_ids"):
            raise Invalid("Hãy chọn ít nhất một Page hoặc kênh.")
    if template.needs == "product" and not x.get("product_ids"):
        raise Invalid("Hãy chọn ít nhất một sản phẩm.")
    for key, model, label in (
        ("product_ids", AffiliateProduct, "sản phẩm"),
        ("account_ids", SocialAccount, "Page hoặc kênh"),
    ):
        wanted = set(x.get(key) or [])
        if wanted - set(session.scalars(select(model.id).where(model.id.in_(wanted)))):
            raise Invalid(f"Có {label} không còn tồn tại.")
    if x.get("niche_id") and session.get(Niche, x["niche_id"]) is None:
        raise Invalid("Không tìm thấy ngách đã chọn.")
    if x.get("brand_kit_id") and session.get(BrandKit, x["brand_kit_id"]) is None:
        raise Invalid("Không tìm thấy Brand Kit đã chọn.")


def get(session: Session, run_id: int) -> AutomationRun:
    run = session.get(AutomationRun, run_id)
    if run is None:
        raise NotFound("Không tìm thấy lượt chạy này.")
    return run


def active_ids(session: Session) -> list[int]:
    return list(session.scalars(select(AutomationRun.id).where(AutomationRun.status.in_(ACTIVE))))


def _log(run: AutomationRun, step: str, text: str, level: str = "info") -> None:
    entry = {"at": utcnow().isoformat(), "step": step, "text": text[:500], "level": level}
    run.log = [*run.log, entry][-MAX_LOG:]


def _current(steps: list[dict[str, Any]]) -> dict[str, Any] | None:
    return next((s for s in steps if s["status"] not in OVER), None)


def _save(session: Session, run: AutomationRun, steps: list[dict[str, Any]]) -> None:
    """Writes only real changes, so a waiting run does not collide with the user's next click."""
    step = _current(steps)
    status = {"waiting": "waiting", "failed": "failed"}.get(step["status"], "running") if step else "succeeded"
    if run.steps != steps:
        # A copy: the caller keeps changing its own, and the next comparison has to see that.
        run.steps = deepcopy(steps)
    if run.status != status:
        run.status = status
        if status == "succeeded":
            _log(run, "", "Hoàn thành")
    try:
        session.commit()
    except StaleDataError:
        session.rollback()
        raise Conflict("Quy trình vừa thay đổi. Hãy thử lại.", code="run_changed") from None


def advance(session: Session, run_id: int) -> None:
    """Go as far as possible without waiting. Called often, so it must return quickly."""
    run = get(session, run_id)
    for _ in range(len(run.steps) + 1):
        if run.status not in ACTIVE:
            return
        steps = deepcopy(run.steps)
        step = _current(steps)
        if step is None:
            _save(session, run, steps)
            return
        label = _labels(run)[step["id"]]
        if step["status"] == "pending":
            step["attempts"] += 1
            step["status"] = "running"
            _log(run, step["id"], label)
            try:
                _save(session, run, steps)
            except Conflict:
                return
        before = step["status"], step["message"]
        stop = True
        try:
            step["message"] = HANDLERS[step["id"]](session, run, step) or ""
            step["status"], step["error"], stop = "done", "", False
        except Busy as exc:
            step["status"], step["message"], step["error"] = "running", str(exc), ""
        except Waiting as exc:
            step["status"], step["message"], step["error"] = "waiting", str(exc), ""
        except StaleDataError:
            session.rollback()
            return
        except AppError as exc:
            session.rollback()
            step["status"], step["error"], step["message"] = "failed", f"{exc.message} {exc.hint}".strip(), ""
        except Exception as exc:
            session.rollback()
            logger.exception("Automation run %s, step %s crashed", run_id, step["id"])
            step["status"], step["error"], step["message"] = "failed", f"Lỗi ngoài dự kiến: {type(exc).__name__}", ""
        if (step["status"], step["message"]) != before:
            if step["status"] == "failed":
                _log(run, step["id"], step["error"], "error")
            elif step["status"] != "running" and step["message"]:
                _log(run, step["id"], step["message"], "wait" if step["status"] == "waiting" else "info")
        try:
            _save(session, run, steps)
        except Conflict:
            return
        if stop:
            return


def act(session: Session, run_id: int, action: str, payload: dict[str, Any]) -> AutomationRun:
    run = get(session, run_id)
    steps = deepcopy(run.steps)
    step = _current(steps)
    if step is None or run.status not in (*ACTIVE, "failed"):
        raise Conflict("Quy trình này đã kết thúc.")
    if payload.get("step") and payload["step"] != step["id"]:
        raise Conflict("Quy trình đã sang bước khác. Hãy xem lại.", code="run_changed")
    if action == "cancel":
        # Recorded first: otherwise the worker could start the next task while these are being stopped.
        _log(run, step["id"], "Bạn đã dừng quy trình")
        run.status = "cancelled"
        session.commit()
        _stop_tasks(session, steps)
        return run
    if action == "retry":
        if run.status != "failed":
            raise Conflict("Chỉ thử lại được bước bị lỗi.")
        _reset(session, step)
        _log(run, step["id"], "Thử lại")
    elif action == "skip":
        gate = next(s.gate for s in TEMPLATES[run.template].steps if s.id == step["id"])
        if gate and step["id"] not in SKIPPABLE_GATES:
            raise Conflict("Không thể bỏ qua bước này.")
        _stop_tasks(session, [step])
        step["status"], step["message"], step["error"] = "skipped", "Bạn đã bỏ qua", ""
        _log(run, step["id"], "Bỏ qua")
    elif action == "continue":
        if step["status"] != "waiting" or step["id"] not in DECISIONS:
            raise Conflict("Bước này không chờ bạn quyết định.")
        # Claims the decision, so a double click cannot create everything twice.
        run.steps = [*run.steps]
        run.updated_at = utcnow()
        try:
            session.commit()
        except StaleDataError:
            session.rollback()
            raise Conflict("Quy trình vừa thay đổi. Hãy thử lại.", code="run_changed") from None
        step["message"] = DECISIONS[step["id"]](session, run, step, payload)
        step["status"] = "done"
        _log(run, step["id"], step["message"])
    elif action == "answer":
        item = next((i for i in step["data"].get("items", []) if i["key"] == payload.get("item")), None)
        if step["status"] != "waiting" or item is None or item["status"] != "needs_answer":
            raise Conflict("Mục này không chờ câu trả lời.")
        if problem := _apply(session, run, step, item, payload.get("text") or "", "other"):
            raise Invalid("Chưa dùng được câu trả lời này.", code="invalid_answer", hint=problem)
        item["status"], item["error"] = "done", ""
        _log(run, step["id"], f"Đã nhận câu trả lời: {item['label']}")
    elif action == "ask_again":
        for item in step["data"].get("items", []):
            if item["status"] == "needs_answer":
                item["status"], item["error"] = "", ""
                step["data"].get("tasks", {}).pop(item["key"], None)
    else:
        raise Invalid("Không có thao tác này.")
    _save(session, run, steps)
    advance(session, run_id)
    return get(session, run_id)


def delete(session: Session, run_id: int) -> None:
    """Forgets the run. Clips, ideas and videos it made stay."""
    run = get(session, run_id)
    if run.status in ACTIVE:
        raise Conflict("Hãy dừng quy trình trước khi xóa.")
    session.delete(run)
    session.commit()


def _labels(run: AutomationRun) -> dict[str, str]:
    return {s.id: s.label for s in TEMPLATES[run.template].steps}


def _reset(session: Session, step: dict[str, Any]) -> None:
    step["status"], step["error"] = "pending", ""
    step["data"].pop("tries", None)
    step["data"]["again"] = True
    tasks = step["data"].get("tasks", {})
    for key, task_id in list(tasks.items()):
        task = session.get(ProcessingTask, task_id)
        if task is None or task.status in {"failed", "cancelled"}:
            del tasks[key]


def _stop_tasks(session: Session, steps: list[dict[str, Any]]) -> None:
    for step in steps:
        for task_id in step["data"].get("tasks", {}).values():
            task = session.get(ProcessingTask, task_id)
            if task and task.status in {"queued", "running"}:
                cancel_task(session, task_id)


# Shared by the steps


def _task(
    session: Session,
    run: AutomationRun,
    step: dict[str, Any],
    key: str,
    start: Callable[[], ProcessingTask],
    kind: str,
    video_id: int | None,
) -> ProcessingTask:
    """The background task behind `key`: the known one, one that is already running, or a new one."""
    tasks, tries = step["data"].setdefault("tasks", {}), step["data"].setdefault("tries", {})
    task = session.get(ProcessingTask, tasks[key]) if key in tasks else None
    if task is None:
        same = select(ProcessingTask).where(
            ProcessingTask.kind == kind,
            ProcessingTask.video_id == video_id,
            ProcessingTask.status.in_(["queued", "running"]),
        )
        found = [t for t in session.scalars(same) if kind != "ai_task" or t.params.get("run_key") == f"{run.id}:{key}"]
        task = found[0] if found and kind != "process" else start()
        tasks[key] = task.id
    if task.status == "failed" and tries.get(key, 0) < int(run.input.get("retries", 1)):
        tries[key] = tries.get(key, 0) + 1
        _log(run, step["id"], f"Tự thử lại lần {tries[key]}: {task.error[:200]}", "warning")
        retry_task(session, task.id)
    return task


def _finished(task: ProcessingTask, what: str) -> dict[str, Any]:
    if task.status in {"queued", "running"}:
        raise Busy(f"{what}: {round(task.progress * 100)}%" if task.status == "running" else f"{what}: đang chờ lượt")
    if task.status != "succeeded":
        raise Conflict(f"{what}: {task.error or 'tác vụ đã bị hủy'}"[:1500])
    return task.result


def _data(run: AutomationRun, step_id: str) -> dict[str, Any]:
    return next((s["data"] for s in run.steps if s["id"] == step_id), {})


def _videos(session: Session, run: AutomationRun) -> list[int]:
    """The library videos this run prepares for publishing."""
    if run.template == "clips":
        wanted = select(Clip.output_video_id).where(Clip.id.in_(_data(run, "choose").get("clip_ids", [])))
    elif run.template == "products":
        wanted = select(Idea.video_id).where(Idea.id.in_(_data(run, "pick_ideas").get("idea_ids", [])))
    else:
        wanted = select(Video.id).where(Video.id == run.input.get("video_id"))
    found = sorted({i for i in session.scalars(wanted) if i})
    return [i for i in found if session.get(Video, i)]


def _targets(session: Session, run: AutomationRun) -> list[SocialAccount]:
    ids = run.input.get("account_ids") or []
    query = select(SocialAccount).where(SocialAccount.id.in_(ids), SocialAccount.status != "disconnected")
    return list(session.scalars(query))


def _contents(session: Session, run: AutomationRun) -> list[ContentProject]:
    return [get_or_create_content(session, i) for i in _videos(session, run)]


# AI work. Without Ollama each question can be answered from any other AI.


def prompt_of(session: Session, run_id: int, key: str) -> dict[str, Any]:
    run = get(session, run_id)
    item = next((i for s in run.steps for i in s["data"].get("items", []) if i["key"] == key), None)
    if item is None:
        raise NotFound("Không tìm thấy câu hỏi này.")
    return build_prompt(session, item["task"], item["context"])


def build_prompt(session: Session, task: str, context: dict[str, Any]) -> dict[str, Any]:
    if task == "clips":
        found = clips.build_prompt(session, **context)
        return {"prompt": found["prompt"], "json": True}
    found = ai_tasks.build_prompt(session, task, **context)
    return {"prompt": found["prompt"], "json": found["json"]}


def _ask(session: Session, run: AutomationRun, step: dict[str, Any], questions: list[dict[str, Any]]) -> None:
    """Put every question to the local model and use the answers. Raises while something is open."""
    if "items" not in step["data"]:
        step["data"]["items"] = [{**q, "status": "", "error": ""} for q in questions]
    items = step["data"]["items"]
    model = load_settings(session).ollama_model
    for item in items:
        if item["status"] in {"done", "needs_answer"}:
            continue
        if not model:
            item["status"], item["error"] = "needs_answer", "Chưa chọn mô hình Ollama."
            continue
        params = {"task": item["task"], "context": item["context"], "run_key": f"{run.id}:{item['key']}"}
        start = partial(enqueue, session, "ai_task", None, params)
        task = _task(session, run, step, item["key"], start, "ai_task", None)
        if task.status in {"queued", "running"}:
            item["status"] = "asking"
            continue
        problem = task.error or "Bạn đã hủy."
        if task.status == "succeeded":
            problem = _apply(session, run, step, item, task.result.get("text", ""), "ollama")
        item["status"], item["error"] = ("needs_answer", problem[:500]) if problem else ("done", "")
    if asking := sum(i["status"] == "asking" for i in items):
        raise Busy(f"AI trên máy đang viết, còn {asking} mục")
    if missing := sum(i["status"] == "needs_answer" for i in items):
        raise Waiting(f"{missing} mục cần câu trả lời. Dùng AI bất kỳ rồi dán kết quả, hoặc bỏ qua.")


def _apply(
    session: Session, run: AutomationRun, step: dict[str, Any], item: dict[str, Any], text: str, source: str
) -> str:
    """Use one answer. Returns what is wrong with it, or an empty string."""
    try:
        if item["task"] == "clips":
            found = clips.read_answer(session, item["context"]["video_id"], text)
            if not found["clips"]:
                return "; ".join(r["reason"] for r in found["rejected"])[:500] or "Không có đoạn nào dùng được."
            step["data"]["proposals"] = found["clips"]
            return ""
        answer = ai_tasks.read_answer(session, item["task"], text, item["context"].get("video_id"))
    except AppError as exc:
        return f"{exc.message} {exc.hint}".strip()
    if item["task"] == "ideas":
        if not answer["ideas"]:
            return "; ".join(p["message"] for p in answer["problems"])
        step["data"]["proposals"] = [{**i, "source": source} for i in answer["ideas"]]
        return ""
    values = answer["values"]
    if item["task"] == "script":
        idea = session.get(Idea, item["context"]["idea_id"])
        if not values.get("text"):
            return "Câu trả lời trống."
        if idea and not idea.script:
            idea.script = values["text"][:50_000]
            idea.stage = "script" if idea.stage in {"idea", "research"} else idea.stage
        return ""
    if not values:
        return "; ".join(p["message"] for p in answer["problems"])
    _fill_content(session, run, item, values)
    return ""


def _fill_content(session: Session, run: AutomationRun, item: dict[str, Any], values: dict[str, Any]) -> None:
    """Only empty fields of content that is not approved."""
    video = session.get(Video, item["context"]["video_id"])
    if video is None:
        return
    content = get_or_create_content(session, video.id)
    if content.status == "approved":
        return
    if item["task"] == "facebook":
        wanted = {k: values.get(k) for k in ("title", "caption", "hook", "hashtags", "cta")}
        empty = {k for k in wanted if not getattr(content, k)} | ({"title"} if content.title == video.name else set())
        changes = {k: v for k, v in wanted.items() if v and k in empty}
    else:
        overrides = deepcopy(content.page_overrides)
        title = next((t for t in values.get("title_variants", []) if len(t) <= 100), "")
        for account in _targets(session, run):
            if account.platform != "youtube" or account.id not in content.target_account_ids:
                continue
            own = overrides.setdefault(str(account.id), {})
            for key, value in {
                "title": title,
                "caption": values.get("description"),
                "hashtags": values.get("hashtags"),
            }.items():
                if value and not own.get(key):
                    own[key] = value
            form = own.setdefault("youtube", {})
            if values.get("tags") and not form.get("tags"):
                form["tags"] = values["tags"][:30]
        changes = {"page_overrides": overrides}
    update_content(session, content, changes)


# The steps. A handler returns a message when finished, or raises Busy, Waiting or an AppError.


def _transcript(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    video = get_video(session, run.input["video_id"])
    if video.details.segments:
        return f"Có {len(video.details.segments)} dòng lời thoại"
    if not video.audio_codec:
        return "Video không có âm thanh, bỏ qua lời thoại"
    model = load_settings(session).whisper_model
    if not (whisper.is_installed() and whisper.is_downloaded(model)):
        raise Waiting("Whisper chưa sẵn sàng. Nhập tệp SRT ở thẻ Phụ đề trong Studio, hoặc bỏ qua bước này.")
    params = {"model": model, "language": run.input.get("spoken_language", "")}
    task = _task(
        session,
        run,
        step,
        "speech",
        lambda: enqueue(session, "transcribe", video.id, params),
        "transcribe",
        video.id,
    )
    return f"Nhận dạng được {_finished(task, 'Nhận dạng giọng nói')['segments']} dòng"


def _suggest(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    video = get_video(session, run.input["video_id"])
    seconds, count = run.input.get("seconds", 30), run.input.get("count", 5)
    if run.input.get("ai_clips") and video.details.segments:
        context = {"video_id": video.id, "count": count, "seconds": seconds, "wish": run.input.get("wish", "")}
        _ask(session, run, step, [{"key": "clips", "task": "clips", "label": "Chọn đoạn nên cắt", "context": context}])
    else:
        if not video.details.analysis:
            task = _task(
                session, run, step, "measure", lambda: enqueue(session, "analyse", video.id, {}), "analyse", video.id
            )
            _finished(task, "Phân tích video")
            session.refresh(video.details)
        found = clips.suggestions(session, video.id, seconds, count)["items"]
        step["data"]["proposals"] = [
            {
                "name": f"{video.name[:150]} {n}",
                "kind": "",
                "ranges": [{"start": x["start"], "end": x["end"]}],
                "draft": {},
                "reason": "; ".join(x["reasons"]),
                "source": "detected",
            }
            for n, x in enumerate(found, 1)
        ]
    proposals = step["data"].get("proposals", [])
    if not proposals:
        raise Conflict(
            "Không tìm thấy đoạn nào phù hợp.",
            hint="Chạy quy trình mới với độ dài khác, hoặc cắt clip bằng tay trong Studio.",
        )
    return f"Có {len(proposals)} đoạn để chọn"


def _choose(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    if not _data(run, "suggest").get("proposals"):
        raise Conflict("Không có đoạn nào để chọn.", hint="Cắt clip bằng tay trong Studio, thẻ Clip.")
    raise Waiting("Chọn những đoạn bạn muốn dựng.")


def _chosen(items: list[dict[str, Any]], payload: dict[str, Any]) -> list[dict[str, Any]]:
    picks = list(dict.fromkeys(payload.get("picks") or []))
    if not picks or any(not 0 <= p < len(items) for p in picks):
        raise Invalid("Hãy chọn ít nhất một mục trong danh sách.")
    return [deepcopy(items[p]) for p in picks]


def _choose_done(session: Session, run: AutomationRun, step: dict[str, Any], payload: dict[str, Any]) -> str:
    chosen = _chosen(_data(run, "suggest").get("proposals", []), payload)
    for item in chosen:
        item["brand_kit_id"] = run.input.get("brand_kit_id")
        item["product_ids"] = run.input.get("product_ids") or []
    made = clips.create_clips(session, run.input["video_id"], chosen)
    step["data"]["clip_ids"] = [c.id for c in made]
    return f"Đã chọn {len(made)} clip"


def _render(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    tries, tasks = step["data"].setdefault("tries", {}), step["data"].setdefault("tasks", {})
    again = step["data"].pop("again", False)
    wanted = _data(run, "choose").get("clip_ids", [])
    made = list(session.scalars(select(Clip).where(Clip.id.in_(wanted)).order_by(Clip.id)))
    if not made:
        raise Conflict("Các clip đã chọn không còn nữa.")
    busy, failed = 0, []
    for clip in made:
        view, key = clips.view(session, clip), str(clip.id)
        failing = view["status"] == "failed" and tries.get(key, 0) < int(run.input.get("retries", 1))
        if view["status"] in {"draft", "outdated"} or failing or (again and view["status"] in {"failed", "cancelled"}):
            if failing:
                tries[key] = tries.get(key, 0) + 1
                _log(run, step["id"], f"Tự thử lại “{clip.name}”", "warning")
            clips.enqueue_renders(session, [clip.id])
            tasks[key] = clip.task_id
            busy += 1
        elif view["status"] in clips.ACTIVE:
            busy += 1
        elif view["status"] != "succeeded":
            failed.append(f"“{clip.name}”: {view['error'] or 'đã bị hủy'}")
    if busy:
        raise Busy(f"Đã dựng {len(made) - busy - len(failed)}/{len(made)} clip")
    if failed:
        raise Conflict(f"{len(failed)} clip chưa dựng được. {failed[0][:400]}", hint="Thử lại, hoặc bỏ qua clip lỗi.")
    return f"Đã dựng {len(made)} clip"


def _variants(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    video = get_video(session, run.input["video_id"])
    content = get_or_create_content(session, video.id)
    if content.status == "approved":
        raise Conflict("Nội dung đã được duyệt trong lúc quy trình chạy.", hint="Mở lại nội dung, hoặc bỏ qua bước.")
    presets = {p["id"]: p for p in PRESETS}
    chosen = {"facebook": "facebook_reels", "youtube": run.input.get("youtube_preset") or "youtube_shorts"}
    files: dict[int, int] = {}
    made = 0
    for account in _targets(session, run):
        preset = presets[chosen[account.platform]]
        size = (preset["width"], preset["height"])
        version = next((v for v in reversed(video.versions) if _fits(v, size)), None)
        if version is None:
            key = f"{size[0]}x{size[1]}"
            fields = {k: preset[k] for k in ("width", "height", "fps", "fit", "container")}
            spec = ProcessSpec(preset=preset["id"], label=f"Bản {key}", **fields)
            original = video.versions[0]

            def start(spec: ProcessSpec = spec, original: VideoVersion = original) -> ProcessingTask:
                check_spec(session, original, spec)
                return enqueue(session, "process", video.id, {"version_id": original.id, "spec": spec.model_dump()})

            result = _finished(_task(session, run, step, key, start, "process", video.id), f"Dựng bản {key}")
            files[account.id], made = result["version_ids"][0], made + 1
        else:
            files[account.id] = version.id
    overrides = deepcopy(content.page_overrides)
    for account_id, version_id in files.items():
        overrides.setdefault(str(account_id), {}).setdefault("version_id", version_id)
    targets = sorted({*content.target_account_ids, *files})
    update_content(session, content, {"target_account_ids": targets, "page_overrides": overrides})
    return "Đã có đúng khổ cho từng nền tảng" if not made else "Đã tạo bản đúng khổ cho từng nền tảng"


def _fits(version: VideoVersion, size: tuple[int, int]) -> bool:
    facts = media_facts(version)
    return (facts.width, facts.height) == size and facts.video_codec == "h264" and "mp4" in facts.container


def _metadata(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    accounts = _targets(session, run)
    platforms = {a.platform for a in accounts} or {"facebook"}
    if "items" not in step["data"]:
        questions = []
        for content in _contents(session, run):
            if content.status == "approved":
                continue
            if accounts and not content.target_account_ids:
                update_content(session, content, {"target_account_ids": [a.id for a in accounts]})
            video = get_video(session, content.video_id)
            for platform in sorted(platforms):
                account = next((a.id for a in accounts if a.platform == platform), None)
                context = {
                    "video_id": video.id,
                    "account_id": account,
                    "product_ids": run.input.get("product_ids") or [],
                    "wish": run.input.get("wish", ""),
                    "language": run.input.get("language", "vi"),
                }
                name = {"facebook": "Facebook", "youtube": "YouTube"}[platform]
                label = f"{video.name[:100]} ({name})"
                questions.append(
                    {"key": f"{platform}-{video.id}", "task": platform, "label": label, "context": context}
                )
        _ask(session, run, step, questions)
    else:
        _ask(session, run, step, [])
    return f"Đã điền nội dung cho {len(step['data']['items'])} mục" if step["data"]["items"] else "Không có gì để viết"


def _review(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    contents = _contents(session, run)
    if not contents:
        raise Conflict("Không còn video nào để duyệt.")
    for content in contents:
        if content.status in {"editing", "draft"} and content.id not in step["data"].setdefault("asked", []):
            # Once only: when the user reopens a video to edit it, it stays open.
            set_draft_status(session, content, "awaiting_approval")
            step["data"]["asked"].append(content.id)
    left = sum(c.status != "approved" for c in contents)
    if left:
        raise Waiting(f"Còn {left}/{len(contents)} video chờ bạn duyệt.")
    return f"Bạn đã duyệt {len(contents)} video"


def _review_done(session: Session, run: AutomationRun, _step: dict[str, Any], _payload: dict[str, Any]) -> str:
    contents = _contents(session, run)
    approved = sum(c.status == "approved" for c in contents)
    if not approved:
        raise Conflict("Chưa có video nào được duyệt.", hint="Mở video trong Studio, xem lại rồi bấm Duyệt.")
    return f"Đi tiếp với {approved}/{len(contents)} video đã duyệt"


def _schedule(session: Session, run: AutomationRun, _step: dict[str, Any]) -> str:
    ready = [c for c in _contents(session, run) if c.status == "approved"]
    used = select(PublishingJob.content_id).where(PublishingJob.status.in_(workflow.OCCUPYING))
    placed = set(session.scalars(used))
    left = sum(c.id not in placed for c in ready)
    if not ready:
        raise Waiting("Không có video nào đang được duyệt.")
    if left:
        raise Waiting(f"Còn {left} video đã duyệt chưa có lịch.")
    return f"{len(ready)} video đã có lịch"


def _ideas(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    context = {
        "product_ids": run.input["product_ids"],
        "niche_id": run.input.get("niche_id"),
        "account_id": next(iter(run.input.get("account_ids") or []), None),
        "wish": run.input.get("wish", ""),
        "language": run.input.get("language", "vi"),
        "count": run.input.get("count", 5),
    }
    _ask(session, run, step, [{"key": "ideas", "task": "ideas", "label": "Ý tưởng từ sản phẩm", "context": context}])
    return f"Có {len(step['data']['proposals'])} ý tưởng để chọn"


def _pick_ideas(_session: Session, run: AutomationRun, _step: dict[str, Any]) -> str:
    if not _data(run, "ideas").get("proposals"):
        raise Conflict("Không có ý tưởng nào để chọn.")
    raise Waiting("Chọn những ý tưởng bạn muốn làm.")


def _pick_ideas_done(session: Session, run: AutomationRun, step: dict[str, Any], payload: dict[str, Any]) -> str:
    from app.schemas import IdeaIn
    from app.services import research

    rows = []
    for item in _chosen(_data(run, "ideas").get("proposals", []), payload):
        idea = IdeaIn.model_validate(item).model_dump()
        idea["product_ids"] = run.input["product_ids"]
        idea["niche_id"] = run.input.get("niche_id")
        idea["account_id"] = next(iter(run.input.get("account_ids") or []), None)
        rows.append(idea)
    made = research.create(session, Idea, rows)
    step["data"]["idea_ids"] = [i.id for i in made]
    return f"Đã lưu {len(made)} ý tưởng"


def _scripts(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    if "items" not in step["data"]:
        ids = _data(run, "pick_ideas").get("idea_ids", [])
        ideas = session.scalars(select(Idea).where(Idea.id.in_(ids), Idea.script == ""))
        language = run.input.get("language", "vi")
        questions = [
            {
                "key": f"script-{i.id}",
                "task": "script",
                "label": i.title[:150],
                "context": {"idea_id": i.id, "language": language},
            }
            for i in ideas
        ]
        _ask(session, run, step, questions)
    else:
        _ask(session, run, step, [])
    return f"Đã viết {len(step['data']['items'])} kịch bản nháp"


def _media(session: Session, run: AutomationRun, _step: dict[str, Any]) -> str:
    ids = _data(run, "pick_ideas").get("idea_ids", [])
    ideas = list(session.scalars(select(Idea).where(Idea.id.in_(ids))))
    if not ideas:
        raise Conflict("Các ý tưởng đã chọn không còn nữa.")
    left = sum(i.video_id is None for i in ideas)
    if left:
        raise Waiting(f"Còn {left}/{len(ideas)} ý tưởng chưa có video.")
    return f"{len(ideas)} ý tưởng đã có video"


def _media_done(session: Session, run: AutomationRun, _step: dict[str, Any], _payload: dict[str, Any]) -> str:
    found = _videos(session, run)
    if not found:
        raise Conflict("Chưa có ý tưởng nào được gắn video.")
    return f"Đi tiếp với {len(found)} video"


def _sync(session: Session, run: AutomationRun, step: dict[str, Any]) -> str:
    connected = select(SocialAccount.id).where(SocialAccount.status != "disconnected").limit(1)
    if session.scalar(connected) is None:
        return "Chưa kết nối Page hoặc kênh nào"
    task = _task(session, run, step, "sync", lambda: enqueue(session, "sync_metrics", None, {}), "sync_metrics", None)
    result = _finished(task, "Cập nhật số liệu")
    note = f", {len(result['errors'])} lỗi" if result["errors"] else ""
    return f"Đã cập nhật {result['updated']} bài{note}"


def _report(session: Session, run: AutomationRun, _step: dict[str, Any]) -> str:
    newest = session.scalar(select(AffiliateReport).order_by(AffiliateReport.id.desc()).limit(1))
    if newest and newest.created_at >= run.created_at:
        return f"Đã nhập “{newest.filename}”"
    raise Waiting("Nhập báo cáo mới ở Affiliate Manager. Nếu tuần này không có báo cáo, hãy bỏ qua.")


def _summary(session: Session, _run: AutomationRun, step: dict[str, Any]) -> str:
    step["data"]["report"] = operations.report(session)
    return "Xong phần tổng kết"


def _recommend(session: Session, _run: AutomationRun, step: dict[str, Any]) -> str:
    step["data"]["todo"] = operations.workbench(session)["items"]
    return f"Có {len(step['data']['todo'])} việc nên làm" if step["data"]["todo"] else "Không có việc nào đang chờ"


HANDLERS: dict[str, Callable[[Session, AutomationRun, dict[str, Any]], str]] = {
    "transcript": _transcript,
    "suggest": _suggest,
    "choose": _choose,
    "render": _render,
    "variants": _variants,
    "metadata": _metadata,
    "review": _review,
    "schedule": _schedule,
    "ideas": _ideas,
    "pick_ideas": _pick_ideas,
    "scripts": _scripts,
    "media": _media,
    "sync": _sync,
    "report": _report,
    "summary": _summary,
    "recommend": _recommend,
}
DECISIONS: dict[str, Callable[[Session, AutomationRun, dict[str, Any], dict[str, Any]], str]] = {
    "choose": _choose_done,
    "pick_ideas": _pick_ideas_done,
    "review": _review_done,
    "media": _media_done,
}


# What the page shows


def view(session: Session, run: AutomationRun, full: bool = True) -> dict[str, Any]:
    template = TEMPLATES[run.template]
    shown = {s.id: s for s in template.steps}
    step = _current(run.steps)
    result: dict[str, Any] = {
        "id": run.id,
        "template": run.template,
        "template_name": template.name,
        "name": run.name,
        "status": run.status,
        "created_at": run.created_at,
        "updated_at": run.updated_at,
        "done": sum(s["status"] in OVER for s in run.steps),
        "total": len(run.steps),
        "current": shown[step["id"]].label if step else "",
        "message": (step["error"] or step["message"]) if step else "",
    }
    if not full:
        return result
    steps = []
    for s in run.steps:
        info = shown[s["id"]]
        steps.append(
            {
                **{k: s[k] for k in ("id", "status", "message", "error", "attempts")},
                "label": info.label,
                "note": info.note,
                "gate": info.gate,
                "can_skip": not info.gate or info.id in SKIPPABLE_GATES,
                "can_continue": info.id in DECISIONS,
                "items": [{k: i[k] for k in ("key", "label", "status", "error")} for i in s["data"].get("items", [])],
                "report": s["data"].get("report"),
                "todo": s["data"].get("todo"),
            }
        )
    proposals: list[dict[str, Any]] = []
    if step and step["id"] in {"choose", "pick_ideas"}:
        found = _data(run, "suggest" if step["id"] == "choose" else "ideas").get("proposals", [])
        proposals = [
            {
                "title": p.get("name") or p.get("title", ""),
                "detail": p.get("reason") or p.get("hook", ""),
                "start": p["ranges"][0]["start"] if p.get("ranges") else None,
                "end": p["ranges"][-1]["end"] if p.get("ranges") else None,
            }
            for p in found
        ]
    return {
        **result,
        "input": run.input,
        "steps": steps,
        "log": list(reversed(run.log)),
        "proposals": proposals,
        "videos": [
            {"id": v.id, "name": v.name, "status": v.status}
            for v in (session.get_one(Video, i) for i in _videos(session, run))
        ],
        "ideas": [
            {"id": i.id, "title": i.title, "video_id": i.video_id}
            for i in session.scalars(
                select(Idea).where(Idea.id.in_(_data(run, "pick_ideas").get("idea_ids", []))).order_by(Idea.id)
            )
        ],
    }
