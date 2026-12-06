import re
from typing import List, Optional, Tuple
from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import or_, and_
from sqlalchemy.orm import selectinload

from app.models import Patient, Appointment, Lead, AppointmentStatus
from app.schemas.search import (
    PatientSearchResult,
    AppointmentSearchResult,
    LeadSearchResult,
    UnifiedSearchResponse
)

def escape_like(query: str) -> str:
    """Escapes SQL LIKE wildcards to prevent wildcard injection."""
    return query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")

async def search_all(
    db: AsyncSession,
    query: str,
    doctor_id: Optional[UUID] = None,
    limit: int = 5
) -> UnifiedSearchResponse:
    clean_q = query.strip()
    if not clean_q or len(clean_q) < 2:
        return UnifiedSearchResponse(
            query=clean_q,
            patients=[],
            appointments=[],
            leads=[],
            total=0
        )

    escaped_term = f"%{escape_like(clean_q)}%"
    raw_digits = re.sub(r'\D', '', clean_q)

    # 1. Search Patients
    patient_conditions = [
        Patient.deletedAt.is_(None)
    ]
    patient_matchers = [
        Patient.fullName.ilike(escaped_term),
        Patient.phone.like(escaped_term),
        Patient.email.ilike(escaped_term),
        Patient.displayId.ilike(escaped_term)
    ]
    if raw_digits and len(raw_digits) >= 2:
        patient_matchers.append(Patient.phone.like(f"%{raw_digits}%"))

    patient_conditions.append(or_(*patient_matchers))

    patient_stmt = (
        select(Patient)
        .where(and_(*patient_conditions))
        .order_by(Patient.createdAt.desc(), Patient.id)
        .limit(limit)
    )
    patient_res = await db.execute(patient_stmt)
    patients_data = list(patient_res.scalars().all())

    patient_results = [
        PatientSearchResult(
            id=p.id,
            displayId=p.displayId,
            fullName=p.fullName,
            phone=p.phone,
            email=p.email
        )
        for p in patients_data
    ]

    # 2. Search Appointments
    appointment_conditions = [
        Appointment.deletedAt.is_(None)
    ]
    if doctor_id:
        appointment_conditions.append(Appointment.doctorId == doctor_id)

    appointment_matchers = [
        Appointment.treatment.ilike(escaped_term),
        Appointment.guestName.ilike(escaped_term),
        Appointment.guestPhone.like(escaped_term),
        Appointment.guestEmail.ilike(escaped_term),
        Patient.fullName.ilike(escaped_term),
        Patient.phone.like(escaped_term),
        Patient.displayId.ilike(escaped_term)
    ]
    if raw_digits and len(raw_digits) >= 2:
        appointment_matchers.append(Appointment.guestPhone.like(f"%{raw_digits}%"))
        appointment_matchers.append(Patient.phone.like(f"%{raw_digits}%"))

    appointment_conditions.append(or_(*appointment_matchers))

    appointment_stmt = (
        select(Appointment)
        .outerjoin(Patient, Appointment.patientId == Patient.id)
        .options(selectinload(Appointment.patient))
        .where(and_(*appointment_conditions))
        .order_by(Appointment.startsAt.desc(), Appointment.id)
        .limit(limit)
    )
    appointment_res = await db.execute(appointment_stmt)
    appointments_data = list(appointment_res.scalars().all())

    appointment_results = [
        AppointmentSearchResult(
            id=apt.id,
            treatment=apt.treatment,
            startsAt=apt.startsAt,
            status=apt.status.value if isinstance(apt.status, AppointmentStatus) else str(apt.status),
            patientName=(apt.patient.fullName if apt.patient else apt.guestName) or "Unknown",
            patientPhone=(apt.patient.phone if apt.patient else apt.guestPhone) or "",
            patientDisplayId=apt.patient.displayId if apt.patient else None
        )
        for apt in appointments_data
    ]

    # 3. Search Leads
    lead_conditions = [
        Lead.deletedAt.is_(None)
    ]
    lead_matchers = [
        Lead.name.ilike(escaped_term),
        Lead.phone.like(escaped_term),
        Lead.email.ilike(escaped_term),
        Lead.desiredTreatment.ilike(escaped_term)
    ]
    if raw_digits and len(raw_digits) >= 2:
        lead_matchers.append(Lead.phone.like(f"%{raw_digits}%"))

    lead_conditions.append(or_(*lead_matchers))

    lead_stmt = (
        select(Lead)
        .where(and_(*lead_conditions))
        .order_by(Lead.createdAt.desc(), Lead.id)
        .limit(limit)
    )
    lead_res = await db.execute(lead_stmt)
    leads_data = list(lead_res.scalars().all())

    lead_results = [
        LeadSearchResult(
            id=lead.id,
            name=lead.name,
            phone=lead.phone,
            email=lead.email,
            status=lead.status.value if hasattr(lead.status, 'value') else str(lead.status),
            desiredTreatment=lead.desiredTreatment
        )
        for lead in leads_data
    ]

    total_count = len(patient_results) + len(appointment_results) + len(lead_results)

    return UnifiedSearchResponse(
        query=clean_q,
        patients=patient_results,
        appointments=appointment_results,
        leads=lead_results,
        total=total_count
    )
