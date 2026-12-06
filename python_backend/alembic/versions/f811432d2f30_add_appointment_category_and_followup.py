"""add AppointmentCategory, parentAppointmentId and followUpNotes to Appointment

Revision ID: f811432d2f30
Revises: f811432d2f29
Create Date: 2026-11-03 21:00:00.000000

"""
from alembic import op, context
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = 'f811432d2f30'
down_revision = 'f811432d2f29'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # 1. Create AppointmentCategory enum
    category_enum = postgresql.ENUM('GENERAL', 'FOLLOW_UP', 'URGENT_VISIT', name='AppointmentCategory')
    category_enum.create(op.get_bind(), checkfirst=True)

    category_col_type = postgresql.ENUM('GENERAL', 'FOLLOW_UP', 'URGENT_VISIT', name='AppointmentCategory', create_type=False)

    # 2. Add columns to Appointment table
    op.add_column(
        'Appointment',
        sa.Column('category', category_col_type, nullable=False, server_default='GENERAL')
    )
    op.add_column(
        'Appointment',
        sa.Column('parentAppointmentId', postgresql.UUID(as_uuid=True), nullable=True)
    )
    op.add_column(
        'Appointment',
        sa.Column('followUpNotes', sa.Text(), nullable=True)
    )

    # 3. Add foreign key constraint for self-referencing parent appointment
    op.create_foreign_key(
        'Appointment_parentAppointmentId_fkey',
        'Appointment',
        'Appointment',
        ['parentAppointmentId'],
        ['id'],
        ondelete='SET NULL',
        onupdate='CASCADE'
    )

    # 4. Create indexes
    op.create_index('Appointment_category_idx', 'Appointment', ['category'], unique=False)
    op.create_index('Appointment_parentAppointmentId_idx', 'Appointment', ['parentAppointmentId'], unique=False)

    # 5. Backfill historical records where category can be reliably determined
    if not context.is_offline_mode():
        conn = op.get_bind()
        try:
            # Backfill urgent visits: treatment ILIKE '%urgent%' or linked to an urgent contact
            conn.execute(sa.text("""
                UPDATE "Appointment"
                SET "category" = 'URGENT_VISIT'::"AppointmentCategory"
                WHERE ("treatment" ILIKE '%urgent%')
                   OR "id" IN (
                       SELECT "appointmentId"
                       FROM "Contact"
                       WHERE "appointmentId" IS NOT NULL
                         AND ("priority" = 'URGENT' OR "source" = 'URGENT_VISIT')
                   )
            """))
        except Exception as e:
            print(f"Non-critical backfill notice: {e}")

def downgrade() -> None:
    op.drop_index('Appointment_parentAppointmentId_idx', table_name='Appointment')
    op.drop_index('Appointment_category_idx', table_name='Appointment')
    op.drop_constraint('Appointment_parentAppointmentId_fkey', 'Appointment', type_='foreignkey')
    op.drop_column('Appointment', 'followUpNotes')
    op.drop_column('Appointment', 'parentAppointmentId')
    op.drop_column('Appointment', 'category')
    sa.Enum(name='AppointmentCategory').drop(op.get_bind(), checkfirst=True)

