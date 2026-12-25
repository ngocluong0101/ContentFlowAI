"""Alembic environment.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from sqlalchemy import text

from alembic import context
from app.core.config import get_settings
from app.core.db import make_engine
from app.models import Base


def run() -> None:
    url = context.config.attributes.get("url") or get_settings().database_url
    engine = make_engine(url)
    with engine.connect() as connection:
        # SQLite changes some columns by rebuilding the table. With foreign keys on, dropping the old
        # table would cascade into its children and delete user data.
        connection.execute(text("PRAGMA foreign_keys=OFF"))
        connection.commit()
        context.configure(
            connection=connection,
            target_metadata=Base.metadata,
            render_as_batch=True,
            compare_type=True,
            user_module_prefix="app.core.time.",
        )
        with context.begin_transaction():
            context.run_migrations()
    # Closing the last connection folds the WAL back into the database file.
    engine.dispose()


run()
