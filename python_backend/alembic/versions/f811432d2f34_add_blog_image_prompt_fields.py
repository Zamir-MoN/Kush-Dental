"""add blog image prompt persistence fields

Revision ID: f811432d2f34
Revises: f811432d2f33
Create Date: 2026-11-30 23:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'f811432d2f34'
down_revision: Union[str, None] = 'f811432d2f33'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Strictly additive nullable columns on Blog for persisted AI image prompt metadata.
    # Existing blog records remain intact with NULL defaults.
    op.add_column('Blog', sa.Column('imagePrompt', sa.Text(), nullable=True))
    op.add_column(
        'Blog',
        sa.Column('imagePromptDetails', postgresql.JSONB(astext_type=sa.Text()), nullable=True)
    )
    op.add_column(
        'Blog',
        sa.Column('imagePromptUpdatedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True)
    )


def downgrade() -> None:
    op.drop_column('Blog', 'imagePromptUpdatedAt')
    op.drop_column('Blog', 'imagePromptDetails')
    op.drop_column('Blog', 'imagePrompt')
