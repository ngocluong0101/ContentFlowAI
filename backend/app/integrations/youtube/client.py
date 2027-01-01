"""Thin YouTube Data API client: transport, error mapping and quota counting. No business rules.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import re
import secrets
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from app.core.redact import redact_text
from app.integrations.base import (
    NetworkDownError,
    PermissionDenied,
    PlatformRejected,
    PublishError,
    QuotaExhausted,
    RateLimitError,
    TokenError,
    TransientError,
    UploadProbe,
)

API = "https://www.googleapis.com/youtube/v3"
UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos"
UPLOAD_ROOT = "https://www.googleapis.com/upload/youtube/v3"
REPORTS = "https://youtubeanalytics.googleapis.com/v2/reports"
UPLOAD_HOSTS = {"www.googleapis.com", "youtube.googleapis.com"}
READ = 1024 * 1024
# Documented costs (checked 2027-01). Uploads have their own daily bucket.
COSTS = {
    "videos.list": 1,
    "channels.list": 1,
    "playlists.list": 1,
    "playlistItems.list": 1,
    "commentThreads.list": 1,
    "captions.list": 50,
    "videos.update": 50,
    "playlists.insert": 50,
    "playlistItems.insert": 50,
    "comments.insert": 50,
    "captions.insert": 400,
    "thumbnails.set": 50,
}

# Called with (bucket, units) for every request that reaches Google, and with units=-1 when a bucket is empty.
Meter = Callable[[str, int], None]
QUOTA_REASONS = {"quotaExceeded", "dailyLimitExceeded"}
RATE_REASONS = {"rateLimitExceeded", "userRateLimitExceeded"}
HINTS = {
    "uploadLimitExceeded": "Kênh đã đạt giới hạn số video được tải lên. Hãy thử lại sau 24 giờ.",
    "youtubeSignupRequired": "Tài khoản Google này chưa có kênh YouTube. Hãy tạo kênh trước.",
    "invalidTitle": "Tiêu đề trống, quá 100 ký tự hoặc có dấu < >.",
    "invalidDescription": "Mô tả quá 5.000 ký tự hoặc có dấu < >.",
    "invalidTags": "Danh sách thẻ quá dài hoặc không hợp lệ.",
    "invalidCategoryId": "Danh mục video không hợp lệ.",
    "invalidPublishAt": "Giờ công khai không hợp lệ.",
    "forbiddenPrivacySetting": "YouTube không cho đặt chế độ hiển thị này.",
    "commentsDisabled": "Video này đã tắt bình luận.",
    "captionExists": "Video đã có phụ đề cùng ngôn ngữ và cùng tên. Hãy đổi tên phụ đề.",
    "mediaBodyRequired": "YouTube không nhận được nội dung video.",
}


def error_from_response(response: httpx.Response) -> PublishError:
    try:
        body = response.json()
    except ValueError:
        body = {}
    raw = body.get("error") if isinstance(body, dict) else None
    error: dict[str, Any] = raw if isinstance(raw, dict) else {}
    details = [d for key in ("errors", "details") for d in (error.get(key) or []) if isinstance(d, dict)]
    reasons = [str(d["reason"]) for d in details if d.get("reason")]
    reason = reasons[0] if reasons else ""
    message = redact_text(re.sub(r"<[^>]+>", "", str(error.get("message") or response.reason_phrase)))[:500]
    status = response.status_code
    safe = {"http_status": status, "reason": reason, "message": message}
    code = f"yt_{reason or status}"[:60]
    after = response.headers.get("retry-after", "")
    wait = int(after) if after.isdigit() else 0

    if QUOTA_REASONS & set(reasons):
        return QuotaExhausted(
            "Dự án Google Cloud đã hết hạn mức gọi API hôm nay.",
            "yt_quota",
            hint="Hạn mức được đặt lại lúc nửa đêm theo giờ Thái Bình Dương.",
            response=safe,
        )
    if RATE_REASONS & set(reasons) or status == 429:
        return RateLimitError(message, code, retry_after=wait, hint="YouTube yêu cầu gửi chậm lại.", response=safe)
    if {"accessNotConfigured", "SERVICE_DISABLED"} & set(reasons):
        return PlatformRejected(
            "YouTube Data API v3 chưa được bật trong dự án Google Cloud.",
            "yt_api_disabled",
            hint="Mở Google Cloud Console, bật YouTube Data API v3, chờ vài phút rồi thử lại.",
            response=safe,
        )
    if status == 401:
        return TokenError(message, code, hint="Mã truy cập không hợp lệ. Hãy kết nối lại kênh.", response=safe)
    if {"insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT"} & set(reasons):
        return PermissionDenied(
            "Kênh chưa cấp đủ quyền cho thao tác này.",
            "yt_scope",
            hint="Kết nối lại kênh và chọn mức quyền cần thiết.",
            response=safe,
        )
    if status >= 500:
        return TransientError(
            message or "Lỗi tạm thời từ YouTube.", code, hint="Lỗi tạm thời từ YouTube.", response=safe
        )
    return PlatformRejected(message, code, hint=HINTS.get(reason, ""), response=safe)


def check_session_url(url: str) -> str:
    """The token and the video go to this address, so accept only Google's documented upload endpoint."""
    parsed = urlparse(url)
    trusted = (
        parsed.scheme == "https"
        and parsed.hostname in UPLOAD_HOSTS
        and parsed.port in (None, 443)
        and not parsed.username
        and parsed.path == "/upload/youtube/v3/videos"
    )
    if not trusted:
        raise PlatformRejected(
            "YouTube trả về địa chỉ tải lên không nằm trong danh sách tin cậy.",
            "untrusted_upload_host",
            hint="Không có dữ liệu nào được gửi đi.",
        )
    return url


class YouTubeClient:
    def __init__(self, meter: Meter | None = None, transport: httpx.BaseTransport | None = None) -> None:
        self._meter = meter or (lambda _bucket, _units: None)
        # Redirects stay off: following one could forward the token to another host.
        self._http = httpx.Client(timeout=httpx.Timeout(30, connect=10), transport=transport, follow_redirects=False)

    def _send(self, request: httpx.Request) -> httpx.Response:
        try:
            return self._http.send(request)
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            raise NetworkDownError(
                "Không kết nối được tới YouTube.", "network_down", hint="Kiểm tra kết nối Internet."
            ) from exc
        except httpx.HTTPError as exc:
            raise TransientError(
                f"Mất kết nối khi chờ YouTube trả lời ({type(exc).__name__}).", "network_error"
            ) from exc

    def _counted(self, bucket: str, units: int, request: httpx.Request) -> httpx.Response:
        response = self._send(request)
        self._meter(bucket, units)
        if response.status_code not in (200, 201):
            error = error_from_response(response)
            if isinstance(error, QuotaExhausted):
                self._meter(bucket, -1)
            raise error
        return response

    @staticmethod
    def _json(response: httpx.Response) -> dict[str, Any]:
        try:
            data = response.json()
        except ValueError as exc:
            raise TransientError("YouTube trả về dữ liệu không đọc được.", "bad_response") from exc
        if not isinstance(data, dict):
            raise TransientError("YouTube trả về dữ liệu không đúng định dạng.", "bad_response")
        return data

    def get(self, resource: str, token: str, **params: str) -> dict[str, Any]:
        request = self._http.build_request("GET", f"{API}/{resource}", params=params, headers=_auth(token))
        return self._json(self._counted("default", COSTS[f"{resource}.list"], request))

    def update_video(self, token: str, part: str, body: dict[str, Any]) -> dict[str, Any]:
        request = self._http.build_request(
            "PUT", f"{API}/videos", params={"part": part}, json=body, headers=_auth(token)
        )
        return self._json(self._counted("default", COSTS["videos.update"], request))

    def insert(self, resource: str, token: str, body: dict[str, Any]) -> dict[str, Any]:
        """Create one item. The parts sent are the parts of the body."""
        parts = ",".join(k for k in body if k != "id")
        request = self._http.build_request(
            "POST", f"{API}/{resource}", params={"part": parts}, json=body, headers=_auth(token)
        )
        return self._json(self._counted("default", COSTS[f"{resource}.insert"], request))

    def upload_caption(self, token: str, snippet: dict[str, Any], data: bytes) -> dict[str, Any]:
        """Metadata and track in one multipart/related request."""
        boundary = secrets.token_hex(16)
        content = b"".join(
            [
                f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".encode(),
                json.dumps({"snippet": snippet}, ensure_ascii=False).encode(),
                f"\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n".encode(),
                data,
                f"\r\n--{boundary}--\r\n".encode(),
            ]
        )
        request = self._http.build_request(
            "POST",
            f"{UPLOAD_ROOT}/captions",
            params={"uploadType": "multipart", "part": "snippet"},
            headers={**_auth(token), "Content-Type": f"multipart/related; boundary={boundary}"},
            content=content,
        )
        return self._json(self._counted("default", COSTS["captions.insert"], request))

    def set_thumbnail(self, token: str, video_id: str, data: bytes, mime: str) -> dict[str, Any]:
        request = self._http.build_request(
            "POST",
            f"{UPLOAD_ROOT}/thumbnails/set",
            params={"uploadType": "media", "videoId": video_id},
            headers={**_auth(token), "Content-Type": mime},
            content=data,
            timeout=httpx.Timeout(120, connect=10),
        )
        return self._json(self._counted("default", COSTS["thumbnails.set"], request))

    def report(self, token: str, **params: str) -> dict[str, Any]:
        """One YouTube Analytics API query. It has its own quota, separate from the Data API."""
        response = self._send(self._http.build_request("GET", REPORTS, params=params, headers=_auth(token)))
        if response.status_code != 200:
            error = error_from_response(response)
            if error.code == "yt_api_disabled":
                raise PlatformRejected(
                    "YouTube Analytics API chưa được bật trong dự án Google Cloud.",
                    "yt_analytics_disabled",
                    hint="Mở Google Cloud Console, bật YouTube Analytics API, chờ vài phút rồi thử lại.",
                )
            raise error
        return self._json(response)

    # Resumable upload

    def open_session(self, token: str, body: dict[str, Any], size: int, notify: bool) -> str:
        params = {"uploadType": "resumable", "part": ",".join(body), "notifySubscribers": str(notify).lower()}
        headers = {**_auth(token), "X-Upload-Content-Length": str(size), "X-Upload-Content-Type": "video/*"}
        request = self._http.build_request("POST", UPLOAD, params=params, json=body, headers=headers)
        response = self._counted("upload", 1, request)
        return check_session_url(response.headers.get("location", ""))

    def probe(self, token: str, url: str, size: int) -> UploadProbe:
        headers = {**_auth(token), "Content-Range": f"bytes */{size}", "Content-Length": "0"}
        return self._session(self._http.build_request("PUT", check_session_url(url), headers=headers))

    def send_chunk(self, token: str, url: str, path: Path, offset: int, length: int, size: int) -> UploadProbe:
        def body() -> Iterator[bytes]:
            left = length
            with path.open("rb") as handle:
                handle.seek(offset)
                while left > 0 and (data := handle.read(min(READ, left))):
                    left -= len(data)
                    yield data

        headers = {
            **_auth(token),
            "Content-Type": "video/*",
            "Content-Length": str(length),
            "Content-Range": f"bytes {offset}-{offset + length - 1}/{size}",
        }
        timeout = httpx.Timeout(300, connect=15)
        request = self._http.build_request(
            "PUT", check_session_url(url), headers=headers, content=body(), timeout=timeout
        )
        return self._session(request)

    def _session(self, request: httpx.Request) -> UploadProbe:
        response = self._send(request)
        if response.status_code == 308:
            found = re.fullmatch(r"(?:bytes=)?0-(\d+)", response.headers.get("range", ""))
            # No Range header means the server holds nothing yet.
            return UploadProbe("incomplete", received=int(found.group(1)) + 1 if found else 0)
        if response.status_code in (404, 410):
            return UploadProbe("expired")
        if response.status_code not in (200, 201):
            raise error_from_response(response)
        data = self._json(response)
        if not data.get("id"):
            raise TransientError("YouTube không trả về mã video.", "bad_response")
        # The rest of the answer is not kept: YouTube limits how long its data may be stored.
        return UploadProbe("complete", remote_video_id=str(data["id"]))


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
