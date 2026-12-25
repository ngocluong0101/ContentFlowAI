"""${message}

Revision ID: ${up_revision}
Revises: ${down_revision | comma,n}

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import sqlalchemy as sa
from alembic import op

import app.core.time
${imports if imports else ""}

revision = ${repr(up_revision)}
down_revision = ${repr(down_revision)}
branch_labels = ${repr(branch_labels)}
depends_on = ${repr(depends_on)}


def upgrade() -> None:
    ${upgrades if upgrades else "pass"}


def downgrade() -> None:
    ${downgrades if downgrades else "pass"}
