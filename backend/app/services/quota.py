"""Counts this app's YouTube calls per quota bucket. Estimates only: the Cloud Console has the real numbers.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.db import session_scope
from app.core.time import utcnow
from app.integrations.base import QuotaExhausted
from app.models import ApiUsage
from app.services.settings import load_settings

logger = logging.getLogger("contentflow.quota")
# Google resets daily quotas at midnight Pacific Time.
PACIFIC = ZoneInfo("America/Los_Angeles")
UPLOAD, DEFAULT = "upload", "default"
WARN_AT = 0.8


def quota_day(now: datetime | None = None) -> str:
    return (now or utcnow()).astimezone(PACIFIC).strftime("%Y-%m-%d")


def next_reset(now: datetime | None = None) -> datetime:
    local = (now or utcnow()).astimezone(PACIFIC)
    midnight = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return midnight.astimezone(ZoneInfo("UTC"))


def record(bucket: str, units: int) -> None:
    """Negative units mean Google reported the bucket as empty. Counting must never break a real call."""
    empty = units < 0
    try:
        with session_scope() as session:
            now = utcnow()
            row = insert(ApiUsage).values(
                bucket=bucket,
                day=quota_day(now),
                calls=0 if empty else 1,
                units=max(units, 0),
                exhausted=empty,
                created_at=now,
                updated_at=now,
            )
            changes = {
                "calls": ApiUsage.calls + row.excluded.calls,
                "units": ApiUsage.units + row.excluded.units,
                "updated_at": now,
            }
            if empty:
                changes["exhausted"] = True
            session.execute(row.on_conflict_do_update(index_elements=["bucket", "day"], set_=changes))
    except OperationalError as exc:
        logger.warning("API usage was not counted: %s", exc.orig)


def require_upload() -> None:
    """Stop before asking again when Google already said that today's uploads are used up."""
    with session_scope() as session:
        empty = session.scalar(
            select(ApiUsage.id).where(ApiUsage.bucket == UPLOAD, ApiUsage.day == quota_day(), ApiUsage.exhausted)
        )
    if empty:
        raise QuotaExhausted(
            "Dự án Google Cloud đã hết lượt tải lên hôm nay.",
            "yt_quota",
            hint="Hạn mức được đặt lại lúc nửa đêm theo giờ Thái Bình Dương.",
        )


def overview(session: Session) -> dict[str, Any]:
    settings = load_settings(session)
    rows = {r.bucket: r for r in session.scalars(select(ApiUsage).where(ApiUsage.day == quota_day()))}
    buckets = []
    for bucket, label, limit in (
        (UPLOAD, "Lượt tải video lên", settings.youtube_upload_quota),
        (DEFAULT, "Đơn vị cho các lệnh khác", settings.youtube_unit_quota),
    ):
        row = rows.get(bucket)
        used, exhausted = (row.units, row.exhausted) if row else (0, False)
        state = "exhausted" if exhausted else "warning" if used >= limit * WARN_AT else "ok"
        buckets.append({"id": bucket, "label": label, "used": used, "limit": limit, "state": state})
    return {
        "buckets": buckets,
        "resets_at": next_reset(),
        "estimated": True,
        "console_url": "https://console.cloud.google.com/iam-admin/quotas",
    }
