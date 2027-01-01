"""Facebook and YouTube management centers.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app import schemas as s
from app.core.db import get_session
from app.services import accounts, channels, reports, seo

router = APIRouter(prefix="/api/channels", tags=["channels"])
Db = Annotated[Session, Depends(get_session)]
Platform = Literal["facebook", "youtube"]


@router.get("/posts")
def posts(
    db: Db,
    platform: Platform,
    account_id: int | None = None,
    origin: Literal["", "app", "manual", "platform"] = "",
    search: Annotated[str, Query(max_length=200)] = "",
    campaign_id: Annotated[str, Query(max_length=40)] = "",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> dict[str, Any]:
    rows = channels.list_posts(
        db, platform, account_id=account_id, origin=origin, search=search, campaign_id=campaign_id
    )
    start = (page - 1) * page_size
    shown = rows[start : start + page_size]
    return {
        "items": shown,
        "total": len(rows),
        "page": page,
        "page_size": page_size,
        "origins": channels.ORIGINS,
    }


@router.patch("/posts/{post_id}", status_code=204)
def post_campaign(post_id: int, body: s.PostCampaignIn, db: Db) -> None:
    channels.set_post_campaign(db, post_id, body.campaign_id)


@router.post("/seo/check")
def check_seo(body: s.SeoCheckIn) -> dict[str, Any]:
    return seo.check(**body.model_dump())


@router.post("/captions/check")
def check_caption(body: s.TrackIn, db: Db) -> dict[str, Any]:
    track, issues = channels.caption_track(db, body.video_id, body.text)
    return {"issues": issues, "lines": track.count("-->"), "srt": track}


@router.get("/{account_id}/capabilities")
def capabilities(account_id: int, db: Db) -> dict[str, dict[str, str]]:
    return channels.capabilities(accounts.get_account(db, account_id))


@router.post("/{account_id}/posts/sync")
def sync_posts(account_id: int, db: Db, cursor: Annotated[str, Query(max_length=1000)] = "") -> dict[str, Any]:
    """Read details of existing posts from the official API. Nothing is downloaded or changed there."""
    return channels.sync_posts(db, account_id, cursor)


@router.get("/{account_id}/comments")
def comments(
    account_id: int,
    db: Db,
    target_id: Annotated[str, Query(max_length=200)] = "",
    cursor: Annotated[str, Query(max_length=1000)] = "",
) -> dict[str, Any]:
    return channels.comments(db, account_id, target_id, cursor)


@router.put("/{account_id}/comments/mark", status_code=204)
def mark_comment(account_id: int, body: s.CommentMarkIn, db: Db) -> None:
    channels.mark_comment(db, account_id, body.comment_id, body.state)


@router.post("/{account_id}/comments/reply-prompt")
def reply_prompt(account_id: int, body: s.ReplyPromptIn, db: Db) -> dict[str, Any]:
    return channels.reply_prompt(db, account_id, body.text, body.video_id)


@router.post("/{account_id}/comments/reply", status_code=201)
def reply(account_id: int, body: s.ReplyIn, db: Db) -> s.ActionOut:
    """One reply to one comment, after the user confirmed its text."""
    return s.ActionOut.model_validate(channels.reply(db, account_id, body.comment_id, body.text, body.checked))


@router.get("/{account_id}/reports")
def youtube_reports(
    account_id: int,
    db: Db,
    since: date,
    until: date,
    video_id: Annotated[str, Query(pattern=r"^[\w-]{0,20}$")] = "",
    refresh: bool = False,
) -> dict[str, Any]:
    """YouTube Analytics, read live and never stored. Every report carries its own reason when it is empty."""
    return reports.youtube(db, account_id, since, until, video_id, refresh)


@router.get("/{account_id}/insights")
def page_insights(account_id: int, db: Db, since: date, until: date, refresh: bool = False) -> dict[str, Any]:
    """Page insights from Meta, day by day."""
    return reports.facebook(db, account_id, since, until, refresh)


@router.get("/{account_id}/actions")
def actions(account_id: int, db: Db, kind: Annotated[str, Query(max_length=200)] = "") -> list[s.ActionOut]:
    return [s.ActionOut.model_validate(a) for a in channels.actions(db, account_id, kind)]


@router.get("/{account_id}/playlists")
def playlists(account_id: int, db: Db) -> list[dict[str, Any]]:
    return channels.read_channel(db, account_id, "playlists")


@router.post("/{account_id}/playlists", status_code=201)
def create_playlist(account_id: int, body: s.PlaylistIn, db: Db) -> s.ActionOut:
    action = channels.create_playlist(db, account_id, body.title, body.description, body.privacy, body.checked)
    return s.ActionOut.model_validate(action)


@router.post("/{account_id}/playlists/add", status_code=201)
def add_to_playlist(account_id: int, body: s.PlaylistAddIn, db: Db) -> s.ActionOut:
    action = channels.add_to_playlist(db, account_id, body.video_id, body.playlist_id, body.playlist_title)
    return s.ActionOut.model_validate(action)


@router.get("/{account_id}/captions")
def captions(account_id: int, db: Db, video_id: Annotated[str, Query(max_length=50)]) -> list[dict[str, Any]]:
    return channels.read_channel(db, account_id, "captions", video_id)


@router.post("/{account_id}/captions", status_code=201)
def add_caption(account_id: int, body: s.CaptionIn, db: Db) -> s.ActionOut:
    action = channels.add_caption(
        db, account_id, body.remote_id, body.language, body.name, body.video_id, body.text, body.checked
    )
    return s.ActionOut.model_validate(action)


@router.post("/{account_id}/thumbnail", status_code=201)
def set_thumbnail(account_id: int, body: s.RemoteThumbnailIn, db: Db) -> s.ActionOut:
    return s.ActionOut.model_validate(channels.set_thumbnail(db, account_id, body.remote_id, body.asset_id))
