"""Start-up commands used by the scripts: `migrate`, `serve`.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import sys

from alembic.config import Config

from alembic import command
from app.core.config import BACKEND_DIR, get_settings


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


if __name__ == "__main__":
    actions = {"migrate": migrate, "serve": serve}
    if len(sys.argv) != 2 or sys.argv[1] not in actions:
        sys.exit("Usage: python -m app.cli [migrate|serve]")
    actions[sys.argv[1]]()
