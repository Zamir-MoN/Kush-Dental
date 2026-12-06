import pytest
import pytest_asyncio
import uuid
from datetime import datetime, timezone, timedelta
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from app.models import Appointment, AppointmentStatus, Notification, NotificationType, Priority, Role, User
from app.schemas.appointment import AppointmentCreate, AppointmentUpdate, AppointmentUpdateStatus
from app.repositories import appointment_repo, patient_repo, user_repo
from app.services import appointment_service, notification_service
from app.utils.security import create_access_token, get_password_hash
from app.schemas.user import UserCreate

@pytest_asyncio.fixture
async def second_doctor_user(db_session: AsyncSession):
    user_id = uuid.uuid4()
    password_hash = get_password_hash("pass")
    doc = await user_repo.create(
        db_session,
        UserCreate(email=f"doc2_{user_id}@test.com", role=Role.DOCTOR, password="pass"),
        password_hash
    )
    await db_session.commit()
    return doc

@pytest.fixture
def second_doctor_auth_headers(second_doctor_user, csrf_token):
    token = create_access_token({"sub": str(second_doctor_user.id), "role": Role.DOCTOR.value})
    return {
        "Authorization": f"Bearer {token}",
        "x-csrf-token": csrf_token,
        "Cookie": f"csrf_token={csrf_token}"
    }

# 1. General inbound lead creates notifications for eligible staff only
@pytest.mark.asyncio
async def test_general_lead_notifies_staff_only(
    client: AsyncClient,
    doctor_auth_headers: dict,
    staff_auth_headers: dict
):
    unique_email = f"lead_{uuid.uuid4().hex[:8]}@example.com"
    payload = {
        "name": "General Inquirer",
        "phone": "+919876543299",
        "email": unique_email,
        "desiredTreatment": "Teeth Whitening",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    resp = await client.post(
        "/api/v1/public/leads",
        json=payload,
        headers={"Idempotency-Key": str(uuid.uuid4())}
    )
    assert resp.status_code == 202

    # Staff must receive notification
    staff_notifs = await client.get("/api/v1/notifications?tab=ALL", headers=staff_auth_headers)
    assert staff_notifs.status_code == 200
    staff_items = [n for n in staff_notifs.json()["data"] if "General Inquirer" in n["message"]]
    assert len(staff_items) == 1
    assert staff_items[0]["type"] == "LEAD"

    # Doctor must NOT receive notification
    doc_notifs = await client.get("/api/v1/notifications?tab=ALL", headers=doctor_auth_headers)
    assert doc_notifs.status_code == 200
    doc_items = [n for n in doc_notifs.json()["data"] if "General Inquirer" in n["message"]]
    assert len(doc_items) == 0

# 2. Unassigned public appointment request notifies staff only
@pytest.mark.asyncio
async def test_unassigned_public_appointment_notifies_staff_only(
    client: AsyncClient,
    doctor_auth_headers: dict,
    staff_auth_headers: dict
):
    unique_name = f"Unassigned Patient {uuid.uuid4().hex[:6]}"
    starts_at = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
    payload = {
        "name": unique_name,
        "phone": "+919876543288",
        "email": "unassigned@example.com",
        "desiredTreatment": "Consultation",
        "startsAt": starts_at,
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    resp = await client.post(
        "/api/v1/public/appointments",
        json=payload,
        headers={"Idempotency-Key": str(uuid.uuid4())}
    )
    assert resp.status_code == 202

    # Staff receives notification
    staff_notifs = await client.get("/api/v1/notifications?tab=ALL", headers=staff_auth_headers)
    assert staff_notifs.status_code == 200
    staff_items = [n for n in staff_notifs.json()["data"] if unique_name in n["message"]]
    assert len(staff_items) == 1
    assert staff_items[0]["type"] == "APPOINTMENT"

    # Doctor does NOT receive unassigned public notification
    doc_notifs = await client.get("/api/v1/notifications?tab=ALL", headers=doctor_auth_headers)
    assert doc_notifs.status_code == 200
    doc_items = [n for n in doc_notifs.json()["data"] if unique_name in n["message"]]
    assert len(doc_items) == 0

# 3. Assigned appointment notifies assigned doctor and staff only
@pytest.mark.asyncio
async def test_assigned_appointment_notifies_assigned_doctor_and_staff_only(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict,
    second_doctor_auth_headers: dict,
    staff_auth_headers: dict,
    db_patient
):
    now = datetime.now(timezone.utc) + timedelta(days=5)
    apt_in = AppointmentCreate(
        patientId=db_patient.id,
        doctorId=doctor_user.id,
        treatment="Root Canal",
        startsAt=now,
        endsAt=now + timedelta(hours=1)
    )
    apt = await appointment_service.create_appointment(db_session, apt_in, doctor_user.id)
    await db_session.commit()

    # Assigned doctor (doctor_user) receives notification
    doc1_notifs = await client.get("/api/v1/notifications?tab=ALL", headers=doctor_auth_headers)
    assert doc1_notifs.status_code == 200
    doc1_items = [n for n in doc1_notifs.json()["data"] if str(apt.id) in (n.get("link") or "")]
    assert len(doc1_items) == 1

    # Staff receives notification
    staff_notifs = await client.get("/api/v1/notifications?tab=ALL", headers=staff_auth_headers)
    assert staff_notifs.status_code == 200
    staff_items = [n for n in staff_notifs.json()["data"] if str(apt.id) in (n.get("link") or "")]
    assert len(staff_items) == 1

    # Second doctor (unrelated) does NOT receive notification
    doc2_notifs = await client.get("/api/v1/notifications?tab=ALL", headers=second_doctor_auth_headers)
    assert doc2_notifs.status_code == 200
    doc2_items = [n for n in doc2_notifs.json()["data"] if str(apt.id) in (n.get("link") or "")]
    assert len(doc2_items) == 0

# 4. Assignment transition generates notification exactly once for newly assigned doctor
@pytest.mark.asyncio
async def test_assignment_transition_notifies_new_doctor_exactly_once(
    client: AsyncClient,
    db_session: AsyncSession,
    second_doctor_user: User,
    second_doctor_auth_headers: dict,
    staff_auth_headers: dict,
    db_patient
):
    # Create unassigned appointment
    now = datetime.now(timezone.utc) + timedelta(days=6)
    apt_in = AppointmentCreate(
        patientId=db_patient.id,
        doctorId=None,
        treatment="Orthodontic Consultation",
        startsAt=now,
        endsAt=now + timedelta(hours=1)
    )
    apt = await appointment_service.create_appointment(db_session, apt_in, db_patient.id)
    await db_session.commit()

    # Staff assigns appointment to second_doctor_user
    patch_resp = await client.patch(
        f"/api/v1/appointments/{apt.id}",
        json={"doctorId": str(second_doctor_user.id)},
        headers={**staff_auth_headers, "X-CSRF-Token": "test-csrf-token"},
        cookies={"csrf_token": "test-csrf-token"}
    )
    assert patch_resp.status_code == 200

    # Second doctor receives assignment notification
    doc2_notifs = await client.get("/api/v1/notifications?tab=ALL", headers=second_doctor_auth_headers)
    assert doc2_notifs.status_code == 200
    doc2_items = [n for n in doc2_notifs.json()["data"] if str(apt.id) in (n.get("link") or "")]
    assert len(doc2_items) == 1
    assert doc2_items[0]["title"] == "Appointment Assigned"

    # Repeated save / retry must NOT produce a duplicate notification (idempotency check)
    patch_resp2 = await client.patch(
        f"/api/v1/appointments/{apt.id}",
        json={"doctorId": str(second_doctor_user.id)},
        headers={**staff_auth_headers, "X-CSRF-Token": "test-csrf-token"},
        cookies={"csrf_token": "test-csrf-token"}
    )
    assert patch_resp2.status_code == 200

    doc2_notifs_after = await client.get("/api/v1/notifications?tab=ALL", headers=second_doctor_auth_headers)
    doc2_items_after = [n for n in doc2_notifs_after.json()["data"] if str(apt.id) in (n.get("link") or "")]
    assert len(doc2_items_after) == 1

# 5. Urgent visits follow recipient policy (both staff and doctor receive urgent escalation)
@pytest.mark.asyncio
async def test_urgent_visit_notifies_staff_and_doctor(
    client: AsyncClient,
    doctor_auth_headers: dict,
    staff_auth_headers: dict
):
    unique_name = f"Urgent Emergency {uuid.uuid4().hex[:6]}"
    unique_phone = f"+919{uuid.uuid4().int % 1000000000:09d}"
    unique_email = f"urgent_{uuid.uuid4().hex[:8]}@example.com"
    payload = {
        "name": unique_name,
        "phone": unique_phone,
        "email": unique_email,
        "problemDescription": "Severe trauma to incisors",
        "startedWhen": "30 mins ago",
        "preferredContactMethod": "Phone call",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    resp = await client.post(
        "/api/v1/public/urgent-visits",
        json=payload,
        headers={"Idempotency-Key": str(uuid.uuid4())}
    )
    assert resp.status_code == 202

    # Staff receives urgent notification
    staff_notifs = await client.get("/api/v1/notifications?tab=URGENT", headers=staff_auth_headers)
    assert staff_notifs.status_code == 200
    staff_items = [n for n in staff_notifs.json()["data"] if unique_name in n["message"]]
    assert len(staff_items) == 1
    assert staff_items[0]["type"] == "URGENT"

    # Doctor receives emergency triage notification
    doc_notifs = await client.get("/api/v1/notifications?tab=URGENT", headers=doctor_auth_headers)
    assert doc_notifs.status_code == 200
    doc_items = [n for n in doc_notifs.json()["data"] if unique_name in n["message"]]
    assert len(doc_items) == 1
    assert doc_items[0]["type"] == "URGENT"

# 6. Object-level authorization: Doctor has clinic-wide read access for appointment details
@pytest.mark.asyncio
async def test_doctor_can_read_appointment_details_clinic_wide(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    second_doctor_auth_headers: dict,
    db_patient
):
    now = datetime.now(timezone.utc) + timedelta(days=7)
    apt_in = AppointmentCreate(
        patientId=db_patient.id,
        doctorId=doctor_user.id,
        treatment="Crown Fitting",
        startsAt=now,
        endsAt=now + timedelta(hours=1)
    )
    apt = await appointment_service.create_appointment(db_session, apt_in, doctor_user.id)
    await db_session.commit()

    # Second doctor retrieves detail for Doctor 1's appointment
    resp = await client.get(
        f"/api/v1/appointments/{apt.id}",
        headers=second_doctor_auth_headers
    )
    assert resp.status_code == 200
    assert resp.json()["id"] == str(apt.id)
    assert resp.json()["treatment"] == "Crown Fitting"

# 7. Authorized staff retains clinic-wide appointment access
@pytest.mark.asyncio
async def test_staff_retains_clinic_wide_appointment_access(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    staff_auth_headers: dict,
    db_patient
):
    now = datetime.now(timezone.utc) + timedelta(days=8)
    apt_in = AppointmentCreate(
        patientId=db_patient.id,
        doctorId=doctor_user.id,
        treatment="Scaling and Polishing",
        startsAt=now,
        endsAt=now + timedelta(hours=1)
    )
    apt = await appointment_service.create_appointment(db_session, apt_in, doctor_user.id)
    await db_session.commit()

    # Staff can view the appointment detail
    resp = await client.get(
        f"/api/v1/appointments/{apt.id}",
        headers=staff_auth_headers
    )
    assert resp.status_code == 200
    assert resp.json()["id"] == str(apt.id)

# 8. Assigned doctor retains access to their own appointment
@pytest.mark.asyncio
async def test_assigned_doctor_accesses_own_appointment(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict,
    db_patient
):
    now = datetime.now(timezone.utc) + timedelta(days=9)
    apt_in = AppointmentCreate(
        patientId=db_patient.id,
        doctorId=doctor_user.id,
        treatment="Cavity Filling",
        startsAt=now,
        endsAt=now + timedelta(hours=1)
    )
    apt = await appointment_service.create_appointment(db_session, apt_in, doctor_user.id)
    await db_session.commit()

    resp = await client.get(
        f"/api/v1/appointments/{apt.id}",
        headers=doctor_auth_headers
    )
    assert resp.status_code == 200
    assert resp.json()["id"] == str(apt.id)

# 9. Secondary mutating endpoints: Doctor cannot mutate, add notes, or cancel another doctor's appointment
@pytest.mark.asyncio
async def test_doctor_cannot_mutate_another_doctors_appointment(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    second_doctor_auth_headers: dict,
    db_patient
):
    now = datetime.now(timezone.utc) + timedelta(days=10)
    apt_in = AppointmentCreate(
        patientId=db_patient.id,
        doctorId=doctor_user.id,
        treatment="Root Canal Retreatment",
        startsAt=now,
        endsAt=now + timedelta(hours=1)
    )
    apt = await appointment_service.create_appointment(db_session, apt_in, doctor_user.id)
    await db_session.commit()

    headers = {**second_doctor_auth_headers, "X-CSRF-Token": "test-csrf-token"}
    cookies = {"csrf_token": "test-csrf-token"}

    # Attempt to add note
    note_resp = await client.post(
        f"/api/v1/appointments/{apt.id}/notes",
        json={"note": "Unauthorized note"},
        headers=headers,
        cookies=cookies
    )
    assert note_resp.status_code == 404

    # Attempt to update timing/treatment
    patch_resp = await client.patch(
        f"/api/v1/appointments/{apt.id}",
        json={"treatment": "Compromised Treatment"},
        headers=headers,
        cookies=cookies
    )
    assert patch_resp.status_code == 404

    # Attempt to cancel / change status
    status_resp = await client.patch(
        f"/api/v1/appointments/{apt.id}/status",
        json={"status": "CANCELLED", "cancellationReason": "Unauthorized cancellation"},
        headers=headers,
        cookies=cookies
    )
    assert status_resp.status_code == 404

# 10. List scoping: Doctor cannot query another doctor's appointments via doctorId filter
@pytest.mark.asyncio
async def test_doctor_cannot_filter_by_another_doctor_in_list(
    client: AsyncClient,
    doctor_user: User,
    second_doctor_auth_headers: dict
):
    # Second doctor explicitly asks for Doctor 1's appointments in list
    resp = await client.get(
        f"/api/v1/appointments?doctorId={doctor_user.id}",
        headers=second_doctor_auth_headers
    )
    assert resp.status_code == 403

# 11. Unassigned appointments: Doctor can read and assign unassigned appointments
@pytest.mark.asyncio
async def test_doctor_can_read_and_assign_unassigned_appointment(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict,
    db_patient
):
    now = datetime.now(timezone.utc) + timedelta(days=12)
    apt_in = AppointmentCreate(
        patientId=db_patient.id,
        doctorId=None,
        treatment="Unassigned Initial Checkup",
        startsAt=now,
        endsAt=now + timedelta(hours=1)
    )
    apt = await appointment_service.create_appointment(db_session, apt_in, doctor_user.id)
    await db_session.commit()

    # Doctor reads unassigned appointment detail
    get_resp = await client.get(
        f"/api/v1/appointments/{apt.id}",
        headers=doctor_auth_headers
    )
    assert get_resp.status_code == 200
    assert get_resp.json()["id"] == str(apt.id)
    assert get_resp.json()["doctorId"] is None

    # Doctor assigns unassigned appointment to themselves
    headers = {**doctor_auth_headers, "X-CSRF-Token": "test-csrf-token"}
    cookies = {"csrf_token": "test-csrf-token"}
    patch_resp = await client.patch(
        f"/api/v1/appointments/{apt.id}",
        json={"doctorId": str(doctor_user.id)},
        headers=headers,
        cookies=cookies
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["doctorId"] == str(doctor_user.id)

