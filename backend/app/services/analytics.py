"""Collects and summarises real platform metrics. Missing metrics stay missing.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import csv
import io
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.integrations.base import PublishError, RateLimitError, TokenError
from app.integrations.registry import get_publisher
from app.models import AnalyticsSnapshot, PublishHistory, SocialAccount
from app.services.accounts import token_for
from app.services.settings import load_settings
from app.services.youtube import KEEP_UNVERIFIED

# What the YouTube Data API returns for a video. Kept apart from Facebook: a "view" is not the same thing there.
YOUTUBE_METRICS = {"views": "Lượt xem", "reactions": "Lượt thích", "comments": "Bình luận"}
METRICS = {
    "views": "Lượt xem",
    "reach": "Người tiếp cận",
    "impressions": "Lượt hiển thị",
    "reactions": "Cảm xúc",
    "comments": "Bình luận",
    "shares": "Chia sẻ",
    "watch_time_ms": "Tổng thời gian xem",
    "avg_watch_time_ms": "Thời gian xem trung bình",
    "engagement_rate": "Tỷ lệ tương tác",
}
# Totals that only grow, so summing them over videos makes sense.
COUNTERS = ("views", "impressions", "reactions", "comments", "shares", "watch_time_ms")
SYNC_BATCH = 50
MILESTONES = {"24h": timedelta(days=1), "72h": timedelta(days=3), "7d": timedelta(days=7)}
# Later than this and the number no longer describes that age.
MILESTONE_SLACK = timedelta(hours=12)
# Early enough to try for several days before KEEP_UNVERIFIED runs out.
REVERIFY_AFTER = timedelta(days=25)


def with_engagement(metrics: dict[str, Any], unavailable: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Engagement rate = (reactions + comments + shares) / reach, or / views when reach is missing."""
    metrics, unavailable = dict(metrics), dict(unavailable)
    parts = [metrics[k] for k in ("reactions", "comments", "shares") if k in metrics]
    base = metrics.get("reach") or metrics.get("views")
    if parts and base:
        metrics["engagement_rate"] = round(sum(parts) / base, 4)
    else:
        unavailable["engagement_rate"] = "Thiếu lượt tiếp cận, lượt xem hoặc số tương tác để tính."
    return metrics, unavailable


def sync(
    session: Session, before_id: int | None = None, limit: int = SYNC_BATCH, platform: str = "", stale_hours: int = 0
) -> dict[str, Any]:
    """Fetch metrics for one batch of posts, newest first. Call again with `next_id` until it is None."""
    query = (
        select(PublishHistory, SocialAccount)
        .join(SocialAccount, SocialAccount.id == PublishHistory.account_id)
        .where(SocialAccount.status != "disconnected")
        .order_by(PublishHistory.id.desc())
        .limit(limit)
    )
    if before_id is not None:
        query = query.where(PublishHistory.id < before_id)
    if platform:
        query = query.where(PublishHistory.platform == platform)
    if stale_hours:
        # Skips posts with recent numbers, so refreshing old posts does not spend calls on new ones.
        fresh = select(AnalyticsSnapshot.id).where(
            AnalyticsSnapshot.history_id == PublishHistory.id,
            AnalyticsSnapshot.created_at > utcnow() - timedelta(hours=stale_hours),
        )
        query = query.where(~fresh.exists())
    rows = [(h, a) for h, a in session.execute(query)]
    updated, errors, limited = _fetch(session, rows)
    more = len(rows) == limit and not limited
    return {"updated": updated, "total": len(rows), "errors": errors[:10], "next_id": rows[-1][0].id if more else None}


def _fetch(session: Session, rows: list[tuple[PublishHistory, SocialAccount]]) -> tuple[int, list[str], bool]:
    """Returns (saved, errors, rate limited). A Page that refuses its token is not asked again in this batch."""
    version = load_settings(session).graph_api_version
    updated, errors, limited = 0, [], False
    skip: set[int] = set()
    for history, account in rows:
        if account.id in skip:
            continue
        try:
            adapter = get_publisher(history.platform, version)
            metrics, unavailable = adapter.insights(token_for(account), history.remote_video_id)
        except (TokenError, RateLimitError) as exc:
            skip.add(account.id)
            limited = limited or isinstance(exc, RateLimitError)
            errors.append(f"{account.name}: {exc.message} {exc.hint}".strip())
            continue
        except PublishError as exc:
            if exc.code == "yt_missing":
                # YouTube requires dropping the numbers of a video that no longer exists.
                session.execute(delete(AnalyticsSnapshot).where(AnalyticsSnapshot.history_id == history.id))
                session.commit()
            errors.append(f"{history.title or history.remote_video_id}: {exc.message}")
            continue
        session.add(AnalyticsSnapshot(history_id=history.id, metrics=metrics, unavailable=unavailable))
        session.commit()
        updated += 1
    return updated, errors, limited


def sync_due(session: Session, limit: int = 20) -> int:
    """Collect numbers when posts reach 24 hours, 72 hours and 7 days, so posts can be compared at equal age."""
    now = utcnow()
    due: dict[int, tuple[PublishHistory, SocialAccount]] = {}
    for age in MILESTONES.values():
        reached = select(AnalyticsSnapshot.id).where(
            AnalyticsSnapshot.history_id == PublishHistory.id,
            func.julianday(AnalyticsSnapshot.created_at)
            >= func.julianday(PublishHistory.published_at) + age / timedelta(days=1),
        )
        found = session.execute(
            select(PublishHistory, SocialAccount)
            .join(SocialAccount, SocialAccount.id == PublishHistory.account_id)
            .where(
                SocialAccount.status == "connected",
                PublishHistory.published_at <= now - age,
                PublishHistory.published_at > now - age - MILESTONE_SLACK,
                ~reached.exists(),
            )
            .limit(limit)
        )
        for history, account in found:
            due[history.id] = (history, account)
    return _fetch(session, list(due.values())[:limit])[0] if due else 0


def reverify_youtube(session: Session, limit: int = SYNC_BATCH) -> int:
    """YouTube lets us keep a video's numbers only while we confirm every 30 days that the video still exists.

    Fetching them again is that confirmation. Numbers that could not be confirmed in time are deleted.
    """
    now = utcnow()
    newest = (
        select(AnalyticsSnapshot.history_id, func.max(AnalyticsSnapshot.created_at).label("at"))
        .join(PublishHistory, PublishHistory.id == AnalyticsSnapshot.history_id)
        .where(PublishHistory.platform == "youtube")
        .group_by(AnalyticsSnapshot.history_id)
        .subquery()
    )
    due = session.execute(
        select(PublishHistory, SocialAccount)
        .join(SocialAccount, SocialAccount.id == PublishHistory.account_id)
        .join(newest, newest.c.history_id == PublishHistory.id)
        .where(SocialAccount.status == "connected", newest.c.at < now - REVERIFY_AFTER)
        .order_by(newest.c.at)
        .limit(limit)
    )
    updated = _fetch(session, [(h, a) for h, a in due])[0]
    stale = select(newest.c.history_id).where(newest.c.at < now - KEEP_UNVERIFIED)
    session.execute(
        delete(AnalyticsSnapshot)
        .where(AnalyticsSnapshot.history_id.in_(stale))
        .execution_options(synchronize_session=False)
    )
    session.commit()
    return updated


def at_milestones(session: Session, rows: list[dict[str, Any]]) -> dict[int, dict[str, dict[str, Any]]]:
    """First snapshot of each post inside every milestone window. Posts measured late have none."""
    published = {r["history_id"]: r["published_at"] for r in rows}
    result: dict[int, dict[str, dict[str, Any]]] = {i: {} for i in published}
    query = select(AnalyticsSnapshot).where(AnalyticsSnapshot.history_id.in_(published)).order_by(AnalyticsSnapshot.id)
    for snapshot in session.scalars(query):
        age = snapshot.created_at - published[snapshot.history_id]
        for name, milestone in MILESTONES.items():
            if milestone <= age < milestone + MILESTONE_SLACK:
                result[snapshot.history_id].setdefault(name, snapshot.metrics)
    return result


def newest_metrics(session: Session, platform: str) -> dict[int, tuple[dict[str, Any], datetime]]:
    """Last collected numbers by history id, exactly as received."""
    newest = select(func.max(AnalyticsSnapshot.id)).group_by(AnalyticsSnapshot.history_id)
    query = (
        select(AnalyticsSnapshot)
        .join(PublishHistory, PublishHistory.id == AnalyticsSnapshot.history_id)
        .where(AnalyticsSnapshot.id.in_(newest), PublishHistory.platform == platform)
    )
    return {x.history_id: (x.metrics, x.created_at) for x in session.scalars(query)}


def latest_rows(
    session: Session,
    account_id: int | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    platform: str = "facebook",
) -> list[dict[str, Any]]:
    newest = select(func.max(AnalyticsSnapshot.id)).group_by(AnalyticsSnapshot.history_id)
    query = (
        select(PublishHistory, AnalyticsSnapshot)
        .outerjoin(
            AnalyticsSnapshot,
            (AnalyticsSnapshot.history_id == PublishHistory.id) & AnalyticsSnapshot.id.in_(newest),
        )
        .where(PublishHistory.platform == platform, PublishHistory.source == "api")
        .order_by(PublishHistory.published_at.desc())
    )
    if account_id:
        query = query.where(PublishHistory.account_id == account_id)
    if since:
        query = query.where(PublishHistory.published_at >= since)
    if until:
        query = query.where(PublishHistory.published_at <= until)
    rows = []
    for history, snapshot in session.execute(query):
        metrics, unavailable = (snapshot.metrics, snapshot.unavailable) if snapshot else ({}, {})
        if snapshot and platform != "youtube":
            # YouTube's policy forbids deriving new metrics from its numbers.
            metrics, unavailable = with_engagement(metrics, unavailable)
        rows.append(
            {
                "history_id": history.id,
                "video_id": history.video_id,
                "title": history.title,
                "topic": history.topic,
                "page_name": history.page_name,
                "account_id": history.account_id,
                "platform": history.platform,
                "permalink": history.permalink,
                "duration": history.duration,
                "published_at": history.published_at,
                "fetched_at": snapshot.created_at if snapshot else None,
                "metrics": metrics,
                "unavailable": unavailable,
            }
        )
    return rows


def trend(session: Session, history_ids: list[int]) -> dict[str, list[dict[str, Any]]]:
    """Running totals per day on which numbers were fetched, from the snapshots kept for these posts."""
    zone = ZoneInfo(load_settings(session).timezone)
    snapshots = session.scalars(
        select(AnalyticsSnapshot)
        .where(AnalyticsSnapshot.history_id.in_(history_ids))
        .order_by(AnalyticsSnapshot.created_at, AnalyticsSnapshot.id)
    )
    newest: dict[str, dict[int, float]] = {key: {} for key in COUNTERS}
    result: dict[str, dict[str, float]] = {key: {} for key in COUNTERS}
    for snapshot in snapshots:
        day = snapshot.created_at.astimezone(zone).strftime("%Y-%m-%d")
        for key in COUNTERS:
            if snapshot.metrics.get(key) is not None:
                newest[key][snapshot.history_id] = snapshot.metrics[key]
                result[key][day] = sum(newest[key].values())
    return {key: [{"date": d, "value": v} for d, v in days.items()] for key, days in result.items() if days}


def to_csv(session: Session, rows: list[dict[str, Any]]) -> str:
    zone = ZoneInfo(load_settings(session).timezone)
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Tiêu đề", "Chủ đề", "Page", "Đăng lúc", "Liên kết", "Cập nhật số liệu lúc", *METRICS.values()])
    for row in rows:
        published = row["published_at"].astimezone(zone).strftime("%Y-%m-%d %H:%M")
        fetched = row["fetched_at"].astimezone(zone).strftime("%Y-%m-%d %H:%M") if row["fetched_at"] else ""
        cells = [
            safe_cell(row["title"]),
            safe_cell(row["topic"]),
            safe_cell(row["page_name"]),
            published,
            row["permalink"],
            fetched,
        ]
        writer.writerow([*cells, *(row["metrics"].get(m, "") for m in METRICS)])
    # The byte order mark makes Excel read UTF-8 correctly.
    return "\ufeff" + out.getvalue()


def safe_cell(value: str) -> str:
    """Stop spreadsheet apps from running text as a formula."""
    return f"'{value}" if value[:1] in {"=", "+", "-", "@", "\t", "\r"} else value


def summary_text(session: Session) -> str:
    """Compact table for AI analysis. Empty when there is no real data."""
    rows = [r for r in latest_rows(session) if r["metrics"]][:40]
    if not rows:
        return ""
    zone = ZoneInfo(load_settings(session).timezone)
    lines = [f"Số video có số liệu: {len(rows)}. Lấy lúc {utcnow().astimezone(zone):%Y-%m-%d %H:%M}."]
    for row in rows:
        when = row["published_at"].astimezone(zone).strftime("%Y-%m-%d %H:%M (thứ %u)")
        numbers = ", ".join(f"{METRICS[k]}: {v:g}" for k, v in row["metrics"].items() if k in METRICS)
        title, topic = row["title"] or "(không tiêu đề)", row["topic"] or "không rõ"
        lines.append(f"- {title} | chủ đề: {topic} | dài {row['duration']:.0f} giây | đăng {when} | {numbers}")
    return "\n".join(lines)
