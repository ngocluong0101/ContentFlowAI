"""Creating and controlling publishing jobs. The worker executes them.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import hashlib
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any
from uuid import uuid4

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError, Conflict, Invalid, NotFound
from app.core.secrets import get_secret_store
from app.core.time import utcnow
from app.integrations.registry import get_publisher, supports
from app.models import (
    ApprovalSnapshot,
    ContentProject,
    PublishHistory,
    PublishingAttempt,
    PublishingJob,
    SocialAccount,
    VideoVersion,
)
from app.services import workflow
from app.services.accounts import get_account, missing_permissions
from app.services.content import (
    build_payload,
    compose_comment,
    compose_post,
    current_snapshot,
    file_for,
    get_content,
    media_facts,
    youtube_options,
)
from app.services.settings import UserSettings, load_settings
from app.services.videos import file_unchanged

MAX_AHEAD = timedelta(days=365)
# A platform schedule needs time for the upload before the video goes public.
NATIVE_LEAD = timedelta(minutes=15)
SECRET_PREFIX = "secret:"
# Publishing was requested, so the post may exist even though it is not confirmed.
UNKNOWN_STAGES = {"finishing", "finished"}


def _unknown_outcome() -> Conflict:
    return Conflict(
        "Chưa rõ bài này đã xuất hiện trên nền tảng hay chưa.",
        code="unknown_outcome",
        hint="Bấm Thử lại để đối chiếu với nền tảng trước. Nếu đã tự kiểm tra, hãy hủy bài rồi tạo bài mới.",
    )


def get_job(session: Session, job_id: int) -> PublishingJob:
    job = session.get(PublishingJob, job_id)
    if job is None:
        raise NotFound("Không tìm thấy bài đăng.")
    return job


def _lock_job(session: Session, job_id: int) -> PublishingJob:
    """Load a job and hold SQLite's write lock until commit, so the worker cannot claim it meanwhile."""
    job = get_job(session, job_id)
    held = session.execute(
        update(PublishingJob)
        .where(PublishingJob.id == job_id, PublishingJob.status == job.status)
        .values(updated_at=utcnow())
        .execution_options(synchronize_session=False)
    )
    if getattr(held, "rowcount", 0) != 1:
        session.rollback()
        raise Conflict("Trạng thái bài vừa thay đổi. Hãy tải lại rồi thử lại.", code="stale_job")
    session.refresh(job)
    return job


def _key(account: SocialAccount, file_sha256: str, nonce: str = "") -> str:
    """Same file on the same Page means the same post, whatever the caption says."""
    raw = f"{account.platform}:{account.external_id}:{file_sha256}:{nonce}"
    return hashlib.sha256(raw.encode()).hexdigest()


def _require_snapshot(session: Session, content: ContentProject, account: SocialAccount) -> ApprovalSnapshot:
    snapshot = current_snapshot(session, content)
    if content.status != "approved" or snapshot is None:
        raise Conflict("Nội dung chưa được duyệt.", code="not_approved", hint="Duyệt nội dung trong Studio trước.")
    if account.id not in snapshot.payload["target_account_ids"]:
        raise Conflict(
            f"“{account.name}” không nằm trong nội dung đã duyệt.",
            code="page_not_approved",
            hint="Thêm tài khoản vào danh sách đích trong Studio rồi duyệt lại.",
        )
    return snapshot


def _check_account(account: SocialAccount, when: datetime | None = None) -> None:
    if account.status == "disconnected" or not account.secret_key:
        raise Conflict(f"“{account.name}” chưa kết nối.", code="account_disconnected")
    if missing := missing_permissions(account):
        raise Conflict(f"“{account.name}” thiếu quyền: {', '.join(missing)}.", code="missing_permissions")
    if account.token_expires_at and when and account.token_expires_at <= when:
        raise Conflict(
            f"Token của “{account.name}” hết hạn trước giờ đăng.",
            code="token_expires_first",
            hint="Kết nối lại Page bằng token dài hạn, hoặc chọn giờ sớm hơn.",
        )


def _check_media(session: Session, snapshot: ApprovalSnapshot, account: SocialAccount, version: str) -> None:
    media = session.get(VideoVersion, file_for(snapshot, account.id)[0])
    assert media
    errors = [
        i.message for i in get_publisher(account.platform, version).validate(media_facts(media)) if i.level == "error"
    ]
    if errors:
        raise Invalid(
            " ".join(errors),
            code="media_not_accepted",
            hint="Xử lý video bằng preset phù hợp với nền tảng rồi chọn phiên bản mới để đăng.",
            details=errors,
        )


def _check_comment(snapshot: ApprovalSnapshot, account: SocialAccount, version: str) -> None:
    permission = get_publisher(account.platform, version).comment_permission
    denied = permission and account.permissions is not None and permission not in account.permissions
    if denied and compose_comment(snapshot.payload, account.id):
        raise Conflict(
            f"Token của “{account.name}” thiếu quyền {permission} để đăng bình luận.",
            code="missing_permissions",
            hint="Cấp thêm quyền rồi kết nối lại, hoặc chỉ đặt Affiliate Link trong caption.",
        )


def _check_pace(
    session: Session, account: SocialAccount, when: datetime, settings: UserSettings, ignore_job: int | None
) -> None:
    """Safety Mode limits: minimum gap and daily cap per Page, counting published and pending posts."""
    platform_limit = get_publisher(account.platform, settings.graph_api_version).daily_limit
    day = timedelta(days=1)
    pending = select(func.coalesce(PublishingJob.published_at, PublishingJob.scheduled_at)).where(
        PublishingJob.account_id == account.id,
        PublishingJob.id != (ignore_job or 0),
        PublishingJob.status.in_(
            [workflow.SCHEDULED, workflow.REMOTE_SCHEDULED, workflow.PUBLISHED, *workflow.IN_FLIGHT]
        ),
        PublishingJob.scheduled_at.between(when - day, when + day),
    )
    times = [t for t in session.scalars(pending) if t is not None]
    if settings.safety_mode and settings.safety_min_gap_minutes:
        gap = timedelta(minutes=settings.safety_min_gap_minutes)
        if any(abs(t - when) < gap for t in times):
            raise Conflict(
                f"“{account.name}” đã có bài khác cách chưa tới {settings.safety_min_gap_minutes} phút.",
                code="too_close",
                hint="Chọn giờ khác, hoặc đổi khoảng cách tối thiểu trong Cài đặt > Đăng bài.",
            )
    limit = min(settings.safety_daily_cap, platform_limit) if settings.safety_mode else platform_limit
    if sum(1 for t in times if when - day < t <= when) >= limit:
        raise Conflict(
            f"“{account.name}” đã đủ {limit} bài trong 24 giờ trước thời điểm này.",
            code="daily_limit",
            hint="Chọn ngày khác, hoặc đổi giới hạn trong Cài đặt > Đăng bài.",
        )


def _reserve_key(
    session: Session,
    account: SocialAccount,
    snapshot: ApprovalSnapshot,
    settings: UserSettings,
    allow_repost: bool,
    ignore_job: int | None = None,
) -> str:
    sha256 = file_for(snapshot, account.id)[1]
    key = _key(account, sha256)
    clash = session.scalar(
        select(PublishingJob).where(
            PublishingJob.idempotency_key == key,
            PublishingJob.status.in_(workflow.OCCUPYING),
            PublishingJob.id != (ignore_job or 0),
        )
    )
    if clash is None:
        return key
    if clash.status == workflow.PUBLISHED and allow_repost and not settings.safety_mode:
        return _key(account, sha256, uuid4().hex)
    if clash.status == workflow.PUBLISHED:
        raise Conflict(
            f"Video này đã được đăng lên “{account.name}”.",
            code="already_published",
            hint="Muốn đăng lại, hãy tắt Chế độ an toàn rồi chọn “Cho phép đăng lại”.",
            details={"job_id": clash.id},
        )
    raise Conflict(
        f"Video này đã có bài đang chờ trên “{account.name}”.", code="duplicate_job", details={"job_id": clash.id}
    )


def _check_time(when: datetime) -> None:
    now = utcnow()
    if when < now - timedelta(minutes=1):
        raise Invalid("Thời điểm đăng đã qua.", code="time_in_past")
    if when > now + MAX_AHEAD:
        raise Invalid("Chỉ lên lịch được trong vòng một năm.")


def _check_native(snapshot: ApprovalSnapshot, account: SocialAccount, when: datetime) -> None:
    """The platform will make the video public by itself, so public must be what was approved."""
    if not supports(account.platform, "native_schedule"):
        raise Invalid(f"“{account.name}” không hỗ trợ lịch trên nền tảng.", code="native_not_supported")
    if when < utcnow() + NATIVE_LEAD:
        raise Invalid(
            "Lịch trên YouTube cần cách hiện tại ít nhất 15 phút để kịp tải video lên.", code="native_too_soon"
        )
    if (youtube_options(snapshot.payload, account.id) or {}).get("privacy") != "public":
        raise Conflict(
            "Lịch trên YouTube sẽ chuyển video sang Công khai, nhưng nội dung được duyệt ở chế độ hiển thị khác.",
            code="native_needs_public",
            hint="Chọn hiển thị Công khai trong thẻ Xuất bản rồi duyệt lại.",
        )


def _arm(
    session: Session,
    job: PublishingJob,
    content: ContentProject,
    account: SocialAccount,
    when: datetime,
    allow_repost: bool,
) -> None:
    """Run every guard, then put the job in the queue bound to the approved snapshot."""
    settings = load_settings(session)
    _check_time(when)
    _check_account(account, when)
    snapshot = _require_snapshot(session, content, account)
    _check_media(session, snapshot, account, settings.graph_api_version)
    _check_comment(snapshot, account, settings.graph_api_version)
    if native := job.mode == "native":
        _check_native(snapshot, account, when)
    if job.stage in UNKNOWN_STAGES and job.snapshot_id != snapshot.id:
        raise _unknown_outcome()
    # The publish time is fixed when a native upload session opens.
    same_time = not native or when == job.scheduled_at
    has_session = job.remote_video_id is not None or job.upload_url.startswith(SECRET_PREFIX)
    same_session = has_session and job.snapshot_id == snapshot.id and same_time
    key = _reserve_key(session, account, snapshot, settings, allow_repost, job.id)
    _check_pace(session, account, when, settings, job.id)
    job.idempotency_key = key
    if not same_session:
        reset_remote(job)
    job.snapshot_id = snapshot.id
    job.scheduled_at, job.next_attempt_at = when, utcnow() if native else when
    job.attempts = 0
    job.cancel_requested = False
    job.error_code = job.error = ""
    if job.status != workflow.SCHEDULED or job.id is None:
        workflow.transition(job, workflow.SCHEDULED)


def forget_session(job: PublishingJob) -> None:
    """Upload addresses of some platforms work like passwords, so they are removed as soon as possible."""
    if job.upload_url.startswith(SECRET_PREFIX):
        get_secret_store().delete(job.upload_url.removeprefix(SECRET_PREFIX))
    job.upload_url = ""


def reset_remote(job: PublishingJob) -> None:
    forget_session(job)
    job.visibility = ""
    job.stage, job.remote_video_id, job.upload_url = "", None, ""
    job.progress, job.finished_upload_at = 0, None


def _commit(session: Session, content: ContentProject) -> None:
    workflow.refresh_video_status(session, content.video_id)
    try:
        session.commit()
    except IntegrityError as exc:
        # Two requests raced; the partial unique index is the final guard.
        session.rollback()
        raise Conflict("Bài này đã được tạo bởi một thao tác khác.", code="duplicate_job") from exc


def create_job(
    session: Session,
    *,
    content_id: int,
    account_id: int,
    mode: str,
    scheduled_at: datetime | None,
    allow_repost: bool = False,
    commit: bool = True,
) -> PublishingJob:
    content, account = get_content(session, content_id), get_account(session, account_id)
    job = PublishingJob(
        platform=account.platform,
        account_id=account.id,
        content_id=content.id,
        mode=mode,
        status=workflow.DRAFT,
        stage="",
        upload_url="",
        visibility="",
        progress=0,
        scheduled_at=scheduled_at,
    )
    if mode != "draft":
        when = utcnow() if mode == "now" else scheduled_at
        if when is None:
            raise Invalid("Hãy chọn thời điểm đăng.")
        with session.no_autoflush:
            _arm(session, job, content, account, when, allow_repost)
    session.add(job)
    if commit:
        _commit(session, content)
    else:
        session.flush()
    return job


def create_many(session: Session, items: list[dict[str, Any]]) -> list[PublishingJob]:
    """All or nothing: one rejected item cancels the whole batch, so the preview equals the result."""
    jobs = []
    for index, item in enumerate(items):
        try:
            jobs.append(create_job(session, **item, commit=False))
        except (Conflict, Invalid, NotFound) as exc:
            session.rollback()
            exc.message = f"Mục {index + 1}: {exc.message}"
            exc.details = {"index": index, "reason": exc.details}
            raise
        except IntegrityError as exc:
            session.rollback()
            raise Conflict(f"Mục {index + 1}: bài bị trùng.", code="duplicate_job", details={"index": index}) from exc
    for content_id in {j.content_id for j in jobs}:
        workflow.refresh_video_status(session, get_content(session, content_id).video_id)
    session.commit()
    return jobs


def reschedule(session: Session, job_id: int, when: datetime, allow_repost: bool = False) -> PublishingJob:
    job = _lock_job(session, job_id)
    if job.status in workflow.REMOTE:
        raise Conflict("Video đã ở trên YouTube. Hãy dùng Đổi lịch trên YouTube.", code="invalid_transition")
    if job.status in workflow.IN_FLIGHT or job.status == workflow.PUBLISHED:
        raise Conflict("Không thể đổi lịch bài đang gửi hoặc đã đăng.", code="invalid_transition")
    content, account = get_content(session, job.content_id), get_account(session, job.account_id)
    if job.status == workflow.DRAFT:
        _check_time(when)
        job.scheduled_at = when
    else:
        job.mode = "native" if job.mode == "native" else "schedule"
        _arm(session, job, content, account, when, allow_repost)
    _commit(session, content)
    return job


def activate_draft(session: Session, job_id: int) -> PublishingJob:
    job = _lock_job(session, job_id)
    if job.status != workflow.DRAFT:
        raise Conflict("Chỉ bài nháp mới cần kích hoạt.")
    if job.scheduled_at is None:
        raise Invalid("Hãy chọn thời điểm đăng.")
    content = get_content(session, job.content_id)
    _arm(session, job, content, get_account(session, job.account_id), job.scheduled_at, False)
    job.mode = "schedule"
    _commit(session, content)
    return job


def retry(session: Session, job_id: int) -> PublishingJob:
    """Queue again now. If a remote upload exists the worker first asks the platform what happened."""
    job = _lock_job(session, job_id)
    if job.status not in {workflow.FAILED, workflow.NEEDS_REVIEW, workflow.MISSED}:
        raise Conflict("Chỉ thử lại được bài lỗi, lỡ lịch hoặc cần kiểm tra.", code="invalid_transition")
    content = get_content(session, job.content_id)
    if job.stage in UNKNOWN_STAGES:
        workflow.transition(job, workflow.PLATFORM_PROCESSING)
        job.next_attempt_at = job.finished_upload_at = utcnow()
        job.attempts, job.error_code, job.error = 0, "", ""
        _commit(session, content)
        return job
    when = job.scheduled_at if job.mode == "native" and job.scheduled_at else utcnow()
    _arm(session, job, content, get_account(session, job.account_id), when, False)
    _commit(session, content)
    return job


def cancel(session: Session, job_id: int) -> PublishingJob:
    job = _lock_job(session, job_id)
    if job.status == workflow.UPLOADING and job.stage not in UNKNOWN_STAGES:
        job.cancel_requested = True
        session.commit()
        return job
    if job.status in workflow.REMOTE:
        raise Conflict(
            "Video đã ở trên YouTube nên không hủy được từ hàng đợi.", hint="Dùng Hủy lịch trên YouTube để bỏ lịch."
        )
    if job.status in workflow.IN_FLIGHT:
        raise Conflict(
            "Đã gửi yêu cầu xuất bản, không thể hủy từ ứng dụng.", hint="Hãy xóa bài trực tiếp trên nền tảng."
        )
    if job.status == workflow.NEEDS_REVIEW and job.stage in UNKNOWN_STAGES:
        # The post may be live. Cancelling frees the duplicate guard, so say it plainly.
        job.error = "Đã hủy theo dõi. Hãy tự kiểm tra trên nền tảng xem bài đã xuất hiện chưa."
    forget_session(job)
    workflow.transition(job, workflow.CANCELLED)
    _commit(session, get_content(session, job.content_id))
    return job


def set_paused(session: Session, job_id: int, paused: bool) -> PublishingJob:
    """Hold one scheduled post. Resuming re-checks it and never sends a post whose time has passed."""
    job = _lock_job(session, job_id)
    if job.status != workflow.SCHEDULED:
        raise Conflict("Chỉ tạm dừng được bài đã lên lịch và chưa gửi.", code="invalid_transition")
    if not paused and job.paused:
        due = job.scheduled_at if job.mode == "native" else job.next_attempt_at
        if (due or utcnow()) <= utcnow():
            raise Conflict(
                "Đã qua giờ đăng trong lúc tạm dừng.", code="time_in_past", hint="Đổi giờ đăng trước, rồi bấm Tiếp tục."
            )
        account = get_account(session, job.account_id)
        _check_account(account, job.next_attempt_at)
        _require_snapshot(session, get_content(session, job.content_id), account)
    job.paused = paused
    session.commit()
    return job


def retry_comment(session: Session, job_id: int, checked: bool) -> PublishingJob:
    """Queue the approved comment again. After an unknown outcome the user must look at the post first."""
    job = _lock_job(session, job_id)
    if job.comment_status == "unknown" and not checked:
        raise Conflict(
            "Chưa rõ bình luận đã được đăng hay chưa.",
            code="unknown_outcome",
            hint="Mở bài trên Facebook để kiểm tra trước, tránh bình luận trùng.",
        )
    if job.comment_status not in {"failed", "unknown"}:
        raise Conflict("Không có bình luận nào cần đăng lại.")
    job.comment_status, job.comment_error, job.comment_attempts = "pending", "", 0
    job.comment_next_at = utcnow()
    session.commit()
    return job


def close_comment(session: Session, job_id: int) -> PublishingJob:
    """The user commented by hand, or decided not to."""
    job = _lock_job(session, job_id)
    if job.comment_status not in {"failed", "unknown", "pending"}:
        raise Conflict("Không có bình luận nào đang chờ.")
    job.comment_status, job.comment_error = "manual", ""
    session.commit()
    return job


def set_manual_done(session: Session, job_id: int, done: bool) -> PublishingJob:
    job = _lock_job(session, job_id)
    if not job.manual_status:
        raise Conflict("Bài này không có việc cần làm thủ công.")
    job.manual_status, job.manual_done_at = ("done", utcnow()) if done else ("todo", None)
    session.commit()
    return job


def duplicate(session: Session, job_id: int, scheduled_at: datetime | None) -> PublishingJob:
    """A draft copy. It only runs after passing every guard on activation."""
    job = get_job(session, job_id)
    return create_job(
        session,
        content_id=job.content_id,
        account_id=job.account_id,
        mode="draft",
        scheduled_at=scheduled_at or job.scheduled_at,
    )


def preflight(
    session: Session,
    content_id: int,
    account_id: int,
    when: datetime | None,
    allow_repost: bool = False,
    native: bool = False,
) -> dict[str, Any]:
    """Dry run: every guard of a real post plus the exact text, without queueing or contacting the platform."""
    content, account = get_content(session, content_id), get_account(session, account_id)
    settings, when = load_settings(session), when or utcnow()
    snapshot = current_snapshot(session, content)
    version_id, sha256 = file_for(snapshot, account.id) if snapshot else (content.version_id, "")
    version = session.get_one(VideoVersion, version_id)

    def media_rules() -> None:
        issues = get_publisher(account.platform, settings.graph_api_version).validate(media_facts(version))
        if errors := [i.message for i in issues if i.level == "error"]:
            raise Invalid(" ".join(errors), hint="Tạo phiên bản bằng preset phù hợp với nền tảng.")

    def file() -> None:
        if not file_unchanged(version) or (snapshot and version.sha256 != sha256):
            raise Conflict("Tệp video đã bị thay đổi hoặc bị mất.")

    def comment() -> None:
        if snapshot:
            _check_comment(snapshot, account, settings.graph_api_version)

    def duplicate() -> None:
        if snapshot:
            _reserve_key(session, account, snapshot, settings, allow_repost)

    steps: list[tuple[str, str, Callable[[], object]]] = [
        ("account", "Kết nối, quyền và hạn token", lambda: _check_account(account, when)),
        ("approval", "Nội dung đã duyệt cho tài khoản này", lambda: _require_snapshot(session, content, account)),
        ("media", "Video đạt yêu cầu của nền tảng", media_rules),
        ("file", "Tệp video còn nguyên", file),
        ("comment", "Quyền đăng bình luận Affiliate", comment),
        ("duplicate", "Không trùng bài đã có", duplicate),
        ("time", "Thời điểm đăng hợp lệ", lambda: _check_time(when)),
        ("pace", "Khoảng cách và giới hạn số bài", lambda: _check_pace(session, account, when, settings, None)),
    ]
    if native:

        def schedule() -> None:
            if snapshot:
                _check_native(snapshot, account, when)

        steps.append(("native", "YouTube nhận được lịch này", schedule))
    checks = []
    for key, label, run in steps:
        try:
            run()
            checks.append({"id": key, "label": label, "ok": True, "message": "", "hint": ""})
        except AppError as exc:
            checks.append({"id": key, "label": label, "ok": False, "message": exc.message, "hint": exc.hint})
    payload = snapshot.payload if snapshot else build_payload(session, content)
    post = compose_post(payload, account.id)
    return {
        "ok": all(c["ok"] for c in checks),
        "checks": checks,
        "page_name": account.name,
        "page_id": account.external_id,
        "title": post.title,
        "text": post.text,
        "comment": compose_comment(payload, account.id),
        "platform": account.platform,
        "options": post.options,
        "version": {"id": version.id, "label": version.label, "duration": version.duration},
    }


def published_last_day(session: Session, account_id: int) -> int:
    query = select(func.count(PublishHistory.id)).where(
        PublishHistory.account_id == account_id, PublishHistory.published_at > utcnow() - timedelta(days=1)
    )
    return session.scalar(query) or 0


def attempts(session: Session, job_id: int) -> list[PublishingAttempt]:
    query = select(PublishingAttempt).where(PublishingAttempt.job_id == job_id).order_by(PublishingAttempt.id)
    return list(session.scalars(query))
