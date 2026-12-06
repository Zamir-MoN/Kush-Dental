import pytest
from httpx import AsyncClient
import uuid
from datetime import datetime, timezone, timedelta
from app.schemas.patient import PatientCreate
from app.schemas.appointment import AppointmentCreate
from app.repositories import patient_repo, appointment_repo

pytestmark = pytest.mark.asyncio

async def test_unauthenticated_patient_create_and_edit_rejected(client: AsyncClient, db_patient):
    # 1. Unauthenticated creation rejected (401 unauthorized or 403 CSRF/auth missing)
    res_create = await client.post("/api/v1/patients", json={
        "fullName": "Unauthenticated User",
        "phone": "+919876543210"
    })
    assert res_create.status_code in (401, 403)

    # 2. Unauthenticated edit rejected
    res_patch = await client.patch(f"/api/v1/patients/{db_patient.id}", json={
        "fullName": "Hacked Name"
    })
    assert res_patch.status_code in (401, 403)

async def test_staff_and_doctor_can_create_patient(client: AsyncClient, staff_auth_headers: dict, doctor_auth_headers: dict):
    # 1. Staff creates patient
    staff_phone = f"+9198{str(uuid.uuid4().int)[:8]}"
    res_staff = await client.post("/api/v1/patients", json={
        "fullName": "Staff Created Patient",
        "phone": staff_phone,
        "email": "staff.created@example.com"
    }, headers=staff_auth_headers)
    assert res_staff.status_code == 201
    data_staff = res_staff.json()
    assert data_staff["fullName"] == "Staff Created Patient"
    assert data_staff["phone"] == staff_phone
    assert data_staff["email"] == "staff.created@example.com"
    assert "id" in data_staff
    assert "displayId" in data_staff
    assert len(data_staff["displayId"]) == 6  # 6-digit display ID generated

    # 2. Doctor creates patient
    doctor_phone = f"+9197{str(uuid.uuid4().int)[:8]}"
    res_doc = await client.post("/api/v1/patients", json={
        "fullName": "Doctor Created Patient",
        "phone": doctor_phone,
        "email": ""  # Empty string converted to None
    }, headers=doctor_auth_headers)
    assert res_doc.status_code == 201
    data_doc = res_doc.json()
    assert data_doc["fullName"] == "Doctor Created Patient"
    assert data_doc["phone"] == doctor_phone
    assert data_doc["email"] is None

async def test_duplicate_phone_and_name_rejected_with_409(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone = f"+9196{str(uuid.uuid4().int)[:8]}"
    name = "Duplicate Check Patient"

    # Create initial patient
    res_first = await client.post("/api/v1/patients", json={
        "fullName": name,
        "phone": phone
    }, headers=staff_auth_headers)
    assert res_first.status_code == 201

    # Attempt second patient with exact same phone & name
    res_duplicate = await client.post("/api/v1/patients", json={
        "fullName": name,
        "phone": phone
    }, headers=staff_auth_headers)
    assert res_duplicate.status_code == 409
    err = res_duplicate.json()
    assert "already exists" in str(err["detail"]).lower()

async def test_staff_can_update_patient_demographics(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone_orig = f"+9195{str(uuid.uuid4().int)[:8]}"
    patient_in = PatientCreate(fullName="Original Demographic", phone=phone_orig, email="orig@example.com")
    p = await patient_repo.create(db_session, patient_in)
    await db_session.commit()

    phone_new = f"+9194{str(uuid.uuid4().int)[:8]}"
    res_patch = await client.patch(f"/api/v1/patients/{p.id}", json={
        "fullName": "Updated Demographic",
        "phone": phone_new,
        "email": "updated@example.com"
    }, headers=staff_auth_headers)
    assert res_patch.status_code == 200
    data = res_patch.json()
    assert data["id"] == str(p.id)
    assert data["displayId"] == p.displayId  # Immutable displayId preserved
    assert data["fullName"] == "Updated Demographic"
    assert data["phone"] == phone_new
    assert data["email"] == "updated@example.com"

async def test_patch_immutable_fields_rejected_with_422(client: AsyncClient, staff_auth_headers: dict, db_patient):
    # Attempting to modify immutable fields like displayId or deletedAt
    res_display_id = await client.patch(f"/api/v1/patients/{db_patient.id}", json={
        "displayId": "999999"
    }, headers=staff_auth_headers)
    assert res_display_id.status_code == 422

    res_deleted = await client.patch(f"/api/v1/patients/{db_patient.id}", json={
        "deletedAt": "2026-01-01T00:00:00Z"
    }, headers=staff_auth_headers)
    assert res_deleted.status_code == 422

    res_id = await client.patch(f"/api/v1/patients/{db_patient.id}", json={
        "id": str(uuid.uuid4())
    }, headers=staff_auth_headers)
    assert res_id.status_code == 422

async def test_patch_conflict_duplicate_phone_and_name_returns_409(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone_a = f"+9193{str(uuid.uuid4().int)[:8]}"
    phone_b = f"+9192{str(uuid.uuid4().int)[:8]}"

    # Patient A
    p_a = await patient_repo.create(db_session, PatientCreate(fullName="Alice Person", phone=phone_a))
    # Patient B
    p_b = await patient_repo.create(db_session, PatientCreate(fullName="Bob Person", phone=phone_b))
    await db_session.commit()

    # Try to update Patient B to have Patient A's exact phone and name
    res_conflict = await client.patch(f"/api/v1/patients/{p_b.id}", json={
        "fullName": "Alice Person",
        "phone": phone_a
    }, headers=staff_auth_headers)
    assert res_conflict.status_code == 409

async def test_patient_demographic_edit_preserves_appointments(client: AsyncClient, staff_auth_headers: dict, db_session, doctor_user):
    phone = f"+9191{str(uuid.uuid4().int)[:8]}"
    p = await patient_repo.create(db_session, PatientCreate(fullName="Appointment Patient", phone=phone))
    await db_session.commit()

    # Create appointment for this patient
    now = datetime.now(timezone.utc)
    apt_in = AppointmentCreate(
        patientId=p.id,
        doctorId=doctor_user.id,
        treatment="Demographic Test Scaling",
        startsAt=now + timedelta(days=1),
        endsAt=now + timedelta(days=1, hours=1)
    )
    apt = await appointment_repo.create(db_session, apt_in)
    await db_session.commit()

    # Update patient demographics
    res_edit = await client.patch(f"/api/v1/patients/{p.id}", json={
        "fullName": "Renamed Patient",
        "phone": f"+9190{str(uuid.uuid4().int)[:8]}"
    }, headers=staff_auth_headers)
    assert res_edit.status_code == 200

    # Verify appointment still links to the same patient ID
    res_apts = await client.get(f"/api/v1/appointments?patientId={p.id}", headers=staff_auth_headers)
    assert res_apts.status_code == 200
    apts = res_apts.json()["data"]
    assert len(apts) >= 1
    assert any(a["id"] == str(apt.id) for a in apts)
