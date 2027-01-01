"""clips and brand kits

Revision ID: 0005
Revises: 0004

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import sqlalchemy as sa
from alembic import op

import app.core.time


revision = '0005'
down_revision = '0004'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('brand_kits',
    sa.Column('name', sa.String(length=200), nullable=False),
    sa.Column('color', sa.String(length=7), nullable=False),
    sa.Column('logo_asset_id', sa.Integer(), nullable=True),
    sa.Column('logo_options', sa.JSON(), nullable=False),
    sa.Column('subtitle_style', sa.JSON(), nullable=False),
    sa.Column('intro_asset_id', sa.Integer(), nullable=True),
    sa.Column('outro_asset_id', sa.Integer(), nullable=True),
    sa.Column('cta', sa.Text(), nullable=False),
    sa.Column('language', sa.String(length=20), nullable=False),
    sa.Column('tone', sa.String(length=300), nullable=False),
    sa.Column('account_ids', sa.JSON(), nullable=False),
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('created_at', app.core.time.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.core.time.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['intro_asset_id'], ['media_assets.id'], name=op.f('fk_brand_kits_intro_asset_id_media_assets'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['logo_asset_id'], ['media_assets.id'], name=op.f('fk_brand_kits_logo_asset_id_media_assets'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['outro_asset_id'], ['media_assets.id'], name=op.f('fk_brand_kits_outro_asset_id_media_assets'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_brand_kits'))
    )
    with op.batch_alter_table('brand_kits', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_brand_kits_created_at'), ['created_at'], unique=False)

    op.create_table('clips',
    sa.Column('video_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=200), nullable=False),
    sa.Column('kind', sa.String(length=20), nullable=False),
    sa.Column('ranges', sa.JSON(), nullable=False),
    sa.Column('recipe', sa.JSON(), nullable=False),
    sa.Column('brand_kit_id', sa.Integer(), nullable=True),
    sa.Column('draft', sa.JSON(), nullable=False),
    sa.Column('product_ids', sa.JSON(), nullable=False),
    sa.Column('source', sa.String(length=20), nullable=False),
    sa.Column('reason', sa.Text(), nullable=False),
    sa.Column('revision', sa.Integer(), nullable=False),
    sa.Column('task_id', sa.Integer(), nullable=True),
    sa.Column('output_video_id', sa.Integer(), nullable=True),
    sa.Column('rendered_revision', sa.Integer(), nullable=True),
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('created_at', app.core.time.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.core.time.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['brand_kit_id'], ['brand_kits.id'], name=op.f('fk_clips_brand_kit_id_brand_kits'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['output_video_id'], ['videos.id'], name=op.f('fk_clips_output_video_id_videos'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['task_id'], ['processing_tasks.id'], name=op.f('fk_clips_task_id_processing_tasks'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['video_id'], ['videos.id'], name=op.f('fk_clips_video_id_videos'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_clips'))
    )
    with op.batch_alter_table('clips', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_clips_created_at'), ['created_at'], unique=False)
        batch_op.create_index(batch_op.f('ix_clips_output_video_id'), ['output_video_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_clips_video_id'), ['video_id'], unique=False)

    with op.batch_alter_table('video_metadata', schema=None) as batch_op:
        batch_op.add_column(sa.Column('analysis', sa.JSON(), server_default='{}', nullable=False))



def downgrade() -> None:
    with op.batch_alter_table('video_metadata', schema=None) as batch_op:
        batch_op.drop_column('analysis')

    with op.batch_alter_table('clips', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_clips_video_id'))
        batch_op.drop_index(batch_op.f('ix_clips_output_video_id'))
        batch_op.drop_index(batch_op.f('ix_clips_created_at'))

    op.drop_table('clips')
    with op.batch_alter_table('brand_kits', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_brand_kits_created_at'))

    op.drop_table('brand_kits')
