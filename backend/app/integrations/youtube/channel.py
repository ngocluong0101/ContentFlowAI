"""Videos, comments, playlists, captions and thumbnails of the user's own channel (YouTube Data API v3).

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from typing import Any

from app.integrations.base import PlatformRejected, TransientError
from app.integrations.channel import RemoteComment, RemotePost, parse_time
from app.integrations.youtube.client import YouTubeClient

CAPTION_MAX_BYTES = 20 * 1024 * 1024
THUMBNAIL_MAX_BYTES = 50 * 1024 * 1024
THUMBNAIL_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}


def iso_seconds(value: str) -> float | None:
    found = re.fullmatch(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", value)
    if not found:
        return None
    days, hours, minutes, seconds = (int(x or 0) for x in found.groups())
    return float(days * 86400 + hours * 3600 + minutes * 60 + seconds)


def _thumbnail(snippet: dict[str, Any]) -> str:
    images = snippet.get("thumbnails") or {}
    url = next((str(images[k].get("url", "")) for k in ("medium", "high", "default") if k in images), "")
    return url if url.startswith("https://") else ""


class YouTubeChannel:
    def __init__(self, client: YouTubeClient) -> None:
        self.client = client

    def posts(self, token: str, owner_id: str, cursor: str) -> tuple[list[RemotePost], str]:
        """Two or three units per 50 videos. search.list is not used: it has a small quota of its own."""
        channels = self.client.get("channels", token, part="contentDetails", id=owner_id).get("items") or []
        if not channels:
            raise PlatformRejected("YouTube không trả về kênh này.", "yt_missing")
        uploads = str(channels[0]["contentDetails"]["relatedPlaylists"].get("uploads") or "")
        if not uploads:
            return [], ""
        params = {"part": "contentDetails", "playlistId": uploads, "maxResults": "50"}
        if cursor:
            params["pageToken"] = cursor
        page = self.client.get("playlistItems", token, **params)
        ids = [str(i["contentDetails"]["videoId"]) for i in page.get("items") or []]
        if not ids:
            return [], ""
        videos = self.client.get("videos", token, part="snippet,status,contentDetails", id=",".join(ids))
        return [_post(v) for v in videos.get("items") or []], str(page.get("nextPageToken") or "")

    def comments(self, token: str, owner_id: str, target_id: str, cursor: str) -> tuple[list[RemoteComment], str]:
        where = {"videoId": target_id} if target_id else {"allThreadsRelatedToChannelId": owner_id}
        params = {"part": "snippet,replies", "textFormat": "plainText", "order": "time", "maxResults": "50", **where}
        if cursor:
            params["pageToken"] = cursor
        data = self.client.get("commentThreads", token, **params)
        found: list[RemoteComment] = []
        for thread in data.get("items") or []:
            snippet = thread.get("snippet") or {}
            top, replies = snippet.get("topLevelComment") or {}, (thread.get("replies") or {}).get("comments") or []
            answered = any(_author(r) == owner_id for r in replies)
            count, open_ = int(snippet.get("totalReplyCount") or 0), snippet.get("canReply") is not False
            found.append(_comment(top, owner_id, answered=answered, replies=count, can_reply=open_))
            # YouTube files every reply under the top comment.
            found.extend(_comment(r, owner_id, can_reply=False, parent=str(top.get("id", ""))) for r in replies)
        return found, str(data.get("nextPageToken") or "")

    def reply(self, token: str, comment_id: str, text: str) -> str:
        data = self.client.insert("comments", token, {"snippet": {"parentId": comment_id, "textOriginal": text}})
        return _id(data, "câu trả lời")

    # Playlists

    def playlists(self, token: str) -> list[dict[str, Any]]:
        found, cursor = [], ""
        for _ in range(4):
            params = {"part": "snippet,status,contentDetails", "mine": "true", "maxResults": "50"}
            if cursor:
                params["pageToken"] = cursor
            data = self.client.get("playlists", token, **params)
            for item in data.get("items") or []:
                found.append(
                    {
                        "id": str(item["id"]),
                        "title": str((item.get("snippet") or {}).get("title", "")),
                        "privacy": str((item.get("status") or {}).get("privacyStatus", "")),
                        "count": int((item.get("contentDetails") or {}).get("itemCount") or 0),
                        "link": f"https://www.youtube.com/playlist?list={item['id']}",
                    }
                )
            cursor = str(data.get("nextPageToken") or "")
            if not cursor:
                break
        return found

    def create_playlist(self, token: str, title: str, description: str, privacy: str) -> str:
        body = {"snippet": {"title": title, "description": description}, "status": {"privacyStatus": privacy}}
        return _id(self.client.insert("playlists", token, body), "playlist")

    def in_playlist(self, token: str, playlist_id: str, video_id: str) -> str:
        """The id of the entry when the video is already in the playlist."""
        items = self.client.get("playlistItems", token, part="id", playlistId=playlist_id, videoId=video_id).get(
            "items"
        )
        return str(items[0]["id"]) if items else ""

    def add_to_playlist(self, token: str, playlist_id: str, video_id: str) -> str:
        """Looks first, so repeating after a lost answer never adds the video twice."""
        if existing := self.in_playlist(token, playlist_id, video_id):
            return existing
        resource = {"kind": "youtube#video", "videoId": video_id}
        body = {"snippet": {"playlistId": playlist_id, "resourceId": resource}}
        return _id(self.client.insert("playlistItems", token, body), "video trong playlist")

    # Captions and thumbnails

    def captions(self, token: str, video_id: str) -> list[dict[str, Any]]:
        items = self.client.get("captions", token, part="snippet", videoId=video_id).get("items") or []
        return [
            {
                "id": str(i["id"]),
                "language": str((i.get("snippet") or {}).get("language", "")),
                "name": str((i.get("snippet") or {}).get("name", "")),
                "status": str((i.get("snippet") or {}).get("status", "")),
                "automatic": str((i.get("snippet") or {}).get("trackKind", "")).lower() == "asr",
            }
            for i in items
        ]

    def add_caption(self, token: str, video_id: str, language: str, name: str, track: str) -> str:
        snippet = {"videoId": video_id, "language": language, "name": name, "isDraft": False}
        return _id(self.client.upload_caption(token, snippet, track.encode()), "phụ đề")

    def set_thumbnail(self, token: str, video_id: str, data: bytes, mime: str) -> None:
        items = self.client.get("videos", token, part="status", id=video_id).get("items") or []
        if not items:
            raise PlatformRejected("Không tìm thấy video trên YouTube.", "yt_missing")
        if (items[0].get("status") or {}).get("uploadStatus") != "processed":
            raise PlatformRejected(
                "YouTube chưa xử lý xong video nên ảnh có thể không được nhận.",
                "yt_still_processing",
                hint="Chờ vài phút rồi thử lại.",
            )
        self.client.set_thumbnail(token, video_id, data, mime)


def _post(item: dict[str, Any]) -> RemotePost:
    snippet, status = item.get("snippet") or {}, item.get("status") or {}
    return RemotePost(
        id=str(item["id"]),
        title=str(snippet.get("title", "")),
        text=str(snippet.get("description", "")),
        permalink=f"https://www.youtube.com/watch?v={item['id']}",
        thumbnail_url=_thumbnail(snippet),
        privacy="scheduled" if status.get("publishAt") else str(status.get("privacyStatus", "")),
        duration=iso_seconds(str((item.get("contentDetails") or {}).get("duration", ""))),
        published_at=parse_time(status.get("publishAt") or snippet.get("publishedAt")),
    )


def _author(comment: dict[str, Any]) -> str:
    return str((((comment.get("snippet") or {}).get("authorChannelId")) or {}).get("value", ""))


def _comment(
    item: dict[str, Any],
    owner_id: str,
    *,
    answered: bool = False,
    replies: int = 0,
    can_reply: bool = True,
    parent: str = "",
) -> RemoteComment:
    snippet = item.get("snippet") or {}
    video_id = str(snippet.get("videoId", ""))
    return RemoteComment(
        id=str(item.get("id", "")),
        text=str(snippet.get("textDisplay") or snippet.get("textOriginal") or ""),
        created_at=parse_time(snippet.get("publishedAt")),
        target_id=video_id,
        parent_id=parent,
        likes=int(snippet.get("likeCount") or 0),
        replies=replies,
        is_mine=_author(item) == owner_id,
        answered=answered,
        can_reply=can_reply,
        link=f"https://www.youtube.com/watch?v={video_id}&lc={item.get('id', '')}" if video_id else "",
    )


def _id(data: dict[str, Any], what: str) -> str:
    if not data.get("id"):
        raise TransientError(f"YouTube không xác nhận {what} đã được lưu.", "bad_response")
    return str(data["id"])
