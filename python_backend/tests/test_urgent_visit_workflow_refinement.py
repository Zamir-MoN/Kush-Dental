import pytest
import uuid
from datetime import datetime, timezone, timedelta
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models import (
    Contact, ContactStatus, Priority, Source, Patient, Appointment, 
    AppointmentStatus, AppointmentCategory, Lead, LeadStatus
)
from app.schemas.patient import PatientCreate
from app.repositories import patient_repo

pytestmark = pytest.mark.asyncio

async def test_urgent_visit_contacted_to_cancelled_transition(
    client: AsyncClient,
    db_session: AsyncSession,
    staff_auth_headers: dict
):
    """
    Verifies that staff can transition an Urgent Visit contact from
    CONTACTED to CANCELLED with an outcome reason.
    """
    raw_num = str(uuid.uuid4().int)[:8]
    patient = await patient_repo.create(db_session, PatientCreate(
        fullName="Test Urgent Patient",
        email=f"urgent_{raw_num}@example.com",
        phone=f"+9198{raw_num}"
    ))
    await db_session.flush()

    contact = Contact(
        patientId=patient.id,
        status=ContactStatus.CONTACTED,
        priority=Priority.URGENT,
        source=Source.URGENT_VISIT,
        notes="Contacted patient, discussing urgency",
        updatedAt=datetime.now(timezone.utc)
    )
    db_session.add(contact)
    await db_session.commit()
    await db_session.refresh(contact)

    # 1. Transition to CANCELLED without outcome should fail (422)
    fail_res = await client.patch(
        f"/api/v1/contacts/{contact.id}/status",
        json={"status": "CANCELLED"},
        headers=staff_auth_headers
    )
    assert fail_res.status_code == 422

    # 2. Transition to CANCELLED with outcome should succeed (200)
    success_res = await client.patch(
        f"/api/v1/contacts/{contact.id}/status",
        json={"status": "CANCELLED", "outcome": "Patient chose home remedy; symptoms resolved"},
        headers=staff_auth_headers
    )
    assert success_res.status_code == 200
    data = success_res.json()
    assert data["status"] == "CANCELLED"
    assert data["outcome"] == "Patient chose home remedy; symptoms resolved"

async def test_create_appointment_with_urgent_visit_category_and_contact_link(
    client: AsyncClient,
    db_session: AsyncSession,
    staff_auth_headers: dict
):
    """
    Verifies that creating an appointment with category URGENT_VISIT:
    1. Sets category = URGENT_VISIT in the database.
    2. Links contact.appointmentId = appointment.id.
    3. Keeps the original contact status (e.g. CONTACTED) and does NOT mark it COMPLETED.
    """
    raw_num = str(uuid.uuid4().int)[:8]
    patient = await patient_repo.create(db_session, PatientCreate(
        fullName="Urgent Booking Patient",
        email=f"urgent_book_{raw_num}@example.com",
        phone=f"+9197{raw_num}"
    ))
    await db_session.flush()

    contact = Contact(
        patientId=patient.id,
        status=ContactStatus.CONTACTED,
        priority=Priority.URGENT,
        source=Source.URGENT_VISIT,
        notes="Called patient, agreed to urgent slot",
        updatedAt=datetime.now(timezone.utc)
    )
    db_session.add(contact)
    await db_session.commit()
    await db_session.refresh(contact)

    # Book urgent appointment
    now = datetime.now(timezone.utc) + timedelta(days=2)
    start_time = now.replace(hour=11, minute=0, second=0, microsecond=0)
    end_time = start_time + timedelta(minutes=30)

    apt_payload = {
        "patientId": str(patient.id),
        "treatment": "Urgent Root Canal Inspection",
        "category": "URGENT_VISIT",
        "contactId": str(contact.id),
        "startsAt": start_time.isoformat(),
        "endsAt": end_time.isoformat()
    }

    res = await client.post("/api/v1/appointments", json=apt_payload, headers=staff_auth_headers)
    assert res.status_code in (200, 201), res.text
    apt_data = res.json()
    assert apt_data["category"] == "URGENT_VISIT"

    # Verify Appointment in DB
    apt_id = uuid.UUID(apt_data["id"])
    apt_db = (await db_session.execute(select(Appointment).where(Appointment.id == apt_id))).scalar_one()
    assert apt_db.category == AppointmentCategory.URGENT_VISIT
    assert apt_db.patientId == patient.id

    # Verify Contact in DB:
    # - appointmentId is linked to apt.id
    # - status remains CONTACTED (NOT completed automatically)
    await db_session.refresh(contact)
    assert contact.appointmentId == apt_id
    assert contact.status == ContactStatus.CONTACTED

async def test_pending_requests_queue_visibility(
    client: AsyncClient,
    db_session: AsyncSession,
    staff_auth_headers: dict
):
    """
    Verifies that querying active urgent contacts with:
    status=OPEN&status=IN_PROGRESS&status=CONTACTED&status=CANCELLED
    returns requests in all 4 states, but excludes COMPLETED.
    """
    raw_num = str(uuid.uuid4().int)[:8]
    patient = await patient_repo.create(db_session, PatientCreate(
        fullName="Queue Patient",
        email=f"q_{raw_num}@example.com",
        phone=f"+9196{raw_num}"
    ))
    await db_session.flush()

    now = datetime.now(timezone.utc)
    c_open = Contact(patientId=patient.id, status=ContactStatus.OPEN, priority=Priority.URGENT, source=Source.URGENT_VISIT, updatedAt=now)
    c_prog = Contact(patientId=patient.id, status=ContactStatus.IN_PROGRESS, priority=Priority.URGENT, source=Source.URGENT_VISIT, updatedAt=now)
    c_contacted = Contact(patientId=patient.id, status=ContactStatus.CONTACTED, priority=Priority.URGENT, source=Source.URGENT_VISIT, updatedAt=now)
    c_cancelled = Contact(patientId=patient.id, status=ContactStatus.CANCELLED, outcome="Cancelled by user", priority=Priority.URGENT, source=Source.URGENT_VISIT, updatedAt=now)
    c_completed = Contact(patientId=patient.id, status=ContactStatus.COMPLETED, outcome="Resolved successfully", priority=Priority.URGENT, source=Source.URGENT_VISIT, updatedAt=now)

    db_session.add_all([c_open, c_prog, c_contacted, c_cancelled, c_completed])
    await db_session.commit()

    # Query active pending requests (OPEN, IN_PROGRESS, CONTACTED, CANCELLED)
    res = await client.get(
        "/api/v1/contacts?priority=URGENT&status=OPEN&status=IN_PROGRESS&status=CONTACTED&status=CANCELLED",
        headers=staff_auth_headers
    )
    assert res.status_code == 200
    returned_ids = {c["id"] for c in res.json()["data"]}

    assert str(c_open.id) in returned_ids
    assert str(c_prog.id) in returned_ids
    assert str(c_contacted.id) in returned_ids
    assert str(c_cancelled.id) in returned_ids
    assert str(c_completed.id) not in returned_ids
