"""Publisher adapter interface shared by every platform.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Literal, Protocol, runtime_checkable


@dataclass(frozen=True)
class PlatformInfo:
    id: str
    name: str
    available: bool
    # Why publishing is not available, and what the official API requires.
    note: str = ""
    docs_url: str = ""
    # Capability id -> "yes", "no", "manual" (by hand on the platform) or "optional" (needs an extra permission).
    capabilities: dict[str, str] = field(default_factory=dict)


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


class QuotaExhausted(RateLimitError):
    """The daily quota is used up. Nothing can succeed before it resets."""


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
    scheduled   the platform holds the video and will publish it at `publish_at`
    private     the video is stored, and only its owner can see it
    missing     the platform no longer knows the video
    error       the platform rejected the video or dropped the session
    """

    state: Literal["uploading", "uploaded", "processing", "published", "scheduled", "private", "missing", "error"]
    bytes_transferred: int = 0
    message: str = ""
    raw: dict[str, Any] = field(default_factory=dict)
    visibility: str = ""
    publish_at: datetime | None = None
    owner_id: str = ""


@dataclass(frozen=True)
class UploadProbe:
    """What a resumable session says about itself."""

    state: Literal["incomplete", "complete", "expired"]
    received: int = 0
    remote_video_id: str = ""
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
    # Platform-specific fields, for example the YouTube form.
    options: dict[str, Any] = field(default_factory=dict)


class BaseAdapter(Protocol):
    """What every platform offers once a remote video exists."""

    info: PlatformInfo
    daily_limit: int
    comment_permission: str

    def validate(self, media: MediaFacts) -> list[Issue]: ...
    def status(self, token: str, remote_video_id: str) -> RemoteStatus: ...
    def permalink(self, token: str, remote_video_id: str) -> str: ...
    def comment(self, token: str, remote_video_id: str, text: str) -> str: ...
    def insights(self, token: str, remote_video_id: str) -> tuple[dict[str, float], dict[str, str]]: ...


@runtime_checkable
class SessionAdapter(BaseAdapter, Protocol):
    """Platforms where the upload itself creates the video, so its id is unknown until the last byte.

    `open_session` creates nothing visible. Only the final chunk can create a video.
    """

    chunk_size: int

    def open_session(self, token: str, post: PostText, size: int, publish_at: datetime | None) -> str: ...
    def probe(self, token: str, session_url: str, size: int) -> UploadProbe: ...
    def send_chunk(self, token: str, session_url: str, path: Path, offset: int, size: int) -> UploadProbe: ...


@runtime_checkable
class PublisherAdapter(BaseAdapter, Protocol):
    """Platforms with a separate publish request. The remote video id is known before the upload."""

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
