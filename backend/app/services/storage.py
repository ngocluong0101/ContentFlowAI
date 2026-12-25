"""Safe paths inside the storage directory.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import hashlib
import re
import unicodedata
from pathlib import Path
from uuid import uuid4

from app.core.config import get_settings
from app.core.errors import NotFound


def storage_path(relative: str) -> Path:
    """Resolve a stored relative path and refuse anything that escapes the storage directory."""
    root = get_settings().storage_dir.resolve()
    path = (root / relative).resolve()
    if not path.is_relative_to(root):
        raise NotFound("Đường dẫn không hợp lệ.")
    return path


def existing_file(relative: str | None) -> Path:
    path = storage_path(relative) if relative else None
    if path is None or not path.is_file():
        raise NotFound("Không tìm thấy tệp trong kho lưu trữ.", code="file_missing")
    return path


def new_file(folder: str, suffix: str) -> tuple[Path, str]:
    """Generated name, so user input never becomes a path."""
    relative = f"{folder}/{uuid4().hex}{suffix}"
    return storage_path(relative), relative


def safe_suffix(filename: str) -> str:
    suffix = Path(filename.replace("\\", "/")).suffix.lower()
    return suffix if re.fullmatch(r"\.[a-z0-9]{1,8}", suffix) else ""


def display_name(filename: str) -> str:
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    return "".join(c for c in unicodedata.normalize("NFC", name) if c.isprintable()).strip()[:300] or "video"


def download_name(name: str, suffix: str) -> str:
    return (re.sub(r'[<>:"/\\|?*]', "", name).strip(" .")[:120] or "contentflow") + suffix


def sha256_file(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def remove_files(*relatives: str | None) -> None:
    for relative in relatives:
        if relative:
            storage_path(relative).unlink(missing_ok=True)
