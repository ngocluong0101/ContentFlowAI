"""Publisher adapter interface shared by every platform.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Literal, Protocol


@dataclass(frozen=True)
class PlatformInfo:
    id: str
    name: str
    available: bool
    # Why publishing is not available, and what the official API requires.
    note: str = ""
    docs_url: str = ""


class PublishError(Exception):
    """Base of all adapter failures. `code` is stable and stored on the job."""

    retryable = False

    def __init__(self, message: str, code: str, *, hint: str = "", response: Any = None) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.hint = hint
        self.response = response


class TransientError(PublishError):
    """Temporary failure; the request may or may not have been processed."""

    retryable = True


class NetworkDownError(TransientError):
    """The connection was never established, so the platform did not receive the request."""


class RateLimitError(TransientError):
    def __init__(self, message: str, code: str, *, retry_after: int = 0, hint: str = "", response: Any = None) -> None:
        super().__init__(message, code, hint=hint, response=response)
        self.retry_after = retry_after


class TokenError(PublishError):
    pass


class PermissionDenied(PublishError):
    pass


class PlatformRejected(PublishError):
    pass


class UploadCancelled(Exception):
    pass


@dataclass(frozen=True)
class Issue:
    level: Literal["error", "warning"]
    message: str


@dataclass(frozen=True)
class MediaFacts:
    size: int
    container: str
    duration: float
    width: int
    height: int
    fps: float
    video_codec: str
    audio_codec: str


@dataclass(frozen=True)
class UploadSession:
    remote_video_id: str
    upload_url: str


@dataclass(frozen=True)
class RemoteStatus:
    """What the platform says about one upload. `state` drives the job state machine:

    uploading   bytes are missing; resume at `bytes_transferred`
    uploaded    all bytes received, publish not requested yet
    processing  publish accepted, not visible yet
    published   the platform confirmed publication
    error       the platform rejected the video or dropped the session
    """

    state: Literal["uploading", "uploaded", "processing", "published", "error"]
    bytes_transferred: int = 0
    message: str = ""
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class PageInfo:
    id: str
    name: str
    avatar_url: str = ""
    tasks: list[str] = field(default_factory=list)
    token: str = ""


@dataclass(frozen=True)
class TokenInfo:
    is_valid: bool
    expires_at: datetime | None = None
    # None when the platform did not disclose them.
    scopes: list[str] | None = None
    note: str = ""


@dataclass(frozen=True)
class PostText:
    title: str
    text: str
    is_ai_generated: bool = False


class PublisherAdapter(Protocol):
    info: PlatformInfo
    daily_limit: int
    comment_permission: str

    def validate(self, media: MediaFacts) -> list[Issue]: ...
    def start(self, token: str, page_id: str) -> UploadSession: ...
    def upload(
        self,
        token: str,
        session: UploadSession,
        path: Path,
        offset: int,
        on_progress: Callable[[int], None],
        should_cancel: Callable[[], bool],
    ) -> dict[str, Any]: ...
    def finish(self, token: str, page_id: str, remote_video_id: str, post: PostText) -> dict[str, Any]: ...
    def status(self, token: str, remote_video_id: str) -> RemoteStatus: ...
    def permalink(self, token: str, remote_video_id: str) -> str: ...
    def comment(self, token: str, remote_video_id: str, text: str) -> str: ...
    def insights(self, token: str, remote_video_id: str) -> tuple[dict[str, float], dict[str, str]]: ...
