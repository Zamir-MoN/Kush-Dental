import pytest
import uuid
from httpx import AsyncClient
from datetime import datetime, timezone, timedelta
from app.models import Role, AppointmentStatus, AppointmentCategory, Appointment
from app.schemas.user import UserCreate
from app.schemas.patient import PatientCreate
from app.schemas.appointment import AppointmentCreate, FollowUpCreate, AppointmentUpdateStatus
from app.repositories import user_repo, patient_repo, appointment_repo
from app.services import appointment_service
from app.core.exceptions import NotFoundException, ValidationException, ConflictException

import pytest_asyncio
pytestmark = pytest.mark.asyncio

@pytest_asyncio.fixture
async def setup_clinical_data(db_session):
    doc1 = await user_repo.create(db_session, UserCreate(email=f"doc1_{uuid.uuid4()}@test.com", role=Role.DOCTOR, password="pass"), "hash")
    doc2 = await user_repo.create(db_session, UserCreate(email=f"doc2_{uuid.uuid4()}@test.com", role=Role.DOCTOR, password="pass"), "hash")
    pat1 = await patient_repo.create(db_session, PatientCreate(fullName="Sameem Patient", phone=f"987{str(uuid.uuid4().int)[:7]}", email="sameem@test.com"))
    pat2 = await patient_repo.create(db_session, PatientCreate(fullName="Other Patient", phone=f"986{str(uuid.uuid4().int)[:7]}", email="other@test.com"))
    await db_session.commit()
    return doc1, doc2, pat1, pat2

async def test_appointment_category_assignment_and_default(db_session, setup_clinical_data):
    doc1, _, pat1, _ = setup_clinical_data
    now = datetime.now(timezone.utc) + timedelta(days=2)
    
    # 1. General appointment
    apt_gen = await appointment_service.create_appointment(
        db_session,
        AppointmentCreate(
            patientId=pat1.id, doctorId=doc1.id, treatment="General Consultation",
            startsAt=now, endsAt=now + timedelta(hours=1)
        ),
        actor_id=doc1.id
    )
    assert apt_gen.category == AppointmentCategory.GENERAL

    # 2. Urgent visit appointment (treatment contains urgent)
    now_urgent = now + timedelta(days=1)
    apt_urg = await appointment_service.create_appointment(
        db_session,
        AppointmentCreate(
            patientId=pat1.id, doctorId=doc1.id, treatment="Urgent Toothache Relief",
            startsAt=now_urgent, endsAt=now_urgent + timedelta(hours=1)
        ),
        actor_id=doc1.id
    )
    assert apt_urg.category == AppointmentCategory.URGENT_VISIT

async def test_follow_up_eligibility_and_validation(db_session, setup_clinical_data):
    doc1, doc2, pat1, pat2 = setup_clinical_data
    now = datetime.now(timezone.utc) + timedelta(days=5)

    # 1. Create appointment in REQUESTED status
    apt = await appointment_service.create_appointment(
        db_session,
        AppointmentCreate(
            patientId=pat1.id, doctorId=doc1.id, treatment="Root Canal",
            startsAt=now, endsAt=now + timedelta(hours=1)
        ),
        actor_id=doc1.id
    )

    # Attempt follow-up while still REQUESTED -> MUST FAIL
    fu_time = now + timedelta(days=7)
    with pytest.raises(ValidationException) as exc:
        await appointment_service.schedule_follow_up(
            db_session,
            parent_id=apt.id,
            follow_up_in=FollowUpCreate(
                treatment="Crown Placement",
                startsAt=fu_time,
                endsAt=fu_time + timedelta(hours=1),
                notes="Check healing before crowning"
            ),
            actor_id=doc1.id
        )
    assert "completed" in exc.value.message.lower()

    # Move to CONFIRMED -> Still cannot schedule follow-up
    await appointment_service.update_appointment_status(
        db_session, apt.id, AppointmentUpdateStatus(status=AppointmentStatus.CONFIRMED), actor_id=doc1.id
    )
    with pytest.raises(ValidationException):
        await appointment_service.schedule_follow_up(
            db_session,
            parent_id=apt.id,
            follow_up_in=FollowUpCreate(
                treatment="Crown Placement",
                startsAt=fu_time,
                endsAt=fu_time + timedelta(hours=1)
            ),
            actor_id=doc1.id
        )

    # Move to COMPLETED -> Scheduling follow-up succeeds!
    await appointment_service.update_appointment_status(
        db_session, apt.id, AppointmentUpdateStatus(status=AppointmentStatus.COMPLETED), actor_id=doc1.id
    )
    await db_session.commit()

    follow_up = await appointment_service.schedule_follow_up(
        db_session,
        parent_id=apt.id,
        follow_up_in=FollowUpCreate(
            treatment="Crown Placement",
            doctorId=doc2.id,
            startsAt=fu_time,
            endsAt=fu_time + timedelta(hours=1),
            notes="Checked canals, healing well"
        ),
        actor_id=doc1.id
    )
    await db_session.commit()

    assert follow_up.id is not None
    assert follow_up.category == AppointmentCategory.FOLLOW_UP
    assert follow_up.parentAppointmentId == apt.id
    assert follow_up.followUpNotes == "Checked canals, healing well"
    assert follow_up.patientId == pat1.id
    assert follow_up.doctorId == doc2.id

async def test_cross_patient_follow_up_rejected(db_session, setup_clinical_data):
    doc1, _, pat1, pat2 = setup_clinical_data
    now = datetime.now(timezone.utc) + timedelta(days=10)

    # Completed appointment for Pat1
    apt1 = await appointment_service.create_appointment(
        db_session,
        AppointmentCreate(
            patientId=pat1.id, doctorId=doc1.id, treatment="Filling",
            startsAt=now, endsAt=now + timedelta(hours=1)
        ),
        actor_id=doc1.id
    )
    await appointment_service.update_appointment_status(
        db_session, apt1.id, AppointmentUpdateStatus(status=AppointmentStatus.CONFIRMED), actor_id=doc1.id
    )
    await appointment_service.update_appointment_status(
        db_session, apt1.id, AppointmentUpdateStatus(status=AppointmentStatus.COMPLETED), actor_id=doc1.id
    )
    await db_session.commit()

    # Attempt to create follow-up for Pat2 pointing to Pat1's completed appointment -> MUST FAIL
    fu_time = now + timedelta(days=3)
    with pytest.raises(ValidationException) as exc:
        await appointment_service.create_appointment(
            db_session,
            AppointmentCreate(
                patientId=pat2.id,
                doctorId=doc1.id,
                treatment="Checkup",
                parentAppointmentId=apt1.id,
                startsAt=fu_time,
                endsAt=fu_time + timedelta(hours=1)
            ),
            actor_id=doc1.id
        )
    assert "same patient" in exc.value.message.lower()

async def test_follow_up_relationship_navigation(client: AsyncClient, staff_auth_headers: dict, db_session, setup_clinical_data):
    doc1, _, pat1, _ = setup_clinical_data
    now = datetime.now(timezone.utc) + timedelta(days=15)

    # 1. Create parent appointment and mark completed
    apt = await appointment_service.create_appointment(
        db_session,
        AppointmentCreate(
            patientId=pat1.id, doctorId=doc1.id, treatment="Wisdom Tooth Extraction",
            category=AppointmentCategory.URGENT_VISIT,
            startsAt=now, endsAt=now + timedelta(hours=1)
        ),
        actor_id=doc1.id
    )
    await appointment_service.update_appointment_status(
        db_session, apt.id, AppointmentUpdateStatus(status=AppointmentStatus.CONFIRMED), actor_id=doc1.id
    )
    await appointment_service.update_appointment_status(
        db_session, apt.id, AppointmentUpdateStatus(status=AppointmentStatus.COMPLETED), actor_id=doc1.id
    )
    await db_session.commit()

    # 2. Schedule follow-up via API
    fu_time = now + timedelta(days=7)
    res = await client.post(
        f"/api/v1/appointments/{apt.id}/follow-up",
        headers=staff_auth_headers,
        json={
            "startsAt": fu_time.isoformat(),
            "endsAt": (fu_time + timedelta(hours=1)).isoformat(),
            "treatment": "Suture Removal",
            "doctorId": str(doc1.id),
            "notes": "Inspect surgical site and remove stitches."
        }
    )
    assert res.status_code == 201, res.text
    fu_data = res.json()
    fu_id = fu_data["id"]
    assert fu_data["category"] == "FOLLOW_UP"
    assert fu_data["parentAppointmentId"] == str(apt.id)
    assert fu_data["followUpNotes"] == "Inspect surgical site and remove stitches."

    # 3. Retrieve follow-up detail: MUST contain parentAppointment details
    res_fu = await client.get(f"/api/v1/appointments/{fu_id}", headers=staff_auth_headers)
    assert res_fu.status_code == 200
    fu_detail = res_fu.json()
    assert fu_detail["parentAppointment"] is not None
    assert fu_detail["parentAppointment"]["id"] == str(apt.id)
    assert fu_detail["parentAppointment"]["category"] == "URGENT_VISIT"
    assert fu_detail["parentAppointment"]["treatment"] == "Wisdom Tooth Extraction"

    # 4. Retrieve parent detail: MUST contain followUps list
    res_parent = await client.get(f"/api/v1/appointments/{apt.id}", headers=staff_auth_headers)
    assert res_parent.status_code == 200
    parent_detail = res_parent.json()
    assert len(parent_detail["followUps"]) == 1
    assert parent_detail["followUps"][0]["id"] == str(fu_id)
    assert parent_detail["followUps"][0]["category"] == "FOLLOW_UP"
    assert parent_detail["followUps"][0]["treatment"] == "Suture Removal"

async def test_appointment_category_filtering(client: AsyncClient, staff_auth_headers: dict, db_session, setup_clinical_data):
    doc1, _, pat1, _ = setup_clinical_data
    now = datetime.now(timezone.utc) + timedelta(days=25)

    # Create one General, one Urgent Visit, one Follow-up
    apt_gen = await appointment_service.create_appointment(
        db_session,
        AppointmentCreate(
            patientId=pat1.id, doctorId=doc1.id, treatment="Cleaning Filter Test",
            category=AppointmentCategory.GENERAL,
            startsAt=now, endsAt=now + timedelta(hours=1)
        ),
        actor_id=doc1.id
    )
    apt_urg = await appointment_service.create_appointment(
        db_session,
        AppointmentCreate(
            patientId=pat1.id, doctorId=doc1.id, treatment="Emergency Abscess Filter Test",
            category=AppointmentCategory.URGENT_VISIT,
            startsAt=now + timedelta(hours=2), endsAt=now + timedelta(hours=3)
        ),
        actor_id=doc1.id
    )
    await appointment_service.update_appointment_status(
        db_session, apt_gen.id, AppointmentUpdateStatus(status=AppointmentStatus.CONFIRMED), actor_id=doc1.id
    )
    await appointment_service.update_appointment_status(
        db_session, apt_gen.id, AppointmentUpdateStatus(status=AppointmentStatus.COMPLETED), actor_id=doc1.id
    )
    await db_session.commit()

    apt_fu = await appointment_service.schedule_follow_up(
        db_session,
        parent_id=apt_gen.id,
        follow_up_in=FollowUpCreate(
            treatment="Polish Filter Test",
            startsAt=now + timedelta(days=2),
            endsAt=now + timedelta(days=2, hours=1)
        ),
        actor_id=doc1.id
    )
    await db_session.commit()

    # Query by category=URGENT_VISIT
    res_urg = await client.get("/api/v1/appointments?category=URGENT_VISIT&limit=50", headers=staff_auth_headers)
    assert res_urg.status_code == 200
    urg_ids = [a["id"] for a in res_urg.json()["data"]]
    assert str(apt_urg.id) in urg_ids
    assert str(apt_gen.id) not in urg_ids
    assert str(apt_fu.id) not in urg_ids

    # Query by category=FOLLOW_UP
    res_fu = await client.get("/api/v1/appointments?category=FOLLOW_UP&limit=50", headers=staff_auth_headers)
    assert res_fu.status_code == 200
    fu_ids = [a["id"] for a in res_fu.json()["data"]]
    assert str(apt_fu.id) in fu_ids
    assert str(apt_gen.id) not in fu_ids
    assert str(apt_urg.id) not in fu_ids

