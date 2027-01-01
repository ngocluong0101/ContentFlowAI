"""YouTube channels: OAuth client, connection flow, access tokens and data retention.

Refresh tokens live in the secret store. Access tokens stay in memory and are never written anywhere.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import hashlib
import hmac
import json
import logging
import secrets
import socket
import threading
import time
from dataclasses import dataclass, field
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any, Literal
from urllib.parse import parse_qs, urlparse

from sqlalchemy import ColumnElement, delete, select, update
from sqlalchemy.orm import Session

from app.core.errors import AppError, Conflict, Invalid, NotFound
from app.core.secrets import get_secret_store
from app.core.time import utcnow
from app.integrations import registry
from app.integrations.base import PublishError, TokenError
from app.integrations.youtube import oauth
from app.integrations.youtube.oauth import GoogleOAuth, OAuthClient, Tokens
from app.integrations.youtube.publisher import Channel, YouTubePublisher
from app.models import (
    AnalyticsSnapshot,
    HandledComment,
    PlatformAction,
    PlatformPost,
    PublishHistory,
    SocialAccount,
)

logger = logging.getLogger("contentflow.youtube")
CLIENT_KEY = "google-oauth-client"
FLOW_SECONDS = 300
CHECK_EVERY = timedelta(days=1)
# YouTube's policy: stored data needs an authorization that was verified in the last 30 days.
KEEP_UNVERIFIED = timedelta(days=29)


def as_app_error(exc: PublishError) -> AppError:
    return AppError(exc.message, code=exc.code, hint=exc.hint)


# OAuth client


def save_client(text: str) -> dict[str, Any]:
    try:
        client = oauth.parse_client_config(text)
    except ValueError as exc:
        raise Invalid(str(exc), code="oauth_client_invalid") from exc
    value = json.dumps({"client_id": client.client_id, "client_secret": client.client_secret})
    get_secret_store().set(CLIENT_KEY, value)
    return client_state()


def load_client() -> OAuthClient | None:
    raw = get_secret_store().get(CLIENT_KEY)
    return OAuthClient(**json.loads(raw)) if raw else None


def client_state() -> dict[str, Any]:
    """Enough to recognise the client. The secret never leaves the store."""
    client = load_client()
    return {"configured": client is not None, "client_hint": f"{client.client_id[:12]}…" if client else ""}


def delete_client(session: Session) -> None:
    connected = select(SocialAccount.id).where(
        SocialAccount.platform == "youtube", SocialAccount.status != "disconnected"
    )
    if session.scalar(connected.limit(1)):
        raise Conflict("Hãy ngắt kết nối các kênh YouTube trước khi xóa OAuth client.")
    get_secret_store().delete(CLIENT_KEY)


def google() -> GoogleOAuth:
    client = load_client()
    if client is None:
        raise TokenError(
            "Chưa nhập OAuth client của Google.", "oauth_client_missing", hint="Xem docs/YOUTUBE_SETUP.md."
        )
    return registry.make_google_oauth(client)


# Access tokens

_cache: dict[str, tuple[str, float]] = {}
_cache_lock = threading.Lock()


def access_token(secret_key: str) -> str:
    """A token valid for at least two more minutes, refreshed when needed."""
    refresh_token = get_secret_store().get(secret_key) if secret_key else None
    if not refresh_token:
        raise TokenError("Không tìm thấy quyền truy cập kênh trên máy này.", "token_missing", hint="Kết nối lại kênh.")
    key = hashlib.sha256(refresh_token.encode()).hexdigest()
    with _cache_lock:
        token, expires = _cache.get(key, ("", 0.0))
        if expires - time.monotonic() > 120:
            return token
        fresh = google().refresh(refresh_token)
        _cache[key] = (fresh.access_token, time.monotonic() + fresh.expires_in)
        return fresh.access_token


def forget_access_tokens() -> None:
    """Also drops reports held in memory, which may be shown only while the authorization stands."""
    from app.services.reports import forget_reports

    forget_reports()
    with _cache_lock:
        _cache.clear()


# Connection flow


class Loopback(HTTPServer):
    """A random port that no other program can share. Windows would allow sharing with the default options."""

    allow_reuse_address = False

    def server_bind(self) -> None:
        if exclusive := getattr(socket, "SO_EXCLUSIVEADDRUSE", None):
            self.socket.setsockopt(socket.SOL_SOCKET, exclusive, 1)
        super().server_bind()


@dataclass
class Flow:
    id: str
    state: str = field(repr=False)
    verifier: str = field(repr=False)
    scopes: list[str]
    # Set when reconnecting: any other channel is refused.
    expected: str
    server: HTTPServer = field(repr=False)
    deadline: float
    url: str = ""
    status: Literal["waiting", "choose", "error", "closed"] = "waiting"
    message: str = ""
    hint: str = ""
    channels: list[Channel] = field(default_factory=list)
    tokens: Tokens | None = field(default=None, repr=False)

    @property
    def redirect_uri(self) -> str:
        return f"http://127.0.0.1:{self.server.server_port}"

    def fail(self, message: str, hint: str = "") -> None:
        self.status, self.message, self.hint, self.tokens = "error", message, hint, None


_flow: Flow | None = None
_flow_lock = threading.Lock()

_PAGE = """<!doctype html><html lang="vi"><meta charset="utf-8"><title>ContentFlow AI</title>
<body style="font:16px system-ui;max-width:32rem;margin:20vh auto;padding:0 1rem">
<h1 style="font-size:1.25rem">{title}</h1><p>{body}</p></body></html>"""


def _handler(flow: Flow) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        # Browsers open spare connections and send nothing on them. Without a limit one would block the real answer.
        timeout = 3

        def do_GET(self) -> None:
            query = {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}
            same_host = self.headers.get("Host") == flow.redirect_uri.removeprefix("http://")
            if not same_host or not hmac.compare_digest(query.get("state", ""), flow.state):
                self._reply(400, "Yêu cầu không hợp lệ", "Trang này chỉ nhận phản hồi từ Google.")
                return
            if flow.status != "waiting":
                self._reply(409, "Yêu cầu đã được xử lý", "Hãy quay lại ContentFlow AI.")
                return
            _receive(flow, query)
            if flow.status == "error":
                self._reply(200, "Chưa kết nối được", "Quay lại ContentFlow AI để xem lý do.")
            else:
                self._reply(200, "Đã nhận quyền từ Google", "Quay lại ContentFlow AI để xác nhận đúng kênh.")

        def _reply(self, status: int, title: str, body: str) -> None:
            data = _PAGE.format(title=title, body=body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, format: str, *args: Any) -> None:
            """The request line contains the authorization code, so it is never logged."""

    return Handler


def start_flow(session: Session, extras: list[str], account_id: int | None = None) -> Flow:
    """Open a one-time loopback listener and build the Google address the user opens in their browser."""
    global _flow
    client = load_client()
    if client is None:
        raise Conflict("Chưa nhập OAuth client của Google.", code="oauth_client_missing")
    expected = ""
    if account_id is not None:
        account = session.get(SocialAccount, account_id)
        if account is None or account.platform != "youtube":
            raise NotFound("Không tìm thấy kênh.")
        expected = account.external_id
    cancel_flow()
    scopes = [*oauth.REQUIRED_SCOPES, *(oauth.OPTIONAL_SCOPES[e] for e in oauth.OPTIONAL_SCOPES if e in extras)]
    server = Loopback(("127.0.0.1", 0), BaseHTTPRequestHandler)
    server.timeout = 0.5
    flow = Flow(
        id=secrets.token_urlsafe(12),
        state=secrets.token_urlsafe(32),
        verifier=oauth.new_verifier(),
        scopes=scopes,
        expected=expected,
        server=server,
        deadline=time.monotonic() + FLOW_SECONDS,
    )
    server.RequestHandlerClass = _handler(flow)
    flow.url = oauth.authorization_url(client, flow.redirect_uri, scopes, flow.state, flow.verifier)
    with _flow_lock:
        _flow = flow
    threading.Thread(target=_serve, args=(flow,), name="oauth-loopback", daemon=True).start()
    # A window closed without an answer must not leave tokens in memory.
    expiry = threading.Timer(FLOW_SECONDS * 2, cancel_flow, [flow.id])
    expiry.daemon = True
    expiry.start()
    return flow


def _serve(flow: Flow) -> None:
    try:
        while flow.status == "waiting":
            if time.monotonic() > flow.deadline:
                flow.fail("Đã quá 5 phút mà chưa nhận được phản hồi từ Google.", "Bấm Kết nối để thử lại.")
                break
            flow.server.handle_request()
    finally:
        flow.server.server_close()


def _receive(flow: Flow, query: dict[str, str]) -> None:
    if error := query.get("error"):
        denied = error == "access_denied"
        flow.fail(
            "Bạn đã từ chối cấp quyền." if denied else f"Google báo lỗi: {error[:60]}.",
            "Nếu Google nói ứng dụng chưa được xác minh, hãy thêm email của bạn vào Test users."
            if denied
            else "Xem phần khắc phục lỗi trong docs/YOUTUBE_SETUP.md.",
        )
        return
    try:
        tokens = google().exchange(query.get("code", ""), flow.verifier, flow.redirect_uri)
        missing = [s for s in oauth.REQUIRED_SCOPES if s not in tokens.scopes]
        if missing:
            flow.fail("Google chưa cấp đủ quyền.", "Kết nối lại và đánh dấu đủ các quyền được hỏi.")
            return
        if not tokens.refresh_token:
            flow.fail(
                "Google không trả về quyền truy cập lâu dài.", "Gỡ ứng dụng trong tài khoản Google rồi kết nối lại."
            )
            return
        channels = YouTubePublisher(registry.make_youtube_client()).channels(tokens.access_token)
    except PublishError as exc:
        flow.fail(exc.message, exc.hint)
        return
    except Exception:
        logger.exception("OAuth callback failed")
        flow.fail("Lỗi nội bộ khi nhận phản hồi từ Google.")
        return
    if not channels:
        flow.fail(
            "Tài khoản Google này chưa có kênh YouTube.", "Tạo kênh trên YouTube trước, hoặc chọn tài khoản khác."
        )
    elif flow.expected and flow.expected not in {c.id for c in channels}:
        flow.fail(
            f"Bạn đã chọn kênh “{channels[0].name}”, khác với kênh cần kết nối lại.",
            "Kết nối lại và chọn đúng kênh ở màn hình của Google.",
        )
    else:
        flow.channels, flow.tokens, flow.status = channels, tokens, "choose"


def get_flow(flow_id: str) -> Flow:
    if _flow is None or _flow.id != flow_id:
        raise NotFound("Lần kết nối này không còn hiệu lực. Hãy bắt đầu lại.")
    return _flow


def cancel_flow(flow_id: str | None = None) -> None:
    """Drop what was received. Not revoked at Google: that would also cut off channels already connected."""
    global _flow
    with _flow_lock:
        if _flow is not None and flow_id in (None, _flow.id):
            _flow.status, _flow.tokens = "closed", None
            _flow = None


def confirm_flow(session: Session, flow_id: str, channel_id: str) -> SocialAccount:
    """The user looked at the channel and accepted it. Only now is anything stored."""
    flow = get_flow(flow_id)
    channel = next((c for c in flow.channels if c.id == channel_id), None)
    if flow.status != "choose" or flow.tokens is None or channel is None:
        raise Conflict("Chưa có kênh nào để xác nhận.")
    account = session.scalar(
        select(SocialAccount).where(SocialAccount.platform == "youtube", SocialAccount.external_id == channel.id)
    )
    if account is None:
        account = SocialAccount(platform="youtube", external_id=channel.id, name=channel.name, preferences={})
        session.add(account)
    account.secret_key = f"youtube-channel-{channel.id}"
    get_secret_store().set(account.secret_key, flow.tokens.refresh_token)
    account.permissions = flow.tokens.scopes
    account.token_hint, account.token_expires_at = "", None
    _apply(account, channel)
    session.commit()
    cancel_flow(flow_id)
    return account


def _apply(account: SocialAccount, channel: Channel) -> None:
    account.name, account.handle = channel.name or account.name, channel.handle
    account.avatar_url = channel.avatar_url
    account.token_checked_at = utcnow()
    account.status, account.last_error = "connected", ""


# Checking, retention and disconnecting


def check(account: SocialAccount) -> None:
    """Confirm with Google that the channel is still ours to use. `token_checked_at` moves only on success."""
    try:
        channels = YouTubePublisher(registry.make_youtube_client()).channels(access_token(account.secret_key))
        channel = next((c for c in channels if c.id == account.external_id), None)
        if channel is None:
            raise TokenError("Quyền truy cập thuộc về một kênh khác.", "wrong_channel", hint="Kết nối lại đúng kênh.")
        _apply(account, channel)
    except PublishError as exc:
        # A network or quota problem says nothing about the authorization.
        if not exc.retryable:
            account.status = "error"
        account.last_error = f"{exc.message} {exc.hint}".strip()


def forget_data(session: Session, account: SocialAccount) -> None:
    """Delete what came from the YouTube API. The user's own text and the link to the post stay."""
    mine = select(PublishHistory.id).where(PublishHistory.account_id == account.id)
    session.execute(
        delete(AnalyticsSnapshot)
        .where(AnalyticsSnapshot.history_id.in_(mine))
        .execution_options(synchronize_session=False)
    )
    session.execute(
        update(PublishHistory)
        .where(PublishHistory.account_id == account.id)
        .values(response={})
        .execution_options(synchronize_session=False)
    )
    for model in (PlatformAction, HandledComment):
        session.execute(
            delete(model).where(model.account_id == account.id).execution_options(synchronize_session=False)
        )
    _drop_posts(session, PlatformPost.account_id == account.id)
    account.avatar_url = account.handle = ""


def _drop_posts(session: Session, *which: ColumnElement[bool]) -> None:
    """Delete synced posts. A row the user put in a campaign keeps only its id and that choice."""
    options = {"synchronize_session": False}
    session.execute(delete(PlatformPost).where(*which, PlatformPost.campaign_id == "").execution_options(**options))
    session.execute(
        update(PlatformPost)
        .where(*which)
        .values(title="", text="", permalink="", thumbnail_url="", privacy="", duration=None, published_at=None)
        .execution_options(**options)
    )


def prune_posts(session: Session) -> None:
    """Posts and comment marks that were not seen again in time go away, as the 30-day rule asks."""
    limit = utcnow() - KEEP_UNVERIFIED
    _drop_posts(session, PlatformPost.platform == "youtube", PlatformPost.fetched_at < limit)
    mine = select(SocialAccount.id).where(SocialAccount.platform == "youtube")
    session.execute(
        delete(HandledComment)
        .where(HandledComment.account_id.in_(mine), HandledComment.seen_at < limit)
        .execution_options(synchronize_session=False)
    )
    session.commit()


def verify_due(session: Session) -> int:
    """Daily check of every channel. Data of a channel that stays unverified is removed before 30 days."""
    now, checked = utcnow(), 0
    accounts = session.scalars(
        select(SocialAccount).where(SocialAccount.platform == "youtube", SocialAccount.status != "disconnected")
    ).all()
    for account in accounts:
        last = account.token_checked_at or account.created_at
        if now - last < CHECK_EVERY:
            continue
        check(account)
        checked += 1
        if now - (account.token_checked_at or account.created_at) > KEEP_UNVERIFIED:
            forget_data(session, account)
        session.commit()
    return checked


def revoke(account: SocialAccount) -> bool:
    """Withdraw the authorization at Google. False when Google could not be reached."""
    token = get_secret_store().get(account.secret_key) if account.secret_key else None
    if not token:
        return True
    try:
        google().revoke(token)
    except PublishError as exc:
        logger.warning("Revoking failed: %s", exc.code)
        return False
    finally:
        forget_access_tokens()
    return True
