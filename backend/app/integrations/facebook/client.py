"""Thin Graph API client: transport, error mapping, rate-limit hints. No business rules.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from app.core.redact import redact, redact_text
from app.integrations.base import (
    NetworkDownError,
    PermissionDenied,
    PlatformRejected,
    PublishError,
    RateLimitError,
    TokenError,
    TransientError,
    UploadCancelled,
)

UPLOAD_HOST = "rupload.facebook.com"
CHUNK = 1024 * 1024
RATE_LIMIT_CODES = {4, 17, 32, 341, 613, 80001}
TOKEN_CODES = {102, 190}
# Reels rules reported by Meta, with advice the user can act on.
REELS_ERRORS = {
    1363040: "Tỷ lệ khung hình không được chấp nhận. Hãy xuất lại theo tỷ lệ 9:16.",
    1363127: "Độ phân giải quá thấp. Reels cần tối thiểu 540 × 960.",
    1363128: "Thời lượng không hợp lệ. Reels phải dài từ 3 đến 90 giây.",
    1363129: "Tốc độ khung hình không hợp lệ. Reels cần 24 đến 60 FPS.",
}


def _retry_after(response: httpx.Response) -> int:
    """Seconds to wait, from Retry-After or Meta's usage header (which reports minutes)."""
    seconds = 0
    header = response.headers.get("retry-after", "")
    if header.isdigit():
        seconds = int(header)
    try:
        usage = json.loads(response.headers.get("x-business-use-case-usage", "{}"))
        for entries in usage.values():
            for entry in entries:
                seconds = max(seconds, int(entry.get("estimated_time_to_regain_access", 0)) * 60)
    except (ValueError, AttributeError, TypeError):
        pass
    return seconds


def error_from_response(response: httpx.Response) -> PublishError:
    try:
        body = response.json()
    except ValueError:
        body = {}
    body = body if isinstance(body, dict) else {}
    raw_error = body.get("error")
    error: dict[str, Any] = raw_error if isinstance(raw_error, dict) else {}
    debug = body.get("debug_info") if isinstance(body.get("debug_info"), dict) else {}
    code = error.get("code") if isinstance(error.get("code"), int) else None
    subcode = error.get("error_subcode")
    text = error.get("error_user_msg") or error.get("message") or (debug or {}).get("message") or response.reason_phrase
    message = redact_text(str(text))[:500]
    safe = {"http_status": response.status_code, "body": redact(body)}
    name = f"fb_{code}" if code is not None else f"http_{response.status_code}"

    for key in (code, subcode):
        if key in REELS_ERRORS:
            return PlatformRejected(message, f"fb_{key}", hint=REELS_ERRORS[key], response=safe)
    if code in RATE_LIMIT_CODES or response.status_code == 429:
        return RateLimitError(
            message,
            name,
            retry_after=_retry_after(response),
            hint="Đã chạm giới hạn API của Meta. Ứng dụng sẽ chờ rồi thử lại.",
            response=safe,
        )
    if code in TOKEN_CODES:
        return TokenError(message, name, hint="Token hết hạn hoặc không hợp lệ. Hãy kết nối lại Page.", response=safe)
    if code == 10 or (code is not None and 200 <= code <= 299):
        return PermissionDenied(
            message,
            name,
            hint="Token thiếu quyền. Cần pages_show_list, pages_read_engagement, pages_manage_posts.",
            response=safe,
        )
    if code == 368:
        return PlatformRejected(
            message, name, hint="Meta tạm chặn thao tác này vì lý do chính sách. Không nên thử lại ngay.", response=safe
        )
    if code == 506:
        return PlatformRejected(message, name, hint="Meta coi đây là bài trùng lặp.", response=safe)
    if code in (1, 2) or error.get("is_transient") or response.status_code >= 500:
        return TransientError(message, name, hint="Lỗi tạm thời từ Meta.", response=safe)
    return PlatformRejected(message, name, response=safe)


def check_upload_url(url: str) -> str:
    """The token is sent to this URL, so accept only Meta's documented upload host."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != UPLOAD_HOST or parsed.port not in (None, 443) or parsed.username:
        raise PlatformRejected(
            "Meta trả về địa chỉ tải lên không nằm trong danh sách tin cậy.",
            "untrusted_upload_host",
            hint=f"Chỉ chấp nhận https://{UPLOAD_HOST}. Không có dữ liệu nào được gửi đi.",
        )
    return url


class GraphClient:
    def __init__(
        self,
        version: str,
        base_url: str = "https://graph.facebook.com",
        app_id: str = "",
        app_secret: str = "",
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.version = version
        self._base = f"{base_url.rstrip('/')}/{version}"
        self._app_id = app_id
        self._app_secret = app_secret
        # Redirects stay off: following one could forward the token to another host.
        self._http = httpx.Client(timeout=httpx.Timeout(30, connect=10), transport=transport, follow_redirects=False)

    @property
    def app_token(self) -> str | None:
        return f"{self._app_id}|{self._app_secret}" if self._app_id and self._app_secret else None

    def _send(self, request: httpx.Request) -> dict[str, Any]:
        try:
            response = self._http.send(request)
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            raise NetworkDownError(
                "Không kết nối được tới Meta.", "network_down", hint="Kiểm tra kết nối Internet."
            ) from exc
        except httpx.HTTPError as exc:
            raise TransientError(f"Mất kết nối khi chờ Meta trả lời ({type(exc).__name__}).", "network_error") from exc
        if response.status_code != 200:
            raise error_from_response(response)
        try:
            data = response.json()
        except ValueError as exc:
            raise TransientError("Meta trả về dữ liệu không đọc được.", "bad_response") from exc
        if not isinstance(data, dict):
            raise TransientError("Meta trả về dữ liệu không đúng định dạng.", "bad_response")
        if "error" in data:
            raise error_from_response(response)
        return data

    def get(self, path: str, token: str, **params: Any) -> dict[str, Any]:
        url = f"{self._base}/{path.lstrip('/')}"
        return self._send(
            self._http.build_request("GET", url, params={**params, **({"access_token": token} if token else {})})
        )

    def post(self, path: str, token: str, **data: Any) -> dict[str, Any]:
        url = f"{self._base}/{path.lstrip('/')}"
        return self._send(self._http.build_request("POST", url, json={**data, "access_token": token}))

    def upload(
        self,
        url: str,
        token: str,
        path: Path,
        offset: int,
        on_progress: Callable[[int], None],
        should_cancel: Callable[[], bool],
    ) -> dict[str, Any]:
        check_upload_url(url)
        size = path.stat().st_size

        def body() -> Iterator[bytes]:
            sent = offset
            with path.open("rb") as handle:
                handle.seek(offset)
                while chunk := handle.read(CHUNK):
                    if should_cancel():
                        raise UploadCancelled
                    yield chunk
                    sent += len(chunk)
                    on_progress(sent)

        headers = {
            "Authorization": f"OAuth {token}",
            "offset": str(offset),
            "file_size": str(size),
            "Content-Type": "application/octet-stream",
            "Content-Length": str(size - offset),
        }
        timeout = httpx.Timeout(300, connect=15)
        request = self._http.build_request("POST", url, headers=headers, content=body(), timeout=timeout)
        return self._send(request)

    def exchange_user_token(self, user_token: str) -> str | None:
        """Long-lived user token, or None when the app credentials are not configured."""
        if not self._app_id or not self._app_secret:
            return None
        data = self.get(
            "oauth/access_token",
            "",
            grant_type="fb_exchange_token",
            client_id=self._app_id,
            client_secret=self._app_secret,
            fb_exchange_token=user_token,
        )
        return str(data["access_token"])
