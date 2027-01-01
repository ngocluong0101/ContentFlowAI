"""Full backups: one archive with a consistent database copy, all media and a checksummed manifest.

Tokens live in the secret store and are never part of a backup. Restoring treats the archive as
untrusted input and never writes over live data unless `apply_restore` is called explicitly.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import hashlib
import json
import logging
import os
import re
import shutil
import socket
import sqlite3
import stat
import zipfile
from collections.abc import Callable
from contextlib import closing
from datetime import datetime
from pathlib import Path, PurePosixPath
from typing import Any

from app.core.config import BACKEND_DIR, get_settings
from app.core.errors import Conflict, Invalid, NotFound
from app.core.time import utcnow
from app.services.maintenance import strip_youtube_data
from app.video_engine.tools import TaskCancelled

logger = logging.getLogger("contentflow.backup")

FORMAT = 1
PREFIX = "contentflow-full-"
DATABASE = "database/contentflow.db"
MANIFEST = "manifest.json"
# Left out: tmp and exports are disposable, Whisper models can be downloaded again.
MEDIA = ("originals", "processed", "thumbnails", "subtitles", "assets")
CHUNK = 1024 * 1024
MAX_MANIFEST = 64 * 1024 * 1024

Progress = Callable[[float, str | None], None]
Cancelled = Callable[[], bool]


def _quiet(_value: float, _message: str | None = None) -> None:
    return None


def list_full() -> list[Path]:
    return sorted(get_settings().backup_dir.glob(f"{PREFIX}*.zip"), reverse=True)


def full_path(name: str) -> Path:
    if not re.fullmatch(rf"{PREFIX}\d{{8}}-\d{{6}}\.zip", name):
        raise Invalid("Tên bản sao lưu không hợp lệ.")
    path = get_settings().backup_dir / name
    if not path.is_file():
        raise NotFound("Không tìm thấy bản sao lưu.")
    return path


def snapshot_database(target: Path) -> str:
    """Consistent copy of a database that may be in use. Returns its schema revision."""
    with closing(sqlite3.connect(get_settings().database_path)) as source, closing(sqlite3.connect(target)) as copy:
        source.backup(copy)
        strip_youtube_data(copy)
        # One self-contained file, without -wal and -shm companions.
        copy.execute("PRAGMA journal_mode=DELETE")
    return check_database(target)


def check_database(path: Path) -> str:
    with closing(sqlite3.connect(path)) as connection:
        try:
            if connection.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise Invalid("Cơ sở dữ liệu trong bản sao lưu bị hỏng.", code="backup_corrupt")
            if connection.execute("PRAGMA foreign_key_check").fetchone():
                raise Invalid("Cơ sở dữ liệu trong bản sao lưu thiếu liên kết.", code="backup_corrupt")
            row = connection.execute("SELECT version_num FROM alembic_version").fetchone()
        except sqlite3.DatabaseError as exc:
            raise Invalid("Tệp không phải cơ sở dữ liệu ContentFlow.", code="backup_corrupt") from exc
    if not row:
        raise Invalid("Không đọc được phiên bản cơ sở dữ liệu.", code="backup_corrupt")
    return str(row[0])


def _known_revisions() -> set[str]:
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    scripts = ScriptDirectory.from_config(Config(str(BACKEND_DIR / "alembic.ini")))
    return {r.revision for r in scripts.walk_revisions()}


def _media_files() -> list[tuple[str, Path]]:
    root = get_settings().storage_dir
    return [
        (f"storage/{path.relative_to(root).as_posix()}", path)
        for folder in MEDIA
        for path in sorted((root / folder).rglob("*"))
        if path.is_file() and not path.is_symlink()
    ]


def create_full(
    progress: Progress = _quiet, cancelled: Cancelled = lambda: False, *, keep: int = 3, min_free_mb: int = 0
) -> Path:
    """Write, re-read and verify the archive before it gets its final name or any old one is removed."""
    settings = get_settings()
    target = settings.backup_dir / f"{PREFIX}{utcnow():%Y%m%d-%H%M%S}.zip"
    partial, database = target.with_suffix(".partial"), target.with_suffix(".db.tmp")
    media = _media_files()
    total = sum(p.stat().st_size for _, p in media) + settings.database_path.stat().st_size
    free = shutil.disk_usage(settings.backup_dir).free
    if free < total + min_free_mb * 1024 * 1024:
        raise Conflict(
            f"Không đủ dung lượng: cần khoảng {total / 1024**3:.1f} GB, còn {free / 1024**3:.1f} GB.",
            code="disk_full",
            hint="Dọn ổ đĩa, hoặc đặt CONTENTFLOW_BACKUP_DIR sang ổ khác.",
        )
    try:
        progress(0, "Đang chép cơ sở dữ liệu")
        revision = snapshot_database(database)
        files, done = [], 0
        with zipfile.ZipFile(partial, "w", zipfile.ZIP_STORED, allowZip64=True) as archive:
            for name, path in [(DATABASE, database), *media]:
                size, digest = 0, hashlib.sha256()
                try:
                    source = path.open("rb")
                except FileNotFoundError:
                    continue  # Deleted by the user while the backup was running.
                with source, archive.open(name, "w", force_zip64=True) as out:
                    while block := source.read(CHUNK):
                        if cancelled():
                            raise TaskCancelled
                        out.write(block)
                        digest.update(block)
                        size += len(block)
                        done += len(block)
                        progress(min(done / max(total, 1), 1) * 0.5, None)
                files.append({"path": name, "size": size, "sha256": digest.hexdigest()})
            manifest = {
                "format": FORMAT,
                "app": "ContentFlow AI",
                "created_at": utcnow().isoformat(),
                "schema_revision": revision,
                "files": files,
                "not_included": ["tokens", ".env", "tmp", "exports", "models"],
            }
            archive.writestr(MANIFEST, json.dumps(manifest, ensure_ascii=False, indent=1))

        def second_half(value: float, message: str | None = None) -> None:
            progress(0.5 + value * 0.5, message)

        verify(partial, second_half, cancelled)
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)
        database.unlink(missing_ok=True)
    for old in list_full()[keep:]:
        old.unlink()
    return target


# Reading archives


def _safe_member(info: zipfile.ZipInfo) -> bool:
    path = PurePosixPath(info.filename)
    mode = info.external_attr >> 16
    return not (
        path.is_absolute()
        or ".." in path.parts
        or any(c in info.filename for c in '\\:\0<>"|?*')
        or info.is_dir()
        or (mode and not stat.S_ISREG(mode) and stat.S_IFMT(mode))
        or info.compress_type != zipfile.ZIP_STORED
        or info.flag_bits & 1
    )


def _allowed_path(name: str) -> bool:
    return name == DATABASE or (name.startswith("storage/") and name.split("/")[1] in MEDIA)


def read_manifest(archive: zipfile.ZipFile) -> dict[str, Any]:
    """Validate the structure before any content is used."""
    members = archive.infolist()
    names = [m.filename for m in members]
    if MANIFEST not in names or archive.getinfo(MANIFEST).file_size > MAX_MANIFEST:
        raise Invalid("Tệp không phải bản sao lưu đầy đủ của ContentFlow.", code="backup_invalid")
    if len(set(names)) != len(names) or not all(_safe_member(m) for m in members):
        raise Invalid("Bản sao lưu chứa đường dẫn không an toàn.", code="backup_unsafe")
    try:
        manifest: dict[str, Any] = json.loads(archive.read(MANIFEST))
        listed = {str(f["path"]): int(f["size"]) for f in manifest["files"]}
        version, revision = int(manifest["format"]), str(manifest["schema_revision"])
        datetime.fromisoformat(manifest["created_at"])
        assert all(re.fullmatch(r"[0-9a-f]{64}", f["sha256"]) for f in manifest["files"])
    except (ValueError, KeyError, TypeError, AssertionError, zipfile.BadZipFile) as exc:
        raise Invalid("Danh mục trong bản sao lưu bị hỏng.", code="backup_invalid") from exc
    if version > FORMAT or revision not in _known_revisions():
        raise Invalid(
            "Bản sao lưu được tạo bởi phiên bản ứng dụng mới hơn.",
            code="backup_too_new",
            hint="Cập nhật ứng dụng rồi khôi phục lại.",
        )
    if not all(_allowed_path(n) for n in listed) or DATABASE not in listed:
        raise Invalid("Bản sao lưu chứa đường dẫn không an toàn.", code="backup_unsafe")
    if {m.filename: m.file_size for m in members if m.filename != MANIFEST} != listed:
        raise Invalid("Nội dung bản sao lưu không khớp với danh mục.", code="backup_corrupt")
    return manifest


def _walk(path: Path, destination: Path | None, progress: Progress, cancelled: Cancelled) -> dict[str, Any]:
    """Check every checksum, and write the files when a destination is given."""
    try:
        archive = zipfile.ZipFile(path)
    except (zipfile.BadZipFile, OSError) as exc:
        raise Invalid("Không mở được bản sao lưu. Tệp có thể chưa tải đủ.", code="backup_corrupt") from exc
    with archive:
        manifest = read_manifest(archive)
        total, done = sum(f["size"] for f in manifest["files"]), 0
        for item in manifest["files"]:
            digest = hashlib.sha256()
            out = None
            if destination is not None:
                target = (destination / item["path"]).resolve()
                if not target.is_relative_to(destination.resolve()):
                    raise Invalid("Bản sao lưu chứa đường dẫn không an toàn.", code="backup_unsafe")
                target.parent.mkdir(parents=True, exist_ok=True)
                out = target.open("xb")
            try:
                with archive.open(item["path"]) as source:
                    while block := source.read(CHUNK):
                        if cancelled():
                            raise TaskCancelled
                        digest.update(block)
                        if out:
                            out.write(block)
                        done += len(block)
                        progress(done / max(total, 1), None)
            except (zipfile.BadZipFile, EOFError) as exc:
                raise Invalid(f"Tệp “{item['path']}” trong bản sao lưu bị hỏng.", code="backup_corrupt") from exc
            finally:
                if out:
                    out.close()
            if digest.hexdigest() != item["sha256"]:
                raise Invalid(f"Tệp “{item['path']}” trong bản sao lưu bị hỏng.", code="backup_corrupt")
    return {
        "created_at": manifest["created_at"],
        "schema_revision": manifest["schema_revision"],
        "files": len(manifest["files"]),
        "bytes": total,
    }


def verify(path: Path, progress: Progress = _quiet, cancelled: Cancelled = lambda: False) -> dict[str, Any]:
    return _walk(path, None, progress, cancelled)


def verify_named(name: str, progress: Progress, cancelled: Cancelled) -> dict[str, Any]:
    return {"name": name, **verify(full_path(name), progress, cancelled)}


def restore_to(path: Path, destination: Path, progress: Progress = _quiet) -> dict[str, Any]:
    """Unpack into a new, separate folder and check the database there."""
    if destination.exists() and any(destination.iterdir()):
        raise Conflict("Thư mục đích phải trống.", code="target_not_empty")
    destination.mkdir(parents=True, exist_ok=True)
    try:
        result = _walk(path, destination, progress, lambda: False)
        check_database(destination / DATABASE)
    except BaseException:
        shutil.rmtree(destination, ignore_errors=True)
        raise
    return result


def hold_publishing() -> None:
    """A restored queue may list posts that went out after the backup was made, so nothing is sent unasked."""
    from app.core.db import session_scope
    from app.services.settings import save_settings

    with session_scope() as session:
        save_settings(session, {"publishing_paused": True})


def app_is_running() -> bool:
    settings = get_settings()
    with socket.socket() as probe:
        probe.settimeout(1)
        if probe.connect_ex((settings.host, settings.port)) == 0:
            return True
    if not settings.database_path.exists():
        return False
    from app.core.db import session_scope
    from app.services.system import worker_status

    with session_scope() as session:
        return bool(worker_status(session)["ok"])


def apply_restore(path: Path) -> dict[str, Any]:
    """Replace live data. What was there is moved aside, not deleted, and moved back if anything fails."""
    from app.core.db import get_engine

    if app_is_running():
        raise Conflict("Hãy tắt ContentFlow trước khi khôi phục.", code="app_running")
    settings = get_settings()
    stamp = f"{utcnow():%Y%m%d-%H%M%S}"
    staging = settings.storage_dir.parent / f".restore-{stamp}"
    aside = settings.backup_dir / f"before-restore-{stamp}"
    full = path.suffix == ".zip"
    if full:
        result = restore_to(path, staging)
    else:
        (staging / DATABASE).parent.mkdir(parents=True)
        shutil.copyfile(path, staging / DATABASE)
        try:
            revision = check_database(staging / DATABASE)
            if revision not in _known_revisions():
                raise Invalid("Bản sao lưu được tạo bởi phiên bản ứng dụng mới hơn.", code="backup_too_new")
        except BaseException:
            shutil.rmtree(staging, ignore_errors=True)
            raise
        result = {"files": 1, "bytes": path.stat().st_size, "schema_revision": revision}
    get_engine().dispose()
    get_engine.cache_clear()
    moved: list[tuple[Path, Path]] = []

    def move(source: Path, target: Path) -> None:
        if source.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(source, target)
            moved.append((source, target))

    try:
        for suffix in ("-wal", "-shm", ""):
            live = settings.database_path.with_name(settings.database_path.name + suffix)
            move(live, aside / "database" / live.name)
        move(staging / DATABASE, settings.database_path)
        if full:
            for folder in MEDIA:
                move(settings.storage_dir / folder, aside / "storage" / folder)
                move(staging / "storage" / folder, settings.storage_dir / folder)
    except BaseException:
        for source, target in reversed(moved):
            shutil.move(target, source)
        raise
    finally:
        shutil.rmtree(staging, ignore_errors=True)
    settings.ensure_dirs()
    previous = aside / "database" / settings.database_path.name
    try:
        if previous.is_file():
            with closing(sqlite3.connect(previous)) as old:
                strip_youtube_data(old)
    except sqlite3.Error as exc:
        # A damaged database may be the reason for restoring.
        logger.warning("YouTube data was not removed from the previous database: %s", type(exc).__name__)
    return {**result, "previous_data": str(aside)}
