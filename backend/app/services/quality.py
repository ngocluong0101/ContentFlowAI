"""One list of everything worth checking before approval. It gathers the guards used when posting and adds advice.

Errors are problems that the approval or the post itself refuses. Nothing here promises that a video breaks no rule
of a platform or nobody's rights.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from itertools import pairwise
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.time import utcnow
from app.integrations.registry import get_publisher
from app.integrations.youtube.publisher import check_post
from app.models import (
    ContentProject,
    PublishHistory,
    PublishingJob,
    SocialAccount,
    Video,
    VideoMetadata,
    VideoVersion,
)
from app.services import workflow
from app.services.accounts import missing_permissions
from app.services.affiliate import check_url, link_issues, urls_in
from app.services.content import (
    build_payload,
    check_affiliate,
    compose_comment,
    compose_post,
    is_affiliate,
    links_for,
    media_facts,
)
from app.services.settings import load_settings
from app.services.storage import storage_path
from app.services.videos import get_version
from app.video_engine.fingerprint import fingerprint, similar
from app.video_engine.subtitles import SubtitleSegment, SubtitleStyle
from app.video_engine.tools import FFmpegError

# Rough, like the overlay in the Studio: the platforms draw their own buttons here.
SAFE_BOTTOM, SAFE_TOP = 320, 200
FAST_READING = 25
MANY_HASHTAGS = 30


def check(session: Session, content: ContentProject) -> dict[str, Any]:
    payload = build_payload(session, content)
    settings = load_settings(session)
    version = get_version(session, content.video_id, content.version_id)
    video = session.get_one(Video, content.video_id)
    items: list[dict[str, Any]] = []

    def add(level: str, group: str, text: str, hint: str = "", to: str = "") -> None:
        items.append({"level": level, "group": group, "text": text, "hint": hint, "to": to})

    # Accounts and their own rules
    targets = [a for i in content.target_account_ids if (a := session.get(SocialAccount, i))]
    if not targets:
        add("warning", "Tài khoản", "Chưa chọn Page hoặc kênh.", "Chọn nơi đăng trước khi duyệt.")
    gone = set()
    for account in targets:
        own = content.page_overrides.get(str(account.id), {}).get("version_id")
        file = session.get(VideoVersion, own) if own else version
        if file is None:
            add("error", account.name, "Phiên bản video riêng không còn.", "Chọn lại phiên bản.")
            continue
        adapter = get_publisher(account.platform, settings.graph_api_version)
        for issue in adapter.validate(media_facts(file)):
            hint = "Dựng lại bằng mẫu phù hợp ở thẻ Video." if issue.level == "error" else ""
            add(issue.level, account.name, issue.message, hint, "video")
        if account.status == "disconnected" or not account.secret_key:
            add("error", account.name, "Chưa kết nối.", "Kết nối lại trong Tài khoản kết nối.", "/accounts")
        elif account.status == "error":
            add("warning", account.name, "Lần kiểm tra kết nối gần nhất bị lỗi.", "Kiểm tra lại kết nối.", "/accounts")
        if account.token_expires_at and account.token_expires_at <= utcnow():
            add("error", account.name, "Token đã hết hạn.", "Kết nối lại tài khoản.", "/accounts")
        if missing := missing_permissions(account):
            add("error", account.name, f"Thiếu quyền: {', '.join(missing)}.", "Kết nối lại và cấp quyền.", "/accounts")
        post = compose_post(payload, account.id)
        if account.platform == "youtube":
            for issue in check_post(post):
                add(issue.level, account.name, issue.message, "", "publish")
        elif not post.text:
            add("warning", account.name, "Chưa có caption.", "", "content")
        permission = adapter.comment_permission
        denied = permission and account.permissions is not None and permission not in account.permissions
        if denied and compose_comment(payload, account.id):
            add("error", account.name, f"Thiếu quyền {permission} để đăng bình luận Affiliate.", "", "/accounts")
        if file.id not in gone and not storage_path(file.path).is_file():
            gone.add(file.id)
            add("error", "Video", "Tệp video không còn trên ổ đĩa.", "Nhập lại video.", "/library")
        sent = select(PublishHistory).where(
            PublishHistory.account_id == account.id, PublishHistory.video_id == content.video_id
        )
        if session.scalar(sent.limit(1)):
            add("warning", account.name, "Video này đã từng được đăng ở đây.", "Ứng dụng chặn đăng trùng cùng một tệp.")
        busy = select(PublishingJob.id).where(
            PublishingJob.account_id == account.id,
            PublishingJob.content_id == content.id,
            PublishingJob.status.in_(workflow.OCCUPYING - {workflow.PUBLISHED, workflow.UPLOADED_PRIVATE}),
        )
        if session.scalar(busy.limit(1)):
            add("info", account.name, "Đã có bài đang chờ cho video này.", "", "/queue")

    # Words
    texts = [compose_post(payload, a.id) for a in targets] or [compose_post(payload)]
    if not payload["title"].strip() and not texts[0].text:
        add("error", "Nội dung", "Cần có ít nhất tiêu đề hoặc caption.", "", "content")
    elif not payload["title"].strip():
        add("warning", "Nội dung", "Chưa có tiêu đề.", "", "content")
    if len(payload["hashtags"]) > MANY_HASHTAGS:
        add(
            "warning",
            "Nội dung",
            f"Có {len(payload['hashtags'])} hashtag.",
            "Vài hashtag sát nội dung là đủ.",
            "content",
        )
    if bad := [t for t in payload["hashtags"] if not re.fullmatch(r"#\w+", t) or t[1:].isdigit()]:
        add("warning", "Nội dung", f"Hashtag không dùng được: {' '.join(bad[:5])}", "", "content")
    links: list[str] = list(dict.fromkeys(u for t in texts for u in urls_in(t.text)))
    for url in links:
        try:
            check_url(url, "Liên kết")
        except AppError as exc:
            add("error", "Nội dung", f"{exc.message} ({url[:80]})", "", "content")
    if re.search(r"\{\{.*?\}\}|\[(?:cần|chưa|điền)[^\]]*\]", " ".join(t.title + " " + t.text for t in texts), re.I):
        add("warning", "Nội dung", "Còn chỗ trống chưa điền trong văn bản.", "Tìm dấu {{ }} hoặc [ ].", "content")

    # Affiliate
    try:
        check_affiliate(payload)
    except AppError as exc:
        add("error", "Affiliate", exc.message, exc.hint, "affiliate")
    for text in dict.fromkeys(
        m for a in targets for m in link_issues(compose_post(payload, a.id).text, links_for(payload, a.id))
    ):
        add("warning", "Affiliate", text, "", "affiliate")
    if not is_affiliate(payload) and payload["affiliate_links"]:
        add("info", "Affiliate", "Có gắn sản phẩm nhưng không đặt link trong bài.", "", "affiliate")

    # Rights and declarations
    if not content.rights_info.strip():
        add("warning", "Quyền sử dụng", "Chưa ghi nguồn và quyền sử dụng video.", "Ghi ở thẻ Nội dung.", "content")
    if content.is_ai_generated and not any(a.platform == "youtube" for a in targets):
        add("info", "Khai báo", "Video có nội dung tạo bằng AI.", "Gắn nhãn AI trong ứng dụng của nền tảng nếu cần.")

    _sound_and_subtitles(version, video, add)
    _look_alikes(session, video, add)
    order = {"error": 0, "warning": 1, "info": 2}
    items.sort(key=lambda i: order[i["level"]])
    counts = {level: sum(i["level"] == level for i in items) for level in order}
    return {"items": items, "counts": counts, "revision": content.revision}


def _sound_and_subtitles(version: VideoVersion, video: Video, add: Any) -> None:
    if not version.audio_codec:
        add("warning", "Video", "Video không có âm thanh.", "", "video")
    spec = version.params or {}
    lines = sorted((SubtitleSegment.model_validate(x) for x in video.details.segments), key=lambda s: s.start)
    if not lines:
        return
    if overlap := next((a for a, b in pairwise(lines) if b.start < a.end - 0.05), None):
        add("warning", "Phụ đề", f"Hai dòng chồng thời gian ở giây {overlap.end:.1f}.", "", "subtitles")
    fast = sum(len(s.text) / (s.end - s.start) > FAST_READING for s in lines)
    if fast:
        add("info", "Phụ đề", f"{fast} dòng khó đọc kịp.", f"Nhanh hơn {FAST_READING} ký tự mỗi giây.", "subtitles")
    if video.parent_video_id is None and not spec.get("burn_subtitles"):
        add("info", "Phụ đề", "Phụ đề chưa được in vào bản video này.", "Bật khi dựng, nếu muốn.", "video")
        return
    style = SubtitleStyle.model_validate(video.details.subtitle_style or {})
    edge = {"bottom": SAFE_BOTTOM, "top": SAFE_TOP}.get(style.position, 0)
    if version.height > version.width and style.margin < edge:
        add("warning", "Phụ đề", "Phụ đề nằm sát mép, có thể bị nút của nền tảng che.", "Tăng lề.", "subtitles")


def _look_alikes(session: Session, video: Video, add: Any) -> None:
    """Compares with videos of almost the same length in the user's own library."""
    mine = ensure_fingerprint(session, video)
    if not mine:
        return
    query = (
        select(Video)
        .where(Video.id != video.id, Video.duration.between(video.duration * 0.9, video.duration * 1.1))
        .order_by(Video.id.desc())
    )
    missing = 0
    for other in session.scalars(query):
        if not other.details.fingerprint:
            # The worker prepares the rest, so a large library does not make this check slow.
            missing += 1
            if missing > 5:
                continue
        if similar(mine, ensure_fingerprint(session, other)):
            hint = "Đăng nhiều bản gần giống nhau dễ bị nền tảng giảm phân phối."
            text = f"Hình ảnh gần giống “{other.name[:80]}” trong thư viện."
            add("warning", "Video", text, hint, f"/studio/{other.id}")
            return


def ensure_fingerprint(session: Session, video: Video) -> list[str]:
    if not video.details.fingerprint:
        path = storage_path(video.path)
        try:
            video.details.fingerprint = fingerprint(path, video.duration) if path.is_file() else []
        except (AppError, FFmpegError, OSError):
            return []
        session.commit()
    return list(video.details.fingerprint)


def fingerprint_old_videos(session: Session, limit: int = 20) -> int:
    """Videos imported before this check existed. A few at a time, from the worker."""
    query = select(Video).join(VideoMetadata, VideoMetadata.video_id == Video.id)
    empty = [v for v in session.scalars(query.order_by(Video.id.desc())) if not v.details.fingerprint]
    for video in empty[:limit]:
        ensure_fingerprint(session, video)
    return min(len(empty), limit)
