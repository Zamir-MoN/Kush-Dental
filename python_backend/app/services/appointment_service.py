from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError, DBAPIError
from typing import Optional
from uuid import UUID
from app.models import AppointmentStatus, Appointment, AuditResult, AppointmentCategory
from app.schemas.appointment import AppointmentCreate, AppointmentUpdateStatus, AppointmentUpdate, FollowUpCreate
from app.repositories import appointment_repo, patient_repo, user_repo, audit_repo, contact_repo
from app.core.exceptions import ConflictException, NotFoundException, ValidationException

async def create_appointment(db: AsyncSession, apt_in: AppointmentCreate, actor_id: Optional[UUID]) -> Appointment:
    patient = None

    if apt_in.patient:
        # Manual patient creation workflow
        patient = await patient_repo.get_by_phone_and_name(db, apt_in.patient.phone, apt_in.patient.fullName)
        if not patient:
            from app.schemas.patient import PatientCreate
            try:
                # We use a nested transaction (SAVEPOINT) so that an IntegrityError
                # on concurrent creation doesn't poison the main transaction.
                async with db.begin_nested():
                    patient_in = PatientCreate(
                        fullName=apt_in.patient.fullName,
                        phone=apt_in.patient.phone,
                        email=apt_in.patient.email
                    )
                    patient = await patient_repo.create(db, patient_in)
            except IntegrityError:
                patient = await patient_repo.get_by_phone_and_name(db, apt_in.patient.phone, apt_in.patient.fullName)
                if not patient:
                    raise ConflictException("Failed to resolve patient during concurrent booking")
        apt_in.patientId = patient.id
    elif apt_in.patientId:
        patient = await patient_repo.get_by_id(db, apt_in.patientId)
        if not patient:
            raise NotFoundException("Patient", str(apt_in.patientId))
    else:
        raise ValidationException("Either patientId or new patient details must be provided.")

    if apt_in.doctorId:
        doctor = await user_repo.get_by_id(db, apt_in.doctorId)
        if not doctor:
            raise NotFoundException("User", str(apt_in.doctorId))
            
    # Auto-calculate endsAt if omitted from startsAt + duration
    if apt_in.endsAt is None and apt_in.startsAt is not None:
        from datetime import timedelta
        duration_minutes = 30
        if apt_in.treatment:
            t_lower = apt_in.treatment.lower()
            if "whitening" in t_lower:
                duration_minutes = 60
            elif "surgery" in t_lower or "extraction" in t_lower or "root canal" in t_lower:
                duration_minutes = 45
            elif "cbct" in t_lower or "scan" in t_lower or "x-ray" in t_lower:
                duration_minutes = 15
        apt_in.endsAt = apt_in.startsAt + timedelta(minutes=duration_minutes)

    if apt_in.endsAt <= apt_in.startsAt:
        raise ValidationException("Appointment endsAt must be after startsAt")

    # Parent appointment validation for follow-ups
    if getattr(apt_in, 'parentAppointmentId', None):
        parent_apt = await appointment_repo.get_by_id(db, apt_in.parentAppointmentId)
        if not parent_apt:
            raise NotFoundException("Appointment", str(apt_in.parentAppointmentId))
        if parent_apt.status != AppointmentStatus.COMPLETED:
            raise ValidationException("Follow-up can only be scheduled for a completed appointment.")
        if parent_apt.patientId and apt_in.patientId and parent_apt.patientId != apt_in.patientId:
            raise ValidationException("Follow-up appointment must belong to the same patient as the parent appointment.")
        apt_in.category = AppointmentCategory.FOLLOW_UP
    elif getattr(apt_in, 'category', None) == AppointmentCategory.GENERAL or not getattr(apt_in, 'category', None):
        if "urgent" in apt_in.treatment.lower():
            apt_in.category = AppointmentCategory.URGENT_VISIT

    try:
        apt = await appointment_repo.create(db, apt_in, AppointmentStatus.REQUESTED)
        apt.patient = patient
        if getattr(apt_in, 'parentAppointmentId', None):
            apt.parentAppointment = parent_apt
        await audit_repo.log_event(db, "APPOINTMENT_CREATED", "Appointment", AuditResult.SUCCESS, resource_id=apt.id, actor_id=actor_id)
        if getattr(apt_in, 'contactId', None):
            contact = await contact_repo.get_by_id_for_update(db, apt_in.contactId)
            if contact:
                contact.appointmentId = apt.id
                if not contact.patientId and apt.patientId:
                    contact.patientId = apt.patientId
        from app.services import notification_service
        await notification_service.notify_appointment_requested(db, apt)
        if apt.patientId:
            await notification_service.notify_patient_appointment_request(db, apt)
        await db.flush()
        return apt
    except IntegrityError as e:
        if "no_overlapping_appointments" in str(e) or "no_overlapping_patient_appointments" in str(e):
            raise ConflictException("The selected time slot overlaps with an existing appointment.")
        raise
    except DBAPIError as e:
        if "deadlock detected" in str(e).lower():
            # GiST index concurrent inserts can deadlock; treat as conflict
            raise ConflictException("The selected time slot overlaps with an existing appointment.")
        raise

async def update_appointment_status(db: AsyncSession, apt_id: UUID, status_update: AppointmentUpdateStatus, actor_id: UUID, doctor_id: Optional[UUID] = None) -> Appointment:
    apt = await appointment_repo.get_by_id_for_update(db, apt_id, doctor_id=doctor_id)
    if not apt:
        raise NotFoundException("Appointment", str(apt_id))
        
    current = apt.status
    target = status_update.status
    
    if current in (AppointmentStatus.CANCELLED, AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW):
        raise ConflictException(f"Cannot transition from terminal state {current.name}")
        
    valid = False
    if current == AppointmentStatus.REQUESTED:
        if target in (AppointmentStatus.CONFIRMED, AppointmentStatus.CANCELLED):
            valid = True
    elif current == AppointmentStatus.CONFIRMED:
        if target in (AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW):
            valid = True
            
    if not valid:
        raise ConflictException(f"Invalid transition from {current.name} to {target.name}")
        
    if target == AppointmentStatus.CANCELLED and (not status_update.cancellationReason or not status_update.cancellationReason.strip()):
        raise ValidationException("Cancellation reason is required when cancelling an appointment")
        
    apt = await appointment_repo.update_status(db, apt, target, status_update.cancellationReason.strip() if status_update.cancellationReason else None)
    
    # Audit logging
    action = f"APPOINTMENT_{target.name}"
    await audit_repo.log_event(db, action, "Appointment", AuditResult.SUCCESS, resource_id=apt.id, actor_id=actor_id)

    from app.services import notification_service
    if target == AppointmentStatus.CONFIRMED:
        if not apt.patientId and apt.guestPhone:
            from app.repositories import patient_repo
            matched_patient = await patient_repo.get_by_phone_and_name(db, apt.guestPhone, apt.guestName or "")
            if not matched_patient:
                phone_patients = await patient_repo.get_all_by_phone(db, apt.guestPhone)
                if len(phone_patients) == 1:
                    matched_patient = phone_patients[0]
            if matched_patient:
                apt.patientId = matched_patient.id
                apt.patient = matched_patient
                db.add(apt)
                await db.flush()
        await notification_service.notify_patient_appointment_confirmed(db, apt)
    elif target == AppointmentStatus.CANCELLED:
        if not apt.patientId and apt.guestPhone:
            from app.repositories import patient_repo
            matched_patient = await patient_repo.get_by_phone_and_name(db, apt.guestPhone, apt.guestName or "")
            if not matched_patient:
                phone_patients = await patient_repo.get_all_by_phone(db, apt.guestPhone)
                if len(phone_patients) == 1:
                    matched_patient = phone_patients[0]
            if matched_patient:
                apt.patientId = matched_patient.id
                apt.patient = matched_patient
                db.add(apt)
                await db.flush()
        await notification_service.notify_patient_appointment_cancelled(db, apt, status_update.cancellationReason)
    
    return apt

async def update_appointment(db: AsyncSession, apt_id: UUID, apt_update: AppointmentUpdate, actor_id: UUID, doctor_id: Optional[UUID] = None) -> Appointment:
    apt = await appointment_repo.get_by_id_for_update(db, apt_id, doctor_id=doctor_id)
    if not apt:
        raise NotFoundException("Appointment", str(apt_id))
        
    update_data = apt_update.model_dump(exclude_unset=True)
    if not update_data:
        return apt
        
    # Validation
    if "doctorId" in update_data and update_data["doctorId"]:
        doctor = await user_repo.get_by_id(db, update_data["doctorId"])
        if not doctor:
            raise NotFoundException("User", str(update_data["doctorId"]))
            
    new_starts_at = update_data.get("startsAt", apt.startsAt)
    if "startsAt" in update_data and "endsAt" not in update_data and apt.startsAt and apt.endsAt:
        old_duration = apt.endsAt - apt.startsAt
        new_ends_at = new_starts_at + old_duration
        update_data["endsAt"] = new_ends_at
    else:
        new_ends_at = update_data.get("endsAt", apt.endsAt)
    
    if new_ends_at <= new_starts_at:
        raise ValidationException("Appointment endsAt must be after startsAt")
        
    # Audit logging for specific changes
    if "startsAt" in update_data or "endsAt" in update_data:
        await audit_repo.log_event(db, "APPOINTMENT_RESCHEDULED", "Appointment", AuditResult.SUCCESS, resource_id=apt.id, actor_id=actor_id)
        from app.services import notification_service
        await notification_service.notify_patient_appointment_rescheduled(db, apt)
        
    if "doctorId" in update_data and update_data["doctorId"] != apt.doctorId:
        new_doc_id = update_data["doctorId"]
        await audit_repo.log_event(db, "APPOINTMENT_DOCTOR_CHANGED", "Appointment", AuditResult.SUCCESS, resource_id=apt.id, actor_id=actor_id)
        if new_doc_id is not None:
            from app.services import notification_service
            await notification_service.notify_appointment_assigned(db, apt, new_doc_id)

    if "treatment" in update_data and update_data["treatment"] != apt.treatment:
        await audit_repo.log_event(db, "APPOINTMENT_TREATMENT_CHANGED", "Appointment", AuditResult.SUCCESS, resource_id=apt.id, actor_id=actor_id)
        
    try:
        apt = await appointment_repo.update(db, apt, update_data)
        return apt
    except IntegrityError as e:
        if "no_overlapping_appointments" in str(e) or "no_overlapping_patient_appointments" in str(e):
            raise ConflictException("The selected time slot overlaps with an existing appointment.")
        raise
    except DBAPIError as e:
        if "deadlock detected" in str(e).lower():
            raise ConflictException("The selected time slot overlaps with an existing appointment.")
        raise

async def add_internal_note(db: AsyncSession, apt_id: UUID, note_text: str, actor_id: UUID, doctor_id: Optional[UUID] = None):
    from app.models import AppointmentNote
    apt = await appointment_repo.get_by_id(db, apt_id, doctor_id=doctor_id)
    if not apt:
        raise NotFoundException("Appointment", str(apt_id))
        
    from datetime import datetime, timezone
    note = AppointmentNote(
        appointmentId=apt_id,
        authorId=actor_id,
        note=note_text,
        updatedAt=datetime.now(timezone.utc)
    )
    db.add(note)
    
    await audit_repo.log_event(db, "APPOINTMENT_NOTE_ADDED", "Appointment", AuditResult.SUCCESS, resource_id=apt_id, actor_id=actor_id)
    await db.flush()
    # Need to load the author relation to return it properly
    from sqlalchemy.orm import selectinload
    from sqlalchemy.future import select
    stmt = select(AppointmentNote).where(AppointmentNote.id == note.id).options(selectinload(AppointmentNote.author))
    result = await db.execute(stmt)
    return result.scalar_one()

async def convert_appointment_to_patient(
    db: AsyncSession, 
    apt_id: UUID, 
    confirm_existing_family: bool = False,
    target_family_id: Optional[UUID] = None,
    current_user: Optional[object] = None,
    doctor_id: Optional[UUID] = None
) -> Appointment:
    from app.services import family_service
    from fastapi import HTTPException, status
    from datetime import datetime, timezone

    apt = await appointment_repo.get_by_id_for_update(db, apt_id, doctor_id=doctor_id)
    if not apt:
        raise NotFoundException("Appointment", str(apt_id))

    if apt.patientId is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail="Appointment is already associated with an existing patient."
        )

    if not apt.guestName or not apt.guestPhone:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, 
            detail="Appointment does not have guest contact details to create a patient."
        )

    actor_id = getattr(current_user, 'id', None)

    try:
        patient, family, outcome = await family_service.convert_patient_with_family(
            db,
            name=apt.guestName,
            phone=apt.guestPhone,
            email=apt.guestEmail,
            confirm_existing_family=confirm_existing_family,
            target_family_id=target_family_id,
            current_user=current_user
        )

        apt.patientId = patient.id
        apt.patient = patient
        apt.updatedAt = datetime.now(timezone.utc)
        db.add(apt)
        await db.flush()

        await audit_repo.log_event(db, "APPOINTMENT_CONVERTED", "Appointment", AuditResult.SUCCESS, actor_id=actor_id, resource_id=apt.id)
        await audit_repo.log_event(db, "PATIENT_CREATED", "Patient", AuditResult.SUCCESS, actor_id=actor_id, resource_id=patient.id)
        return apt
    except HTTPException:
        await db.rollback()
        raise
    except Exception as e:
        await audit_repo.log_event(db, "APPOINTMENT_CONVERTED", "Appointment", AuditResult.FAILURE, actor_id=actor_id, resource_id=apt.id)
        await db.rollback()
        raise e

async def delete_appointment(db: AsyncSession, appointment_id: UUID, actor_id: Optional[UUID]) -> Appointment:
    from app.models import Contact, AppointmentNote
    from sqlalchemy import update, select
    from datetime import datetime, timezone

    apt = await appointment_repo.get_by_id(db, appointment_id)
    if not apt:
        raise NotFoundException("Appointment", str(appointment_id))

    # Safely handle any linked Contact
    contact_res = await db.execute(
        select(Contact).where(Contact.appointmentId == appointment_id, Contact.deletedAt.is_(None))
    )
    linked_contacts = contact_res.scalars().all()
    for contact in linked_contacts:
        if contact.patientId is not None or contact.leadId is not None:
            contact.appointmentId = None
            contact.updatedAt = datetime.now(timezone.utc)
            db.add(contact)
        else:
            contact.deletedAt = datetime.now(timezone.utc)
            contact.updatedAt = datetime.now(timezone.utc)
            db.add(contact)

    # Soft-delete linked notes
    await db.execute(
        update(AppointmentNote)
        .where(AppointmentNote.appointmentId == appointment_id, AppointmentNote.deletedAt.is_(None))
        .values(deletedAt=datetime.now(timezone.utc), updatedAt=datetime.now(timezone.utc))
    )

    # Soft-delete appointment
    apt.deletedAt = datetime.now(timezone.utc)
    apt.updatedAt = datetime.now(timezone.utc)
    db.add(apt)
    await db.flush()

    await audit_repo.log_event(
        db=db,
        action="APPOINTMENT_DELETED",
        resource_type="Appointment",
        result=AuditResult.SUCCESS,
        actor_id=actor_id,
        resource_id=apt.id
    )
    return apt

async def schedule_follow_up(
    db: AsyncSession,
    parent_id: UUID,
    follow_up_in: FollowUpCreate,
    actor_id: Optional[UUID]
) -> Appointment:
    parent = await appointment_repo.get_by_id(db, parent_id)
    if not parent:
        raise NotFoundException("Appointment", str(parent_id))
    if parent.status != AppointmentStatus.COMPLETED:
        raise ValidationException("Follow-up can only be scheduled for a completed appointment.")
    if not parent.patientId:
        raise ValidationException("Cannot schedule a follow-up for an unassigned guest appointment. Please convert to patient first.")

    apt_in = AppointmentCreate(
        patientId=parent.patientId,
        doctorId=follow_up_in.doctorId or parent.doctorId,
        treatment=follow_up_in.treatment,
        category=AppointmentCategory.FOLLOW_UP,
        parentAppointmentId=parent.id,
        followUpNotes=follow_up_in.notes,
        startsAt=follow_up_in.startsAt,
        endsAt=follow_up_in.endsAt
    )
    return await create_appointment(db, apt_in, actor_id=actor_id)



