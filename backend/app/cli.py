"""Command line: `migrate` and `serve` (used by the scripts), `doctor`, `backup`, `verify`, `restore`.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import argparse
import sys
from pathlib import Path

from alembic.config import Config

from alembic import command
from app.core.config import BACKEND_DIR, get_settings
from app.core.errors import AppError


def migrate() -> None:
    """Back up an existing database, then upgrade it to the latest schema."""
    from alembic.runtime.migration import MigrationContext
    from alembic.script import ScriptDirectory

    from app.core.db import get_engine
    from app.services.maintenance import backup_database

    config = Config(str(BACKEND_DIR / "alembic.ini"))
    if get_settings().database_path.exists():
        with get_engine().connect() as connection:
            current = MigrationContext.configure(connection).get_current_revision()
        if current and current != ScriptDirectory.from_config(config).get_current_head():
            print(f"Backup: {backup_database(keep=20)}")
    command.upgrade(config, "head")


def serve() -> None:
    import uvicorn

    settings = get_settings()
    uvicorn.run("app.main:create_app", factory=True, host=settings.host, port=settings.port, access_log=False)


def doctor() -> None:
    from app.services.doctor import run

    marks = {"ok": "[OK]  ", "warn": "[!]   ", "fail": "[LỖI] "}
    checks = run()
    for level, name, detail in checks:
        print(f"{marks[level]} {name}: {detail}")
    if any(level == "fail" for level, _, _ in checks):
        sys.exit(1)


def backup() -> None:
    from app.core.db import session_scope
    from app.services.backup import create_full
    from app.services.settings import load_settings

    with session_scope() as session:
        user = load_settings(session)
    path = create_full(keep=user.backup_full_keep, min_free_mb=user.min_free_disk_mb)
    print(f"Đã sao lưu và kiểm tra: {path}")


def _report(result: dict[str, object]) -> None:
    for key, value in result.items():
        print(f"  {key}: {value}")


def verify(file: Path) -> None:
    from app.services.backup import verify as check

    _report(check(file))
    print("Bản sao lưu còn nguyên vẹn.")


def restore(file: Path, *, apply: bool, to: Path | None) -> None:
    """Without --apply only a rehearsal happens: everything is checked, live data stays untouched."""
    from app.services import backup as service

    if to is not None:
        _report(service.restore_to(file, to))
        print(f"Đã giải nén và kiểm tra tại {to}. Dữ liệu đang dùng không đổi.")
    elif apply:
        result = service.apply_restore(file)
        _report(result)
        migrate()
        service.hold_publishing()
        print("Đã khôi phục. Dữ liệu trước đó nằm ở previous_data.")
        print("Việc đăng bài đang tạm dừng: kết nối lại Page, kiểm tra hàng đợi, rồi mới bấm Tiếp tục đăng bài.")
    else:
        if file.suffix == ".zip":
            _report(service.verify(file))
        else:
            print(f"  schema_revision: {service.check_database(file)}")
        print("Chạy thử đạt, chưa thay đổi gì. Thêm --apply để khôi phục thật (phải tắt ứng dụng trước).")


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("migrate", "serve", "doctor", "backup"):
        commands.add_parser(name)
    commands.add_parser("verify").add_argument("file", type=Path)
    restoring = commands.add_parser("restore")
    restoring.add_argument("file", type=Path)
    mode = restoring.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="replace live data; the app must be stopped")
    mode.add_argument("--to", type=Path, help="unpack into this empty folder instead")
    args = parser.parse_args()
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")  # Vietnamese text on a Windows console
    try:
        if args.command == "restore":
            restore(args.file, apply=args.apply, to=args.to)
        elif args.command == "verify":
            verify(args.file)
        else:
            {"migrate": migrate, "serve": serve, "doctor": doctor, "backup": backup}[args.command]()
    except AppError as exc:
        sys.exit(f"{exc.message} {exc.hint}".strip())


if __name__ == "__main__":
    main()
