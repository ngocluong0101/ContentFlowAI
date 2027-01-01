"""Backups, cleanup of temporary files, and log retention.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import shutil
import sqlite3
import time
from datetime import timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import delete

from app.core.config import get_settings
from app.core.db import session_scope
from app.core.time import utcnow
from app.models import SystemLog
from app.services.settings import load_settings

PREFIX = "contentflow-"


def strip_youtube_data(copy: sqlite3.Connection) -> None:
    """Statistics from the YouTube API stay out of backups.

    YouTube requires deleting them when access is withdrawn, which a stored backup would undo.
    They can be fetched again while the channel is connected.
    """
    copy.execute(
        "DELETE FROM analytics_snapshots WHERE history_id IN "
        "(SELECT id FROM publish_history WHERE platform = 'youtube')"
    )
    copy.execute("UPDATE publish_history SET response = '{}' WHERE platform = 'youtube'")
    # Backups made before this table existed are stripped as well.
    if copy.execute("SELECT 1 FROM sqlite_master WHERE name = 'platform_posts'").fetchone():
        copy.execute("DELETE FROM platform_posts WHERE platform = 'youtube' AND campaign_id = ''")
        copy.execute(
            "UPDATE platform_posts SET title = '', text = '', permalink = '', thumbnail_url = '', privacy = '', "
            "duration = NULL, published_at = NULL WHERE platform = 'youtube'"
        )
        copy.execute(
            "DELETE FROM platform_actions WHERE account_id IN "
            "(SELECT id FROM social_accounts WHERE platform = 'youtube')"
        )
        copy.execute(
            "DELETE FROM handled_comments WHERE account_id IN "
            "(SELECT id FROM social_accounts WHERE platform = 'youtube')"
        )
    copy.commit()
    copy.execute("VACUUM")


def backup_database(keep: int) -> Path:
    """Consistent copy through SQLite's backup API, safe while the app is running."""
    settings = get_settings()
    target = settings.backup_dir / f"{PREFIX}{utcnow():%Y%m%d-%H%M%S}.db"
    source = sqlite3.connect(settings.database_path)
    try:
        copy = sqlite3.connect(target)
        try:
            source.backup(copy)
            strip_youtube_data(copy)
            result = copy.execute("PRAGMA integrity_check").fetchone()[0]
        finally:
            copy.close()
    finally:
        source.close()
    if result != "ok":
        target.unlink()
        raise RuntimeError(f"Backup integrity check failed: {result}")
    for old in list_backup_files()[keep:]:
        old.unlink()
    return target


def list_backup_files() -> list[Path]:
    return sorted(get_settings().backup_dir.glob(f"{PREFIX}*.db"), reverse=True)


def backup_is_due() -> bool:
    files = list_backup_files()
    return not files or time.time() - files[0].stat().st_mtime > 24 * 3600


def cleanup(*, tmp_hours: float = 24, export_days: float = 7) -> dict[str, Any]:
    """Remove abandoned temporary files, old export archives and expired log rows."""
    storage = get_settings().storage_dir
    removed = freed = 0
    for folder, max_age in (("tmp", tmp_hours * 3600), ("exports", export_days * 86400)):
        for path in (storage / folder).iterdir():
            if time.time() - path.stat().st_mtime < max_age:
                continue
            size = (
                sum(f.stat().st_size for f in path.rglob("*") if f.is_file()) if path.is_dir() else path.stat().st_size
            )
            if path.is_dir():
                shutil.rmtree(path, ignore_errors=True)
            else:
                path.unlink(missing_ok=True)
            removed, freed = removed + 1, freed + size
    with session_scope() as session:
        cutoff = utcnow() - timedelta(days=load_settings(session).log_retention_days)
        logs = session.execute(delete(SystemLog).where(SystemLog.created_at < cutoff))
        count = getattr(logs, "rowcount", 0)
    return {"files_removed": removed, "bytes_freed": freed, "logs_removed": count}
