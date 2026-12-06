"""add blog idempotency support

Revision ID: f811432d2f33
Revises: f811432d2f32
Create Date: 2026-11-16 22:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'f811432d2f33'
down_revision: Union[str, None] = 'f811432d2f32'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Add optional idempotencyKey column to Blog table
    op.add_column('Blog', sa.Column('idempotencyKey', sa.Text(), nullable=True))
    op.create_index(
        'Blog_authorId_idempotencyKey_key',
        'Blog',
        ['authorId', 'idempotencyKey'],
        unique=True,
        postgresql_where=sa.text('"idempotencyKey" IS NOT NULL')
    )

    # 2. Create BlogIdempotency table for strict transactional idempotency and 409 conflict detection
    op.create_table(
        'BlogIdempotency',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('userId', postgresql.UUID(as_uuid=True), sa.ForeignKey('User.id', name='BlogIdempotency_userId_fkey', ondelete='CASCADE'), nullable=False),
        sa.Column('endpoint', sa.Text(), nullable=False),
        sa.Column('key', sa.Text(), nullable=False),
        sa.Column('payloadHash', sa.Text(), nullable=False),
        sa.Column('blogId', postgresql.UUID(as_uuid=True), sa.ForeignKey('Blog.id', name='BlogIdempotency_blogId_fkey', ondelete='SET NULL'), nullable=True),
        sa.Column('responsePayload', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('status', sa.Text(), nullable=False, server_default='PENDING'),
        sa.Column('createdAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('updatedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP'))
    )
    op.create_index(
        'ix_BlogIdempotency_user_endpoint_key',
        'BlogIdempotency',
        ['userId', 'endpoint', 'key'],
        unique=True
    )


def downgrade() -> None:
    op.drop_index('ix_BlogIdempotency_user_endpoint_key', table_name='BlogIdempotency')
    op.drop_table('BlogIdempotency')
    op.drop_index('Blog_authorId_idempotencyKey_key', table_name='Blog', postgresql_where=sa.text('"idempotencyKey" IS NOT NULL'))
    op.drop_column('Blog', 'idempotencyKey')
