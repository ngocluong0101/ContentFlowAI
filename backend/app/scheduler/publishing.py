"""Runs one publishing job through the remote flow.

Duplicate protection: `stage` is committed before each remote call, and any job that already has a
remote video asks the platform for its state before doing anything else. Publishing is only ever
requested for the same remote video, so a lost response cannot create a second post.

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

from app.core.db import session_scope
from app.core.redact import redact
from app.core.time import utcnow
from app.integrations.base import (
    NetworkDownError,
    PermissionDenied,
    PlatformRejected,
    PostText,
    PublisherAdapter,
    PublishError,
    RateLimitError,
    RemoteStatus,
    TokenError,
    TransientError,
    UploadCancelled,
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
from app.services import workflow
from app.services.accounts import token_for
from app.services.content import compose_comment, compose_post, links_for, media_facts, snapshot_intact
from app.services.jobs import published_last_day, reset_remote
from app.services.settings import UserSettings, load_settings
from app.services.storage import storage_path
from app.services.videos import file_unchanged

logger = logging.getLogger("contentflow.publishing")

MAX_COMMENT_ATTEMPTS = 3
PLATFORM_TIMEOUT = timedelta(hours=12)
RESEND_FINISH_AFTER = timedelta(minutes=2)


class LeaseLost(Exception):
    """Someone else changed this job while it ran; stop without touching it."""


AdapterFactory = Callable[[str, str], PublisherAdapter]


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
    adapter: PublisherAdapter
    token: str
    page_id: str
    path: Path
    post: PostText
    stage: str
    remote_video_id: str | None
    upload_url: str
    responses: list[Any] = field(default_factory=list)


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
        """Check a job in `platform_processing` once."""
        try:
            context = self._load(job_id, None)
            assert context.remote_video_id
            status = context.adapter.status(context.token, context.remote_video_id)
        except TransientError as exc:
            self._wait(job_id, note=exc.message, minimum=getattr(exc, "retry_after", 0))
            return
        except PublishError as exc:
            self._settle(job_id, None, None, workflow.NEEDS_REVIEW, exc.code, f"{exc.message} {exc.hint}".strip())
            return
        if status.state == "published":
            self._complete(context, status)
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
            version = session.get_one(VideoVersion, snapshot.version_id)
            return Context(
                job_id=job_id,
                attempt_id=attempt_id,
                adapter=self._factory(job.platform, load_settings(session).graph_api_version),
                token=token_for(account),
                page_id=account.external_id,
                path=storage_path(version.path),
                post=compose_post(snapshot.payload, account.id),
                stage=job.stage,
                remote_video_id=job.remote_video_id,
                upload_url=job.upload_url,
            )

    def _prepare(self, job_id: int, attempt_id: int) -> Context:
        """Everything that can be checked locally, before contacting the platform."""
        context = self._load(job_id, attempt_id)
        with session_scope() as session:
            job = session.get_one(PublishingJob, job_id)
            snapshot = session.get_one(ApprovalSnapshot, job.snapshot_id)
            version = session.get_one(VideoVersion, snapshot.version_id)
            if job.stage in {"finishing", "finished"}:
                return context
            if snapshot.revoked_at is not None or not snapshot_intact(snapshot):
                raise PlatformRejected("Nội dung đã thay đổi sau khi duyệt.", "approval_revoked")
            if not file_unchanged(version) or version.sha256 != snapshot.file_sha256:
                raise PlatformRejected("Tệp video khác với bản đã duyệt.", "file_changed")
            errors = [i.message for i in context.adapter.validate(media_facts(version)) if i.level == "error"]
            if errors:
                raise PlatformRejected(" ".join(errors), "media_not_accepted")
            if published_last_day(session, job.account_id) >= context.adapter.daily_limit:
                raise PlatformRejected(
                    f"Page đã đạt giới hạn {context.adapter.daily_limit} Reels trong 24 giờ.", "daily_limit"
                )
        return context

    # Remote flow

    def _send(self, context: Context) -> None:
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

    def _upload(self, context: Context, offset: int) -> None:
        assert context.remote_video_id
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

    def _finish(self, context: Context) -> None:
        assert context.remote_video_id
        with session_scope() as session:
            job = self._own(session, context.job_id)
            snapshot = session.get_one(ApprovalSnapshot, job.snapshot_id)
            if snapshot.revoked_at is not None:
                # Reached only when the platform confirmed that nothing was published yet.
                context.stage = "uploaded"
                raise PlatformRejected("Nội dung đã thay đổi sau khi duyệt.", "approval_revoked")
            # Last point at which a cancel or a global pause can still stop the post.
            if job.cancel_requested:
                raise UploadCancelled
            if load_settings(session).publishing_paused:
                raise TransientError("Đang tạm dừng đăng bài.", "paused")
            job.stage, job.finished_upload_at = "finishing", utcnow()
        context.stage = "finishing"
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
            waited = utcnow() - (job.finished_upload_at or job.updated_at)
            if waited > PLATFORM_TIMEOUT:
                workflow.transition(job, workflow.NEEDS_REVIEW)
                job.error_code = "platform_timeout"
                job.error = "Sau 12 giờ Meta vẫn chưa xác nhận xuất bản. Hãy kiểm tra trên Page rồi bấm Thử lại."
                self._refresh(session, job)
                return
            job.error = note
            job.next_attempt_at = utcnow() + max(poll_delay(waited), timedelta(seconds=minimum))

    def _complete(self, context: Context, status: RemoteStatus) -> None:
        assert context.remote_video_id
        link = ""
        try:
            link = context.adapter.permalink(context.token, context.remote_video_id)
        except PublishError as exc:
            logger.info("Permalink unavailable: %s", exc.code)
        with session_scope() as session:
            job = session.get_one(PublishingJob, context.job_id)
            snapshot = session.get_one(ApprovalSnapshot, job.snapshot_id)
            version = session.get_one(VideoVersion, snapshot.version_id)
            account = session.get_one(SocialAccount, job.account_id)
            now = utcnow()
            if job.status != workflow.PUBLISHED:
                workflow.transition(job, workflow.PUBLISHED)
            job.published_at, job.permalink, job.progress = now, link, 1
            job.error_code, job.error, job.next_attempt_at = "", "", None
            if compose_comment(snapshot.payload, account.id):
                job.comment_status, job.comment_next_at = "pending", now + timedelta(seconds=10)
            if snapshot.payload.get("needs_product_tag") or snapshot.payload.get("needs_paid_partnership"):
                job.manual_status = "todo"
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
                response=redact(status.raw),
            )
            session.add(history)
            session.flush()
            placement = snapshot.payload.get("affiliate_placement", "none")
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
        self._log("info", f"Đã đăng thành công bài #{context.job_id} lên “{page_name}”", context.job_id)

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
        if exc.retryable:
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
