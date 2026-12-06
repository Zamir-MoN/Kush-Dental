from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from uuid import UUID
from typing import Optional, List, Tuple
from app.models import Notification, NotificationType, Priority, Role, User, Appointment, Lead, Contact
from app.repositories import notification_repo
from app.core.exceptions import NotFoundException
from app.utils.logger import logger

async def get_eligible_recipients(
    db: AsyncSession,
    roles: List[Role]
) -> List[User]:
    result = await db.execute(
        select(User).where(
            User.deletedAt.is_(None),
            User.role.in_(roles)
        )
    )
    return list(result.scalars().all())

async def notify_user(
    db: AsyncSession,
    user_id: UUID,
    type: NotificationType,
    title: str,
    message: str,
    priority: Priority = Priority.NORMAL,
    link: Optional[str] = None,
    event_key: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[UUID] = None
) -> Optional[Notification]:
    idempotency_key = f"{event_key}:{user_id}" if event_key else None
    return await notification_repo.create(
        db=db,
        recipient_id=user_id,
        type=type,
        priority=priority,
        title=title,
        message=message,
        link=link,
        idempotency_key=idempotency_key,
        entity_type=entity_type,
        entity_id=entity_id
    )

async def notify_roles(
    db: AsyncSession,
    roles: List[Role],
    type: NotificationType,
    title: str,
    message: str,
    priority: Priority = Priority.NORMAL,
    link: Optional[str] = None,
    event_key: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[UUID] = None
) -> List[Notification]:
    recipients = await get_eligible_recipients(db, roles)
    created: List[Notification] = []
    for user in recipients:
        notif = await notify_user(
            db=db,
            user_id=user.id,
            type=type,
            title=title,
            message=message,
            priority=priority,
            link=link,
            event_key=event_key,
            entity_type=entity_type,
            entity_id=entity_id
        )
        if notif:
            created.append(notif)
    return created

async def notify_appointment_requested(
    db: AsyncSession,
    apt: Appointment
) -> List[Notification]:
    patient_name = "Patient"
    if hasattr(apt, 'patient') and apt.patient and getattr(apt.patient, 'fullName', None):
        patient_name = apt.patient.fullName
    elif getattr(apt, 'patientId', None):
        from app.repositories import patient_repo
        p = await patient_repo.get_by_id(db, apt.patientId)
        if p and p.fullName:
            patient_name = p.fullName
    elif apt.guestName:
        patient_name = apt.guestName

    treatment = apt.treatment or "Consultation"
    title = "New Appointment Request"
    message = f"{patient_name} requested booking for {treatment}."
    link = f"/staff/appointments/{apt.id}"
    event_key = f"notif-apt-req-{apt.id}"

    # If assigned to a specific doctor, notify that doctor and all staff
    if apt.doctorId:
        staff_users = await get_eligible_recipients(db, [Role.STAFF])
        user_ids = {apt.doctorId} | {u.id for u in staff_users}
        notifications = []
        for uid in user_ids:
            n = await notify_user(
                db=db,
                user_id=uid,
                type=NotificationType.APPOINTMENT,
                title=title,
                message=message,
                priority=Priority.NORMAL,
                link=link,
                event_key=event_key,
                entity_type="Appointment",
                entity_id=apt.id
            )
            if n:
                notifications.append(n)
        return notifications
    else:
        # Unassigned appointment: notify STAFF only for triage
        return await notify_roles(
            db=db,
            roles=[Role.STAFF],
            type=NotificationType.APPOINTMENT,
            title=title,
            message=message,
            priority=Priority.NORMAL,
            link=link,
            event_key=event_key,
            entity_type="Appointment",
            entity_id=apt.id
        )

async def notify_appointment_assigned(
    db: AsyncSession,
    apt: Appointment,
    doctor_id: UUID
) -> Optional[Notification]:
    patient_name = "Patient"
    if hasattr(apt, 'patient') and apt.patient and getattr(apt.patient, 'fullName', None):
        patient_name = apt.patient.fullName
    elif getattr(apt, 'patientId', None):
        from app.repositories import patient_repo
        p = await patient_repo.get_by_id(db, apt.patientId)
        if p and p.fullName:
            patient_name = p.fullName
    elif apt.guestName:
        patient_name = apt.guestName

    treatment = apt.treatment or "Consultation"
    title = "Appointment Assigned"
    message = f"You have been assigned to {patient_name} for {treatment}."
    link = f"/staff/appointments/{apt.id}"
    event_key = f"notif-apt-assigned-{apt.id}-{doctor_id}"

    return await notify_user(
        db=db,
        user_id=doctor_id,
        type=NotificationType.APPOINTMENT,
        title=title,
        message=message,
        priority=Priority.NORMAL,
        link=link,
        event_key=event_key,
        entity_type="Appointment",
        entity_id=apt.id
    )

async def notify_urgent_visit(
    db: AsyncSession,
    lead: Lead,
    contact: Optional[Contact] = None,
    problem_description: Optional[str] = None
) -> List[Notification]:
    patient_name = lead.name or "Urgent Patient"
    desc = problem_description or (lead.notes or "Urgent visit triage needed.")
    title = "Active Urgent Visit"
    message = f"Urgent visit requested by {patient_name}: {desc[:120]}"
    link = "/staff/urgent-visits"
    event_key = f"notif-urgent-lead-{lead.id}"

    return await notify_roles(
        db=db,
        roles=[Role.STAFF, Role.DOCTOR],
        type=NotificationType.URGENT,
        title=title,
        message=message,
        priority=Priority.URGENT,
        link=link,
        event_key=event_key,
        entity_type="Lead",
        entity_id=lead.id
    )

async def notify_new_lead(
    db: AsyncSession,
    lead: Lead
) -> List[Notification]:
    name = lead.name or "Prospective Patient"
    treatment = lead.desiredTreatment or "General Inquiry"
    title = "New Patient Lead"
    message = f"Inquiry received from {name} ({treatment})."
    link = "/staff/leads"
    event_key = f"notif-lead-{lead.id}"

    return await notify_roles(
        db=db,
        roles=[Role.STAFF],
        type=NotificationType.LEAD,
        title=title,
        message=message,
        priority=Priority.NORMAL,
        link=link,
        event_key=event_key,
        entity_type="Lead",
        entity_id=lead.id
    )

async def notify_urgent_contact(
    db: AsyncSession,
    contact: Contact
) -> List[Notification]:
    notes = contact.notes or "Urgent patient triage required."
    title = "Active Urgent Visit"
    message = f"Urgent contact update: {notes[:120]}"
    link = "/staff/urgent-visits"
    event_key = f"notif-urgent-contact-{contact.id}"

    return await notify_roles(
        db=db,
        roles=[Role.STAFF, Role.DOCTOR],
        type=NotificationType.URGENT,
        title=title,
        message=message,
        priority=Priority.URGENT,
        link=link,
        event_key=event_key,
        entity_type="Contact",
        entity_id=contact.id
    )

async def get_user_notifications(
    db: AsyncSession,
    user: User,
    tab: str = 'ALL',
    skip: int = 0,
    limit: int = 50
) -> Tuple[List[Notification], int, int, int, int]:
    return await notification_repo.get_user_notifications(
        db=db,
        recipient_id=user.id,
        tab=tab,
        skip=skip,
        limit=limit
    )

async def get_notification_counts(
    db: AsyncSession,
    user: User
) -> Tuple[int, int, int]:
    return await notification_repo.get_notification_counts(
        db=db,
        recipient_id=user.id
    )

async def get_unread_count(
    db: AsyncSession,
    user: User
) -> int:
    return await notification_repo.get_unread_count(
        db=db,
        recipient_id=user.id
    )

async def mark_as_read(
    db: AsyncSession,
    user: User,
    notification_id: UUID
) -> Notification:
    notif = await notification_repo.mark_as_read(
        db=db,
        notification_id=notification_id,
        recipient_id=user.id
    )
    if not notif:
        raise NotFoundException("Notification", str(notification_id))
    return notif

async def mark_all_as_read(
    db: AsyncSession,
    user: User
) -> int:
    return await notification_repo.mark_all_as_read(
        db=db,
        recipient_id=user.id
    )

async def dismiss_notification(
    db: AsyncSession,
    user: User,
    notification_id: UUID
) -> Notification:
    notif = await notification_repo.dismiss(
        db=db,
        notification_id=notification_id,
        recipient_id=user.id
    )
    if not notif:
        raise NotFoundException("Notification", str(notification_id))
    return notif


# --- Patient Appointment Lifecycle Notification Dispatchers ---

async def notify_patient_appointment_request(
    db: AsyncSession,
    apt: Appointment
) -> Optional[Notification]:
    if not apt.patientId:
        return None
    treatment = apt.treatment or "Consultation"
    title = "Appointment Request Received"
    message = f"Your appointment request for {treatment} has been received and is being processed by our front desk."
    link = "/portal/profile"
    event_key = f"patient-notif-apt-req-{apt.id}"
    return await notification_repo.create_patient_notification(
        db=db,
        patient_id=apt.patientId,
        type=NotificationType.APPOINTMENT,
        title=title,
        message=message,
        priority=Priority.NORMAL,
        link=link,
        idempotency_key=event_key,
        entity_type="Appointment",
        entity_id=apt.id
    )

async def notify_patient_appointment_confirmed(
    db: AsyncSession,
    apt: Appointment
) -> Optional[Notification]:
    if not apt.patientId:
        return None
    treatment = apt.treatment or "Consultation"
    title = "Appointment Confirmed"
    message = f"Your appointment for {treatment} has been confirmed. We look forward to seeing you!"
    link = "/portal/profile"
    event_key = f"patient-notif-apt-confirmed-{apt.id}"
    return await notification_repo.create_patient_notification(
        db=db,
        patient_id=apt.patientId,
        type=NotificationType.APPOINTMENT,
        title=title,
        message=message,
        priority=Priority.NORMAL,
        link=link,
        idempotency_key=event_key,
        entity_type="Appointment",
        entity_id=apt.id
    )

async def notify_patient_appointment_rescheduled(
    db: AsyncSession,
    apt: Appointment
) -> Optional[Notification]:
    if not apt.patientId:
        return None
    treatment = apt.treatment or "Consultation"
    title = "Appointment Rescheduled"
    message = f"Your appointment for {treatment} has been rescheduled."
    link = "/portal/profile"
    timestamp_key = int(apt.startsAt.timestamp()) if apt.startsAt else int(datetime.now(timezone.utc).timestamp())
    event_key = f"patient-notif-apt-rescheduled-{apt.id}-{timestamp_key}"
    return await notification_repo.create_patient_notification(
        db=db,
        patient_id=apt.patientId,
        type=NotificationType.APPOINTMENT,
        title=title,
        message=message,
        priority=Priority.NORMAL,
        link=link,
        idempotency_key=event_key,
        entity_type="Appointment",
        entity_id=apt.id
    )

async def notify_patient_appointment_cancelled(
    db: AsyncSession,
    apt: Appointment,
    cancellation_reason: Optional[str] = None
) -> Optional[Notification]:
    if not apt.patientId:
        return None
    treatment = apt.treatment or "Consultation"
    title = "Appointment Cancelled"
    reason_text = f" Reason: {cancellation_reason}" if cancellation_reason else ""
    message = f"Your appointment for {treatment} has been cancelled.{reason_text}"
    link = "/portal/profile"
    event_key = f"patient-notif-apt-cancelled-{apt.id}"
    return await notification_repo.create_patient_notification(
        db=db,
        patient_id=apt.patientId,
        type=NotificationType.APPOINTMENT,
        title=title,
        message=message,
        priority=Priority.HIGH,
        link=link,
        idempotency_key=event_key,
        entity_type="Appointment",
        entity_id=apt.id
    )

