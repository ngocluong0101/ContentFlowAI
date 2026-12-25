"""SQLite engine and sessions.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import unicodedata
from collections.abc import Iterator
from contextlib import contextmanager
from functools import lru_cache
from typing import Any

from sqlalchemy import ColumnElement, Engine, create_engine, event, func, or_
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


def fold(text: str | None) -> str:
    """Lower case without Vietnamese accents, so "may xay" finds "Máy xay"."""
    plain = "".join(c for c in unicodedata.normalize("NFD", text or "") if not unicodedata.combining(c))
    return plain.casefold().replace("đ", "d")


def matches(term: str, *columns: Any) -> ColumnElement[bool]:
    """Accent-insensitive "contains" on any of the columns. Wildcards in the term are literal."""
    wanted = fold(term.strip())
    return or_(*(func.vn_fold(column).contains(wanted, autoescape=True) for column in columns))


def make_engine(url: str) -> Engine:
    engine = create_engine(url, connect_args={"check_same_thread": False, "timeout": 15})

    @event.listens_for(engine, "connect")
    def _pragmas(connection: Any, _record: Any) -> None:
        connection.create_function("vn_fold", 1, fold, deterministic=True)
        cursor = connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=15000")
        cursor.close()

    return engine


@lru_cache
def get_engine() -> Engine:
    return make_engine(get_settings().database_url)


@contextmanager
def session_scope() -> Iterator[Session]:
    """Commit on success, roll back on error."""
    session = sessionmaker(get_engine(), expire_on_commit=False)()
    try:
        yield session
        session.commit()
    except BaseException:
        session.rollback()
        raise
    finally:
        session.close()


def get_session() -> Iterator[Session]:
    """FastAPI dependency. Services commit explicitly so the response reflects stored data."""
    session = sessionmaker(get_engine(), expire_on_commit=False)()
    try:
        yield session
    finally:
        session.close()
