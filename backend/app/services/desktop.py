"""Running on a personal computer: start at sign-in, disk use, and whether the platforms can be reached.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import os
import socket
import sys
from pathlib import Path
from typing import Any

from app.core.config import PROJECT_DIR, get_settings
from app.core.errors import Unavailable

HOSTS = {"graph.facebook.com": "Facebook", "www.googleapis.com": "YouTube"}
FOLDERS = {
    "originals": "Video gốc",
    "processed": "Video đã dựng",
    "assets": "Logo, nền",
    "thumbnails": "Ảnh thu nhỏ",
    "subtitles": "Phụ đề",
    "models": "Mô hình Whisper",
    "exports": "Tệp xuất",
    "tmp": "Tệp tạm",
}
CLEANABLE = {"exports", "tmp"}


def _entry() -> Path:
    """A file in the folder that the system reads when this user signs in. No administrator rights involved."""
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA", "")) / "Microsoft/Windows/Start Menu/Programs/Startup"
        return base / "ContentFlow AI.cmd"
    return Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "autostart" / "contentflow-ai.desktop"


def _content() -> str:
    script = PROJECT_DIR / "scripts" / ("start.ps1" if sys.platform == "win32" else "start.sh")
    if sys.platform == "win32":
        # The policy applies to this one process. A percent sign would start a variable in a .cmd file.
        path = str(script).replace("%", "%%")
        command = f'start "ContentFlow AI" /min powershell -NoProfile -ExecutionPolicy Bypass -File "{path}"'
        return f"@echo off\r\nchcp 65001 >nul\r\nset NO_BROWSER=1\r\n{command}\r\n"
    path = str(script)
    for character in ("\\", '"', "`", "$"):
        path = path.replace(character, f"\\{character}")
    quoted = path.replace("\\", "\\\\").replace("%", "%%")
    return (
        "[Desktop Entry]\nType=Application\nName=ContentFlow AI\n"
        f'Exec=env NO_BROWSER=1 bash "{quoted}"\nTerminal=false\nX-GNOME-Autostart-enabled=true\n'
    )


def autostart_status() -> dict[str, Any]:
    supported = sys.platform in {"win32", "linux"}
    entry = _entry()
    return {"supported": supported, "enabled": supported and entry.is_file(), "path": str(entry)}


def set_autostart(enabled: bool) -> dict[str, Any]:
    """Only ever called after the user asked for it."""
    entry = _entry()
    if not autostart_status()["supported"]:
        raise Unavailable("Hệ điều hành này chưa hỗ trợ tự chạy khi đăng nhập.")
    try:
        if enabled:
            entry.parent.mkdir(parents=True, exist_ok=True)
            entry.write_text(_content(), encoding="utf-8", newline="")
        else:
            entry.unlink(missing_ok=True)
    except OSError as exc:
        raise Unavailable(
            "Không thay đổi được cài đặt tự chạy.", hint=f"Kiểm tra quyền ghi vào {entry.parent}."
        ) from exc
    return autostart_status()


def _reachable(host: str) -> bool:
    try:
        with socket.create_connection((host, 443), timeout=3):
            return True
    except OSError:
        return False


def network() -> list[dict[str, Any]]:
    """Opens and closes a connection to each platform. Sends nothing."""
    return [{"host": host, "name": name, "ok": _reachable(host)} for host, name in HOSTS.items()]


def storage() -> list[dict[str, Any]]:
    settings = get_settings()
    places = [(key, label, settings.storage_dir / key) for key, label in FOLDERS.items()]
    places += [("backups", "Bản sao lưu", settings.backup_dir), ("data", "Cơ sở dữ liệu", settings.data_dir)]
    result = []
    for key, label, folder in places:
        size = count = 0
        for path in folder.rglob("*"):
            try:
                if path.is_file():
                    size, count = size + path.stat().st_size, count + 1
            except OSError:
                continue
        result.append({"id": key, "label": label, "size": size, "files": count, "cleanable": key in CLEANABLE})
    return sorted(result, key=lambda r: -r["size"])
