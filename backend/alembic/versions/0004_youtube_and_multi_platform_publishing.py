"""youtube and multi platform publishing

Revision ID: 0004
Revises: 0003

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import sqlalchemy as sa
from alembic import op

import app.core.time


revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('api_usage',
    sa.Column('bucket', sa.String(length=30), nullable=False),
    sa.Column('day', sa.String(length=10), nullable=False),
    sa.Column('calls', sa.Integer(), nullable=False),
    sa.Column('units', sa.Integer(), nullable=False),
    sa.Column('exhausted', sa.Boolean(), nullable=False),
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('created_at', app.core.time.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.core.time.UTCDateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_api_usage')),
    sa.UniqueConstraint('bucket', 'day', name=op.f('uq_api_usage_bucket'))
    )
    with op.batch_alter_table('api_usage', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_api_usage_created_at'), ['created_at'], unique=False)

    with op.batch_alter_table('publish_history', schema=None) as batch_op:
        batch_op.add_column(sa.Column('source', sa.String(length=10), server_default='api', nullable=False))
        batch_op.add_column(sa.Column('visibility', sa.String(length=20), server_default='', nullable=False))

    with op.batch_alter_table('publishing_jobs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('visibility', sa.String(length=20), server_default='', nullable=False))

    with op.batch_alter_table('social_accounts', schema=None) as batch_op:
        batch_op.add_column(sa.Column('handle', sa.String(length=100), server_default='', nullable=False))



def downgrade() -> None:
    with op.batch_alter_table('social_accounts', schema=None) as batch_op:
        batch_op.drop_column('handle')

    with op.batch_alter_table('publishing_jobs', schema=None) as batch_op:
        batch_op.drop_column('visibility')

    with op.batch_alter_table('publish_history', schema=None) as batch_op:
        batch_op.drop_column('visibility')
        batch_op.drop_column('source')

    with op.batch_alter_table('api_usage', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_api_usage_created_at'))

    op.drop_table('api_usage')
