"""Posts, comments and insights of a Page through the Graph API (documentation checked for v27.0).

The API does not list Reels: reading /{page}/video_reels is refused and /published_posts leaves Reels out.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import date, datetime, timedelta
from typing import Any

from app.integrations.base import PlatformRejected, PublishError, TokenError, TransientError
from app.integrations.channel import RemoteComment, RemotePost, parse_time
from app.integrations.facebook.client import GraphClient

COMMENT_READ_PERMISSION = "pages_read_user_content"
# Our name -> (documented Page metric, label). Each is asked for alone: one retired metric fails a combined request.
PAGE_METRICS = {
    "views": ("page_media_view", "Lượt xem nội dung"),
    "viewers": ("page_total_media_view_unique", "Người xem"),
    "engagements": ("page_post_engagements", "Lượt tương tác với bài"),
    "follows": ("page_follows", "Người theo dõi"),
    "new_follows": ("page_daily_follows_unique", "Người theo dõi mới"),
    "unfollows": ("page_daily_unfollows_unique", "Bỏ theo dõi"),
    "video_view_time": ("page_video_view_time", "Thời gian xem video (mili giây)"),
}
# Meta accepts at most 90 days between since and until.
MAX_DAYS = 90


def _https(value: Any) -> str:
    return str(value) if str(value or "").startswith("https://") else ""


class FacebookPage:
    def __init__(self, client: GraphClient) -> None:
        self.client = client

    def posts(self, token: str, owner_id: str, cursor: str) -> tuple[list[RemotePost], str]:
        params: dict[str, Any] = {"fields": "id,message,created_time,permalink_url,full_picture", "limit": 50}
        if cursor:
            params["after"] = cursor
        data = self.client.get(f"{owner_id}/published_posts", token, **params)
        found = [
            RemotePost(
                id=str(item["id"]),
                text=str(item.get("message") or ""),
                permalink=_https(item.get("permalink_url")),
                thumbnail_url=_https(item.get("full_picture")),
                privacy="public",
                published_at=parse_time(item.get("created_time")),
            )
            for item in data.get("data") or []
        ]
        return found, _after(data)

    def comments(self, token: str, owner_id: str, target_id: str, cursor: str) -> tuple[list[RemoteComment], str]:
        # `from{id}` only tells the Page's own comments apart; it goes no further than this function.
        params: dict[str, Any] = {
            "fields": "id,message,created_time,like_count,comment_count,can_comment,permalink_url,parent{id},from{id}",
            "filter": "stream",
            "order": "reverse_chronological",
            "limit": 50,
        }
        if cursor:
            params["after"] = cursor
        data = self.client.get(f"{target_id}/comments", token, **params)
        items = data.get("data") or []

        def mine(item: dict[str, Any]) -> bool:
            return str((item.get("from") or {}).get("id", "")) == owner_id

        answered = {str((i.get("parent") or {}).get("id", "")) for i in items if mine(i)}
        found = [
            RemoteComment(
                id=str(item["id"]),
                text=str(item.get("message") or ""),
                created_at=parse_time(item.get("created_time")),
                target_id=target_id,
                parent_id=str((item.get("parent") or {}).get("id", "")),
                likes=int(item.get("like_count") or 0),
                replies=int(item.get("comment_count") or 0),
                is_mine=mine(item),
                answered=str(item["id"]) in answered,
                can_reply=item.get("can_comment") is not False,
                link=_https(item.get("permalink_url")),
            )
            for item in items
        ]
        return found, _after(data)

    def reply(self, token: str, comment_id: str, text: str) -> str:
        data = self.client.post(f"{comment_id}/comments", token, message=text)
        if not data.get("id"):
            raise TransientError("Meta không xác nhận câu trả lời đã được đăng.", "bad_response")
        return str(data["id"])

    def insights(self, token: str, page_id: str, since: date, until: date) -> dict[str, dict[str, Any]]:
        """Daily values of every Page metric, each with its own reason when Meta gives none."""
        if (until - since).days >= MAX_DAYS:
            raise PlatformRejected(f"Meta chỉ cho xem tối đa {MAX_DAYS} ngày mỗi lần.", "range_too_long")
        result: dict[str, dict[str, Any]] = {}
        for name, (remote, label) in PAGE_METRICS.items():
            entry: dict[str, Any] = {"label": label, "metric": remote, "period": "day", "days": [], "reason": ""}
            try:
                data = self.client.get(
                    f"{page_id}/insights",
                    token,
                    metric=remote,
                    period="day",
                    since=since.isoformat(),
                    until=(until + timedelta(days=1)).isoformat(),
                )
                entry["days"] = _days(data)
                if not entry["days"]:
                    entry["reason"] = "Meta không trả về dữ liệu. Page cần ít nhất 100 lượt thích để có số liệu."
            except (TokenError, TransientError):
                raise
            except PublishError as exc:
                entry["reason"] = f"{exc.message} {exc.hint}".strip()
            result[name] = entry
        return result


def _days(data: dict[str, Any]) -> list[dict[str, Any]]:
    """`end_time` closes the day, so the value belongs to the date before it."""
    days = []
    for series in data.get("data") or []:
        for point in series.get("values") or []:
            end, value = parse_time(point.get("end_time")), point.get("value")
            if isinstance(end, datetime) and isinstance(value, int | float):
                days.append({"date": (end - timedelta(days=1)).date().isoformat(), "value": value})
    return days


def _after(data: dict[str, Any]) -> str:
    paging = data.get("paging") or {}
    return str((paging.get("cursors") or {}).get("after") or "") if paging.get("next") else ""
