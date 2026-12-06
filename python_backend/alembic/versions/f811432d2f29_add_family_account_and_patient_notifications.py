"""add FamilyAccount, FamilyAccountRefreshToken and patientId in Notification

Revision ID: f811432d2f29
Revises: f811432d2f28
Create Date: 2026-10-28 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
import uuid

# revision identifiers, used by Alembic.
revision = 'f811432d2f29'
down_revision = 'f811432d2f28'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # 1. Create FamilyAccount table
    op.create_table(
        'FamilyAccount',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
        sa.Column('familyId', postgresql.UUID(as_uuid=True), sa.ForeignKey('FamilyGroup.id', name='FamilyAccount_familyId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=False),
        sa.Column('email', sa.Text(), nullable=False),
        sa.Column('phone', sa.Text(), nullable=True),
        sa.Column('passwordHash', sa.Text(), nullable=False),
        sa.Column('mustChangePassword', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('isActive', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('lastLoginAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('lastSelectedPatientId', postgresql.UUID(as_uuid=True), sa.ForeignKey('Patient.id', name='FamilyAccount_lastSelectedPatientId_fkey', ondelete='SET NULL'), nullable=True),
        sa.Column('createdAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('updatedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('deletedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True)
    )
    op.create_index('FamilyAccount_email_key', 'FamilyAccount', ['email'], unique=True)
    op.create_index('FamilyAccount_familyId_key', 'FamilyAccount', ['familyId'], unique=True)
    op.create_index('FamilyAccount_familyId_idx', 'FamilyAccount', ['familyId'])

    # 2. Create FamilyAccountRefreshToken table
    op.create_table(
        'FamilyAccountRefreshToken',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
        sa.Column('familyAccountId', postgresql.UUID(as_uuid=True), sa.ForeignKey('FamilyAccount.id', name='FamilyAccountRefreshToken_familyAccountId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=False),
        sa.Column('hashedToken', sa.Text(), nullable=False),
        sa.Column('familyId', postgresql.UUID(as_uuid=True), nullable=False, default=uuid.uuid4),
        sa.Column('replacedBy', postgresql.UUID(as_uuid=True), sa.ForeignKey('FamilyAccountRefreshToken.id', name='FamilyAccountRefreshToken_replacedBy_fkey', ondelete='SET NULL'), nullable=True),
        sa.Column('revokedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('expiresAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=False),
        sa.Column('createdAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP'))
    )
    op.create_index('FamilyAccountRefreshToken_hashedToken_key', 'FamilyAccountRefreshToken', ['hashedToken'], unique=True)
    op.create_index('FamilyAccountRefreshToken_familyAccountId_idx', 'FamilyAccountRefreshToken', ['familyAccountId'])
    op.create_index('FamilyAccountRefreshToken_familyId_idx', 'FamilyAccountRefreshToken', ['familyId'])

    # 3. Update Notification table: make recipientId nullable, add patientId
    op.alter_column('Notification', 'recipientId', nullable=True)
    op.add_column(
        'Notification',
        sa.Column('patientId', postgresql.UUID(as_uuid=True), sa.ForeignKey('Patient.id', name='Notification_patientId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=True)
    )
    op.create_index('Notification_patientId_idx', 'Notification', ['patientId'])


def downgrade() -> None:
    op.drop_index('Notification_patientId_idx', table_name='Notification')
    op.drop_constraint('Notification_patientId_fkey', 'Notification', type_='foreignkey')
    op.drop_column('Notification', 'patientId')
    op.alter_column('Notification', 'recipientId', nullable=False)

    op.drop_table('FamilyAccountRefreshToken')
    op.drop_table('FamilyAccount')
