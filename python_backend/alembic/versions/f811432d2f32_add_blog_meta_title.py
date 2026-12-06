"""add blog metaTitle column

Revision ID: f811432d2f32
Revises: f811432d2f31
Create Date: 2026-11-16 17:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f811432d2f32'
down_revision: Union[str, None] = 'f811432d2f31'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Safely add nullable metaTitle column to Blog table (non-destructive)
    op.add_column('Blog', sa.Column('metaTitle', sa.Text(), nullable=True))


def downgrade() -> None:
    # Rollback column addition cleanly
    op.drop_column('Blog', 'metaTitle')
