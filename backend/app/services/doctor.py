"""Environment check for `python -m app.cli doctor` and the System page. Reads only.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import shutil
import sqlite3
import sys
from contextlib import closing

import httpx

from app.core.config import get_settings
from app.core.db import session_scope
from app.core.secrets import get_secret_store
from app.services.settings import load_settings
from app.services.system import ffmpeg_status, whisper_status, worker_status
from app.video_engine.tools import find_tool, run_text

Check = tuple[str, str, str]  # ok | warn | fail, name, detail


def run() -> list[Check]:
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    from app.core.config import BACKEND_DIR

    settings = get_settings()
    checks: list[Check] = []

    def add(level: str, name: str, detail: str) -> None:
        checks.append((level, name, detail))

    add("ok" if sys.version_info >= (3, 11) else "fail", "Python", sys.version.split()[0])
    ffmpeg = ffmpeg_status()
    if ffmpeg["ok"]:
        features = run_text([find_tool("ffmpeg") or "", "-hide_banner", "-buildconf"])
        absent = [x for x in ("libx264", "libass") if x not in features]
        note = f", thiếu {', '.join(absent)}" if absent else ""
        add("warn" if absent else "ok", "FFmpeg", f"{ffmpeg['version']}{note}")
    else:
        add("fail", "FFmpeg", f"Không tìm thấy: {', '.join(ffmpeg['missing'])}. Xem docs/INSTALL.md.")
    free = shutil.disk_usage(settings.storage_dir).free / 1024**3
    add("ok" if free > 5 else "warn", "Ổ đĩa", f"Còn {free:.1f} GB")
    missing = settings.missing_frontend()
    add(
        "fail" if missing else "ok",
        "Giao diện",
        f"Thiếu {missing[0]}. Chạy script setup." if missing else f"Đã build tại {settings.frontend_dist}",
    )
    add("ok", "Kho token", get_secret_store().name)
    if not settings.database_path.exists():
        add("warn", "Cơ sở dữ liệu", "Chưa có. Sẽ được tạo ở lần chạy đầu.")
        return checks
    with closing(sqlite3.connect(settings.database_path)) as connection:
        healthy = connection.execute("PRAGMA quick_check").fetchone()[0] == "ok"
        revision = connection.execute("SELECT version_num FROM alembic_version").fetchone()[0]
    head = ScriptDirectory.from_config(Config(str(BACKEND_DIR / "alembic.ini"))).get_current_head()
    if not healthy:
        add("fail", "Cơ sở dữ liệu", "Bị hỏng. Khôi phục từ bản sao lưu, xem docs/BACKUP_RESTORE.md.")
        return checks
    if revision != head:
        add("warn", "Cơ sở dữ liệu", f"Phiên bản {revision}, cần nâng lên {head}. Script start tự làm việc này.")
        return checks
    add("ok", "Cơ sở dữ liệu", f"Phiên bản {revision}")
    with session_scope() as session:
        user, alive, whisper = load_settings(session), worker_status(session)["ok"], whisper_status(session)
    add("ok" if alive else "warn", "Worker", "Đang chạy" if alive else "Không chạy, bài lên lịch sẽ không được đăng")
    add("ok", "Múi giờ", user.timezone)
    ready = whisper["ready"]
    add("ok" if ready else "warn", "Whisper (tùy chọn)", "Sẵn sàng" if ready else "Chưa cài hoặc chưa tải mô hình")
    try:
        models = httpx.get(f"{user.ollama_url}/api/tags", timeout=3).json().get("models", [])
        add("ok" if models else "warn", "Ollama (tùy chọn)", f"{len(models)} mô hình")
    except (httpx.HTTPError, ValueError):
        add("warn", "Ollama (tùy chọn)", "Không chạy")
    return checks
