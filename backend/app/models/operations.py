"""Automation runs and content experiments.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import date
from typing import Any

from sqlalchemy import JSON, Date, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TimestampMixin


class AutomationRun(Base, IdMixin, TimestampMixin):
    """One pass through a template. The steps live in the row, so a restart continues where it stopped."""

    __tablename__ = "automation_runs"

    template: Mapped[str] = mapped_column(String(30))
    name: Mapped[str] = mapped_column(String(200))
    # running, waiting (for the user), succeeded, failed or cancelled
    status: Mapped[str] = mapped_column(String(20), default="running", index=True)
    # video_id, product_ids, account_ids and the other choices made at the start
    input: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # [{"id", "status", "message", "error", "attempts", "data"}]
    steps: Mapped[list[Any]] = mapped_column(JSON, default=list)
    log: Mapped[list[Any]] = mapped_column(JSON, default=list)
    # The worker and the user may act at the same moment; the later writer has to start over.
    revision: Mapped[int] = mapped_column(default=1)

    __mapper_args__ = {"version_id_col": revision}


class Experiment(Base, IdMixin, TimestampMixin):
    """Something the user wants to learn from posts that are published anyway."""

    __tablename__ = "experiments"

    name: Mapped[str] = mapped_column(String(200))
    hypothesis: Mapped[str] = mapped_column(Text, default="")
    # hook, format, duration, time, audience or other
    variable: Mapped[str] = mapped_column(String(20), default="hook")
    audience: Mapped[str] = mapped_column(String(500), default="")
    campaign_id: Mapped[str] = mapped_column(String(40), default="")
    platform: Mapped[str] = mapped_column(String(20), default="facebook")
    metric: Mapped[str] = mapped_column(String(40), default="views")
    # Compare posts at the same age: 24h, 72h or 7d
    window: Mapped[str] = mapped_column(String(5), default="72h")
    success: Mapped[str] = mapped_column(Text, default="")
    review_on: Mapped[date | None] = mapped_column(Date)
    # [{"label", "note", "history_ids", "value"}]; `value` is a number the user typed in.
    arms: Mapped[list[Any]] = mapped_column(JSON, default=list)
    # planned, running or done
    status: Mapped[str] = mapped_column(String(20), default="planned", index=True)
    conclusion: Mapped[str] = mapped_column(Text, default="")
