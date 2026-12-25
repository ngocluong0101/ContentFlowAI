"""UTC helpers. Every timestamp in the database is UTC; conversion happens in the UI.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import UTC, datetime
from typing import Annotated, Any

from pydantic import AfterValidator
from sqlalchemy import DateTime
from sqlalchemy.types import TypeDecorator


def utcnow() -> datetime:
    return datetime.now(UTC)


def to_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        raise ValueError("Thời gian phải kèm múi giờ (ví dụ 2026-12-25T10:00:00+07:00).")
    return value.astimezone(UTC)


UtcInput = Annotated[datetime, AfterValidator(to_utc)]


class UTCDateTime(TypeDecorator[datetime]):
    """Stores naive UTC in SQLite and always returns timezone-aware values."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Any) -> datetime | None:
        return None if value is None else to_utc(value).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect: Any) -> datetime | None:
        return None if value is None else value.replace(tzinfo=UTC)
