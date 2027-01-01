"""YouTube publishing with videos.insert. Shorts have no API of their own: YouTube classifies the video itself.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.core.time import utcnow
from app.integrations.base import (
    Issue,
    MediaFacts,
    PermissionDenied,
    PlatformRejected,
    PostText,
    RemoteStatus,
    UploadProbe,
)
from app.integrations.youtube import INFO
from app.integrations.youtube.client import YouTubeClient

MAX_BYTES = 256 * 1024**3
SHORTS_MAX_SECONDS = 180
TITLE_MAX, DESCRIPTION_MAX, TAGS_MAX = 100, 5000, 500
PRIVACY = ("private", "unlisted", "public")
# Assignable categories change by region, so the form also accepts any numeric id.
DEFAULT_CATEGORY = "22"
DEFAULT_OPTIONS: dict[str, Any] = {
    "tags": [],
    "category_id": DEFAULT_CATEGORY,
    "language": "vi",
    "privacy": "private",
    # None until the user answers. Never guessed.
    "made_for_kids": None,
    "paid_promotion": False,
    "synthetic_media": False,
    "notify_subscribers": False,
    "links_in_description": False,
}
FAILURES = {
    "conversion": "YouTube không chuyển đổi được video.",
    "invalidFile": "Tệp video không hợp lệ.",
    "emptyFile": "Tệp video trống.",
    "tooSmall": "Tệp video quá nhỏ.",
    "codec": "Codec của video không được hỗ trợ.",
    "uploadAborted": "Lần tải lên đã bị hủy.",
    "claim": "Video bị khiếu nại bản quyền.",
    "copyright": "Video bị từ chối vì bản quyền.",
    "duplicate": "YouTube coi đây là video trùng lặp.",
    "inappropriate": "Video bị từ chối vì nội dung không phù hợp.",
    "legal": "Video bị từ chối vì lý do pháp lý.",
    "length": "Video dài hơn mức kênh được phép.",
    "termsOfUse": "Video vi phạm điều khoản sử dụng.",
    "trademark": "Video bị từ chối vì nhãn hiệu.",
    "uploaderAccountClosed": "Tài khoản tải lên đã bị đóng.",
    "uploaderAccountSuspended": "Tài khoản tải lên đang bị tạm ngưng.",
}


@dataclass(frozen=True)
class Channel:
    id: str
    name: str
    handle: str = ""
    avatar_url: str = ""


def tags_length(tags: list[str]) -> int:
    """YouTube counts separators, and two quotes around a tag that contains a space."""
    return sum(len(t) + (2 if " " in t else 0) for t in tags) + max(len(tags) - 1, 0)


def check_post(post: PostText) -> list[Issue]:
    """Limits documented for the video resource, plus the answers only the user can give."""
    issues: list[Issue] = []

    def error(message: str) -> None:
        issues.append(Issue("error", message))

    options = {**DEFAULT_OPTIONS, **post.options}
    if not post.title.strip():
        error("YouTube cần có tiêu đề.")
    if len(post.title) > TITLE_MAX:
        error(f"Tiêu đề dài {len(post.title)} ký tự, YouTube cho tối đa {TITLE_MAX}.")
    if len(post.text) > DESCRIPTION_MAX:
        error(f"Mô tả dài {len(post.text)} ký tự, YouTube cho tối đa {DESCRIPTION_MAX}.")
    if any(c in post.title + post.text for c in "<>"):
        error("Tiêu đề và mô tả YouTube không được chứa dấu < hoặc >.")
    if (length := tags_length(options["tags"])) > TAGS_MAX:
        error(f"Danh sách thẻ dài {length} ký tự, YouTube cho tối đa {TAGS_MAX}.")
    if options["made_for_kids"] is None:
        error("Hãy chọn video có dành cho trẻ em hay không.")
    if options["privacy"] not in PRIVACY:
        error("Chế độ hiển thị không hợp lệ.")
    if "http" in post.text:
        issues.append(Issue("warning", "Liên kết trong mô tả và bình luận của Shorts không bấm được."))
    return issues


def video_body(post: PostText, publish_at: datetime | None) -> dict[str, Any]:
    options = {**DEFAULT_OPTIONS, **post.options}
    if options["made_for_kids"] is None:
        raise PlatformRejected("Chưa chọn video có dành cho trẻ em hay không.", "yt_made_for_kids")
    snippet: dict[str, Any] = {
        "title": post.title,
        "description": post.text,
        "categoryId": options["category_id"],
        "tags": options["tags"],
    }
    if options["language"]:
        snippet["defaultLanguage"] = snippet["defaultAudioLanguage"] = options["language"]
    # Always explicit: YouTube publishes the video when privacyStatus is left out.
    status: dict[str, Any] = {
        "privacyStatus": "private" if publish_at else options["privacy"],
        "selfDeclaredMadeForKids": options["made_for_kids"],
    }
    if options["synthetic_media"] or post.is_ai_generated:
        status["containsSyntheticMedia"] = True
    if publish_at:
        status["publishAt"] = _iso(publish_at)
    body: dict[str, Any] = {"snippet": snippet, "status": status}
    if options["paid_promotion"]:
        body["paidProductPlacementDetails"] = {"hasPaidProductPlacement": True}
    return body


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def interpret(item: dict[str, Any]) -> RemoteStatus:
    status = item.get("status") or {}
    upload, privacy = status.get("uploadStatus", ""), status.get("privacyStatus", "")
    publish_at = datetime.fromisoformat(status["publishAt"]) if status.get("publishAt") else None
    common: dict[str, Any] = {
        "raw": {"id": item.get("id"), "status": status},
        "visibility": privacy,
        "publish_at": publish_at,
        "owner_id": str((item.get("snippet") or {}).get("channelId", "")),
    }
    if upload in {"failed", "rejected", "deleted"}:
        reason = str(status.get("failureReason") or status.get("rejectionReason") or "")
        return RemoteStatus("error", message=FAILURES.get(reason, f"YouTube báo lỗi: {reason or upload}."), **common)
    if privacy in {"public", "unlisted"}:
        return RemoteStatus("published" if upload == "processed" else "processing", **common)
    if publish_at:
        return RemoteStatus("scheduled", **common)
    return RemoteStatus("private" if upload == "processed" else "processing", **common)


class YouTubePublisher:
    info = INFO
    # YouTube does not document a per-channel number. This is the default daily upload quota of a project.
    daily_limit = 100
    comment_permission = ""
    # A multiple of 256 KiB, as the protocol requires.
    chunk_size = 8 * 1024 * 1024

    def __init__(self, client: YouTubeClient, before_upload: Callable[[], None] = lambda: None) -> None:
        self.client = client
        self._before_upload = before_upload

    def validate(self, media: MediaFacts) -> list[Issue]:
        issues: list[Issue] = []
        if media.size > MAX_BYTES:
            issues.append(Issue("error", "Tệp lớn hơn 256 GB, mức tối đa của YouTube."))
        if media.duration <= 0 or not media.video_codec:
            issues.append(Issue("error", "Không đọc được hình ảnh hoặc thời lượng của video."))
        if media.duration > SHORTS_MAX_SECONDS or media.width > media.height:
            issues.append(
                Issue(
                    "warning",
                    "Video dài hơn 3 phút hoặc nằm ngang nên YouTube sẽ xếp vào video thường, không phải Shorts.",
                )
            )
        elif media.width < 1080 or media.height < 1920:
            issues.append(Issue("warning", "Nên dùng 1080×1920 để Shorts nét hơn."))
        if (
            media.video_codec not in {"", "h264"}
            or media.audio_codec not in {"", "aac"}
            or "mp4" not in media.container
        ):
            issues.append(Issue("warning", "YouTube khuyến nghị MP4 với H.264 và AAC."))
        return issues

    # Upload

    def open_session(self, token: str, post: PostText, size: int, publish_at: datetime | None) -> str:
        self._before_upload()
        notify = bool({**DEFAULT_OPTIONS, **post.options}["notify_subscribers"])
        return self.client.open_session(token, video_body(post, publish_at), size, notify)

    def probe(self, token: str, session_url: str, size: int) -> UploadProbe:
        return self.client.probe(token, session_url, size)

    def send_chunk(self, token: str, session_url: str, path: Path, offset: int, size: int) -> UploadProbe:
        return self.client.send_chunk(token, session_url, path, offset, min(self.chunk_size, size - offset), size)

    # After the upload

    def status(self, token: str, remote_video_id: str) -> RemoteStatus:
        items = self.client.get("videos", token, part="status,snippet", id=remote_video_id).get("items") or []
        return interpret(items[0]) if items else RemoteStatus("missing", message="Không tìm thấy video trên YouTube.")

    def permalink(self, _token: str, remote_video_id: str) -> str:
        return f"https://www.youtube.com/watch?v={remote_video_id}"

    def comment(self, _token: str, _remote_video_id: str, _text: str) -> str:
        raise PermissionDenied("Ứng dụng không bình luận trên YouTube.", "not_supported")

    def set_schedule(
        self, token: str, remote_video_id: str, publish_at: datetime | None, options: dict[str, Any]
    ) -> None:
        """Move the publish time, or remove it and keep the video private. Never makes a video public."""
        if publish_at is not None and publish_at <= utcnow():
            # YouTube publishes at once when the time is in the past.
            raise PlatformRejected("Giờ công khai đã qua.", "time_in_past")
        items = self.client.get("videos", token, part="status", id=remote_video_id).get("items") or []
        if not items:
            raise PlatformRejected("Không tìm thấy video trên YouTube.", "yt_missing")
        current = items[0].get("status", {})
        if current.get("privacyStatus") != "private":
            raise PlatformRejected("Video không còn ở chế độ riêng tư nên không đổi lịch được.", "yt_not_private")
        # These reset to other values when left out of an update.
        keep = {k: current[k] for k in ("embeddable", "publicStatsViewable", "license") if k in current}
        status: dict[str, Any] = {**keep, "privacyStatus": "private"}
        if options.get("made_for_kids") is not None:
            status["selfDeclaredMadeForKids"] = options["made_for_kids"]
        if publish_at:
            status["publishAt"] = _iso(publish_at)
        self.client.update_video(token, "status", {"id": remote_video_id, "status": status})

    # Channel and numbers

    def channels(self, token: str) -> list[Channel]:
        """Channels behind this authorization. Google returns the one picked on the consent screen."""
        found = []
        for item in self.client.get("channels", token, part="snippet", mine="true").get("items") or []:
            snippet = item.get("snippet") or {}
            avatar = str(((snippet.get("thumbnails") or {}).get("default") or {}).get("url", ""))
            found.append(
                Channel(
                    id=str(item["id"]),
                    name=str(snippet.get("title", "")),
                    handle=str(snippet.get("customUrl", "")),
                    avatar_url=avatar if avatar.startswith("https://") else "",
                )
            )
        return found

    def insights(self, token: str, remote_video_id: str) -> tuple[dict[str, float], dict[str, str]]:
        """Public counters exactly as YouTube reports them. Nothing is calculated from them."""
        items = self.client.get("videos", token, part="statistics", id=remote_video_id).get("items") or []
        if not items:
            raise PlatformRejected("Video không còn trên YouTube.", "yt_missing")
        statistics = items[0].get("statistics") or {}
        metrics: dict[str, float] = {}
        missing: dict[str, str] = {}
        for name, field in (("views", "viewCount"), ("reactions", "likeCount"), ("comments", "commentCount")):
            if field in statistics:
                metrics[name] = float(statistics[field])
            else:
                missing[name] = "YouTube không trả về chỉ số này, có thể do kênh đã ẩn."
        return metrics, missing
