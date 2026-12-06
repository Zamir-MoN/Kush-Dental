import pytest
import uuid
from datetime import datetime, timezone, timedelta
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Role, AppointmentStatus, AppointmentCategory
from app.schemas.appointment import AppointmentCreate, AppointmentUpdate
from app.services.appointment_service import create_appointment, update_appointment
from app.core.exceptions import ValidationException, ConflictException
from app.repositories import user_repo, patient_repo
from app.schemas.user import UserCreate
from app.schemas.patient import PatientCreate

import pytest_asyncio

@pytest_asyncio.fixture
async def setup_data(db_session: AsyncSession):
    doc = await user_repo.create(db_session, UserCreate(email=f"doc_{uuid.uuid4().hex[:8]}@test.com", role=Role.DOCTOR, password="pass"), "hash")
    pat = await patient_repo.create(db_session, PatientCreate(fullName="Auto Calc Patient", phone=f"+9198{str(uuid.uuid4().int)[:8]}"))
    return doc, pat

@pytest.mark.asyncio
async def test_appointment_auto_calculates_ends_at_when_omitted(db_session: AsyncSession, setup_data):
    doc, pat = setup_data
    now = datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc)
    
    # Create without endsAt
    apt_in = AppointmentCreate(
        patientId=pat.id,
        doctorId=doc.id,
        treatment="Routine Dental Checkup",
        category=AppointmentCategory.GENERAL,
        startsAt=now,
        endsAt=None
    )
    
    apt = await create_appointment(db_session, apt_in, actor_id=doc.id)
    assert apt.id is not None
    assert apt.startsAt == now
    # Default duration is 30 minutes
    assert apt.endsAt == now + timedelta(minutes=30)

@pytest.mark.asyncio
async def test_appointment_auto_calculates_whitening_duration(db_session: AsyncSession, setup_data):
    doc, pat = setup_data
    now = datetime(2026, 12, 1, 11, 0, tzinfo=timezone.utc)
    
    apt_in = AppointmentCreate(
        patientId=pat.id,
        doctorId=doc.id,
        treatment="Laser Teeth Whitening",
        category=AppointmentCategory.GENERAL,
        startsAt=now,
        endsAt=None
    )
    
    apt = await create_appointment(db_session, apt_in, actor_id=doc.id)
    assert apt.id is not None
    # Whitening is 60 minutes
    assert apt.endsAt == now + timedelta(minutes=60)

@pytest.mark.asyncio
async def test_appointment_auto_calculates_root_canal_duration(db_session: AsyncSession, setup_data):
    doc, pat = setup_data
    now = datetime(2026, 12, 1, 12, 30, tzinfo=timezone.utc)
    
    apt_in = AppointmentCreate(
        patientId=pat.id,
        doctorId=doc.id,
        treatment="Root Canal Therapy",
        category=AppointmentCategory.GENERAL,
        startsAt=now,
        endsAt=None
    )
    
    apt = await create_appointment(db_session, apt_in, actor_id=doc.id)
    assert apt.id is not None
    # Root Canal is 45 minutes
    assert apt.endsAt == now + timedelta(minutes=45)

@pytest.mark.asyncio
async def test_appointment_validation_exception_on_invalid_ends_at(db_session: AsyncSession, setup_data):
    doc, pat = setup_data
    now = datetime(2026, 12, 1, 14, 0, tzinfo=timezone.utc)
    
    apt_in = AppointmentCreate(
        patientId=pat.id,
        doctorId=doc.id,
        treatment="Invalid Time Check",
        category=AppointmentCategory.GENERAL,
        startsAt=now,
        endsAt=now - timedelta(minutes=15)
    )
    
    with pytest.raises(ValidationException) as exc:
        await create_appointment(db_session, apt_in, actor_id=doc.id)
    assert "after startsAt" in str(exc.value)

@pytest.mark.asyncio
async def test_update_appointment_reschedule_preserves_duration(db_session: AsyncSession, setup_data):
    doc, pat = setup_data
    start1 = datetime(2026, 12, 2, 9, 0, tzinfo=timezone.utc)
    end1 = datetime(2026, 12, 2, 9, 45, tzinfo=timezone.utc) # 45 mins
    
    apt_in = AppointmentCreate(
        patientId=pat.id,
        doctorId=doc.id,
        treatment="Custom Duration Review",
        category=AppointmentCategory.GENERAL,
        startsAt=start1,
        endsAt=end1
    )
    apt = await create_appointment(db_session, apt_in, actor_id=doc.id)
    
    # Reschedule by providing only startsAt
    start2 = datetime(2026, 12, 2, 14, 0, tzinfo=timezone.utc)
    update_in = AppointmentUpdate(startsAt=start2)
    updated = await update_appointment(db_session, apt.id, update_in, actor_id=doc.id)
    
    assert updated.startsAt == start2
    # Preserves 45 minutes duration
    assert updated.endsAt == start2 + timedelta(minutes=45)
