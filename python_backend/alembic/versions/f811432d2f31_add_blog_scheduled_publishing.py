"""add blog scheduled publishing columns and enum values

Revision ID: f811432d2f31
Revises: f811432d2f30
Create Date: 2026-11-11 15:45:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = 'f811432d2f31'
down_revision = 'f811432d2f30'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # 1. Safely add new values to existing BlogStatus enum in autocommit block
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE \"BlogStatus\" ADD VALUE IF NOT EXISTS 'SCHEDULED'")
        op.execute("ALTER TYPE \"BlogStatus\" ADD VALUE IF NOT EXISTS 'FAILED'")

    # 2. Add columns to Blog table
    op.add_column(
        'Blog',
        sa.Column('scheduledAt', sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        'Blog',
        sa.Column('scheduledBy', postgresql.UUID(as_uuid=True), nullable=True)
    )
    op.add_column(
        'Blog',
        sa.Column('publicationAttempts', sa.Integer(), nullable=False, server_default='0')
    )
    op.add_column(
        'Blog',
        sa.Column('lastPublicationError', sa.Text(), nullable=True)
    )

    # 3. Foreign key constraint for scheduledBy referencing User.id
    op.create_foreign_key(
        'Blog_scheduledBy_fkey',
        'Blog',
        'User',
        ['scheduledBy'],
        ['id'],
        ondelete='SET NULL',
        onupdate='CASCADE'
    )

    # 4. Create composite index for fast scheduler queries
    op.create_index(
        'ix_Blog_status_scheduledAt',
        'Blog',
        ['status', 'scheduledAt'],
        unique=False
    )

def downgrade() -> None:
    op.drop_index('ix_Blog_status_scheduledAt', table_name='Blog')
    op.drop_constraint('Blog_scheduledBy_fkey', 'Blog', type_='foreignkey')
    op.drop_column('Blog', 'lastPublicationError')
    op.drop_column('Blog', 'publicationAttempts')
    op.drop_column('Blog', 'scheduledBy')
    op.drop_column('Blog', 'scheduledAt')
