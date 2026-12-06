"""add Kush Dental-issued Image Studio callback credentials table

Revision ID: f811432d2f36
Revises: f811432d2f35
Create Date: 2026-12-03 01:25:00.000000

Strictly additive migration introducing Kush Dental-owned credential storage
for authenticating inbound Image Generator Studio callbacks (GET upload-ticket,
PUT binary upload, POST lifecycle status). Zero destructive operations.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'f811432d2f36'
down_revision: Union[str, None] = 'f811432d2f35'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'ImageStudioCallbackCredential',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column('label', sa.Text(), nullable=False, server_default=sa.text("'Image Generator Studio'")),
        sa.Column('keyPrefix', sa.Text(), nullable=False),
        sa.Column('keyHash', sa.Text(), nullable=False),
        sa.Column('signingSecretEnc', sa.Text(), nullable=False),
        sa.Column('signingSecretFingerprint', sa.Text(), nullable=False),
        sa.Column('status', sa.Text(), nullable=False, server_default=sa.text("'ACTIVE'")),
        sa.Column('createdByUserId', postgresql.UUID(as_uuid=True), nullable=True),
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
        sa.Column('revokedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.ForeignKeyConstraint(
            ['createdByUserId'],
            ['User.id'],
            name='ImageStudioCallbackCredential_createdByUserId_fkey',
            ondelete='SET NULL',
            onupdate='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['revokedByUserId'],
            ['User.id'],
            name='ImageStudioCallbackCredential_revokedByUserId_fkey',
            ondelete='SET NULL',
            onupdate='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['rotatedFromId'],
            ['ImageStudioCallbackCredential.id'],
            name='ImageStudioCallbackCredential_rotatedFromId_fkey',
            ondelete='SET NULL',
            onupdate='CASCADE',
        ),
    )
    op.create_index(
        'uq_ImageStudioCallbackCredential_keyPrefix',
        'ImageStudioCallbackCredential',
        ['keyPrefix'],
        unique=True,
    )
    op.create_index(
        'ix_ImageStudioCallbackCredential_status',
        'ImageStudioCallbackCredential',
        ['status'],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index('ix_ImageStudioCallbackCredential_status', table_name='ImageStudioCallbackCredential')
    op.drop_index('uq_ImageStudioCallbackCredential_keyPrefix', table_name='ImageStudioCallbackCredential')
    op.drop_table('ImageStudioCallbackCredential')
