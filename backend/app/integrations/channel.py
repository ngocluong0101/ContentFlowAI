"""What the management centers read and write on a connected Page or channel, whatever the platform.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


@dataclass(frozen=True)
class RemotePost:
    id: str
    title: str = ""
    text: str = ""
    permalink: str = ""
    thumbnail_url: str = ""
    privacy: str = ""
    duration: float | None = None
    published_at: datetime | None = None


@dataclass(frozen=True)
class RemoteComment:
    """No name, picture or profile of the writer: answering does not need them."""

    id: str
    text: str
    created_at: datetime | None
    target_id: str
    parent_id: str = ""
    likes: int = 0
    replies: int = 0
    # Written by the Page or channel itself.
    is_mine: bool = False
    # The Page or channel already answered below it.
    answered: bool = False
    can_reply: bool = True
    link: str = ""


class ChannelReader(Protocol):
    def posts(self, token: str, owner_id: str, cursor: str) -> tuple[list[RemotePost], str]: ...

    def comments(self, token: str, owner_id: str, target_id: str, cursor: str) -> tuple[list[RemoteComment], str]: ...

    def reply(self, token: str, comment_id: str, text: str) -> str: ...


def parse_time(value: object) -> datetime | None:
    """ISO times as both platforms write them, for example 2026-01-02T03:04:05+0000 or ...Z."""
    try:
        return datetime.fromisoformat(str(value)) if value else None
    except ValueError:
        return None
