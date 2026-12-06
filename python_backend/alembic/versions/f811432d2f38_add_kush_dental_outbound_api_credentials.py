"""add Kush Dental-owned outbound Image Studio API credentials table

Revision ID: f811432d2f38
Revises: f811432d2f37
Create Date: 2026-12-03 16:55:00.000000

Strictly additive migration adding ImageStudioOutboundCredential so Kush Dental
independently generates, hashes, encrypts, rotates, and revokes its own
kdg_live_* outbound API keys for authenticating requests to Image Generator
Studio. Preserves existing ImageStudioClientConfig, blogs, users, roles, and
audit logs for reversible cutover off legacy igk_live_* keys.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'f811432d2f38'
down_revision: Union[str, None] = 'f811432d2f37'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'ImageStudioOutboundCredential',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            'label',
            sa.Text(),
            nullable=False,
            server_default=sa.text("'Image Generator Studio Outbound'"),
        ),
        sa.Column('keyPrefix', sa.Text(), nullable=False),
        sa.Column('keyHash', sa.Text(), nullable=False),
        sa.Column('apiKeyEnc', sa.Text(), nullable=False),
        sa.Column('status', sa.Text(), nullable=False, server_default=sa.text("'STAGED'")),
        sa.Column('createdByUserId', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('activatedByUserId', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('revokedByUserId', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('revokeReason', sa.Text(), nullable=True),
        sa.Column('rotatedFromId', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('expiresAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('lastUsedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column(
            'createdAt',
            postgresql.TIMESTAMP(timezone=True, precision=3),
            nullable=False,
            server_default=sa.text('CURRENT_TIMESTAMP'),
        ),
        sa.Column('activatedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('revokedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.CheckConstraint(
            "status IN ('STAGED', 'ACTIVE', 'REVOKED')",
            name='chk_ImageStudioOutboundCredential_status',
        ),
        sa.ForeignKeyConstraint(
            ['createdByUserId'],
            ['User.id'],
            name='ImageStudioOutboundCredential_createdByUserId_fkey',
            ondelete='SET NULL',
            onupdate='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['activatedByUserId'],
            ['User.id'],
            name='ImageStudioOutboundCredential_activatedByUserId_fkey',
            ondelete='SET NULL',
            onupdate='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['revokedByUserId'],
            ['User.id'],
            name='ImageStudioOutboundCredential_revokedByUserId_fkey',
            ondelete='SET NULL',
            onupdate='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['rotatedFromId'],
            ['ImageStudioOutboundCredential.id'],
            name='ImageStudioOutboundCredential_rotatedFromId_fkey',
            ondelete='SET NULL',
            onupdate='CASCADE',
        ),
    )
    op.create_index(
        'uq_ImageStudioOutboundCredential_keyPrefix',
        'ImageStudioOutboundCredential',
        ['keyPrefix'],
        unique=True,
    )
    op.create_index(
        'ix_ImageStudioOutboundCredential_status',
        'ImageStudioOutboundCredential',
        ['status'],
        unique=False,
    )
    op.create_index(
        'uq_ImageStudioOutboundCredential_single_staged',
        'ImageStudioOutboundCredential',
        ['status'],
        unique=True,
        postgresql_where=sa.text("status = 'STAGED'"),
    )


def downgrade() -> None:
    op.drop_index('uq_ImageStudioOutboundCredential_single_staged', table_name='ImageStudioOutboundCredential')
    op.drop_index('ix_ImageStudioOutboundCredential_status', table_name='ImageStudioOutboundCredential')
    op.drop_index('uq_ImageStudioOutboundCredential_keyPrefix', table_name='ImageStudioOutboundCredential')
    op.drop_table('ImageStudioOutboundCredential')
