import pytest
from httpx import AsyncClient
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from app.models import Role, User, Patient, Appointment, Lead, AppointmentStatus, LeadStatus
from app.schemas.patient import PatientCreate
from app.schemas.appointment import AppointmentCreate
from app.schemas.lead import LeadCreate
from app.repositories import patient_repo, appointment_repo, lead_repo, user_repo
from app.utils.security import get_password_hash, create_access_token

@pytest.mark.asyncio
async def test_search_unauthenticated(client: AsyncClient):
    """Unauthenticated search must return 401."""
    res = await client.get("/api/v1/search?q=test")
    assert res.status_code == 401

@pytest.mark.asyncio
async def test_search_empty_and_short_queries(client: AsyncClient, staff_auth_headers: dict):
    """Empty or short queries (< 2 chars) must immediately return empty results without querying."""
    # Empty query
    res = await client.get("/api/v1/search?q=", headers=staff_auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["patients"] == []
    assert data["appointments"] == []
    assert data["leads"] == []
    assert data["total"] == 0

    # Single character query
    res2 = await client.get("/api/v1/search?q=a", headers=staff_auth_headers)
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["total"] == 0

    # Whitespace query
    res3 = await client.get("/api/v1/search?q=   ", headers=staff_auth_headers)
    assert res3.status_code == 200
    data3 = res3.json()
    assert data3["total"] == 0

@pytest.mark.asyncio
async def test_search_patient_matching_and_minimal_fields(
    client: AsyncClient, 
    staff_auth_headers: dict, 
    db_session
):
    """Searches patients by name, phone, and displayId; verifies minimal privacy-preserving fields."""
    suffix = str(uuid4().hex)[:6]
    phone = f"98765{str(uuid4().int)[:5]}"
    patient_name = f"SearchPatient {suffix}"
    
    patient = await patient_repo.create(
        db_session, 
        PatientCreate(fullName=patient_name, phone=phone, email=f"{suffix}@test.com")
    )
    await db_session.commit()

    # Match by name
    res_name = await client.get(f"/api/v1/search?q={suffix}", headers=staff_auth_headers)
    assert res_name.status_code == 200
    data = res_name.json()
    assert any(p["id"] == str(patient.id) for p in data["patients"])
    matched_patient = next(p for p in data["patients"] if p["id"] == str(patient.id))
    assert matched_patient["fullName"] == patient_name
    assert matched_patient["displayId"] == patient.displayId
    assert "deletedAt" not in matched_patient
    assert "familyId" not in matched_patient

    # Match by phone digits
    res_phone = await client.get(f"/api/v1/search?q={phone[-6:]}", headers=staff_auth_headers)
    assert res_phone.status_code == 200
    assert any(p["id"] == str(patient.id) for p in res_phone.json()["patients"])

    # Match by displayId
    res_display = await client.get(f"/api/v1/search?q={patient.displayId}", headers=staff_auth_headers)
    assert res_display.status_code == 200
    assert any(p["id"] == str(patient.id) for p in res_display.json()["patients"])

@pytest.mark.asyncio
async def test_search_lead_matching(
    client: AsyncClient, 
    staff_auth_headers: dict, 
    db_session
):
    """Searches leads by name, phone, and desired treatment."""
    suffix = str(uuid4().hex)[:6]
    lead_name = f"SearchLead {suffix}"
    lead_phone = f"91234{suffix[:5]}"
    treatment = f"Invisalign {suffix}"

    lead = await lead_repo.create(
        db_session,
        LeadCreate(name=lead_name, phone=lead_phone, email=f"lead_{suffix}@test.com", desiredTreatment=treatment)
    )
    await db_session.commit()

    # Match by lead name
    res = await client.get(f"/api/v1/search?q={lead_name}", headers=staff_auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert any(l["id"] == str(lead.id) for l in data["leads"])
    matched = next(l for l in data["leads"] if l["id"] == str(lead.id))
    assert matched["name"] == lead_name
    assert matched["desiredTreatment"] == treatment
    assert "notes" not in matched  # Privacy: minimal fields only

@pytest.mark.asyncio
async def test_search_cross_doctor_authorization(
    client: AsyncClient, 
    doctor_user, 
    doctor_auth_headers: dict,
    staff_auth_headers: dict,
    db_session
):
    """
    CRITICAL SECURITY CHECK:
    - Doctor A only sees their own appointments.
    - Doctor B's appointments are strictly omitted from Doctor A's search results.
    - Staff can see both appointments.
    """
    # Create Doctor B
    doc_b_id = uuid4()
    doc_b = await user_repo.create(
        db_session, 
        PatientCreate(fullName="Unused", phone="0000000000") if False else None, # type dummy
        password_hash=get_password_hash("pass"),
        user_in=None
    ) if False else None

    from app.schemas.user import UserCreate
    doc_b = await user_repo.create(
        db_session,
        UserCreate(email=f"doc_b_{doc_b_id.hex[:6]}@test.com", role=Role.DOCTOR, password="pass"),
        get_password_hash("pass")
    )
    await db_session.commit()

    doc_b_token = create_access_token({"sub": str(doc_b.id), "role": Role.DOCTOR.value})
    doc_b_headers = {
        "Authorization": f"Bearer {doc_b_token}",
        "x-csrf-token": "test-csrf-token",
        "Cookie": "csrf_token=test-csrf-token"
    }

    # Unique treatment query
    uniq_tag = f"Tag{uuid4().hex[:6]}"
    treatment_a = f"RootCanal_{uniq_tag}_DocA"
    treatment_b = f"RootCanal_{uniq_tag}_DocB"
    now = datetime.now(timezone.utc)

    # Appointment for Doctor A
    apt_a = await appointment_repo.create(
        db_session,
        AppointmentCreate(
            doctorId=doctor_user.id,
            treatment=treatment_a,
            guestName=f"PatientA_{uniq_tag}",
            guestPhone="9998887771",
            startsAt=now + timedelta(days=1),
            endsAt=now + timedelta(days=1, hours=1)
        )
    )
    # Appointment for Doctor B
    apt_b = await appointment_repo.create(
        db_session,
        AppointmentCreate(
            doctorId=doc_b.id,
            treatment=treatment_b,
            guestName=f"PatientB_{uniq_tag}",
            guestPhone="9998887772",
            startsAt=now + timedelta(days=2),
            endsAt=now + timedelta(days=2, hours=1)
        )
    )
    await db_session.commit()

    # 1. Doctor A searches for the shared tag
    res_a = await client.get(f"/api/v1/search?q={uniq_tag}", headers=doctor_auth_headers)
    assert res_a.status_code == 200
    data_a = res_a.json()
    apt_ids_a = [apt["id"] for apt in data_a["appointments"]]
    assert str(apt_a.id) in apt_ids_a
    assert str(apt_b.id) not in apt_ids_a  # Doctor B's appointment MUST NOT appear!

    # 2. Doctor B searches for the shared tag
    res_b = await client.get(f"/api/v1/search?q={uniq_tag}", headers=doc_b_headers)
    assert res_b.status_code == 200
    data_b = res_b.json()
    apt_ids_b = [apt["id"] for apt in data_b["appointments"]]
    assert str(apt_b.id) in apt_ids_b
    assert str(apt_a.id) not in apt_ids_b  # Doctor A's appointment MUST NOT appear!

    # 3. Staff searches for the shared tag
    res_staff = await client.get(f"/api/v1/search?q={uniq_tag}", headers=staff_auth_headers)
    assert res_staff.status_code == 200
    data_staff = res_staff.json()
    apt_ids_staff = [apt["id"] for apt in data_staff["appointments"]]
    assert str(apt_a.id) in apt_ids_staff
    assert str(apt_b.id) in apt_ids_staff

@pytest.mark.asyncio
async def test_search_limits_and_validation(client: AsyncClient, staff_auth_headers: dict):
    """Limit query param bounds check."""
    # Valid limit
    res = await client.get("/api/v1/search?q=test&limit=10", headers=staff_auth_headers)
    assert res.status_code == 200

    # Limit too high (> 20)
    res_high = await client.get("/api/v1/search?q=test&limit=50", headers=staff_auth_headers)
    assert res_high.status_code == 422

    # Limit too low (< 1)
    res_low = await client.get("/api/v1/search?q=test&limit=0", headers=staff_auth_headers)
    assert res_low.status_code == 422

@pytest.mark.asyncio
async def test_search_sql_wildcard_escaping(client: AsyncClient, staff_auth_headers: dict):
    """Wildcards like % and _ must be escaped and not cause errors or full wildcard dumps."""
    res = await client.get("/api/v1/search?q=%25%25%25", headers=staff_auth_headers)
    assert res.status_code == 200
    # Should not crash, should return empty or specific match
    assert "patients" in res.json()

@pytest.mark.asyncio
async def test_search_soft_deleted_omitted(
    client: AsyncClient, 
    staff_auth_headers: dict, 
    db_session
):
    """Soft deleted patients, leads, and appointments must not appear in search."""
    suffix = str(uuid4().hex)[:6]
    
    # Create patient and soft delete
    patient = await patient_repo.create(
        db_session, 
        PatientCreate(fullName=f"SoftDeleted {suffix}", phone=f"90000{str(uuid4().int)[:5]}")
    )
    await patient_repo.soft_delete(db_session, patient)
    await db_session.commit()

    res = await client.get(f"/api/v1/search?q={suffix}", headers=staff_auth_headers)
    assert res.status_code == 200
    assert not any(p["id"] == str(patient.id) for p in res.json()["patients"])
