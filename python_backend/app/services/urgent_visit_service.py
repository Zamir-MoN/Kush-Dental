import re
from typing import Optional, Set
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from fastapi import HTTPException, status

from app.models import (
    Lead, Contact, ContactStatus, Appointment, AppointmentStatus, 
    Patient, Source, Priority, AppointmentCategory
)
from app.utils.phone import normalize_phone, canonicalize_phone, get_phone_lookup_variants

URGENT_VISIT_CONFLICT_CODE = "URGENT_VISIT_ALREADY_PENDING"
URGENT_VISIT_CONFLICT_MESSAGE = (
    "You already have an urgent visit request that has not been completed. "
    "Please contact our clinic staff for assistance before submitting another urgent visit request."
)

def normalize_email(email: Optional[str]) -> Optional[str]:
    """
    Normalizes an email address with trimming and case-insensitive lowercasing.
    Returns None if email is empty or whitespace-only.
    """
    if not email:
        return None
    cleaned = email.strip().lower()
    return cleaned if cleaned else None

def extract_phone_variants(phone: Optional[str]) -> Set[str]:
    """
    Extracts all canonical, formatted, and raw digit variants of a phone number
    to support cross-format duplicate matching. Returns empty set if phone is empty.
    """
    if not phone or not phone.strip():
        return set()
    raw = phone.strip()
    variants = set(get_phone_lookup_variants(raw))
    norm = normalize_phone(raw)
    if norm:
        variants.add(norm)
    canon = canonicalize_phone(raw)
    if canon:
        variants.add(canon)
    digits = re.sub(r'\D', '', raw)
    if digits:
        variants.add(digits)
    variants.add(raw)
    return {v for v in variants if v}

async def validate_no_active_urgent_visit(
    db: AsyncSession,
    phone: str,
    email: Optional[str]
) -> None:
    """
    Authoritatively checks the database for existing active Urgent Visit requests
    sharing the same normalized phone number OR email address.
    
    Rules:
    - Search only existing requests that represent an Urgent Visit (Source.URGENT_VISIT,
      Priority.URGENT, or urgent appointments). Regular appointments never block.
    - Exclude requests with exact statuses representing Complete (COMPLETED) or No Show (NO_SHOW).
    - Every other status (e.g. OPEN, IN_PROGRESS, CONTACTED, NEW, REQUESTED, CONFIRMED,
      CANCELLED, NO_RESPONSE) remains active and blocking.
    - Matches if phone matches OR email matches. Empty identifiers never match.
    - Locks the transaction on phone and email hashes to serialize concurrent submissions.
    - If a matching active request is found, raises HTTP 409 Conflict with URGENT_VISIT_ALREADY_PENDING.
    """
    norm_phone = normalize_phone(phone) if phone else ""
    submitted_phone_variants = extract_phone_variants(phone)
    norm_email = normalize_email(email)

    if not submitted_phone_variants and not norm_email:
        return

    # 1. Acquire transaction-level advisory locks to serialize concurrent submissions
    if norm_phone:
        try:
            await db.execute(
                text("SELECT pg_advisory_xact_lock(hashtext(:k))"),
                {"k": f"urgent_visit:phone:{norm_phone}"}
            )
        except Exception:
            pass

    if norm_email:
        try:
            await db.execute(
                text("SELECT pg_advisory_xact_lock(hashtext(:k))"),
                {"k": f"urgent_visit:email:{norm_email}"}
            )
        except Exception:
            pass

    # 2. Check Leads that represent an Urgent Visit
    lead_stmt = (
        select(Lead, Contact, Appointment)
        .outerjoin(Contact, (Contact.leadId == Lead.id) & (Contact.deletedAt.is_(None)))
        .outerjoin(
            Appointment,
            (
                (Contact.appointmentId == Appointment.id) |
                (
                    (Contact.patientId.is_not(None)) & 
                    (Contact.patientId == Appointment.patientId) & 
                    ((Appointment.category == AppointmentCategory.URGENT_VISIT) | Appointment.treatment.ilike("%urgent%"))
                )
            ) & (Appointment.deletedAt.is_(None))
        )
        .where(
            Lead.deletedAt.is_(None),
            (Lead.source == Source.URGENT_VISIT) | (Lead.priority == Priority.URGENT)
        )
    )
    lead_rows = (await db.execute(lead_stmt)).all()

    # Group rows by logical Lead request to evaluate the request as a whole
    leads_by_id = {}
    for lead, contact, appointment in lead_rows:
        lead_variants = extract_phone_variants(lead.phone)
        phone_matches = bool(submitted_phone_variants and lead_variants and (submitted_phone_variants & lead_variants))
        
        lead_email = normalize_email(lead.email)
        email_matches = bool(norm_email and lead_email and norm_email == lead_email)

        if phone_matches or email_matches:
            if lead.id not in leads_by_id:
                leads_by_id[lead.id] = {"lead": lead, "contacts": set(), "appointments": set()}
            if contact is not None:
                leads_by_id[lead.id]["contacts"].add(contact)
            if appointment is not None:
                leads_by_id[lead.id]["appointments"].add(appointment)

    for lead_id, req in leads_by_id.items():
        contacts = req["contacts"]
        appointments = req["appointments"]

        # Check if any associated record in this request has terminal Complete or No Show status
        has_completed_contact = any(c.status == ContactStatus.COMPLETED for c in contacts)
        has_completed_apt = any(a.status == AppointmentStatus.COMPLETED for a in appointments)
        has_noshow_apt = any(a.status == AppointmentStatus.NO_SHOW for a in appointments)

        # Check if there is an in-progress appointment
        has_active_apt = any(a.status in (AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED) for a in appointments)

        if (has_completed_contact or has_completed_apt or has_noshow_apt) and not has_active_apt:
            continue  # This logical request is resolved as Complete or No Show

        # If not resolved, this urgent request is still active and blocking
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": URGENT_VISIT_CONFLICT_CODE,
                "message": URGENT_VISIT_CONFLICT_MESSAGE
            }
        )

    # 3. Check Contacts representing Urgent Visits that are not linked to a Lead (e.g. direct patient contacts)
    contact_stmt = (
        select(Contact, Patient, Appointment)
        .outerjoin(Patient, (Contact.patientId == Patient.id) & (Patient.deletedAt.is_(None)))
        .outerjoin(
            Appointment,
            (
                (Contact.appointmentId == Appointment.id) |
                (
                    (Contact.patientId.is_not(None)) & 
                    (Contact.patientId == Appointment.patientId) & 
                    ((Appointment.category == AppointmentCategory.URGENT_VISIT) | Appointment.treatment.ilike("%urgent%"))
                )
            ) & (Appointment.deletedAt.is_(None))
        )
        .where(
            Contact.deletedAt.is_(None),
            Contact.leadId.is_(None),
            (Contact.source == Source.URGENT_VISIT) | (Contact.priority == Priority.URGENT)
        )
    )
    contact_rows = (await db.execute(contact_stmt)).all()

    contacts_by_id = {}
    for contact, patient, appointment in contact_rows:
        contact_phones: Set[str] = set()
        contact_emails: Set[str] = set()
        if patient:
            contact_phones.update(extract_phone_variants(patient.phone))
            if patient.email:
                contact_emails.add(normalize_email(patient.email))
        if appointment:
            if appointment.guestPhone:
                contact_phones.update(extract_phone_variants(appointment.guestPhone))
            if appointment.guestEmail:
                contact_emails.add(normalize_email(appointment.guestEmail))

        phone_matches = bool(submitted_phone_variants and contact_phones and (submitted_phone_variants & contact_phones))
        email_matches = bool(norm_email and any(e == norm_email for e in contact_emails if e))

        if phone_matches or email_matches:
            if contact.id not in contacts_by_id:
                contacts_by_id[contact.id] = {"contact": contact, "appointments": set()}
            if appointment is not None:
                contacts_by_id[contact.id]["appointments"].add(appointment)

    for contact_id, req in contacts_by_id.items():
        contact = req["contact"]
        appointments = req["appointments"]

        has_completed_contact = contact.status == ContactStatus.COMPLETED
        has_completed_apt = any(a.status == AppointmentStatus.COMPLETED for a in appointments)
        has_noshow_apt = any(a.status == AppointmentStatus.NO_SHOW for a in appointments)
        has_active_apt = any(a.status in (AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED) for a in appointments)

        if (has_completed_contact or has_completed_apt or has_noshow_apt) and not has_active_apt:
            continue

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": URGENT_VISIT_CONFLICT_CODE,
                "message": URGENT_VISIT_CONFLICT_MESSAGE
            }
        )

    # 4. Check standalone Appointments that explicitly represent Urgent Visits (e.g. treatment has 'urgent')
    # Regular appointments (e.g. 'Consultation', 'Dental Cleaning') are excluded and will NOT block!
    appointment_stmt = (
        select(Appointment, Patient)
        .outerjoin(Patient, (Appointment.patientId == Patient.id) & (Patient.deletedAt.is_(None)))
        .where(
            Appointment.deletedAt.is_(None),
            (Appointment.category == AppointmentCategory.URGENT_VISIT) | Appointment.treatment.ilike("%urgent%")
        )
    )
    apt_rows = (await db.execute(appointment_stmt)).all()

    for appointment, patient in apt_rows:
        apt_phones: Set[str] = set()
        apt_emails: Set[str] = set()
        if appointment.guestPhone:
            apt_phones.update(extract_phone_variants(appointment.guestPhone))
        if appointment.guestEmail:
            apt_emails.add(normalize_email(appointment.guestEmail))
        if patient:
            apt_phones.update(extract_phone_variants(patient.phone))
            if patient.email:
                apt_emails.add(normalize_email(patient.email))

        phone_matches = bool(submitted_phone_variants and apt_phones and (submitted_phone_variants & apt_phones))
        email_matches = bool(norm_email and any(e == norm_email for e in apt_emails if e))

        if phone_matches or email_matches:
            if appointment.status in (AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW):
                continue

            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": URGENT_VISIT_CONFLICT_CODE,
                    "message": URGENT_VISIT_CONFLICT_MESSAGE
                }
            )
