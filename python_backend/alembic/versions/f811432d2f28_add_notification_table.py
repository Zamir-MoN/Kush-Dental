"""add Notification table and NotificationType enum

Revision ID: f811432d2f28
Revises: f811432d2f27
Create Date: 2026-10-20 04:30:00.000000

"""
from alembic import op, context
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
import uuid

# revision identifiers, used by Alembic.
revision = 'f811432d2f28'
down_revision = 'f811432d2f27'
branch_labels = None
depends_on = None

def upgrade() -> None:
    # 1. Create NotificationType enum
    notification_type_enum = postgresql.ENUM('APPOINTMENT', 'URGENT', 'LEAD', 'FOLLOWUP', 'SYSTEM', name='NotificationType')
    notification_type_enum.create(op.get_bind(), checkfirst=True)

    # Reference existing Priority enum
    priority_enum = postgresql.ENUM('NORMAL', 'HIGH', 'URGENT', name='Priority', create_type=False)
    notif_type_col = postgresql.ENUM('APPOINTMENT', 'URGENT', 'LEAD', 'FOLLOWUP', 'SYSTEM', name='NotificationType', create_type=False)

    # 2. Create Notification table
    op.create_table(
        'Notification',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
        sa.Column('recipientId', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('type', notif_type_col, nullable=False),
        sa.Column('priority', priority_enum, nullable=False, server_default='NORMAL'),
        sa.Column('title', sa.Text(), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('link', sa.Text(), nullable=True),
        sa.Column('isRead', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('readAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('isDismissed', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('dismissedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.Column('idempotencyKey', sa.Text(), nullable=True),
        sa.Column('entityType', sa.Text(), nullable=True),
        sa.Column('entityId', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('createdAt', postgresql.TIMESTAMP(timezone=True, precision=3), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('updatedAt', postgresql.TIMESTAMP(timezone=True, precision=3), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('deletedAt', postgresql.TIMESTAMP(timezone=True, precision=3), nullable=True),
        sa.ForeignKeyConstraint(['recipientId'], ['User.id'], name='Notification_recipientId_fkey', onupdate='CASCADE', ondelete='CASCADE')
    )

    op.create_index('Notification_recipientId_idx', 'Notification', ['recipientId'], unique=False)
    op.create_index('Notification_isRead_idx', 'Notification', ['isRead'], unique=False)
    op.create_index('Notification_priority_idx', 'Notification', ['priority'], unique=False)
    op.create_index('Notification_type_idx', 'Notification', ['type'], unique=False)
    op.create_index('Notification_createdAt_idx', 'Notification', ['createdAt'], unique=False)
    op.create_index('Notification_idempotencyKey_key', 'Notification', ['idempotencyKey'], unique=True, postgresql_where=sa.text('"idempotencyKey" IS NOT NULL'))

    # 3. Seed initial notifications for active clinic staff for any existing open urgent visits / requested appointments
    if context.is_offline_mode():
        return

    connection = op.get_bind()
    try:
        users = connection.execute(sa.text('SELECT "id", "role" FROM "User" WHERE "deletedAt" IS NULL AND "role" IN (\'STAFF\', \'DOCTOR\')')).fetchall()
        if users:
            # Check for existing requested appointments
            req_apts = connection.execute(sa.text('SELECT "id", "treatment", "guestName", "startsAt" FROM "Appointment" WHERE "status" = \'REQUESTED\' AND "deletedAt" IS NULL ORDER BY "createdAt" DESC LIMIT 10')).fetchall()
            for apt in req_apts:
                guest = apt.guestName or 'Patient'
                treatment = apt.treatment or 'Consultation'
                for u in users:
                    notif_id = uuid.uuid4()
                    connection.execute(
                        sa.text('''
                            INSERT INTO "Notification" ("id", "recipientId", "type", "priority", "title", "message", "link", "idempotencyKey", "entityType", "entityId", "isRead", "isDismissed", "createdAt", "updatedAt")
                            VALUES (:id, :recipientId, 'APPOINTMENT'::"NotificationType", 'NORMAL'::"Priority", :title, :message, :link, :idemp, 'Appointment', :entityId, false, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                            ON CONFLICT DO NOTHING
                        '''),
                        {
                            "id": notif_id,
                            "recipientId": u.id,
                            "title": "New Appointment Request",
                            "message": f"{guest} requested booking for {treatment}.",
                            "link": f"/staff/appointments/{apt.id}",
                            "idemp": f"seed-apt-{apt.id}-{u.id}",
                            "entityId": apt.id
                        }
                    )

            # Check for existing open urgent contacts
            urgent_contacts = connection.execute(sa.text('SELECT "id", "notes", "createdAt" FROM "Contact" WHERE "priority" = \'URGENT\' AND "status" = \'OPEN\' AND "deletedAt" IS NULL LIMIT 5')).fetchall()
            for uc in urgent_contacts:
                msg = uc.notes or "Urgent patient visit requiring immediate clinical triage."
                for u in users:
                    notif_id = uuid.uuid4()
                    connection.execute(
                        sa.text('''
                            INSERT INTO "Notification" ("id", "recipientId", "type", "priority", "title", "message", "link", "idempotencyKey", "entityType", "entityId", "isRead", "isDismissed", "createdAt", "updatedAt")
                            VALUES (:id, :recipientId, 'URGENT'::"NotificationType", 'URGENT'::"Priority", 'Active Urgent Visit', :message, '/staff/urgent-visits', :idemp, 'Contact', :entityId, false, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                            ON CONFLICT DO NOTHING
                        '''),
                        {
                            "id": notif_id,
                            "recipientId": u.id,
                            "message": msg[:200],
                            "idemp": f"seed-urgent-{uc.id}-{u.id}",
                            "entityId": uc.id
                        }
                    )
    except Exception as e:
        print(f"Non-critical initial notification seeding notice: {e}")

def downgrade() -> None:
    op.drop_table('Notification')
    sa.Enum(name='NotificationType').drop(op.get_bind(), checkfirst=True)
