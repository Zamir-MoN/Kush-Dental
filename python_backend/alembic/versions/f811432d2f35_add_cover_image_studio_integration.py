"""add cover image studio integration tables and coverImageUpdatedAt

Revision ID: f811432d2f35
Revises: f811432d2f34
Create Date: 2026-12-02 14:48:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'f811432d2f35'
down_revision: Union[str, None] = 'f811432d2f34'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Strictly additive nullable timestamp on Blog for autosave race protection.
    # Preserves all existing Blog rows, coverImage values, and imagePrompt fields intact.
    op.add_column(
        'Blog',
        sa.Column('coverImageUpdatedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
    )

    # 2. CoverImageGenerationRequest — tracks push generation jobs pinned to exact Blog.id
    op.create_table(
        'CoverImageGenerationRequest',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            'blogId',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('Blog.id', name='CoverImageGenerationRequest_blogId_fkey', ondelete='RESTRICT', onupdate='CASCADE'),
            nullable=False,
        ),
        sa.Column(
            'requestedByUserId',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey('User.id', name='CoverImageGenerationRequest_requestedByUserId_fkey', ondelete='RESTRICT', onupdate='CASCADE'),
            nullable=False,
        ),
        sa.Column('status', sa.Text(), nullable=False, server_default=sa.text("'PENDING_SUBMISSION'")),
        sa.Column('studioIntegrationId', sa.Text(), nullable=True),
        sa.Column('studioRequestId', sa.Text(), nullable=True),
        sa.Column('studioImageId', sa.Text(), nullable=True),
        sa.Column('promptSha256', sa.Text(), nullable=False),
        sa.Column('style', sa.Text(), nullable=False, server_default=sa.text("'Commercial Photography'")),
        sa.Column('aspectRatio', sa.Text(), nullable=False, server_default=sa.text("'16:9'")),
        sa.Column('deliveredCoverImageUrl', sa.Text(), nullable=True),
        sa.Column('failureCode', sa.Text(), nullable=True),
        sa.Column('failureMessage', sa.Text(), nullable=True),
        sa.Column('rejectionReason', sa.Text(), nullable=True),
        sa.Column('cancelReason', sa.Text(), nullable=True),
        sa.Column('submittedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('completedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('cancelledAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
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
    )

    op.create_index(
        'uq_cover_image_req_one_active_per_blog',
        'CoverImageGenerationRequest',
        ['blogId'],
        unique=True,
        postgresql_where=sa.text(
            "status IN ('PENDING_SUBMISSION', 'PENDING_APPROVAL', 'QUEUED', 'PROCESSING', 'CANCELLING')"
        ),
    )
    op.create_index(
        'uq_cover_image_req_studio_request_id',
        'CoverImageGenerationRequest',
        ['studioRequestId'],
        unique=True,
        postgresql_where=sa.text('"studioRequestId" IS NOT NULL'),
    )
    op.create_index(
        'ix_CoverImageGenerationRequest_blogId_createdAt',
        'CoverImageGenerationRequest',
        ['blogId', 'createdAt'],
        unique=False,
    )
    op.create_index(
        'ix_CoverImageGenerationRequest_status',
        'CoverImageGenerationRequest',
        ['status'],
        unique=False,
    )

    # 3. CoverImageUploadTicket — short-lived single-use PUT authorization bound to (requestId, blogId)
    op.create_table(
        'CoverImageUploadTicket',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            'requestId',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(
                'CoverImageGenerationRequest.id',
                name='CoverImageUploadTicket_requestId_fkey',
                ondelete='CASCADE',
                onupdate='CASCADE',
            ),
            nullable=False,
        ),
        sa.Column(
            'blogId',
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(
                'Blog.id',
                name='CoverImageUploadTicket_blogId_fkey',
                ondelete='RESTRICT',
                onupdate='CASCADE',
            ),
            nullable=False,
        ),
        sa.Column('studioIntegrationId', sa.Text(), nullable=False),
        sa.Column('studioRequestId', sa.Text(), nullable=False),
        sa.Column('tokenHash', sa.Text(), nullable=False),
        sa.Column('status', sa.Text(), nullable=False, server_default=sa.text("'ACTIVE'")),
        sa.Column('expiresAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=False),
        sa.Column('usedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('revokedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('uploadedSha256', sa.Text(), nullable=True),
        sa.Column('uploadedBytes', sa.Integer(), nullable=True),
        sa.Column(
            'createdAt',
            postgresql.TIMESTAMP(timezone=True, precision=3),
            nullable=False,
            server_default=sa.text('CURRENT_TIMESTAMP'),
        ),
    )

    op.create_index(
        'uq_CoverImageUploadTicket_tokenHash',
        'CoverImageUploadTicket',
        ['tokenHash'],
        unique=True,
    )
    op.create_index(
        'ix_CoverImageUploadTicket_requestId_status',
        'CoverImageUploadTicket',
        ['requestId', 'status'],
        unique=False,
    )
    op.create_index(
        'ix_CoverImageUploadTicket_blogId',
        'CoverImageUploadTicket',
        ['blogId'],
        unique=False,
    )

    # 4. CoverImageDeliveryNonce — anti-replay tracking for Studio -> Kush Dental HMAC callbacks
    op.create_table(
        'CoverImageDeliveryNonce',
        sa.Column('nonceHash', sa.Text(), primary_key=True, nullable=False),
        sa.Column('integrationId', sa.Text(), nullable=False),
        sa.Column('expiresAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=False),
        sa.Column(
            'createdAt',
            postgresql.TIMESTAMP(timezone=True, precision=3),
            nullable=False,
            server_default=sa.text('CURRENT_TIMESTAMP'),
        ),
    )
    op.create_index(
        'ix_CoverImageDeliveryNonce_expiresAt',
        'CoverImageDeliveryNonce',
        ['expiresAt'],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index('ix_CoverImageDeliveryNonce_expiresAt', table_name='CoverImageDeliveryNonce')
    op.drop_table('CoverImageDeliveryNonce')

    op.drop_index('ix_CoverImageUploadTicket_blogId', table_name='CoverImageUploadTicket')
    op.drop_index('ix_CoverImageUploadTicket_requestId_status', table_name='CoverImageUploadTicket')
    op.drop_index('uq_CoverImageUploadTicket_tokenHash', table_name='CoverImageUploadTicket')
    op.drop_table('CoverImageUploadTicket')

    op.drop_index('ix_CoverImageGenerationRequest_status', table_name='CoverImageGenerationRequest')
    op.drop_index('ix_CoverImageGenerationRequest_blogId_createdAt', table_name='CoverImageGenerationRequest')
    op.drop_index('uq_cover_image_req_studio_request_id', table_name='CoverImageGenerationRequest')
    op.drop_index('uq_cover_image_req_one_active_per_blog', table_name='CoverImageGenerationRequest')
    op.drop_table('CoverImageGenerationRequest')

    op.drop_column('Blog', 'coverImageUpdatedAt')
