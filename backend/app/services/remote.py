"""Actions on a video that is already on the platform. Each one asks the platform and believes only its answer.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.core.errors import Conflict, Invalid, NotFound
from app.core.time import utcnow
from app.integrations import registry
from app.integrations.base import PublishError
from app.integrations.manual import HOSTS, parse_post_url
from app.integrations.youtube.oauth import SCOPE_MANAGE
from app.integrations.youtube.publisher import YouTubePublisher
from app.models import ApprovalSnapshot, PublishHistory, PublishingJob, Video
from app.services import workflow, youtube
from app.services.accounts import get_account
from app.services.content import youtube_options
from app.services.jobs import NATIVE_LEAD, get_job
from app.services.upload_sessions import forget_session


def refresh(session: Session, job_id: int) -> PublishingJob:
    """Look at the platform now instead of waiting for the next check."""
    from app.scheduler.publishing import PublishRunner

    job = get_job(session, job_id)
    if job.status not in {*workflow.REMOTE, workflow.PLATFORM_PROCESSING}:
        raise Conflict("Bài này không chờ nền tảng xử lý.")
    if job.next_attempt_at is not None:
        # Keep the worker from asking at the same moment.
        job.next_attempt_at = utcnow() + timedelta(minutes=3)
    session.commit()
    PublishRunner().poll(job_id)
    session.expire_all()
    return get_job(session, job_id)


def set_schedule(session: Session, job_id: int, when: datetime | None) -> PublishingJob:
    """Move the public time on YouTube, or remove it (`when=None`). The video stays private either way."""
    job = get_job(session, job_id)
    if job.status not in workflow.REMOTE or not job.remote_video_id:
        raise Conflict("Chỉ đổi được lịch của video đã ở trên YouTube và chưa công khai.")
    if when is not None and when < utcnow() + NATIVE_LEAD:
        raise Invalid("Hãy chọn giờ cách hiện tại ít nhất 15 phút.", code="native_too_soon")
    account = get_account(session, job.account_id)
    if SCOPE_MANAGE not in (account.permissions or []):
        raise Conflict(
            "Kênh chưa cấp quyền quản lý video.",
            code="yt_scope",
            hint="Đổi lịch trong YouTube Studio rồi bấm Kiểm tra lại, hoặc kết nối lại kênh với quyền quản lý.",
        )
    snapshot = session.get_one(ApprovalSnapshot, job.snapshot_id)
    options = youtube_options(snapshot.payload, account.id) or {}
    adapter, secret_key, video_id = (
        YouTubePublisher(registry.make_youtube_client()),
        account.secret_key,
        job.remote_video_id,
    )
    # No database transaction is open while Google answers.
    session.rollback()
    try:
        adapter.set_schedule(youtube.access_token(secret_key), video_id, when, options)
    except PublishError as exc:
        # The request may have arrived. The check below the user can run shows the real state.
        raise Conflict(exc.message, code=exc.code, hint=exc.hint or "Bấm Kiểm tra lại để xem trạng thái thật.") from exc
    if when is None:
        # Losing the schedule is what the user asked for, so the next check must not call it a problem.
        job = get_job(session, job_id)
        job.mode = "schedule"
        session.commit()
    job = refresh(session, job_id)
    expected = workflow.UPLOADED_PRIVATE if when is None else workflow.REMOTE_SCHEDULED
    if job.status != expected or (when is not None and job.scheduled_at != when.replace(microsecond=0)):
        raise Conflict(
            "YouTube chưa xác nhận thay đổi này.", code="not_confirmed", hint="Bấm Kiểm tra lại sau ít phút."
        )
    return job


def link_video(session: Session, job_id: int, url: str) -> PublishingJob:
    """The upload ended without an answer and the user found the video. Accept it only if the channel owns it."""
    job = get_job(session, job_id)
    unknown = job.status == workflow.NEEDS_REVIEW and job.stage == "finishing" and not job.remote_video_id
    if job.platform != "youtube" or not unknown:
        raise Conflict("Bài này không cần dán liên kết.")
    found = parse_post_url("youtube", url)
    if found is None:
        raise Invalid("Đây không phải liên kết video YouTube hợp lệ.", code="bad_post_url")
    account = get_account(session, job.account_id)
    channel, secret_key = account.external_id, account.secret_key
    session.rollback()
    try:
        status = YouTubePublisher(registry.make_youtube_client()).status(youtube.access_token(secret_key), found[1])
    except PublishError as exc:
        raise youtube.as_app_error(exc) from exc
    if status.state == "missing" or status.owner_id != channel:
        raise Invalid("Video này không thuộc kênh của bài đăng.", code="wrong_channel")
    job = get_job(session, job_id)
    job.remote_video_id, job.stage = found[1], "finished"
    forget_session(job)
    workflow.transition(job, workflow.PLATFORM_PROCESSING)
    job.finished_upload_at = job.next_attempt_at = utcnow()
    session.commit()
    return refresh(session, job_id)


def record_manual(
    session: Session,
    *,
    platform: str,
    url: str,
    page_name: str,
    video_id: int | None,
    title: str,
    published_at: datetime,
) -> PublishHistory:
    """A post the user made by hand. Marked as such everywhere, and never used for automatic metrics."""
    if platform not in HOSTS:
        raise Invalid("Nền tảng không được hỗ trợ.")
    found = parse_post_url(platform, url)
    if found is None:
        raise Invalid("Liên kết không thuộc nền tảng đã chọn.", code="bad_post_url")
    if published_at > utcnow():
        raise Invalid("Thời điểm đăng không thể ở tương lai.")
    link, remote_id = found
    if session.query(PublishHistory.id).filter(PublishHistory.permalink == link).first():
        raise Conflict("Bài đăng này đã có trong lịch sử.", code="duplicate_post")
    video = session.get(Video, video_id) if video_id else None
    if video_id and video is None:
        raise NotFound("Không tìm thấy video.")
    history = PublishHistory(
        platform=platform,
        page_name=page_name.strip(),
        video_id=video_id,
        title=title.strip() or (video.name if video else ""),
        duration=video.duration if video else 0,
        remote_video_id=remote_id,
        permalink=link,
        published_at=published_at,
        source="manual",
    )
    session.add(history)
    session.commit()
    return history


def delete_manual(session: Session, history_id: int) -> None:
    history = session.get(PublishHistory, history_id)
    if history is None:
        raise NotFound("Không tìm thấy bài đăng.")
    if history.source != "manual":
        raise Conflict("Chỉ xóa được bài bạn tự ghi nhận.")
    session.delete(history)
    session.commit()
