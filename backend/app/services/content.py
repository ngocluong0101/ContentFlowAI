"""Content editing, approval snapshots, and manual export.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import hashlib
import json
import zipfile
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai_engine.result_parser import normalize_hashtags
from app.core.errors import Conflict, Invalid, NotFound
from app.core.time import utcnow
from app.integrations.base import MediaFacts, PostText
from app.integrations.youtube.publisher import DEFAULT_OPTIONS, check_post
from app.models import ApprovalSnapshot, ContentProject, PublishingJob, SocialAccount, Video, VideoVersion
from app.services import workflow
from app.services.affiliate import set_products, urls_in
from app.services.settings import load_settings
from app.services.storage import download_name, existing_file, new_file
from app.services.tracking import affiliate_links
from app.services.videos import file_unchanged, get_version, get_video

# Changing any of these after approval requires a new approval.
APPROVED_FIELDS = [
    "version_id",
    "title",
    "caption",
    "description",
    "hashtags",
    "cta",
    "link",
    "is_ai_generated",
    "target_account_ids",
    "page_overrides",
    "affiliate_placement",
    "disclosure_text",
    "needs_product_tag",
    "needs_paid_partnership",
]


def get_or_create_content(session: Session, video_id: int) -> ContentProject:
    video = get_video(session, video_id)
    content = session.scalar(select(ContentProject).where(ContentProject.video_id == video_id))
    if content is None:
        content = ContentProject(video_id=video.id, version_id=video.versions[0].id, title=video.name)
        default = session.scalar(
            select(SocialAccount).where(SocialAccount.is_default, SocialAccount.status != "disconnected")
        )
        content.target_account_ids = [default.id] if default else []
        content.page_overrides = _platform_fields(session, content.target_account_ids, {})
        session.add(content)
        workflow.refresh_video_status(session, video_id)
        session.commit()
    return content


def get_content(session: Session, content_id: int) -> ContentProject:
    content = session.get(ContentProject, content_id)
    if content is None:
        raise NotFound("Không tìm thấy nội dung.")
    return content


def current_snapshot(session: Session, content: ContentProject) -> ApprovalSnapshot | None:
    return session.scalar(
        select(ApprovalSnapshot)
        .where(ApprovalSnapshot.content_id == content.id, ApprovalSnapshot.revoked_at.is_(None))
        .order_by(ApprovalSnapshot.id.desc())
    )


def _platform_fields(session: Session, targets: list[int], overrides: dict[str, Any]) -> dict[str, Any]:
    """Every YouTube target carries its own form, so the approval covers it. Other platforms never do."""
    youtube = {a.id: a for a in session.scalars(select(SocialAccount).where(SocialAccount.platform == "youtube"))}
    result = {}
    for key in dict.fromkeys([*overrides, *(str(t) for t in targets if t in youtube)]):
        value = {k: v for k, v in overrides.get(key, {}).items() if v is not None and k != "youtube"}
        if int(key) in youtube:
            defaults = (youtube[int(key)].preferences or {}).get("youtube") or {}
            value["youtube"] = {**DEFAULT_OPTIONS, **defaults, **(overrides.get(key, {}).get("youtube") or {})}
        result[key] = value
    return result


def update_content(session: Session, content: ContentProject, changes: dict[str, Any]) -> ContentProject:
    if "hashtags" in changes:
        changes["hashtags"] = normalize_hashtags(changes["hashtags"])
    if "version_id" in changes:
        get_version(session, content.video_id, changes["version_id"])
    if "target_account_ids" in changes:
        ids = sorted(set(changes["target_account_ids"]))
        found = set(session.scalars(select(SocialAccount.id).where(SocialAccount.id.in_(ids))))
        if found != set(ids):
            raise Invalid("Có Page đích không tồn tại.")
        changes["target_account_ids"] = ids
    if "page_overrides" in changes:
        changes["page_overrides"] = {
            key: {**value, **({"hashtags": normalize_hashtags(value["hashtags"])} if value.get("hashtags") else {})}
            for key, value in changes["page_overrides"].items()
        }
    if "page_overrides" in changes or "target_account_ids" in changes:
        changes["page_overrides"] = _platform_fields(
            session,
            changes.get("target_account_ids", content.target_account_ids),
            changes.get("page_overrides", content.page_overrides),
        )
        for value in changes["page_overrides"].values():
            if value.get("version_id"):
                get_version(session, content.video_id, value["version_id"])
    product_ids = changes.pop("product_ids", None)
    products_changed = product_ids is not None and set_products(session, content.video_id, product_ids)
    changed = {k: v for k, v in changes.items() if getattr(content, k) != v}
    if changed.get("affiliate_placement", "none") != "none" or changed.get("needs_product_tag"):
        if not changes.get("disclosure_text", content.disclosure_text).strip():
            changed["disclosure_text"] = load_settings(session).affiliate_disclosure
    if not changed and not products_changed:
        return content
    for key, value in changed.items():
        setattr(content, key, value)
    if products_changed or any(key in APPROVED_FIELDS for key in changed):
        reopen_for_edit(session, content)
    workflow.refresh_video_status(session, content.video_id)
    session.commit()
    return content


def reopen_for_edit(session: Session, content: ContentProject) -> None:
    """The publishable content changed: a new approval is needed. Does not commit."""
    content.revision += 1
    _revoke(session, content)
    content.status = "editing"
    workflow.refresh_video_status(session, content.video_id)


def _revoke(session: Session, content: ContentProject) -> None:
    """Withdraw approval and stop posts that have not started sending."""
    snapshot = current_snapshot(session, content)
    if snapshot is None:
        return
    in_flight = session.scalar(
        select(PublishingJob.id).where(
            PublishingJob.content_id == content.id, PublishingJob.status.in_(workflow.IN_FLIGHT)
        )
    )
    if in_flight:
        raise Conflict("Bài đang được gửi lên nền tảng. Hãy chờ xong rồi chỉnh sửa.", code="publishing_in_progress")
    snapshot.revoked_at = utcnow()
    for job in session.scalars(
        select(PublishingJob).where(PublishingJob.content_id == content.id, PublishingJob.status == workflow.SCHEDULED)
    ):
        workflow.transition(job, workflow.NEEDS_REVIEW)
        job.error_code = "approval_revoked"
        job.error = "Nội dung đã thay đổi sau khi duyệt. Hãy duyệt lại rồi lên lịch lại."


def set_draft_status(session: Session, content: ContentProject, status: str) -> ContentProject:
    """Move between editing, draft and awaiting_approval. Approval has its own function."""
    if content.status == "approved":
        _revoke(session, content)
    content.status = status
    workflow.refresh_video_status(session, content.video_id)
    session.commit()
    return content


def build_payload(session: Session, content: ContentProject) -> dict[str, Any]:
    payload = {name: getattr(content, name) for name in APPROVED_FIELDS}
    payload["affiliate_links"] = affiliate_links(session, content.video_id)
    own_files = {}
    for account_id in content.target_account_ids:
        version_id = content.page_overrides.get(str(account_id), {}).get("version_id")
        version = session.get(VideoVersion, version_id) if version_id else None
        if version and version.id != content.version_id:
            own_files[str(account_id)] = {"version_id": version.id, "sha256": version.sha256}
    if own_files:
        payload["target_files"] = own_files
    # Kept for history and analytics; edits to these do not affect the approval.
    return {**payload, "topic": content.topic}


def _hash(payload: dict[str, Any], file_sha256: str) -> str:
    # Snapshots from older versions lack newer fields; skipping absent keys keeps their hash valid.
    stable = {k: payload[k] for k in [*APPROVED_FIELDS, "affiliate_links", "target_files"] if k in payload}
    raw = json.dumps([stable, file_sha256], ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(raw.encode()).hexdigest()


def snapshot_intact(snapshot: ApprovalSnapshot) -> bool:
    return _hash(snapshot.payload, snapshot.file_sha256) == snapshot.content_hash


def file_for(snapshot: ApprovalSnapshot, account_id: int) -> tuple[int, str]:
    """(version id, sha256) approved for this account: its own file, or the shared one."""
    own = snapshot.payload.get("target_files", {}).get(str(account_id))
    return (own["version_id"], own["sha256"]) if own else (snapshot.version_id, snapshot.file_sha256)


def youtube_options(payload: dict[str, Any], account_id: int | None) -> dict[str, Any] | None:
    options: dict[str, Any] | None = payload.get("page_overrides", {}).get(str(account_id), {}).get("youtube")
    return options


def for_account(payload: dict[str, Any], account_id: int | None) -> dict[str, Any]:
    """On YouTube links go into the description or nowhere: the app never comments or tags products there."""
    options = youtube_options(payload, account_id)
    if options is None:
        return payload
    wanted = options.get("links_in_description") and payload.get("affiliate_placement", "none") != "none"
    return {**payload, "affiliate_placement": "caption" if wanted else "none", "needs_product_tag": False}


def compose_post(payload: dict[str, Any], account_id: int | None = None) -> PostText:
    """The exact text sent to an account. The Studio preview uses the same function."""
    payload = for_account(payload, account_id)
    override = payload.get("page_overrides", {}).get(str(account_id), {})
    caption = override.get("caption") or payload["caption"]
    hashtags = override.get("hashtags") or payload["hashtags"]
    affiliate = _affiliate_block(payload, "caption", caption, account_id)
    parts = [caption, affiliate, payload["cta"], payload["link"], " ".join(hashtags)]
    return PostText(
        title=(override.get("title") or payload["title"]).strip(),
        text="\n\n".join(p.strip() for p in parts if p and p.strip()),
        is_ai_generated=bool(payload["is_ai_generated"]),
        options=override.get("youtube") or {},
    )


def links_for(payload: dict[str, Any], account_id: int | None) -> list[dict[str, Any]]:
    """Approved links with the version made for this Page, when there is one."""
    result = []
    for link in payload.get("affiliate_links", []):
        own = link.get("by_account", {}).get(str(account_id), {})
        result.append({**{k: v for k, v in link.items() if k != "by_account"}, **own})
    return result


def _affiliate_block(payload: dict[str, Any], place: str, existing: str = "", account_id: int | None = None) -> str:
    """Disclosure first, then the links exactly as stored. Links already in `existing` are not repeated."""
    links = [x for x in links_for(payload, account_id) if x["url"]]
    placement = payload.get("affiliate_placement", "none")
    if not is_affiliate(payload):
        return ""
    lines = []
    if payload["disclosure_text"].strip() not in existing:
        lines.append(payload["disclosure_text"].strip())
    if placement in {place, "both"}:
        lines += [f"{x['name'][:80].strip()}: {x['url']}" for x in links if x["url"] not in urls_in(existing)]
    elif place == "comment":
        return ""
    return "\n".join(lines)


def is_affiliate(payload: dict[str, Any]) -> bool:
    """True when viewers will meet an affiliate link or product tag, so a disclosure is due."""
    used = payload.get("affiliate_placement", "none") != "none" or payload.get("needs_product_tag", False)
    return bool(used and payload.get("affiliate_links"))


def compose_comment(payload: dict[str, Any], account_id: int | None = None) -> str:
    """Text of the single affiliate comment, or empty when none was approved."""
    return _affiliate_block(for_account(payload, account_id), "comment", account_id=account_id)


def _check_affiliate(payload: dict[str, Any]) -> None:
    if payload["affiliate_placement"] == "none" and not payload["needs_product_tag"]:
        return
    if not payload["affiliate_links"]:
        raise Invalid("Chưa chọn sản phẩm nào để gắn Affiliate Link.", code="affiliate_incomplete")
    if payload["affiliate_placement"] != "none":
        pages = payload["target_account_ids"] or [None]
        if missing := sorted({x["name"] for page in pages for x in links_for(payload, page) if not x["url"]}):
            raise Invalid(f"Sản phẩm chưa có Affiliate Link: {', '.join(missing)}.", code="affiliate_incomplete")
    if not payload["disclosure_text"].strip():
        raise Invalid(
            "Cần có dòng thông báo tiếp thị liên kết.",
            code="disclosure_required",
            hint="Người xem cần biết bài có liên kết mang lại hoa hồng cho bạn.",
        )


def _check_targets(session: Session, payload: dict[str, Any]) -> None:
    """Rules of platforms with a form of their own. Nothing is guessed for the user."""
    for account_id in payload["target_account_ids"]:
        if youtube_options(payload, account_id) is None:
            continue
        errors = [i.message for i in check_post(compose_post(payload, account_id)) if i.level == "error"]
        if errors:
            account = session.get(SocialAccount, account_id)
            name = account.name if account else "YouTube"
            raise Invalid(f"“{name}”: {' '.join(errors)}", code="youtube_incomplete", details=errors)


def media_facts(version: VideoVersion) -> MediaFacts:
    return MediaFacts(**{name: getattr(version, name) for name in MediaFacts.__dataclass_fields__})


def approve(session: Session, content: ContentProject, revision: int) -> ApprovalSnapshot:
    if content.revision != revision:
        raise Conflict("Nội dung đã thay đổi từ lúc bạn xem. Hãy xem lại rồi duyệt.", code="stale_revision")
    existing = current_snapshot(session, content)
    if content.status == "approved" and existing:
        return existing
    payload = build_payload(session, content)
    if not compose_post(payload).text and not payload["title"].strip():
        raise Invalid("Cần có ít nhất tiêu đề hoặc caption trước khi duyệt.")
    _check_affiliate(payload)
    _check_targets(session, payload)
    version = get_version(session, content.video_id, content.version_id)
    own = [get_version(session, content.video_id, f["version_id"]) for f in payload.get("target_files", {}).values()]
    if not all(file_unchanged(v) for v in [version, *own]):
        raise Conflict("Tệp video đã bị thay đổi hoặc bị mất. Hãy nhập lại video.", code="file_changed")
    snapshot = ApprovalSnapshot(
        content_id=content.id,
        version_id=version.id,
        revision=content.revision,
        file_sha256=version.sha256,
        payload=payload,
        content_hash=_hash(payload, version.sha256),
    )
    session.add(snapshot)
    content.status = "approved"
    workflow.refresh_video_status(session, content.video_id)
    session.commit()
    return snapshot


def export_content(session: Session, content: ContentProject) -> str:
    """ZIP with the video and its text, for posting by hand. Returns the storage-relative path."""
    version = get_version(session, content.video_id, content.version_id)
    video = session.get(Video, content.video_id)
    assert video
    source = existing_file(version.path)
    payload = build_payload(session, content)
    post = compose_post(payload)
    comment = compose_comment(payload)
    target, relative = new_file("exports", ".zip")
    text = f"{post.title}\n\n{post.text}\n"
    if content.description:
        text += f"\n--- Mô tả ---\n{content.description}\n"
    if comment:
        text += f"\n--- Bình luận Affiliate ---\n{comment}\n"
    data = {
        "title": post.title,
        "caption": content.caption,
        "description": content.description,
        "hashtags": content.hashtags,
        "keywords": content.keywords,
        "cta": content.cta,
        "link": content.link,
        "language": content.language,
        "rights_info": content.rights_info,
        "is_ai_generated": content.is_ai_generated,
    }
    try:
        with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as archive:
            archive.write(source, download_name(video.name, source.suffix))
            archive.writestr("noi-dung.txt", text)
            archive.writestr("noi-dung.json", json.dumps(data, ensure_ascii=False, indent=2))
    except BaseException:
        target.unlink(missing_ok=True)
        raise
    return relative
