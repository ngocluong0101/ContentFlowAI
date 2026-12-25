"""Logging: redacted console output plus the `system_logs` table shown in the UI.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
import sys
from typing import Any

from app.core.config import get_settings
from app.core.redact import redact, redact_text


class RedactingFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return redact_text(super().format(record))


class DatabaseHandler(logging.Handler):
    """Persists application warnings and errors. Failures never break the caller."""

    def emit(self, record: logging.LogRecord) -> None:
        details = {"trace": logging.Formatter().formatException(record.exc_info)} if record.exc_info else {}
        try:
            log_event(record.levelname.lower(), record.name.split(".")[-1], record.getMessage(), **details)
        except Exception:
            self.handleError(record)


def log_event(level: str, source: str, message: str, **details: Any) -> None:
    """Write one row in its own transaction. Do not call while the caller holds a write lock."""
    from app.core.db import session_scope
    from app.models import SystemLog

    with session_scope() as session:
        session.add(SystemLog(level=level, source=source, message=redact_text(message)[:2000], details=redact(details)))


def setup_logging() -> None:
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(RedactingFormatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(get_settings().log_level)
    # httpx logs full URLs, which can contain access tokens.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
    app_logger = logging.getLogger("contentflow")
    if not any(isinstance(h, DatabaseHandler) for h in app_logger.handlers):
        db_handler = DatabaseHandler(logging.WARNING)
        app_logger.addHandler(db_handler)
