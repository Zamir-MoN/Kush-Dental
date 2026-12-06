"""add Image Studio encrypted client configuration table

Revision ID: f811432d2f37
Revises: f811432d2f36
Create Date: 2026-12-03 13:05:00.000000

Strictly additive migration introducing encrypted-at-rest storage for the
Studio-issued API key (igk_live_*) and Studio Base URL configured through
the Kush Dental Doctor/Admin Image Studio Settings UI. Zero destructive operations.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'f811432d2f37'
down_revision: Union[str, None] = 'f811432d2f36'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'ImageStudioClientConfig',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column('singletonKey', sa.Text(), nullable=False, server_default=sa.text("'default'")),
        sa.Column('studioBaseUrl', sa.Text(), nullable=True),
        sa.Column('studioApiKeyEnc', sa.Text(), nullable=True),
        sa.Column('studioApiKeyPrefix', sa.Text(), nullable=True),
        sa.Column('updatedByUserId', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            'createdAt',
            postgresql.TIMESTAMP(timezone=True, precision=3),
            nullable=False,
            server_default=sa.text('CURRENT_TIMESTAMP'),
        ),
        sa.Column(
            'updatedAt',
            postgresql.TIMESTAMP(timezone=True, precision=3),
            nullable=False,
            server_default=sa.text('CURRENT_TIMESTAMP'),
        ),
        sa.ForeignKeyConstraint(
            ['updatedByUserId'],
            ['User.id'],
            name='ImageStudioClientConfig_updatedByUserId_fkey',
            ondelete='SET NULL',
            onupdate='CASCADE',
        ),
    )
    op.create_index(
        'uq_ImageStudioClientConfig_singletonKey',
        'ImageStudioClientConfig',
        ['singletonKey'],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index('uq_ImageStudioClientConfig_singletonKey', table_name='ImageStudioClientConfig')
    op.drop_table('ImageStudioClientConfig')
