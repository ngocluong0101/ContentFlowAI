"""Google OAuth 2.0 for desktop apps: PKCE, state and a loopback redirect on a random port.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import base64
import hashlib
import json
import re
import secrets
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlencode

import httpx

from app.integrations.base import NetworkDownError, PlatformRejected, PublishError, TokenError, TransientError

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"

SCOPE_UPLOAD = "https://www.googleapis.com/auth/youtube.upload"
SCOPE_READ = "https://www.googleapis.com/auth/youtube.readonly"
SCOPE_MANAGE = "https://www.googleapis.com/auth/youtube"
SCOPE_ENGAGE = "https://www.googleapis.com/auth/youtube.force-ssl"
SCOPE_ANALYTICS = "https://www.googleapis.com/auth/yt-analytics.readonly"
SCOPE_REVENUE = "https://www.googleapis.com/auth/yt-analytics-monetary.readonly"
# Asked only when the user ticks the matching feature.
OPTIONAL_SCOPES = {
    "manage": SCOPE_MANAGE,
    "engage": SCOPE_ENGAGE,
    "analytics": SCOPE_ANALYTICS,
    "revenue": SCOPE_REVENUE,
}
REQUIRED_SCOPES = [SCOPE_UPLOAD, SCOPE_READ]


@dataclass(frozen=True)
class OAuthClient:
    client_id: str
    client_secret: str = field(repr=False, default="")


@dataclass(frozen=True)
class Tokens:
    access_token: str = field(repr=False)
    expires_in: int
    scopes: list[str]
    refresh_token: str = field(repr=False, default="")


def parse_client_config(text: str) -> OAuthClient:
    """Read the JSON downloaded from Google Cloud. Only the "Desktop app" type is accepted."""
    try:
        data = json.loads(text)
    except ValueError as exc:
        raise ValueError("Tệp không phải JSON hợp lệ.") from exc
    if isinstance(data, dict) and "web" in data:
        raise ValueError("Đây là client loại Web. Hãy tạo client loại Desktop app.")
    body = data.get("installed") if isinstance(data, dict) else None
    if not isinstance(body, dict):
        raise ValueError("Không thấy mục “installed”. Hãy tải đúng tệp JSON của client loại Desktop app.")
    client_id, secret = str(body.get("client_id", "")), str(body.get("client_secret", ""))
    if not re.fullmatch(r"[\w-]+\.apps\.googleusercontent\.com", client_id):
        raise ValueError("Client ID không đúng định dạng.")
    return OAuthClient(client_id, secret)


def new_verifier() -> str:
    return secrets.token_urlsafe(64)


def challenge(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()


def authorization_url(client: OAuthClient, redirect_uri: str, scopes: list[str], state: str, verifier: str) -> str:
    query = {
        "client_id": client.client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(scopes),
        "code_challenge": challenge(verifier),
        "code_challenge_method": "S256",
        "state": state,
        # Never reuse the signed-in Google account silently: the user picks one every time.
        "prompt": "select_account consent",
    }
    return f"{AUTH_URL}?{urlencode(query)}"


class GoogleOAuth:
    def __init__(self, client: OAuthClient, transport: httpx.BaseTransport | None = None) -> None:
        self.client = client
        self._http = httpx.Client(timeout=httpx.Timeout(20, connect=10), transport=transport, follow_redirects=False)

    def _post(self, url: str, data: dict[str, str]) -> dict[str, Any]:
        try:
            response = self._http.post(url, data=data)
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            raise NetworkDownError(
                "Không kết nối được tới Google.", "network_down", hint="Kiểm tra kết nối Internet."
            ) from exc
        except httpx.HTTPError as exc:
            raise TransientError("Mất kết nối khi chờ Google trả lời.", "network_error") from exc
        try:
            body = response.json() if response.content else {}
        except ValueError:
            body = {}
        body = body if isinstance(body, dict) else {}
        if response.status_code != 200:
            raise _oauth_error(response.status_code, str(body.get("error", "")))
        return body

    def exchange(self, code: str, verifier: str, redirect_uri: str) -> Tokens:
        return self._tokens(
            {
                "code": code,
                "code_verifier": verifier,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            }
        )

    def refresh(self, refresh_token: str) -> Tokens:
        return self._tokens({"refresh_token": refresh_token, "grant_type": "refresh_token"})

    def _tokens(self, data: dict[str, str]) -> Tokens:
        secret = {"client_secret": self.client.client_secret} if self.client.client_secret else {}
        body = self._post(TOKEN_URL, {**data, "client_id": self.client.client_id, **secret})
        if not body.get("access_token"):
            raise TransientError("Google không trả về mã truy cập.", "bad_response")
        return Tokens(
            access_token=str(body["access_token"]),
            expires_in=int(body.get("expires_in") or 3600),
            scopes=str(body.get("scope", "")).split(),
            refresh_token=str(body.get("refresh_token", "")),
        )

    def revoke(self, token: str) -> None:
        """Withdraw every scope this project was granted. A token that is already invalid counts as revoked."""
        try:
            self._post(REVOKE_URL, {"token": token})
        except TokenError:
            return


def _oauth_error(status: int, code: str) -> PublishError:
    if code in {"invalid_grant", "invalid_token"}:
        return TokenError(
            "Google không còn chấp nhận quyền đã cấp cho ứng dụng.",
            "yt_invalid_grant",
            hint="Hãy kết nối lại kênh. Ứng dụng OAuth ở chế độ Testing thường phải cấp quyền lại sau 7 ngày.",
        )
    if code in {"invalid_client", "unauthorized_client", "deleted_client"}:
        return TokenError(
            "Google không chấp nhận OAuth client.",
            "yt_invalid_client",
            hint="Tải lại tệp JSON của client loại Desktop app rồi nhập lại.",
        )
    if status >= 500 or status == 429:
        return TransientError("Google đang gặp lỗi tạm thời.", f"oauth_{status}")
    return PlatformRejected(f"Google từ chối yêu cầu ({code or status}).", "yt_oauth_rejected")
