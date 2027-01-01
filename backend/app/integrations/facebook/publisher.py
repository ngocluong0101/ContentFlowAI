"""Facebook Reels publishing, following Meta's Reels Publishing API guide (checked for v27.0).

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.integrations.base import (
    Issue,
    MediaFacts,
    PageInfo,
    PlatformInfo,
    PlatformRejected,
    PostText,
    PublishError,
    RemoteStatus,
    TokenError,
    TokenInfo,
    TransientError,
    UploadSession,
)
from app.integrations.facebook.client import GraphClient, check_upload_url

INFO = PlatformInfo(
    id="facebook",
    name="Facebook Reels",
    available=True,
    docs_url="https://developers.facebook.com/docs/video-api/guides/reels-publishing/",
    capabilities={
        "oauth": "no",
        "token_refresh": "no",
        "validation": "yes",
        "resumable_upload": "yes",
        "native_schedule": "no",
        "local_schedule": "yes",
        "analytics": "optional",
        "comment": "optional",
        "affiliate_link": "yes",
        "manual_export": "yes",
    },
)
REQUIRED_PERMISSIONS = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"]
INSIGHT_PERMISSION = "read_insights"
COMMENT_PERMISSION = "pages_manage_engagement"

# Our metric name -> Reels metric documented for /{video-id}/video_insights.
INSIGHT_METRICS = {
    "views": "fb_reels_total_plays",
    "reach": "post_impressions_unique",
    "watch_time_ms": "post_video_view_time",
    "avg_watch_time_ms": "post_video_avg_time_watched",
}
NOT_IN_API = {"impressions": "Meta không cung cấp chỉ số này cho Reels qua API."}


def _norm(value: Any) -> str:
    """Meta's guide uses both `complete` and `completed`."""
    text = str(value or "").lower()
    return "completed" if text == "complete" else text


def _phase_error(phase: dict[str, Any]) -> str:
    for key in ("error", "errors"):
        found = phase.get(key)
        if isinstance(found, list):
            found = found[0] if found else None
        if isinstance(found, dict):
            return str(found.get("message", ""))
        if isinstance(found, str):
            return found
    return ""


def interpret_status(status: dict[str, Any]) -> RemoteStatus:
    uploading = status.get("uploading_phase") or {}
    processing = status.get("processing_phase") or {}
    publishing = status.get("publishing_phase") or {}
    video = _norm(status.get("video_status"))
    publish_state = _norm(publishing.get("status"))
    publish_status = _norm(publishing.get("publish_status"))
    # The guide spells the field "bytes_transfered".
    sent = int(uploading.get("bytes_transfered") or uploading.get("bytes_transferred") or 0)

    def result(state: Any, message: str = "") -> RemoteStatus:
        return RemoteStatus(state=state, bytes_transferred=sent, message=message, raw=status)

    if publish_status == "published":
        return result("published")
    phases = (uploading, processing, publishing)
    if (
        video in {"error", "expired", "upload_failed"}
        or publish_status == "error"
        or any(_norm(p.get("status")) == "error" for p in phases)
    ):
        detail = next((m for m in map(_phase_error, phases) if m), "")
        return result("error", detail or f"Meta báo trạng thái video: {video or 'error'}")
    if not publish_status and publish_state == "completed" and video == "ready":
        return result("published")
    if publish_state in {"in_progress", "completed"}:
        return result("processing")
    if _norm(uploading.get("status")) == "completed" or video in {"upload_complete", "processing", "ready"}:
        return result("uploaded")
    return result("uploading")


class FacebookReelsPublisher:
    info = INFO
    daily_limit = 30
    comment_permission = COMMENT_PERMISSION

    def __init__(self, client: GraphClient) -> None:
        self.client = client

    # Publishing

    def validate(self, media: MediaFacts) -> list[Issue]:
        issues: list[Issue] = []

        def error(message: str) -> None:
            issues.append(Issue("error", message))

        def warn(message: str) -> None:
            issues.append(Issue("warning", message))

        if not 3 <= media.duration <= 90:
            error(f"Thời lượng {media.duration:.1f} giây nằm ngoài khoảng 3–90 giây của Reels.")
        if media.width < 540 or media.height < 960:
            error(f"Độ phân giải {media.width}×{media.height} thấp hơn mức tối thiểu 540×960.")
        elif media.width < 1080 or media.height < 1920:
            warn("Meta khuyến nghị 1080×1920.")
        if media.height and abs(media.width / media.height - 9 / 16) > 0.01:
            warn("Video không phải tỷ lệ 9:16, Facebook có thể hiển thị viền hoặc từ chối.")
        if media.fps and not 23.9 <= media.fps <= 60.1:
            error(f"Tốc độ {media.fps:g} FPS nằm ngoài khoảng 24–60 FPS.")
        if media.video_codec not in {"h264", "hevc", "vp9", "av1"}:
            error(f"Codec hình “{media.video_codec}” không được hỗ trợ. Hãy xuất lại bằng H.264.")
        if media.audio_codec not in {"", "aac"}:
            warn(f"Meta khuyến nghị âm thanh AAC, tệp này dùng {media.audio_codec}.")
        if "mp4" not in media.container:
            warn("Meta khuyến nghị định dạng MP4.")
        return issues

    def start(self, token: str, page_id: str) -> UploadSession:
        data = self.client.post(f"{page_id}/video_reels", token, upload_phase="start")
        if not data.get("video_id") or not data.get("upload_url"):
            raise TransientError("Meta không trả về phiên tải lên.", "bad_response")
        return UploadSession(str(data["video_id"]), check_upload_url(str(data["upload_url"])))

    def upload(
        self,
        token: str,
        session: UploadSession,
        path: Path,
        offset: int,
        on_progress: Callable[[int], None],
        should_cancel: Callable[[], bool],
    ) -> dict[str, Any]:
        data = self.client.upload(session.upload_url, token, path, offset, on_progress, should_cancel)
        if data.get("success") is not True:
            raise TransientError("Meta chưa xác nhận đã nhận đủ tệp.", "upload_not_confirmed", response=data)
        return data

    def finish(self, token: str, page_id: str, remote_video_id: str, post: PostText) -> dict[str, Any]:
        params: dict[str, Any] = {
            "video_id": remote_video_id,
            "upload_phase": "finish",
            "video_state": "PUBLISHED",
            "description": post.text,
        }
        if post.title:
            params["title"] = post.title
        if post.is_ai_generated:
            params["is_ai_generated"] = True
        data = self.client.post(f"{page_id}/video_reels", token, **params)
        if data.get("success") is not True:
            raise PlatformRejected("Meta không chấp nhận yêu cầu xuất bản.", "finish_rejected", response=data)
        return data

    def status(self, token: str, remote_video_id: str) -> RemoteStatus:
        data = self.client.get(remote_video_id, token, fields="status")
        status = data.get("status")
        if not isinstance(status, dict):
            raise TransientError("Meta chưa trả về trạng thái video.", "bad_response", response=data)
        return interpret_status(status)

    def permalink(self, token: str, remote_video_id: str) -> str:
        link = str(self.client.get(remote_video_id, token, fields="permalink_url").get("permalink_url") or "")
        return f"https://www.facebook.com{link}" if link.startswith("/") else link

    def comment(self, token: str, remote_video_id: str, text: str) -> str:
        """One comment by the Page on its own Reel. Needs `pages_manage_engagement`."""
        data = self.client.post(f"{remote_video_id}/comments", token, message=text)
        if not data.get("id"):
            raise TransientError("Meta không xác nhận bình luận đã được đăng.", "bad_response", response=data)
        return str(data["id"])

    # Accounts

    def page_from_token(self, token: str) -> PageInfo:
        """Identify the Page behind a Page access token."""
        # `category` exists on Pages but not on users, so a user token fails here.
        try:
            data = self.client.get("me", token, fields="id,name,category,picture{url}")
        except PlatformRejected as exc:
            if exc.code == "fb_100":
                raise TokenError(
                    "Đây không phải Page Access Token.",
                    "not_a_page_token",
                    hint="Nếu bạn có User Access Token, hãy dùng tab “User Token” để chọn Page.",
                ) from exc
            raise
        return PageInfo(id=str(data["id"]), name=str(data.get("name", "")), avatar_url=_picture(data))

    def pages_from_user_token(self, user_token: str) -> list[PageInfo]:
        """Pages the user manages, each with its own token. Uses a long-lived token when possible."""
        token = self.client.exchange_user_token(user_token) or user_token
        pages: list[PageInfo] = []
        params: dict[str, Any] = {"fields": "id,name,access_token,tasks,picture{url}", "limit": 100}
        for _ in range(10):
            data = self.client.get("me/accounts", token, **params)
            for item in data.get("data", []):
                pages.append(
                    PageInfo(
                        id=str(item["id"]),
                        name=str(item.get("name", "")),
                        avatar_url=_picture(item),
                        tasks=list(item.get("tasks", [])),
                        token=str(item.get("access_token", "")),
                    )
                )
            paging = data.get("paging", {})
            after = paging.get("cursors", {}).get("after")
            if not paging.get("next") or not after:
                break
            params["after"] = after
        return pages

    def inspect_token(self, token: str) -> TokenInfo:
        """Expiry and scopes. Without app credentials Meta may refuse; that is reported, not guessed."""
        try:
            data = self.client.get("debug_token", self.client.app_token or token, input_token=token).get("data", {})
        except TransientError:
            raise
        except PublishError:
            return TokenInfo(
                is_valid=True,
                note="Meta không cho đọc danh sách quyền và hạn token. "
                "Hãy cấu hình App ID và App Secret trong .env để xem.",
            )
        expires = int(data.get("expires_at") or 0)
        return TokenInfo(
            is_valid=bool(data.get("is_valid")),
            expires_at=datetime.fromtimestamp(expires, UTC) if expires > 0 else None,
            scopes=[str(s) for s in data["scopes"]] if isinstance(data.get("scopes"), list) else None,
            note="" if expires > 0 else "Token không có ngày hết hạn cố định.",
        )

    # Analytics

    def insights(self, token: str, remote_video_id: str) -> tuple[dict[str, float], dict[str, str]]:
        metrics: dict[str, float] = {}
        missing = dict(NOT_IN_API)
        for name, remote_name in INSIGHT_METRICS.items():
            # One call per metric: a single retired metric makes a combined request fail as a whole.
            try:
                data = self.client.get(f"{remote_video_id}/video_insights", token, metric=remote_name)
                metrics[name] = float(data["data"][0]["values"][0]["value"])
            except (TokenError, TransientError):
                raise
            except PublishError as exc:
                missing[name] = f"{exc.message} {exc.hint}".strip()
            except (KeyError, IndexError, TypeError, ValueError):
                missing[name] = "Meta chưa có dữ liệu cho chỉ số này."
        for name, field in (("reactions", "likes"), ("comments", "comments")):
            try:
                data = self.client.get(remote_video_id, token, fields=f"{field}.limit(0).summary(true)")
                metrics[name] = float(data[field]["summary"]["total_count"])
            except (TokenError, TransientError):
                raise
            except PublishError as exc:
                missing[name] = f"{exc.message} {exc.hint}".strip()
            except (KeyError, TypeError, ValueError):
                missing[name] = "Meta không trả về chỉ số này."
        try:
            data = self.client.get(f"{remote_video_id}/video_insights", token, metric="post_video_social_actions")
            actions = data["data"][0]["values"][0]["value"]
            shares = {str(k).lower(): v for k, v in actions.items()}
            if "share" in shares:
                metrics["shares"] = float(shares["share"])
            else:
                missing["shares"] = "Meta chưa ghi nhận lượt chia sẻ nào."
        except (TokenError, TransientError):
            raise
        except PublishError as exc:
            missing["shares"] = f"{exc.message} {exc.hint}".strip()
        except (KeyError, IndexError, TypeError, ValueError, AttributeError):
            missing["shares"] = "Meta chưa có dữ liệu cho chỉ số này."
        return metrics, missing


def _picture(data: dict[str, Any]) -> str:
    url = data.get("picture", {}).get("data", {}).get("url", "") if isinstance(data.get("picture"), dict) else ""
    return str(url) if str(url).startswith("https://") else ""
