"""Runs one publishing job through the remote flow.

Duplicate protection: `stage` is committed before each remote call, and any job that already has a
remote video asks the platform for its state before doing anything else. Publishing is only ever
requested for the same remote video, so a lost response cannot create a second post.

Session platforms (YouTube) create the video with the last byte of the upload. Before that byte the
stage becomes `finishing`; from then on a new session is opened only after the old one proved empty.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
import random
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

from sqlalchemy import select

from app.core.db import session_scope
from app.core.redact import redact
from app.core.secrets import get_secret_store
from app.core.time import utcnow
from app.integrations.base import (
    BaseAdapter,
    NetworkDownError,
    PermissionDenied,
    PlatformRejected,
    PostText,
    PublisherAdapter,
    PublishError,
    QuotaExhausted,
    RateLimitError,
    RemoteStatus,
    SessionAdapter,
    TokenError,
    TransientError,
    UploadCancelled,
    UploadProbe,
    UploadSession,
)
from app.integrations.registry import get_publisher
from app.models import (
    AffiliateProduct,
    ApprovalSnapshot,
    ContentProject,
    PublicationLink,
    PublishHistory,
    PublishingAttempt,
    PublishingJob,
    SocialAccount,
    VideoVersion,
)
from app.services import workflow, youtube
from app.services.accounts import token_for
from app.services.content import (
    compose_comment,
    compose_post,
    file_for,
    for_account,
    links_for,
    media_facts,
    snapshot_intact,
    youtube_options,
)
from app.services.jobs import published_last_day, reset_remote
from app.services.quota import next_reset
from app.services.settings import UserSettings, load_settings
from app.services.storage import storage_path
from app.services.upload_sessions import SECRET_PREFIX, forget_session
from app.services.videos import file_unchanged

logger = logging.getLogger("contentflow.publishing")

MAX_COMMENT_ATTEMPTS = 3
PLATFORM_TIMEOUT = timedelta(hours=12)
RESEND_FINISH_AFTER = timedelta(minutes=2)
# A video scheduled on the platform must not go out earlier than planned, which a time in the past would cause.
PUBLISH_MARGIN = timedelta(minutes=1)


def _has_manual_steps(payload: dict[str, Any], account_id: int) -> bool:
    """Steps no API offers: product tags on Facebook, and a link people can actually click on YouTube."""
    if youtube_options(payload, account_id) is not None:
        return bool(payload.get("affiliate_links")) and payload.get("affiliate_placement", "none") != "none"
    return bool(payload.get("needs_product_tag") or payload.get("needs_paid_partnership"))


class LeaseLost(Exception):
    """Someone else changed this job while it ran; stop without touching it."""


AdapterFactory = Callable[[str, str], BaseAdapter]


def backoff_seconds(attempt: int, retry_after: int = 0) -> int:
    base = min(30 * 2 ** max(attempt - 1, 0), 1800)
    return max(retry_after, int(base * random.uniform(1, 1.2)))


def poll_delay(waited: timedelta) -> timedelta:
    if waited < timedelta(minutes=2):
        return timedelta(seconds=10)
    return timedelta(seconds=30) if waited < timedelta(minutes=15) else timedelta(minutes=5)


@dataclass
class Context:
    job_id: int
    attempt_id: int | None
    adapter: BaseAdapter
    fresh_token: Callable[[], str]
    page_id: str
    path: Path
    post: PostText
    stage: str
    remote_video_id: str | None
    upload_url: str
    publish_at: datetime | None = None
    responses: list[Any] = field(default_factory=list)

    @property
    def token(self) -> str:
        """Asked for every request, because a long upload can outlive one access token."""
        return self.fresh_token()


class PublishRunner:
    def __init__(self, adapter_factory: AdapterFactory = get_publisher) -> None:
        self._factory = adapter_factory

    # Entry points

    def run(self, job_id: int) -> None:
        """Execute a claimed job (status `uploading`)."""
        attempt_id = self._open_attempt(job_id)
        context: Context | None = None
        try:
            context = self._prepare(job_id, attempt_id)
            if isinstance(context.adapter, SessionAdapter):
                self._send_session(context, context.adapter)
            else:
                self._send(context)
        except LeaseLost:
            with session_scope() as session:
                self._close_attempt(session, attempt_id, context, "superseded", "", "")
        except UploadCancelled:
            self._settle(job_id, attempt_id, context, workflow.CANCELLED, "cancelled", "Đã hủy theo yêu cầu.")
        except PublishError as exc:
            self._fail(job_id, attempt_id, context, exc)
        except Exception as exc:
            logger.exception("Publishing job %s crashed", job_id)
            wrapped = PlatformRejected(f"Lỗi nội bộ: {type(exc).__name__}", "internal_error")
            self._fail(job_id, attempt_id, context, wrapped)

    def poll(self, job_id: int) -> None:
        """Check a job that waits for the platform once. Also used when the user asks for a fresh look."""
        try:
            context = self._load(job_id, None)
            if context.remote_video_id is None:
                assert isinstance(context.adapter, SessionAdapter)
                if not self._find_lost_upload(context, context.adapter):
                    return
            assert context.remote_video_id
            status = context.adapter.status(context.token, context.remote_video_id)
        except TransientError as exc:
            self._wait(job_id, note=exc.message, minimum=getattr(exc, "retry_after", 0))
            return
        except PublishError as exc:
            if self._hold(job_id, exc):
                return
            self._settle(job_id, None, None, workflow.NEEDS_REVIEW, exc.code, f"{exc.message} {exc.hint}".strip())
            return
        if status.state == "published":
            self._complete(context, status)
        elif status.state == "scheduled":
            self._accepted_schedule(context, status)
        elif status.state == "private":
            self._complete(context, status, workflow.UPLOADED_PRIVATE)
        elif status.state == "missing":
            message = "Video không còn trên nền tảng. Có thể nó đã bị xóa."
            self._settle(job_id, None, None, workflow.NEEDS_REVIEW, "remote_missing", message)
        elif status.state == "error":
            self._remote_error(context, status)
        elif context.stage == "finishing" and status.state == "uploaded" and self._finish_is_lost(job_id):
            # The publish request never arrived. The next run repeats it for the same remote video.
            self._settle(job_id, None, context, workflow.SCHEDULED, "finish_unknown", "Đang gửi lại yêu cầu xuất bản.")
        else:
            self._wait(job_id)

    def comment(self, job_id: int) -> None:
        """Post the approved affiliate comment once. An unknown outcome is never repeated automatically."""
        retry_at: datetime | None = None
        status, comment_id, error = "failed", "", ""
        try:
            context = self._load(job_id, None)
            with session_scope() as session:
                job = session.get_one(PublishingJob, job_id)
                attempts = job.comment_attempts
                snapshot = session.get_one(ApprovalSnapshot, job.snapshot_id)
                text = compose_comment(snapshot.payload, job.account_id)
            assert context.remote_video_id
            comment_id = context.adapter.comment(context.token, context.remote_video_id, text)
            status = "posted"
        except (NetworkDownError, RateLimitError) as exc:
            # The platform did not execute the request, so repeating it is safe.
            error = f"{exc.message} {exc.hint}".strip()
            if attempts < MAX_COMMENT_ATTEMPTS:
                status = "pending"
                retry_at = utcnow() + timedelta(seconds=backoff_seconds(attempts, getattr(exc, "retry_after", 0)))
        except TransientError as exc:
            status = "unknown"
            error = f"{exc.message} Hãy kiểm tra trên bài viết xem bình luận đã xuất hiện chưa."
        except PublishError as exc:
            error = f"{exc.message} {exc.hint}".strip()
            if isinstance(exc, PermissionDenied):
                error = f"{exc.message} Cần quyền pages_manage_engagement để đăng bình luận."
        except Exception as exc:
            logger.exception("Comment for job %s crashed", job_id)
            status, error = "unknown", f"Lỗi nội bộ: {type(exc).__name__}"
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            job.comment_status, job.comment_id, job.comment_error = status, comment_id, error
            job.comment_next_at = retry_at
        if status in {"failed", "unknown"}:
            self._log("warning", f"Bình luận Affiliate của bài #{job_id}: {error}", job_id)

    # Preparation

    def _open_attempt(self, job_id: int) -> int:
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            attempt = PublishingAttempt(job_id=job_id, number=job.attempts, responses=[])
            session.add(attempt)
            content = session.get_one(ContentProject, job.content_id)
            workflow.refresh_video_status(session, content.video_id)
            session.flush()
            return attempt.id

    def _load(self, job_id: int, attempt_id: int | None) -> Context:
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            account = session.get_one(SocialAccount, job.account_id)
            snapshot = session.get(ApprovalSnapshot, job.snapshot_id) if job.snapshot_id else None
            if snapshot is None:
                raise PlatformRejected("Bài không có bản nội dung đã duyệt.", "not_approved")
            version = session.get_one(VideoVersion, file_for(snapshot, account.id)[0])
            platform_token = account.platform, account.secret_key
            if account.platform == "youtube":
                source = lambda: youtube.access_token(platform_token[1])  # noqa: E731
            else:
                fixed = token_for(account)
                source = lambda: fixed  # noqa: E731
            return Context(
                job_id=job_id,
                attempt_id=attempt_id,
                adapter=self._factory(job.platform, load_settings(session).graph_api_version),
                fresh_token=source,
                page_id=account.external_id,
                path=storage_path(version.path),
                post=compose_post(snapshot.payload, account.id),
                stage=job.stage,
                remote_video_id=job.remote_video_id,
                upload_url=job.upload_url,
                publish_at=job.scheduled_at if job.mode == "native" else None,
            )

    def _prepare(self, job_id: int, attempt_id: int) -> Context:
        """Everything that can be checked locally, before contacting the platform."""
        context = self._load(job_id, attempt_id)
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            snapshot = session.get_one(ApprovalSnapshot, job.snapshot_id)
            version_id, sha256 = file_for(snapshot, job.account_id)
            version = session.get_one(VideoVersion, version_id)
            # Nothing of the file is sent again once the platform has all of it.
            if job.stage == "finished" or (job.stage == "finishing" and job.remote_video_id):
                return context
            if snapshot.revoked_at is not None or not snapshot_intact(snapshot):
                raise PlatformRejected("Nội dung đã thay đổi sau khi duyệt.", "approval_revoked")
            if not file_unchanged(version) or version.sha256 != sha256:
                raise PlatformRejected("Tệp video khác với bản đã duyệt.", "file_changed")
            errors = [i.message for i in context.adapter.validate(media_facts(version)) if i.level == "error"]
            if errors:
                raise PlatformRejected(" ".join(errors), "media_not_accepted")
            if published_last_day(session, job.account_id) >= context.adapter.daily_limit:
                raise PlatformRejected(
                    f"Tài khoản đã đạt giới hạn {context.adapter.daily_limit} bài trong 24 giờ.", "daily_limit"
                )
        return context

    # Remote flow

    def _send(self, context: Context) -> None:
        assert isinstance(context.adapter, PublisherAdapter)
        offset = 0
        if context.remote_video_id:
            status = context.adapter.status(context.token, context.remote_video_id)
            context.responses.append({"step": "reconcile", "state": status.state})
            if status.state == "published":
                return self._complete(context, status)
            if status.state == "error":
                return self._remote_error(context, status)
            if status.state == "processing" or context.stage == "finished":
                return self._await_platform(context)
            if status.state == "uploaded":
                return self._finish(context)
            offset = status.bytes_transferred
        if not context.remote_video_id:
            started = context.adapter.start(context.token, context.page_id)
            context.remote_video_id, context.upload_url = started.remote_video_id, started.upload_url
            context.responses.append({"step": "start", "video_id": started.remote_video_id})
            self._update(
                context, stage="started", remote_video_id=started.remote_video_id, upload_url=started.upload_url
            )
        self._upload(context, offset)
        self._finish(context)

    # Session platforms

    def _send_session(self, context: Context, adapter: SessionAdapter) -> None:
        if context.remote_video_id:
            return self._await_platform(context)
        size, received = context.path.stat().st_size, 0
        if url := self._session_url(context):
            probe = adapter.probe(context.token, url, size)
            context.responses.append({"step": "probe", "state": probe.state, "received": probe.received})
            if probe.state == "complete":
                return self._received(context, probe)
            if probe.state == "expired":
                self._require_nothing_sent(context)
                self._drop_session(context)
                url = ""
            else:
                received = probe.received
                self._update(context, stage="started", progress=round(received / size, 4))
        else:
            self._require_nothing_sent(context)
        if not url:
            self._check_publish_time(context)
            url = adapter.open_session(context.token, context.post, size, context.publish_at)
            reference = f"upload-session-{uuid4().hex}"
            context.upload_url = SECRET_PREFIX + reference
            # The reference first: a crash in between leaves a dead reference instead of a forgotten secret.
            self._update(context, stage="started", upload_url=context.upload_url, progress=0)
            get_secret_store().set(reference, url)
            context.responses.append({"step": "open_session"})
        while True:
            final = received + adapter.chunk_size >= size
            if final:
                self._authorize(context, before="started")
            elif self._cancelled(context):
                raise UploadCancelled
            try:
                probe = adapter.send_chunk(context.token, url, context.path, received, size)
            except (NetworkDownError, RateLimitError, TokenError):
                # The platform did not take this chunk, so the video cannot exist yet.
                if final:
                    self._update(context, stage="started")
                raise
            except TransientError as exc:
                if not final:
                    raise
                context.responses.append({"step": "last_chunk", "unknown": exc.code})
                return self._await_platform(context)
            except PublishError:
                self._drop_session(context)
                raise
            if probe.state == "complete":
                context.responses.append({"step": "upload", "state": probe.state})
                return self._received(context, probe)
            if probe.state == "expired":
                self._require_nothing_sent(context)
                self._drop_session(context)
                raise TransientError("Phiên tải lên đã hết hạn.", "session_expired")
            if probe.received <= received:
                self._update(context, stage="started")
                raise TransientError("Nền tảng chưa nhận thêm dữ liệu.", "upload_stalled")
            received = probe.received
            self._update(context, stage="started", progress=round(received / size, 4))

    @staticmethod
    def _session_url(context: Context) -> str:
        return (
            get_secret_store().get(context.upload_url.removeprefix(SECRET_PREFIX)) or "" if context.upload_url else ""
        )

    @staticmethod
    def _require_nothing_sent(context: Context) -> None:
        """Without a usable session nobody can tell whether the last byte arrived. Never upload again by guess."""
        if context.stage == "finishing":
            raise PlatformRejected(
                "Chưa rõ video đã được tải lên hay chưa.",
                "outcome_unknown",
                hint="Mở YouTube Studio kiểm tra. Nếu đã có video, dán liên kết của nó vào bài này.",
            )

    def _cancelled(self, context: Context) -> bool:
        with session_scope() as session:
            return self._own(session, context.job_id).cancel_requested

    def _drop_session(self, context: Context) -> None:
        get_secret_store().delete(context.upload_url.removeprefix(SECRET_PREFIX))
        context.upload_url = ""
        self._update(context, stage="", upload_url="", progress=0)

    @staticmethod
    def _check_publish_time(context: Context) -> None:
        if context.publish_at and context.publish_at < utcnow() + PUBLISH_MARGIN:
            raise PlatformRejected(
                "Đã tới giờ công khai mà video chưa tải xong.",
                "publish_time_passed",
                hint="Video chưa xuất hiện trên YouTube. Hãy chọn giờ khác.",
            )

    def _received(self, context: Context, probe: UploadProbe) -> None:
        self._store_video(context, probe)
        self._await_platform(context)

    @staticmethod
    def _store_video(context: Context, probe: UploadProbe) -> None:
        """The id is saved first. Only then is the upload session forgotten."""
        with session_scope() as session:
            job = session.get_one(PublishingJob, context.job_id)
            job.remote_video_id, job.stage, job.progress = probe.remote_video_id, "finished", 1
            job.finished_upload_at = job.finished_upload_at or utcnow()
        context.remote_video_id, context.stage = probe.remote_video_id, "finished"
        with session_scope() as session:
            forget_session(session.get_one(PublishingJob, context.job_id))

    def _find_lost_upload(self, context: Context, adapter: SessionAdapter) -> bool:
        """The answer to the last chunk was lost. True when the session reports the finished video."""
        url = self._session_url(context)
        probe = adapter.probe(context.token, url, context.path.stat().st_size) if url else UploadProbe("expired")
        if probe.state == "complete":
            self._store_video(context, probe)
            return True
        if probe.state == "expired":
            self._require_nothing_sent(context)
        # The platform itself says that bytes are missing, so no video exists.
        with session_scope() as session:
            job = session.get_one(PublishingJob, context.job_id)
            job.stage = "started"
            grace = timedelta(minutes=load_settings(session).missed_grace_minutes)
            late = job.mode != "native" and utcnow() > (job.scheduled_at or utcnow()) + grace
        if late:
            message = "Video chưa tải xong và đã qua giờ đăng. Bấm Thử lại để đăng ngay, hoặc đổi giờ."
            self._settle(context.job_id, None, None, workflow.NEEDS_REVIEW, "upload_incomplete", message)
        else:
            self._settle(
                context.job_id, None, None, workflow.SCHEDULED, "upload_incomplete", "Đang tải tiếp phần còn lại."
            )
        return False

    def _accepted_schedule(self, context: Context, status: RemoteStatus) -> None:
        """The platform confirmed the publish time. Check again shortly after that moment."""
        assert status.publish_at
        now = utcnow()
        if now > status.publish_at + PLATFORM_TIMEOUT:
            message = "Đã quá giờ công khai 12 giờ mà YouTube vẫn để video ở chế độ riêng tư."
            self._settle(context.job_id, None, None, workflow.NEEDS_REVIEW, "remote_schedule_late", message)
            return
        self._settle(context.job_id, None, None, workflow.REMOTE_SCHEDULED, "", "")
        with session_scope() as session:
            job = session.get_one(PublishingJob, context.job_id)
            job.mode, job.scheduled_at, job.visibility = "native", status.publish_at, status.visibility
            job.next_attempt_at = max(status.publish_at + timedelta(minutes=1), now + timedelta(minutes=5))
            job.permalink = context.adapter.permalink(context.token, context.remote_video_id or "")

    def _hold(self, job_id: int, exc: PublishError) -> bool:
        """The video is safe on the platform; only asking about it failed. Keep the state and say so."""
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            if isinstance(exc, TokenError | PermissionDenied):
                account = session.get_one(SocialAccount, job.account_id)
                account.status, account.last_error = "error", f"{exc.message} {exc.hint}".strip()
            overdue = job.scheduled_at is not None and utcnow() > job.scheduled_at + timedelta(days=1)
            if job.status not in workflow.REMOTE or (job.status == workflow.REMOTE_SCHEDULED and overdue):
                return False
            job.error_code, job.error = exc.code, f"Chưa kiểm tra lại được: {exc.message} {exc.hint}".strip()
            if job.status == workflow.REMOTE_SCHEDULED:
                job.next_attempt_at = utcnow() + timedelta(hours=1)
            return True

    # Platforms with a separate publish request

    def _upload(self, context: Context, offset: int) -> None:
        assert context.remote_video_id
        assert isinstance(context.adapter, PublisherAdapter)
        size = context.path.stat().st_size
        if offset >= size:
            return self._update(context, stage="uploaded", progress=1)
        last = 0.0
        cancelled = False

        def check(sent: int | None = None) -> bool:
            """Persist progress and read the cancel flag at most once per second."""
            nonlocal last, cancelled
            if time.monotonic() - last >= 1 or sent == size:
                last = time.monotonic()
                with session_scope() as session:
                    job = self._own(session, context.job_id)
                    job.heartbeat_at = utcnow()
                    if sent is not None:
                        job.progress = round(sent / size, 4)
                    cancelled = job.cancel_requested
            return cancelled

        def progress(sent: int) -> None:
            check(sent)

        session_info = UploadSession(context.remote_video_id, context.upload_url)
        response = context.adapter.upload(context.token, session_info, context.path, offset, progress, check)
        context.responses.append({"step": "upload", "response": redact(response)})
        self._update(context, stage="uploaded", progress=1)

    def _authorize(self, context: Context, before: str) -> None:
        """Last point at which an edit, a cancel or a global pause can still stop the post."""
        with session_scope() as session:
            job = self._own(session, context.job_id)
            snapshot = session.get_one(ApprovalSnapshot, job.snapshot_id)
            if snapshot.revoked_at is not None:
                # Reached only when the platform confirmed that nothing was published yet.
                context.stage = before
                raise PlatformRejected("Nội dung đã thay đổi sau khi duyệt.", "approval_revoked")
            if job.cancel_requested:
                raise UploadCancelled
            if load_settings(session).publishing_paused:
                raise TransientError("Đang tạm dừng đăng bài.", "paused")
            self._check_publish_time(context)
            job.stage, job.finished_upload_at = "finishing", utcnow()
        context.stage = "finishing"

    def _finish(self, context: Context) -> None:
        assert context.remote_video_id
        assert isinstance(context.adapter, PublisherAdapter)
        self._authorize(context, before="uploaded")
        try:
            response = context.adapter.finish(context.token, context.page_id, context.remote_video_id, context.post)
        except RateLimitError:
            # Explicit refusal: the request was not executed.
            self._update(context, stage="uploaded")
            context.stage = "uploaded"
            raise
        except NetworkDownError:
            self._update(context, stage="uploaded")
            context.stage = "uploaded"
            raise
        except TransientError as exc:
            context.responses.append({"step": "finish", "unknown": exc.code})
            return self._await_platform(context)
        except PublishError:
            self._update(context, stage="uploaded")
            context.stage = "uploaded"
            raise
        context.responses.append({"step": "finish", "response": redact(response)})
        self._update(context, stage="finished")
        context.stage = "finished"
        self._await_platform(context)

    # Outcomes

    @staticmethod
    def _own(session: Any, job_id: int) -> PublishingJob:
        job: PublishingJob = session.get_one(PublishingJob, job_id)
        if job.status != workflow.UPLOADING:
            raise LeaseLost
        return job

    def _update(self, context: Context, **values: Any) -> None:
        with session_scope() as session:
            job = self._own(session, context.job_id)
            job.heartbeat_at = utcnow()
            for key, value in values.items():
                setattr(job, key, value)
            context.stage = job.stage

    def _finish_is_lost(self, job_id: int) -> bool:
        with session_scope() as session:
            sent_at = session.get_one(PublishingJob, job_id).finished_upload_at
        return sent_at is None or utcnow() - sent_at > RESEND_FINISH_AFTER

    def _await_platform(self, context: Context) -> None:
        self._settle(context.job_id, context.attempt_id, context, workflow.PLATFORM_PROCESSING, "", "", outcome="sent")

    def _wait(self, job_id: int, note: str = "", minimum: int = 0) -> None:
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            if job.status in workflow.REMOTE:
                # Nothing is at stake: the platform already has the video and its publish time.
                job.error = note
                if job.status == workflow.REMOTE_SCHEDULED:
                    job.next_attempt_at = utcnow() + max(timedelta(minutes=5), timedelta(seconds=minimum))
                return
            waited = utcnow() - (job.finished_upload_at or job.updated_at)
            if waited > PLATFORM_TIMEOUT:
                workflow.transition(job, workflow.NEEDS_REVIEW)
                job.error_code = "platform_timeout"
                job.error = "Sau 12 giờ nền tảng vẫn chưa xác nhận xuất bản. Hãy tự kiểm tra rồi bấm Thử lại."
                self._refresh(session, job)
                return
            job.error = note
            job.next_attempt_at = utcnow() + max(poll_delay(waited), timedelta(seconds=minimum))

    def _complete(self, context: Context, status: RemoteStatus, target: str = workflow.PUBLISHED) -> None:
        """Record what the platform confirmed: a visible post, or a video stored as private."""
        assert context.remote_video_id
        link = ""
        try:
            link = context.adapter.permalink(context.token, context.remote_video_id)
        except PublishError as exc:
            logger.info("Permalink unavailable: %s", exc.code)
        with session_scope() as session:
            job = session.get_one(PublishingJob, context.job_id)
            snapshot = session.get_one(ApprovalSnapshot, job.snapshot_id)
            version = session.get_one(VideoVersion, file_for(snapshot, job.account_id)[0])
            account = session.get_one(SocialAccount, job.account_id)
            now = utcnow()
            visible = target == workflow.PUBLISHED
            if visible and job.status == workflow.REMOTE_SCHEDULED and job.scheduled_at and job.scheduled_at < now:
                # The platform published it at its own time, not when this app looked.
                now = job.scheduled_at
            lost_schedule = not visible and job.mode == "native"
            if job.status != target:
                workflow.transition(job, target)
            job.published_at, job.permalink, job.progress = now if visible else None, link, 1
            job.error_code, job.error, job.next_attempt_at = "", "", None
            job.visibility = status.visibility
            if not visible and job.scheduled_at and job.scheduled_at > now:
                # Nobody holds this time any more, so it must not look like an upcoming post.
                job.scheduled_at = None
            if lost_schedule:
                job.error_code = "schedule_not_set"
                job.error = "Video đang riêng tư và không có lịch công khai trên YouTube."
            if compose_comment(snapshot.payload, account.id):
                job.comment_status, job.comment_next_at = "pending", now + timedelta(seconds=10)
            if _has_manual_steps(snapshot.payload, account.id):
                job.manual_status = job.manual_status or "todo"
            history = session.scalar(select(PublishHistory).where(PublishHistory.job_id == job.id))
            if history is not None:
                # Uploaded as private before, and looked at again now.
                history.visibility, history.response = status.visibility, redact(status.raw)
                history.published_at = now if visible else history.published_at
                self._refresh(session, job)
                return
            history = PublishHistory(
                job_id=job.id,
                account_id=account.id,
                video_id=version.video_id,
                platform=job.platform,
                page_name=account.name,
                title=context.post.title,
                topic=snapshot.payload.get("topic", ""),
                text=context.post.text,
                duration=version.duration,
                remote_video_id=context.remote_video_id,
                post_id=self._post_id(context, job.id),
                permalink=link,
                published_at=now,
                visibility=status.visibility,
                response=redact(status.raw),
            )
            session.add(history)
            session.flush()
            placement = for_account(snapshot.payload, account.id).get("affiliate_placement", "none")
            if placement != "none":
                session.add_all(
                    PublicationLink(
                        history_id=history.id,
                        product_id=link["product_id"] if session.get(AffiliateProduct, link["product_id"]) else None,
                        tracking_link_id=link.get("link_id"),
                        product_name=link["name"],
                        url=link["url"],
                        sub_id=link.get("sub_id", ""),
                        placement=placement,
                    )
                    for link in links_for(snapshot.payload, account.id)
                )
            self._close_attempt(session, context.attempt_id, context, "published", "", "")
            page_name = account.name
            self._refresh(session, job)
        done = "Đã đăng thành công bài" if visible else "Đã tải lên ở chế độ riêng tư bài"
        self._log("info", f"{done} #{context.job_id} lên “{page_name}”", context.job_id)

    @staticmethod
    def _post_id(context: Context, job_id: int) -> str:
        """`post_id` is documented but not guaranteed in the finish response."""
        with session_scope() as session:
            for attempt in session.query(PublishingAttempt).filter_by(job_id=job_id):
                for item in attempt.responses:
                    if isinstance(item.get("response"), dict) and item["response"].get("post_id"):
                        return str(item["response"]["post_id"])
        return ""

    def _remote_error(self, context: Context, status: RemoteStatus) -> None:
        """The platform dropped this upload. Forget it, so a manual retry starts a new session."""
        self._settle(
            context.job_id, context.attempt_id, context, workflow.FAILED, "platform_error", status.message, reset=True
        )

    def _fail(self, job_id: int, attempt_id: int, context: Context | None, exc: PublishError) -> None:
        message = f"{exc.message} {exc.hint}".strip()
        if context is not None and exc.response is not None:
            context.responses.append({"step": "error", "response": redact(exc.response)})
        stage = context.stage if context else ""
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            settings = load_settings(session)
            if isinstance(exc, TokenError | PermissionDenied):
                account = session.get_one(SocialAccount, job.account_id)
                account.status, account.last_error = "error", message
            target, retry_at = self._after_failure(job, exc, stage, settings)
        if exc.code in {"approval_revoked", "file_changed"}:
            target = workflow.NEEDS_REVIEW
            if stage == "uploaded":
                with session_scope() as session:
                    session.get_one(PublishingJob, job_id).stage = "uploaded"
        self._settle(job_id, attempt_id, context, target, exc.code, message, retry_at=retry_at)

    @staticmethod
    def _after_failure(
        job: PublishingJob, exc: PublishError, stage: str, settings: UserSettings
    ) -> tuple[str, datetime | None]:
        now = utcnow()
        if isinstance(exc, QuotaExhausted):
            # Trying again before the reset only wastes calls.
            reset = next_reset(now) + timedelta(minutes=5)
            if job.mode == "native" and job.scheduled_at and reset + timedelta(minutes=30) < job.scheduled_at:
                return workflow.SCHEDULED, reset
        elif exc.retryable:
            grace = timedelta(minutes=settings.missed_grace_minutes)
            offline_too_long = isinstance(exc, NetworkDownError) and now > (job.scheduled_at or now) + grace
            if offline_too_long and stage in {"", "started"}:
                return workflow.MISSED, None
            if job.attempts < settings.max_publish_attempts:
                delay = backoff_seconds(job.attempts, getattr(exc, "retry_after", 0))
                return workflow.SCHEDULED, now + timedelta(seconds=delay)
        # Once publishing was requested, "failed" would be a guess.
        return (workflow.NEEDS_REVIEW if stage in {"finishing", "finished"} else workflow.FAILED), None

    def _settle(
        self,
        job_id: int,
        attempt_id: int | None,
        context: Context | None,
        target: str,
        code: str,
        message: str,
        *,
        outcome: str = "",
        retry_at: datetime | None = None,
        reset: bool = False,
    ) -> None:
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            workflow.transition(job, target)
            job.error_code, job.error = code, message
            job.cancel_requested = False
            if target == workflow.SCHEDULED:
                job.next_attempt_at = retry_at or utcnow()
            elif target == workflow.PLATFORM_PROCESSING:
                job.next_attempt_at = utcnow() + timedelta(seconds=5)
            else:
                job.next_attempt_at = None
            if reset:
                reset_remote(job)
            elif target == workflow.CANCELLED:
                forget_session(job)
            self._close_attempt(session, attempt_id, context, outcome or target, code, message)
            self._refresh(session, job)
        if target in {workflow.FAILED, workflow.NEEDS_REVIEW, workflow.MISSED}:
            self._log("error", f"Bài #{job_id}: {message}", job_id, code=code)

    @staticmethod
    def _close_attempt(
        session: Any, attempt_id: int | None, context: Context | None, outcome: str, code: str, message: str
    ) -> None:
        if attempt_id is None:
            return
        attempt = session.get_one(PublishingAttempt, attempt_id)
        attempt.outcome, attempt.error_code, attempt.error = outcome, code, message
        attempt.finished_at = utcnow()
        if context:
            attempt.stage, attempt.responses = context.stage, redact(context.responses)

    @staticmethod
    def _refresh(session: Any, job: PublishingJob) -> None:
        content = session.get(ContentProject, job.content_id)
        if content:
            workflow.refresh_video_status(session, content.video_id)

    @staticmethod
    def _log(level: str, message: str, job_id: int, **details: Any) -> None:
        from app.core.logging import log_event

        log_event(level, "publishing", message, job_id=job_id, **details)
