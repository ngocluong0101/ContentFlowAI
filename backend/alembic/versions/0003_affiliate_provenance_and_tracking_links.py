"""affiliate provenance and tracking links

Revision ID: 0003
Revises: 0002

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import sqlalchemy as sa
from alembic import op

import app.core.time


revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('tracking_links',
    sa.Column('network', sa.String(length=30), nullable=False),
    sa.Column('label', sa.String(length=200), nullable=False),
    sa.Column('url', sa.Text(), nullable=False),
    sa.Column('sub_id', sa.String(length=300), nullable=False),
    sa.Column('product_id', sa.Integer(), nullable=True),
    sa.Column('video_id', sa.Integer(), nullable=True),
    sa.Column('account_id', sa.Integer(), nullable=True),
    sa.Column('campaign_id', sa.String(length=20), nullable=False),
    sa.Column('status', sa.String(length=10), nullable=False),
    sa.Column('starts_at', app.core.time.UTCDateTime(), nullable=True),
    sa.Column('ends_at', app.core.time.UTCDateTime(), nullable=True),
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('created_at', app.core.time.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.core.time.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['account_id'], ['social_accounts.id'], name=op.f('fk_tracking_links_account_id_social_accounts'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['product_id'], ['affiliate_products.id'], name=op.f('fk_tracking_links_product_id_affiliate_products'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['video_id'], ['videos.id'], name=op.f('fk_tracking_links_video_id_videos'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_tracking_links'))
    )
    with op.batch_alter_table('tracking_links', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_tracking_links_created_at'), ['created_at'], unique=False)
        batch_op.create_index('ix_tracking_links_identity', ['network', 'sub_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_tracking_links_product_id'), ['product_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_tracking_links_video_id'), ['video_id'], unique=False)

    op.create_table('attribution_decisions',
    sa.Column('row_key', sa.String(length=64), nullable=False),
    sa.Column('link_id', sa.Integer(), nullable=True),
    sa.Column('note', sa.Text(), nullable=False),
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('created_at', app.core.time.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.core.time.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['link_id'], ['tracking_links.id'], name=op.f('fk_attribution_decisions_link_id_tracking_links'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_attribution_decisions'))
    )
    with op.batch_alter_table('attribution_decisions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_attribution_decisions_created_at'), ['created_at'], unique=False)
        batch_op.create_index(batch_op.f('ix_attribution_decisions_row_key'), ['row_key'], unique=False)

    op.create_table('publication_links',
    sa.Column('history_id', sa.Integer(), nullable=False),
    sa.Column('product_id', sa.Integer(), nullable=True),
    sa.Column('tracking_link_id', sa.Integer(), nullable=True),
    sa.Column('product_name', sa.String(length=500), nullable=False),
    sa.Column('url', sa.Text(), nullable=False),
    sa.Column('sub_id', sa.String(length=300), nullable=False),
    sa.Column('placement', sa.String(length=10), nullable=False),
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('created_at', app.core.time.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.core.time.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['history_id'], ['publish_history.id'], name=op.f('fk_publication_links_history_id_publish_history'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['product_id'], ['affiliate_products.id'], name=op.f('fk_publication_links_product_id_affiliate_products'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['tracking_link_id'], ['tracking_links.id'], name=op.f('fk_publication_links_tracking_link_id_tracking_links'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_publication_links'))
    )
    with op.batch_alter_table('publication_links', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_publication_links_created_at'), ['created_at'], unique=False)
        batch_op.create_index(batch_op.f('ix_publication_links_history_id'), ['history_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_publication_links_tracking_link_id'), ['tracking_link_id'], unique=False)

    with op.batch_alter_table('affiliate_records', schema=None) as batch_op:
        batch_op.add_column(sa.Column('row_number', sa.Integer(), server_default='0', nullable=False))
        batch_op.add_column(sa.Column('is_current', sa.Boolean(), server_default=sa.text('1'), nullable=False))
        batch_op.add_column(sa.Column('currency', sa.String(length=3), server_default='VND', nullable=False))
        batch_op.drop_constraint(batch_op.f('uq_affiliate_records_row_key'), type_='unique')
        batch_op.create_index(batch_op.f('ix_affiliate_records_is_current'), ['is_current'], unique=False)
        batch_op.create_index(batch_op.f('ix_affiliate_records_row_key'), ['row_key'], unique=False)
        batch_op.create_unique_constraint(batch_op.f('uq_affiliate_records_report_id'), ['report_id', 'row_key'])

    with op.batch_alter_table('affiliate_reports', schema=None) as batch_op:
        batch_op.add_column(sa.Column('currency', sa.String(length=3), server_default='VND', nullable=False))
        batch_op.add_column(sa.Column('status_map', sa.JSON(), server_default='{}', nullable=False))
        batch_op.add_column(sa.Column('file_sha256', sa.String(length=64), server_default='', nullable=False))
        batch_op.add_column(sa.Column('fingerprint', sa.String(length=64), server_default='', nullable=False))
        batch_op.add_column(sa.Column('rejected', sa.JSON(), server_default='[]', nullable=False))
        batch_op.add_column(sa.Column('reverted_at', app.core.time.UTCDateTime(), nullable=True))
        batch_op.create_index(batch_op.f('ix_affiliate_reports_fingerprint'), ['fingerprint'], unique=False)

    with op.batch_alter_table('publishing_jobs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('paused', sa.Boolean(), server_default=sa.text('0'), nullable=False))



def downgrade() -> None:
    # The older schema keeps one row per order line: the one that currently counts.
    op.execute("DELETE FROM affiliate_records WHERE is_current = 0")
    with op.batch_alter_table('publishing_jobs', schema=None) as batch_op:
        batch_op.drop_column('paused')

    with op.batch_alter_table('affiliate_reports', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_affiliate_reports_fingerprint'))
        batch_op.drop_column('reverted_at')
        batch_op.drop_column('rejected')
        batch_op.drop_column('fingerprint')
        batch_op.drop_column('file_sha256')
        batch_op.drop_column('status_map')
        batch_op.drop_column('currency')

    with op.batch_alter_table('affiliate_records', schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f('uq_affiliate_records_report_id'), type_='unique')
        batch_op.drop_index(batch_op.f('ix_affiliate_records_row_key'))
        batch_op.drop_index(batch_op.f('ix_affiliate_records_is_current'))
        batch_op.create_unique_constraint(batch_op.f('uq_affiliate_records_row_key'), ['row_key'])
        batch_op.drop_column('currency')
        batch_op.drop_column('is_current')
        batch_op.drop_column('row_number')

    with op.batch_alter_table('publication_links', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_publication_links_tracking_link_id'))
        batch_op.drop_index(batch_op.f('ix_publication_links_history_id'))
        batch_op.drop_index(batch_op.f('ix_publication_links_created_at'))

    op.drop_table('publication_links')
    with op.batch_alter_table('attribution_decisions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_attribution_decisions_row_key'))
        batch_op.drop_index(batch_op.f('ix_attribution_decisions_created_at'))

    op.drop_table('attribution_decisions')
    with op.batch_alter_table('tracking_links', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_tracking_links_video_id'))
        batch_op.drop_index(batch_op.f('ix_tracking_links_product_id'))
        batch_op.drop_index('ix_tracking_links_identity')
        batch_op.drop_index(batch_op.f('ix_tracking_links_created_at'))

    op.drop_table('tracking_links')
