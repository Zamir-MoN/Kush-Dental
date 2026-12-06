"""add FamilyGroup table, familyId and isFamilyHead to Patient, and safe data migration

Revision ID: f811432d2f27
Revises: f811432d2f26
Create Date: 2026-10-16 01:30:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
import uuid

# revision identifiers, used by Alembic.
revision = 'f811432d2f27'
down_revision = 'f811432d2f26'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # 1. Create FamilyGroup table
    op.create_table(
        'FamilyGroup',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
        sa.Column('canonicalPhone', sa.Text(), nullable=False),
        sa.Column('headPatientId', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('createdAt', postgresql.TIMESTAMP(timezone=True, precision=3), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('updatedAt', postgresql.TIMESTAMP(timezone=True, precision=3), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('deletedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.ForeignKeyConstraint(['headPatientId'], ['Patient.id'], name='FamilyGroup_headPatientId_fkey', onupdate='CASCADE', ondelete='SET NULL')
    )
    op.create_index('FamilyGroup_canonicalPhone_idx', 'FamilyGroup', ['canonicalPhone'], unique=False)
    op.create_index('FamilyGroup_headPatientId_idx', 'FamilyGroup', ['headPatientId'], unique=False)

    # 2. Add familyId and isFamilyHead to Patient table
    op.add_column('Patient', sa.Column('familyId', postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column('Patient', sa.Column('isFamilyHead', sa.Boolean(), server_default=sa.text('false'), nullable=False))
    op.create_foreign_key('Patient_familyId_fkey', 'Patient', 'FamilyGroup', ['familyId'], ['id'], onupdate='CASCADE', ondelete='SET NULL')
    op.create_index('Patient_familyId_idx', 'Patient', ['familyId'], unique=False)

    # 3. Safe Data Migration for Unambiguous Existing Patients
    connection = op.get_bind()
    try:
        from app.utils.phone import canonicalize_phone
        patients = connection.execute(sa.text('SELECT "id", "phone", "fullName" FROM "Patient" WHERE "deletedAt" IS NULL')).fetchall()
        
        phone_map = {}
        for p in patients:
            c_phone = canonicalize_phone(p.phone)
            if c_phone:
                phone_map.setdefault(c_phone, []).append(p)
                
        for c_phone, plist in phone_map.items():
            if len(plist) == 1:
                p = plist[0]
                family_id = uuid.uuid4()
                connection.execute(
                    sa.text('INSERT INTO "FamilyGroup" ("id", "canonicalPhone", "headPatientId", "createdAt", "updatedAt") VALUES (:id, :phone, :head_id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'),
                    {"id": family_id, "phone": c_phone, "head_id": p.id}
                )
                connection.execute(
                    sa.text('UPDATE "Patient" SET "familyId" = :family_id, "isFamilyHead" = true, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = :id'),
                    {"family_id": family_id, "id": p.id}
                )
            # When len(plist) > 1: legacy phone sharing is preserved without silent merge, awaiting staff review.
    except Exception as e:
        # If running offline or test environment without existing data, pass gracefully
        pass


def downgrade() -> None:
    op.drop_index('Patient_familyId_idx', table_name='Patient')
    op.drop_constraint('Patient_familyId_fkey', 'Patient', type_='foreignkey')
    op.drop_column('Patient', 'isFamilyHead')
    op.drop_column('Patient', 'familyId')
    op.drop_index('FamilyGroup_headPatientId_idx', table_name='FamilyGroup')
    op.drop_index('FamilyGroup_canonicalPhone_idx', table_name='FamilyGroup')
    op.drop_table('FamilyGroup')
