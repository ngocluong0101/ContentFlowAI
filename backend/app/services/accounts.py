"""Connected accounts. Tokens go to the secret store, never to the database.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Any

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.errors import AppError, Conflict, Invalid, NotFound
from app.core.redact import mask_token
from app.core.secrets import get_secret_store
from app.core.time import utcnow
from app.integrations.base import PageInfo, PublishError, TokenError, TokenInfo
from app.integrations.facebook.publisher import REQUIRED_PERMISSIONS, FacebookReelsPublisher
from app.integrations.registry import make_graph_client
from app.integrations.youtube.oauth import REQUIRED_SCOPES
from app.models import PublishingJob, SocialAccount
from app.services import workflow, youtube
from app.services.settings import load_settings
from app.services.upload_sessions import forget_sessions


def as_app_error(exc: PublishError) -> AppError:
    return AppError(exc.message, code=exc.code, hint=exc.hint)


def _adapter(session: Session) -> FacebookReelsPublisher:
    return FacebookReelsPublisher(make_graph_client(load_settings(session).graph_api_version))


def list_accounts(session: Session) -> list[SocialAccount]:
    return list(session.scalars(select(SocialAccount).order_by(SocialAccount.id)))


def get_account(session: Session, account_id: int) -> SocialAccount:
    account = session.get(SocialAccount, account_id)
    if account is None:
        raise NotFound("Không tìm thấy tài khoản.")
    return account


def token_for(account: SocialAccount) -> str:
    """May contact Google to refresh a YouTube token."""
    if account.platform == "youtube":
        return youtube.access_token(account.secret_key)
    token = get_secret_store().get(account.secret_key) if account.secret_key else None
    if not token:
        raise TokenError("Không tìm thấy token của Page trên máy này.", "token_missing", hint="Hãy kết nối lại Page.")
    return token


def missing_permissions(account: SocialAccount) -> list[str]:
    required = REQUIRED_SCOPES if account.platform == "youtube" else REQUIRED_PERMISSIONS
    return [] if account.permissions is None else [p for p in required if p not in account.permissions]


def discover_pages(session: Session, user_token: str) -> list[PageInfo]:
    try:
        return _adapter(session).pages_from_user_token(user_token.strip())
    except PublishError as exc:
        raise as_app_error(exc) from exc


def connect(session: Session, token: str, token_type: str, page_ids: list[str]) -> list[SocialAccount]:
    adapter = _adapter(session)
    token = token.strip()
    try:
        if token_type == "page":
            pages = [(adapter.page_from_token(token), token)]
        else:
            found = {p.id: p for p in adapter.pages_from_user_token(token)}
            absent = [p for p in page_ids if p not in found or not found[p].token]
            if absent or not page_ids:
                raise Invalid("Hãy chọn ít nhất một Page có token hợp lệ.")
            pages = [(found[p], found[p].token) for p in page_ids]
        results = [(page, page_token, adapter.inspect_token(page_token)) for page, page_token in pages]
    except PublishError as exc:
        raise as_app_error(exc) from exc
    if any(not info.is_valid for _, _, info in results):
        raise AppError("Meta báo token không còn hợp lệ.", code="token_invalid", hint="Hãy tạo token mới.")
    accounts = [_save(session, page, page_token, info) for page, page_token, info in results]
    session.commit()
    return accounts


def _save(session: Session, page: PageInfo, token: str, info: TokenInfo) -> SocialAccount:
    account = session.scalar(
        select(SocialAccount).where(SocialAccount.platform == "facebook", SocialAccount.external_id == page.id)
    )
    if account is None:
        account = SocialAccount(platform="facebook", external_id=page.id, name=page.name, preferences={})
        has_default = session.scalar(select(SocialAccount.id).where(SocialAccount.is_default).limit(1))
        account.is_default = has_default is None
        session.add(account)
    account.secret_key = f"facebook-page-{page.id}"
    get_secret_store().set(account.secret_key, token)
    account.token_hint = mask_token(token)
    _apply(account, page, info)
    session.flush()
    return account


def _apply(account: SocialAccount, page: PageInfo, info: TokenInfo) -> None:
    account.name = page.name or account.name
    account.avatar_url = page.avatar_url or account.avatar_url
    account.token_checked_at = utcnow()
    account.token_expires_at = info.expires_at
    account.permissions = info.scopes
    account.status = "connected" if info.is_valid else "error"
    account.last_error = "" if info.is_valid else "Meta báo token không còn hợp lệ."
    if missing := missing_permissions(account):
        account.status = "error"
        account.last_error = "Token thiếu quyền: " + ", ".join(missing)


def test_account(session: Session, account_id: int) -> SocialAccount:
    """Refresh Page details and token state. Reads only; nothing is posted."""
    account = get_account(session, account_id)
    if account.status == "disconnected":
        raise Conflict("Tài khoản đã ngắt kết nối. Hãy kết nối lại.")
    if account.platform == "youtube":
        youtube.check(account)
        session.commit()
        return account
    try:
        token = token_for(account)
        adapter = _adapter(session)
        page = adapter.page_from_token(token)
        if page.id != account.external_id:
            raise TokenError("Token thuộc về một Page khác.", "wrong_page")
        _apply(account, page, adapter.inspect_token(token))
    except PublishError as exc:
        # A network problem says nothing about the token.
        if not exc.retryable:
            account.status = "error"
        account.last_error = f"{exc.message} {exc.hint}".strip()
        account.token_checked_at = utcnow()
    session.commit()
    return account


def update_account(session: Session, account_id: int, changes: dict[str, Any]) -> SocialAccount:
    account = get_account(session, account_id)
    if changes.pop("is_default", False):
        session.execute(update(SocialAccount).values(is_default=False))
        account.is_default = True
    for key, value in changes.items():
        setattr(account, key, value)
    session.commit()
    return account


def disconnect(session: Session, account_id: int) -> SocialAccount:
    """Forget the token but keep the row, so history and analytics stay readable."""
    account = get_account(session, account_id)
    active = select(PublishingJob).where(PublishingJob.account_id == account_id)
    if session.scalar(active.where(PublishingJob.status.in_(workflow.IN_FLIGHT)).limit(1)):
        raise Conflict("Đang có bài được gửi lên tài khoản này. Hãy chờ xong rồi ngắt kết nối.")
    # Before any write, because this waits for Google.
    revoked = youtube.revoke(account) if account.platform == "youtube" else True
    for job in session.scalars(active.where(PublishingJob.status == workflow.SCHEDULED)):
        workflow.transition(job, workflow.NEEDS_REVIEW)
        job.error_code, job.error = "account_disconnected", "Tài khoản đã bị ngắt kết nối."
    for job in session.scalars(active.where(PublishingJob.status == workflow.REMOTE_SCHEDULED)):
        # YouTube keeps its own schedule, so this app must not claim it was cancelled.
        workflow.transition(job, workflow.NEEDS_REVIEW)
        job.error_code = "account_disconnected"
        job.error = "Kênh đã ngắt kết nối. Lịch công khai vẫn còn trên YouTube, hãy tự kiểm tra trong YouTube Studio."
    # An upload address works without a login, so it goes together with the authorization.
    forget_sessions(session, active)
    if account.platform == "youtube":
        youtube.forget_data(session, account)
    if account.secret_key:
        get_secret_store().delete(account.secret_key)
    account.secret_key, account.token_hint, account.status = "", "", "disconnected"
    account.permissions, account.token_expires_at, account.is_default, account.last_error = None, None, False, ""
    if not revoked:
        account.last_error = (
            "Đã xóa quyền trên máy nhưng chưa báo được cho Google. "
            "Hãy tự gỡ ứng dụng tại https://myaccount.google.com/permissions."
        )
    session.commit()
    return account
