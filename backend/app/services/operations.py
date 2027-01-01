"""What needs doing today, the weekly report and content experiments. Everything is counted from stored data.

YouTube statistics are shown as received and never averaged, added up or sent to an AI.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import csv
import io
from collections import Counter
from datetime import date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Invalid, NotFound
from app.core.time import utcnow
from app.models import (
    AffiliateReport,
    AutomationRun,
    Clip,
    Experiment,
    Idea,
    ProcessingTask,
    PublishHistory,
    PublishingJob,
    SocialAccount,
    Video,
)
from app.services import revenue, workflow
from app.services.analytics import METRICS, MILESTONES, YOUTUBE_METRICS, at_milestones, safe_cell
from app.services.research import STAGES, view_ideas
from app.services.settings import load_settings
from app.services.system import disk_status

REPORT_REMINDER = timedelta(days=7)
TOKEN_WARNING = timedelta(days=7)
SMALL_SAMPLE = 10
# What a report calls each kind of background work.
TASKS = {
    "process": "Xử lý video",
    "render_clip": "Dựng clip",
    "analyse": "Phân tích video",
    "transcribe": "Nhận dạng giọng nói",
    "ai_task": "Viết bằng AI trên máy",
}


def today(session: Session) -> date:
    return utcnow().astimezone(ZoneInfo(load_settings(session).timezone)).date()


def _day_start(day: date, zone: ZoneInfo) -> datetime:
    return datetime.combine(day, time(), zone)


def _count(session: Session, query: Any) -> int:
    return session.scalar(select(func.count()).select_from(query.subquery())) or 0


def workbench(session: Session) -> dict[str, Any]:
    """Work waiting for the user, most urgent first. Only entries that have something to do."""
    now, settings = utcnow(), load_settings(session)
    zone = ZoneInfo(settings.timezone)
    day = today(session)
    items: list[dict[str, Any]] = []

    def add(key: str, level: str, count: int, title: str, hint: str, to: str) -> None:
        if count:
            items.append({"id": key, "level": level, "count": count, "title": title, "hint": hint, "to": to})

    jobs = Counter(
        {s: n for s, n in session.execute(select(PublishingJob.status, func.count()).group_by(PublishingJob.status))}
    )
    videos = Counter({s: n for s, n in session.execute(select(Video.status, func.count()).group_by(Video.status))})
    accounts = list(session.scalars(select(SocialAccount).where(SocialAccount.status != "disconnected")))

    broken = [a.name for a in accounts if a.status == "error"]
    add("accounts", "urgent", len(broken), "Kết nối bị lỗi", ", ".join(broken), "/accounts")
    add(
        "review",
        "urgent",
        jobs[workflow.NEEDS_REVIEW],
        "Bài cần bạn kiểm tra trên nền tảng",
        "Ứng dụng không chắc bài đã lên hay chưa nên không tự gửi lại.",
        "/queue?status=needs_review",
    )
    add(
        "missed",
        "urgent",
        jobs[workflow.MISSED],
        "Bài bị lỡ giờ",
        "Máy tắt, ngủ hoặc mất mạng. Chọn giờ mới cho từng bài, không có bài nào được đăng bù.",
        "/queue?status=missed",
    )
    add("failed", "urgent", jobs[workflow.FAILED], "Bài đăng lỗi", "Xem lỗi rồi thử lại.", "/queue?status=failed")
    expiring = [a.name for a in accounts if a.token_expires_at and now < a.token_expires_at < now + TOKEN_WARNING]
    add(
        "tokens",
        "urgent",
        len(expiring),
        "Token sắp hết hạn",
        f"{', '.join(expiring)}. Kết nối lại trước khi lên lịch thêm.",
        "/accounts",
    )
    disk = disk_status()
    low = disk["free"] < max(settings.min_free_disk_mb * 1024 * 1024 * 2, disk["total"] * 0.05)
    add(
        "disk",
        "urgent",
        int(low),
        "Ổ đĩa sắp đầy",
        f"Còn {disk['free'] / 1e9:.1f} GB. Dựng video cần chỗ trống.",
        "/system",
    )

    waiting = select(AutomationRun.id).where(AutomationRun.status.in_(["waiting", "failed"]))
    add("automation", "today", _count(session, waiting), "Quy trình đang chờ bạn", "", "/automation")
    add(
        "approve",
        "today",
        videos["awaiting_approval"],
        "Nội dung chờ duyệt",
        "Xem lại trước khi lên lịch.",
        "/library?status=awaiting_approval",
    )
    tomorrow = _day_start(day + timedelta(days=1), zone)
    soon = list(
        session.execute(
            select(PublishingJob.status, PublishingJob.paused).where(
                PublishingJob.status.in_([workflow.SCHEDULED, workflow.REMOTE_SCHEDULED]),
                PublishingJob.scheduled_at.between(now, tomorrow),
            )
        )
    )
    local = sum(s == workflow.SCHEDULED for s, _ in soon)
    add(
        "upcoming",
        "today",
        len(soon),
        "Bài lên lịch trong hôm nay",
        f"{local} bài cần máy bật đến giờ đăng." if local else "YouTube giữ lịch, bạn có thể tắt máy.",
        "/queue?status=scheduled,remote_scheduled",
    )
    manual = select(PublishingJob.id).where(
        PublishingJob.status.in_([workflow.PUBLISHED, workflow.UPLOADED_PRIVATE]),
        or_(PublishingJob.manual_status == "todo", PublishingJob.comment_status.in_(["failed", "unknown"])),
    )
    add(
        "manual",
        "today",
        _count(session, manual),
        "Việc làm tay sau khi đăng",
        "Gắn sản phẩm, link trang kênh hoặc nhãn hợp tác.",
        "/affiliate?tab=manual",
    )
    due = select(Idea.id).where(
        Idea.archived.is_(False), Idea.video_id.is_(None), or_(Idea.planned_on <= day, Idea.deadline <= day)
    )
    add("ideas", "today", _count(session, due), "Ý tưởng đến ngày làm", "Chưa có video.", "/ideas")
    review = select(Experiment.id).where(Experiment.status == "running", Experiment.review_on <= day)
    add(
        "experiments",
        "today",
        _count(session, review),
        "Thử nghiệm đến ngày xem kết quả",
        "",
        "/growth?tab=experiments",
    )

    working = select(ProcessingTask.id).where(ProcessingTask.status.in_(["queued", "running"]))
    add("rendering", "info", _count(session, working), "Tác vụ nền đang chạy hoặc chờ", "", "/system")
    drafts = select(Clip.video_id).where(or_(Clip.rendered_revision.is_(None), Clip.rendered_revision != Clip.revision))
    first = session.scalar(drafts.order_by(Clip.id.desc()).limit(1))
    add("clips", "info", _count(session, drafts), "Clip chưa dựng", "", f"/studio/{first}?panel=clips")
    add(
        "editing",
        "info",
        videos["imported"] + videos["editing"] + videos["draft"],
        "Video chưa xong nội dung",
        "",
        "/library?status=imported,editing,draft",
    )
    for platform, name in (("facebook", "Facebook"), ("youtube", "YouTube")):
        # The app cannot know whether there are new comments without asking the platform, so it only reminds.
        recent = select(PublishHistory.id).where(
            PublishHistory.platform == platform, PublishHistory.published_at > now - timedelta(days=7)
        )
        add(
            f"comments_{platform}",
            "info",
            _count(session, recent),
            f"Xem bình luận của bài {name} trong 7 ngày qua",
            "Số này là số bài, chưa phải số bình luận.",
            f"/{platform}/comments",
        )
    newest = session.scalar(select(func.max(AffiliateReport.created_at)).where(AffiliateReport.reverted_at.is_(None)))
    if newest and newest < now - REPORT_REMINDER:
        when = newest.astimezone(zone).strftime("%d/%m/%Y")
        add("report", "info", 1, "Nhập báo cáo Affiliate mới", f"Lần gần nhất: {when}.", "/affiliate?tab=reports")
    order = {"urgent": 0, "today": 1, "info": 2}
    items.sort(key=lambda i: order[i["level"]])
    return {"day": day, "items": items, "disk": disk}


# Weekly report


def report(session: Session, until: date | None = None, days: int = 7) -> dict[str, Any]:
    """Counts of the user's own work. `until` is the last day included."""
    zone = ZoneInfo(load_settings(session).timezone)
    last = until or today(session)
    first = last - timedelta(days=days - 1)
    start, end = _day_start(first, zone), _day_start(last + timedelta(days=1), zone)

    def within(column: Any) -> Any:
        return (column >= start) & (column < end)

    posts = session.execute(
        select(PublishHistory.platform, PublishHistory.page_name, PublishHistory.source, func.count())
        .where(within(PublishHistory.published_at))
        .group_by(PublishHistory.platform, PublishHistory.page_name, PublishHistory.source)
        .order_by(func.count().desc())
    )
    problems = session.execute(
        select(PublishingJob.status, func.count())
        .where(
            PublishingJob.status.in_([workflow.FAILED, workflow.NEEDS_REVIEW, workflow.MISSED]),
            within(PublishingJob.scheduled_at),
        )
        .group_by(PublishingJob.status)
    )
    tasks: dict[str, dict[str, Any]] = {}
    for kind, status, began, ended in session.execute(
        select(ProcessingTask.kind, ProcessingTask.status, ProcessingTask.started_at, ProcessingTask.finished_at).where(
            ProcessingTask.kind.in_(TASKS), within(ProcessingTask.finished_at)
        )
    ):
        row = tasks.setdefault(
            kind, {"label": TASKS[kind], "succeeded": 0, "failed": 0, "cancelled": 0, "minutes": 0.0}
        )
        row[status] += 1
        if status == "succeeded" and began and ended:
            row["minutes"] += (ended - began).total_seconds() / 60
    for row in tasks.values():
        row["minutes"] = round(row["minutes"], 1)
    stages = Counter(r["stage"] for r in view_ideas(session, list(session.scalars(select(Idea).where(~Idea.archived)))))
    videos = {s: n for s, n in session.execute(select(Video.status, func.count()).group_by(Video.status))}
    money = revenue.summary(session, revenue.Filters(since=start, until=end - timedelta(microseconds=1)))
    return {
        "since": first.isoformat(),
        "until": last.isoformat(),
        "imported": session.scalar(select(func.count(Video.id)).where(within(Video.created_at))) or 0,
        "posts": [{"platform": p, "account": a, "source": s, "count": n} for p, a, s, n in posts],
        "problems": {s: n for s, n in problems},
        "videos": videos,
        "ideas": [{"id": k, "label": v, "count": stages[k]} for k, v in STAGES.items() if stages[k]],
        "tasks": list(tasks.values()),
        "affiliate": {
            "has_data": money["has_data"],
            "currency": money["currency"],
            "currencies": money["currencies"],
            "decimals": money["decimals"],
            "orders": money["orders"],
            "statuses": money["statuses"],
            "last_import": money["last_import"].isoformat() if money["last_import"] else None,
        },
        "todo": [{k: i[k] for k in ("title", "count", "level")} for i in workbench(session)["items"]],
    }


def report_csv(data: dict[str, Any]) -> str:
    rows: list[list[Any]] = [["Mục", "Chi tiết", "Giá trị"], ["Kỳ báo cáo", data["since"], data["until"]]]
    rows.append(["Video nhập mới", "", data["imported"]])
    names = {"facebook": "Facebook", "youtube": "YouTube"}
    rows += [
        ["Bài đã đăng", f"{names.get(p['platform'], p['platform'])}: {p['account']}", p["count"]] for p in data["posts"]
    ]
    labels = {"failed": "Lỗi", "needs_review": "Cần kiểm tra", "missed": "Lỡ giờ"}
    rows += [["Bài có vấn đề", labels[k], n] for k, n in data["problems"].items()]
    rows += [["Ý tưởng", i["label"], i["count"]] for i in data["ideas"]]
    for t in data["tasks"]:
        rows += [
            [t["label"], "Thành công", t["succeeded"]],
            [t["label"], "Lỗi", t["failed"]],
            [t["label"], "Số phút", t["minutes"]],
        ]
    money = data["affiliate"]
    if money["has_data"]:
        scale = 10 ** money["decimals"]
        for s in money["statuses"].values():
            if s["commission"] is not None:
                value = s["commission"] / scale if money["decimals"] else s["commission"]
                rows.append(["Hoa hồng", f"{s['label']} ({money['currency']})", value])
    rows += [["Việc đang chờ", i["title"], i["count"]] for i in data["todo"]]
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerows([safe_cell(c) if isinstance(c, str) else c for c in row] for row in rows)
    return "\ufeff" + out.getvalue()


# Experiments


def metric_names(platform: str) -> dict[str, str]:
    return YOUTUBE_METRICS if platform == "youtube" else METRICS


def get_experiment(session: Session, item_id: int) -> Experiment:
    found = session.get(Experiment, item_id)
    if found is None:
        raise NotFound("Không tìm thấy thử nghiệm.")
    return found


def save_experiment(session: Session, item: Experiment, values: dict[str, Any]) -> Experiment:
    if values["metric"] not in metric_names(values["platform"]):
        raise Invalid("Chỉ số này không có trên nền tảng đã chọn.")
    campaign = values["campaign_id"]
    if campaign and campaign not in {c.id for c in load_settings(session).affiliate_campaigns}:
        raise Invalid("Không tìm thấy chiến dịch đã chọn.")
    ids = [i for arm in values["arms"] for i in arm["history_ids"]]
    if len(ids) != len(set(ids)):
        raise Invalid("Một bài chỉ nằm trong một nhóm.")
    found = session.execute(select(PublishHistory.id, PublishHistory.platform).where(PublishHistory.id.in_(ids)))
    known = {i: p for i, p in found}
    if set(ids) - known.keys():
        raise Invalid("Có bài đăng không còn trong lịch sử.")
    if any(p != values["platform"] for p in known.values()):
        raise Invalid(
            "Chỉ so sánh bài trên cùng một nền tảng.", hint="Facebook và YouTube đếm lượt xem theo cách khác nhau."
        )
    if values["status"] == "done" and not values["conclusion"].strip():
        raise Conflict("Hãy ghi kết luận trước khi kết thúc thử nghiệm.")
    for key, value in values.items():
        setattr(item, key, value)
    session.add(item)
    session.commit()
    return item


def view_experiment(session: Session, item: Experiment) -> dict[str, Any]:
    """Every post at the same age. Averages only for Facebook, and never a verdict."""
    ids = [i for arm in item.arms for i in arm["history_ids"]]
    posts = {h.id: h for h in session.scalars(select(PublishHistory).where(PublishHistory.id.in_(ids)))}
    ages = at_milestones(session, [{"history_id": h.id, "published_at": h.published_at} for h in posts.values()])
    arms, sources = [], []
    for arm in item.arms:
        rows = []
        for history_id in arm["history_ids"]:
            if (post := posts.get(history_id)) is None:
                continue
            value = ages[history_id].get(item.window, {}).get(item.metric)
            waiting = utcnow() < post.published_at + MILESTONES[item.window]
            reason = "" if value is not None else "Chưa đủ tuổi" if waiting else "Không có số liệu đúng mốc này"
            video = session.get(Video, post.video_id) if post.video_id else None
            sources.append((arm["label"], (video.parent_video_id or video.id) if video else None))
            rows.append(
                {
                    "history_id": history_id,
                    "title": post.title,
                    "permalink": post.permalink,
                    "published_at": post.published_at,
                    "value": value,
                    "reason": reason,
                }
            )
        numbers = [r["value"] for r in rows if r["value"] is not None]
        average = round(sum(numbers) / len(numbers), 4) if numbers and item.platform == "facebook" else None
        arms.append({**arm, "posts": rows, "measured": len(numbers), "average": average})
    notes = []
    if arms and min(a["measured"] for a in arms) < SMALL_SAMPLE:
        notes.append(f"Có nhóm dưới {SMALL_SAMPLE} bài có số liệu. Khác biệt này có thể chỉ là ngẫu nhiên.")
    if len({label for label, _ in sources}) > 1:
        by_source: dict[int, set[str]] = {}
        for label, source in sources:
            if source:
                by_source.setdefault(source, set()).add(label)
        if any(len(labels) > 1 for labels in by_source.values()):
            notes.append("Hai nhóm có bài từ cùng một video gốc. Tránh đăng nhiều bản gần giống nhau.")
    if item.platform == "youtube":
        notes.append("Chính sách YouTube không cho tính chỉ số mới từ số liệu của họ, nên chỉ hiện số của từng video.")
    notes.append("Giờ đăng, chủ đề và người xem cũng ảnh hưởng. Kết quả không chứng minh nguyên nhân.")
    return {
        **{c.name: getattr(item, c.name) for c in Experiment.__table__.columns},
        "metric_label": metric_names(item.platform).get(item.metric, item.metric),
        "arms": arms,
        "notes": notes,
    }


def list_experiments(session: Session) -> list[dict[str, Any]]:
    return [view_experiment(session, e) for e in session.scalars(select(Experiment).order_by(Experiment.id.desc()))]
