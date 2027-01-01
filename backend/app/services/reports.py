"""Live reports from YouTube Analytics and Facebook Page insights. Kept in memory for minutes, never on disk.

YouTube numbers are passed on exactly as received: no totals, rates or comparisons are calculated from them.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import threading
import time
from collections.abc import Callable
from datetime import date
from typing import Any

from sqlalchemy.orm import Session

from app.core.errors import Invalid
from app.core.time import utcnow
from app.integrations import registry
from app.integrations.base import PublishError, TokenError, TransientError
from app.integrations.facebook.page import MAX_DAYS, FacebookPage
from app.integrations.youtube.client import YouTubeClient
from app.integrations.youtube.oauth import SCOPE_ANALYTICS, SCOPE_REVENUE
from app.services import accounts
from app.services.channels import connected, list_posts, require
from app.services.settings import load_settings

KEEP_SECONDS = 15 * 60
_CORE = "views,engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage"
# Only dimension, metric and filter combinations listed in YouTube's channel reports.
REPORTS: dict[str, tuple[str, dict[str, str]]] = {
    "summary": ("Tổng quan", {"metrics": f"{_CORE},subscribersGained,subscribersLost,likes,comments,shares"}),
    "daily": (
        "Theo ngày",
        {"metrics": f"{_CORE},subscribersGained,subscribersLost", "dimensions": "day", "sort": "day"},
    ),
    "videos": (
        "Video",
        {
            "metrics": f"{_CORE},subscribersGained",
            "dimensions": "video",
            "sort": "-views",
            "maxResults": "25",
        },
    ),
    "traffic": (
        "Nguồn lưu lượng",
        {"metrics": "views,estimatedMinutesWatched", "dimensions": "insightTrafficSourceType", "sort": "-views"},
    ),
    "countries": (
        "Quốc gia",
        {"metrics": "views,estimatedMinutesWatched", "dimensions": "country", "sort": "-views", "maxResults": "25"},
    ),
    "retention": (
        "Giữ chân người xem",
        {"metrics": "audienceWatchRatio,relativeRetentionPerformance", "dimensions": "elapsedVideoTimeRatio"},
    ),
    "revenue": ("Doanh thu quảng cáo ước tính", {"metrics": "estimatedRevenue", "currency": "USD"}),
}
METRICS = {
    "views": "Lượt xem",
    "engagedViews": "Lượt xem có tương tác",
    "estimatedMinutesWatched": "Phút xem ước tính",
    "averageViewDuration": "Thời lượng xem trung bình (giây)",
    "averageViewPercentage": "Phần trăm xem trung bình",
    "subscribersGained": "Người đăng ký mới",
    "subscribersLost": "Hủy đăng ký",
    "likes": "Lượt thích",
    "comments": "Bình luận",
    "shares": "Chia sẻ",
    "audienceWatchRatio": "Tỷ lệ xem",
    "relativeRetentionPerformance": "So với video cùng độ dài",
    "estimatedRevenue": "Doanh thu ước tính (USD)",
}

_cache: dict[tuple[Any, ...], tuple[float, dict[str, Any]]] = {}
_lock = threading.Lock()


def forget_reports() -> None:
    with _lock:
        _cache.clear()


def _remember(key: tuple[Any, ...], refresh: bool, load: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    now = time.monotonic()
    with _lock:
        for old in [k for k, (at, _) in _cache.items() if now - at > KEEP_SECONDS]:
            del _cache[old]
        if not refresh and key in _cache:
            return _cache[key][1]
    data = load()
    with _lock:
        _cache[key] = (now, data)
    return data


def _check_range(since: date, until: date) -> None:
    if until < since:
        raise Invalid("Ngày kết thúc phải sau ngày bắt đầu.")


def youtube(
    session: Session, account_id: int, since: date, until: date, video_id: str = "", refresh: bool = False
) -> dict[str, Any]:
    account = connected(session, account_id, "youtube")
    require(account, SCOPE_ANALYTICS, what="xem YouTube Analytics")
    _check_range(since, until)
    titles = {p["remote_id"]: p["title"] for p in list_posts(session, "youtube", account_id=account_id)}
    revenue_allowed = account.permissions is None or SCOPE_REVENUE in account.permissions
    channel_id = account.external_id

    def load() -> dict[str, Any]:
        client, token = registry.make_youtube_client(), accounts.token_for(account)
        session.commit()
        common = {"ids": f"channel=={channel_id}", "startDate": since.isoformat(), "endDate": until.isoformat()}
        result: dict[str, Any] = {}
        for name, (label, query) in REPORTS.items():
            entry: dict[str, Any] = {"label": label, "columns": [], "rows": [], "reason": ""}
            result[name] = entry
            if name == "retention" and not video_id:
                entry["reason"] = "Chọn một video để xem."
            elif name == "videos" and video_id:
                entry["reason"] = "Bỏ chọn video để xem danh sách."
            elif name == "revenue" and not revenue_allowed:
                entry["reason"] = "Kênh chưa cấp quyền xem doanh thu. Kết nối lại và chọn thêm quyền này."
            else:
                _query(client, token, entry, {**common, **query}, video_id)
        return {
            "reports": result,
            "metrics": METRICS,
            "fetched_at": utcnow(),
            "since": since,
            "until": until,
            "source": "YouTube Analytics API",
        }

    try:
        data = _remember(("youtube", account_id, since, until, video_id), refresh, load)
    except PublishError as exc:
        raise accounts.as_app_error(exc) from exc
    return {**data, "titles": titles}


def _query(client: YouTubeClient, token: str, entry: dict[str, Any], params: dict[str, str], video_id: str) -> None:
    if video_id:
        params["filters"] = f"video=={video_id}"
    try:
        data = client.report(token, **params)
    except (TokenError, TransientError):
        raise
    except PublishError as exc:
        if exc.code in {"yt_analytics_disabled", "yt_scope"}:
            raise
        # A report that does not exist for this channel must not hide the others.
        entry["reason"] = f"{exc.message} {exc.hint}".strip()
        return
    entry["columns"] = [str(c.get("name", "")) for c in data.get("columnHeaders") or []]
    entry["rows"] = data.get("rows") or []
    if not entry["rows"]:
        entry["reason"] = "YouTube chưa có dữ liệu cho khoảng này. Số liệu thường trễ vài ngày."


def facebook(session: Session, account_id: int, since: date, until: date, refresh: bool = False) -> dict[str, Any]:
    account = connected(session, account_id, "facebook")
    require(account, "read_insights", what="xem số liệu của Page")
    _check_range(since, until)
    if (until - since).days >= MAX_DAYS:
        raise Invalid(f"Meta chỉ cho xem tối đa {MAX_DAYS} ngày mỗi lần.")
    page = FacebookPage(registry.make_graph_client(load_settings(session).graph_api_version))
    page_id = account.external_id

    def load() -> dict[str, Any]:
        token = accounts.token_for(account)
        session.commit()
        return {
            "metrics": page.insights(token, page_id, since, until),
            "fetched_at": utcnow(),
            "since": since,
            "until": until,
            "source": "Facebook Page Insights",
        }

    try:
        return _remember(("facebook", account_id, since, until), refresh, load)
    except PublishError as exc:
        raise accounts.as_app_error(exc) from exc
