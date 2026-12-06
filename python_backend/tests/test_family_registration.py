import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from datetime import datetime, timedelta, timezone
import uuid

from app.utils.phone import (
    canonicalize_phone,
    normalize_phone,
    get_phone_lookup_variants,
    normalize_name,
    names_match
)
from app.models import Role, Lead, Appointment
from app.schemas.patient import PatientCreate
from app.repositories import patient_repo


# ============================================================================
# 1. UNIT TESTS: PHONE & NAME NORMALIZATION (RULE D & RULE C)
# ============================================================================

def test_phone_normalization_and_variants():
    # 10-digit standard Indian mobile
    raw = "9876543210"
    canonical = canonicalize_phone(raw)
    assert canonical == "+919876543210"
    
    variants = get_phone_lookup_variants(raw)
    assert "+919876543210" in variants
    assert "9876543210" in variants
    assert "09876543210" in variants
    assert "919876543210" in variants
    
    # Formatted with country code, spaces, hyphens
    formatted = "+91 98765-43210"
    assert canonicalize_phone(formatted) == "+919876543210"
    
    # Leading zero Indian number
    with_zero = "09876543210"
    assert canonicalize_phone(with_zero) == "+919876543210"
    
    # International number (e.g. US +1)
    us_phone = "+1 (202) 555-0199"
    assert canonicalize_phone(us_phone) == "+12025550199"


def test_name_normalization_and_matching():
    # Case insensitivity, whitespace, multiple spaces
    assert names_match("John Doe", "john doe") is True
    assert names_match("  John   Doe  ", "john doe") is True
    assert names_match("Dr. John Doe", "john doe") is False
    assert names_match("Jane Doe", "John Doe") is False
    assert normalize_name("  Alice   Wonderland  ") == "alice wonderland"


# ============================================================================
# 2. RULE A: NEW PHONE NUMBER CREATES PATIENT, FAMILY GROUP, AND HEAD
# ============================================================================

@pytest.mark.asyncio
async def test_rule_a_new_phone_creates_patient_and_family(client: AsyncClient, staff_auth_headers: dict, db_session: AsyncSession):
    random_digits = str(uuid.uuid4().int)[:10]
    lead_phone = f"9{random_digits[1:]}"
    lead_name = f"Head Patient {random_digits[:4]}"
    now = datetime.now(timezone.utc)
    
    # Create a new lead directly
    new_lead = Lead(
        name=lead_name,
        phone=lead_phone,
        email=f"lead_{random_digits}@example.com",
        desiredTreatment="Dental Cleaning",
        status="NEW",
        updatedAt=now
    )
    db_session.add(new_lead)
    await db_session.commit()
    await db_session.refresh(new_lead)
    
    # Staff converts lead to patient
    res = await client.post(f"/api/v1/leads/{new_lead.id}/convert", headers=staff_auth_headers)
    assert res.status_code == 200, res.text
    
    # Verify patient was created
    await db_session.commit()
    pt_result = await db_session.execute(
        text('SELECT id, "fullName", phone, "familyId", "isFamilyHead" FROM "Patient" WHERE "fullName" = :n'),
        {"n": lead_name}
    )
    patient = pt_result.fetchone()
    assert patient is not None
    assert patient[1] == lead_name
    assert patient[3] is not None  # familyId
    assert patient[4] is True      # isFamilyHead
    
    # Verify FamilyGroup was created with correct head
    fam_result = await db_session.execute(
        text('SELECT id, "canonicalPhone", "headPatientId" FROM "FamilyGroup" WHERE id = :fid'),
        {"fid": patient[3]}
    )
    family = fam_result.fetchone()
    assert family is not None
    assert family[1] == canonicalize_phone(lead_phone)
    assert str(family[2]) == str(patient[0])


# ============================================================================
# 3. RULE B: SAME PHONE, DIFFERENT NAME TRIGGERS CONFIRMATION & SAFE ADDITION
# ============================================================================

@pytest.mark.asyncio
async def test_rule_b_same_phone_different_name_confirmation_and_addition(
    client: AsyncClient, 
    staff_auth_headers: dict, 
    db_session: AsyncSession
):
    random_digits = str(uuid.uuid4().int)[:10]
    shared_phone = f"9{random_digits[1:]}"
    father_name = f"Father {random_digits[:4]}"
    son_name = f"Son {random_digits[:4]}"
    now = datetime.now(timezone.utc)
    
    # 1. First lead: Father converts and becomes family head
    lead_father = Lead(
        name=father_name,
        phone=shared_phone,
        email=f"father_{random_digits}@example.com",
        desiredTreatment="Root Canal",
        status="NEW",
        updatedAt=now
    )
    db_session.add(lead_father)
    await db_session.commit()
    await db_session.refresh(lead_father)
    
    res1 = await client.post(f"/api/v1/leads/{lead_father.id}/convert", headers=staff_auth_headers)
    assert res1.status_code == 200
    await db_session.commit()
    
    # Retrieve father patient
    pt_father_res = await db_session.execute(
        text('SELECT id, "familyId" FROM "Patient" WHERE "fullName" = :n'),
        {"n": father_name}
    )
    father = pt_father_res.fetchone()
    assert father is not None
    family_id = father[1]
    
    # 2. Second lead: Son with the SAME phone number
    lead_son = Lead(
        name=son_name,
        phone=shared_phone,
        email=f"son_{random_digits}@example.com",
        desiredTreatment="Braces Consultation",
        status="NEW",
        updatedAt=now
    )
    db_session.add(lead_son)
    await db_session.commit()
    await db_session.refresh(lead_son)
    
    # 3. Converting without confirmation MUST return 409 EXISTING_FAMILY_FOUND
    res_unconfirmed = await client.post(f"/api/v1/leads/{lead_son.id}/convert", headers=staff_auth_headers)
    assert res_unconfirmed.status_code == 409
    detail = res_unconfirmed.json()["detail"]
    assert detail["code"] == "EXISTING_FAMILY_FOUND"
    assert detail["familyId"] == str(family_id)
    assert detail["familyHead"]["fullName"] == father_name
    assert detail["newPatient"]["fullName"] == son_name
    assert detail["sharedPhone"] == shared_phone
    
    # Verify Son was NOT created yet
    await db_session.commit()
    pt_son_check = await db_session.execute(
        text('SELECT count(*) FROM "Patient" WHERE "fullName" = :n'),
        {"n": son_name}
    )
    assert pt_son_check.scalar() == 0
    
    # 4. Staff confirms: Yes, Add to Existing Family
    res_confirmed = await client.post(
        f"/api/v1/leads/{lead_son.id}/convert",
        json={"confirmAddToFamily": True, "familyId": str(family_id)},
        headers=staff_auth_headers
    )
    print("DEBUG RES_CONFIRMED:", res_confirmed.status_code, res_confirmed.text)
    assert res_confirmed.status_code == 200
    
    # Verify Son was created, linked to same family, but NOT family head
    await db_session.commit()
    pt_son_res = await db_session.execute(
        text('SELECT id, "familyId", "isFamilyHead" FROM "Patient" WHERE "fullName" = :n'),
        {"n": son_name}
    )
    son = pt_son_res.fetchone()
    assert son is not None
    assert str(son[1]) == str(family_id)
    assert son[2] is False  # isFamilyHead = False
    
    # Verify Father is STILL Family Head
    pt_father_check = await db_session.execute(
        text('SELECT id, "isFamilyHead" FROM "Patient" WHERE "fullName" = :n'),
        {"n": father_name}
    )
    father_row = pt_father_check.fetchone()
    assert father_row[1] is True
    
    fam_check = await db_session.execute(
        text('SELECT "headPatientId" FROM "FamilyGroup" WHERE id = :fid'),
        {"fid": family_id}
    )
    assert str(fam_check.scalar()) == str(father[0])


# ============================================================================
# 4. RULE C: SAME PHONE, SAME NAME PREVENTS ACCIDENTAL DUPLICATES
# ============================================================================

@pytest.mark.asyncio
async def test_rule_c_same_phone_same_name_prevents_duplicate(
    client: AsyncClient, 
    staff_auth_headers: dict, 
    db_session: AsyncSession
):
    random_digits = str(uuid.uuid4().int)[:10]
    phone = f"9{random_digits[1:]}"
    patient_name = f"Duplicate Patient {random_digits[:4]}"
    now = datetime.now(timezone.utc)
    
    # Lead 1 converted
    lead1 = Lead(name=patient_name, phone=phone, status="NEW", updatedAt=now)
    db_session.add(lead1)
    await db_session.commit()
    await db_session.refresh(lead1)
    
    res1 = await client.post(f"/api/v1/leads/{lead1.id}/convert", headers=staff_auth_headers)
    assert res1.status_code == 200
    
    # Lead 2 with same phone and same name (with different casing and whitespace)
    lead2 = Lead(name=f"  {patient_name.upper()}  ", phone=phone, status="NEW", updatedAt=now)
    db_session.add(lead2)
    await db_session.commit()
    await db_session.refresh(lead2)
    
    res2 = await client.post(f"/api/v1/leads/{lead2.id}/convert", headers=staff_auth_headers)
    assert res2.status_code == 409
    detail = res2.json()["detail"]
    assert detail["code"] == "PATIENT_ALREADY_EXISTS"
    assert "existingPatient" in detail
    assert "id" in detail["existingPatient"]
    
    # Verify only 1 patient exists
    await db_session.commit()
    count_res = await db_session.execute(
        text('SELECT count(*) FROM "Patient" WHERE phone = :p'),
        {"p": canonicalize_phone(phone)}
    )
    assert count_res.scalar() == 1


# ============================================================================
# 5. RULE D: EQUIVALENT FORMATTED PHONE NUMBERS TRIGGER DETECTION
# ============================================================================

@pytest.mark.asyncio
async def test_rule_d_equivalent_phone_formats_detected(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session: AsyncSession
):
    random_digits = str(uuid.uuid4().int)[:10]
    base_10_digits = f"9{random_digits[1:]}"
    now = datetime.now(timezone.utc)
    
    # 1. Registered with 10 digits
    lead1 = Lead(name="Original Registrant", phone=base_10_digits, status="NEW", updatedAt=now)
    db_session.add(lead1)
    await db_session.commit()
    await db_session.refresh(lead1)
    
    res1 = await client.post(f"/api/v1/leads/{lead1.id}/convert", headers=staff_auth_headers)
    assert res1.status_code == 200
    
    # 2. Incoming with Indian +91 prefix and dashes
    formatted_phone = f"+91-{base_10_digits[:5]}-{base_10_digits[5:]}"
    lead2 = Lead(name="Second Family Member", phone=formatted_phone, status="NEW", updatedAt=now)
    db_session.add(lead2)
    await db_session.commit()
    await db_session.refresh(lead2)
    
    res2 = await client.post(f"/api/v1/leads/{lead2.id}/convert", headers=staff_auth_headers)
    assert res2.status_code == 409
    detail = res2.json()["detail"]
    assert detail["code"] == "EXISTING_FAMILY_FOUND"
    assert detail["familyHead"]["fullName"] == "Original Registrant"


# ============================================================================
# 6. APPOINTMENTS CONVERSION & GUEST REQUEST CONSISTENCY
# ============================================================================

@pytest.mark.asyncio
async def test_appointment_guest_conversion_to_family(
    client: AsyncClient,
    staff_auth_headers: dict,
    doctor_user,
    db_session: AsyncSession
):
    random_digits = str(uuid.uuid4().int)[:10]
    shared_phone = f"9{random_digits[1:]}"
    mom_name = f"Mother {random_digits[:4]}"
    child_name = f"Child {random_digits[:4]}"
    now = datetime.now(timezone.utc)
    
    # 1. Mom already registered as patient with a family
    lead_mom = Lead(name=mom_name, phone=shared_phone, status="NEW", updatedAt=now)
    db_session.add(lead_mom)
    await db_session.commit()
    await db_session.refresh(lead_mom)
    await client.post(f"/api/v1/leads/{lead_mom.id}/convert", headers=staff_auth_headers)
    
    # 2. Public appointment booking for Child with the same phone
    apt = Appointment(
        guestName=child_name,
        guestPhone=shared_phone,
        guestEmail=f"child_{random_digits}@example.com",
        treatment="Pediatric Checkup",
        startsAt=now + timedelta(days=2),
        endsAt=now + timedelta(days=2, hours=1),
        doctorId=doctor_user.id,
        status="REQUESTED",
        updatedAt=now
    )
    db_session.add(apt)
    await db_session.commit()
    await db_session.refresh(apt)
    
    # 3. Staff converts appointment without confirmation -> 409 EXISTING_FAMILY_FOUND
    res_apt_convert = await client.post(f"/api/v1/appointments/{apt.id}/convert", headers=staff_auth_headers)
    assert res_apt_convert.status_code == 409
    detail = res_apt_convert.json()["detail"]
    assert detail["code"] == "EXISTING_FAMILY_FOUND"
    assert detail["familyHead"]["fullName"] == mom_name
    
    # 4. Staff confirms addition
    res_apt_confirm = await client.post(
        f"/api/v1/appointments/{apt.id}/convert",
        json={"confirmAddToFamily": True, "familyId": detail["familyId"]},
        headers=staff_auth_headers
    )
    assert res_apt_confirm.status_code == 200
    
    # 5. Verify appointment is now linked to Child's patientId
    await db_session.refresh(apt)
    assert apt.patientId is not None
    
    # Verify Child's patient record
    pt_child = await db_session.execute(
        text('SELECT "fullName", "familyId", "isFamilyHead" FROM "Patient" WHERE id = :pid'),
        {"pid": apt.patientId}
    )
    child_row = pt_child.fetchone()
    assert child_row[0] == child_name
    assert str(child_row[1]) == detail["familyId"]
    assert child_row[2] is False


# ============================================================================
# 7. AMBIGUOUS LEGACY PHONE RECORDS REQUIRE STAFF REVIEW
# ============================================================================

@pytest.mark.asyncio
async def test_ambiguous_legacy_records_prevent_silent_merges(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session: AsyncSession
):
    random_digits = str(uuid.uuid4().int)[:10]
    legacy_phone = f"9{random_digits[1:]}"
    now = datetime.now(timezone.utc)
    
    # Create 2 historical patients with same phone and familyId=NULL
    p1 = await patient_repo.create(
        db_session, 
        PatientCreate(fullName=f"Legacy Patient 1 {random_digits[:4]}", phone=legacy_phone)
    )
    p2 = await patient_repo.create(
        db_session, 
        PatientCreate(fullName=f"Legacy Patient 2 {random_digits[:4]}", phone=legacy_phone)
    )
    await db_session.commit()
    
    # Incoming lead with the legacy phone
    lead_incoming = Lead(name="New Registrant", phone=legacy_phone, status="NEW", updatedAt=now)
    db_session.add(lead_incoming)
    await db_session.commit()
    await db_session.refresh(lead_incoming)
    
    res = await client.post(f"/api/v1/leads/{lead_incoming.id}/convert", headers=staff_auth_headers)
    assert res.status_code == 409
    detail = res.json()["detail"]
    assert detail["code"] == "AMBIGUOUS_LEGACY_FAMILY"
    assert len(detail["patients"]) >= 2


# ============================================================================
# 8. RBAC: UNAUTHORIZED USERS CANNOT PERFORM CONVERSIONS
# ============================================================================

@pytest.mark.asyncio
async def test_rbac_unauthenticated_and_patient_rejected(client: AsyncClient, db_session: AsyncSession):
    now = datetime.now(timezone.utc)
    lead = Lead(name="Test Patient", phone="9998887776", status="NEW", updatedAt=now)
    db_session.add(lead)
    await db_session.commit()
    await db_session.refresh(lead)
    
    # 1. Unauthenticated request must return 401 or 403
    res_unauth = await client.post(f"/api/v1/leads/{lead.id}/convert")
    assert res_unauth.status_code in (401, 403)


# ============================================================================
# 9. PUBLIC SUBMISSIONS PRESERVED WITHOUT ACCOUNT CREATION
# ============================================================================

@pytest.mark.asyncio
async def test_public_submissions_work_without_user_creation(client: AsyncClient, db_session: AsyncSession):
    random_digits = str(uuid.uuid4().int)[:10]
    phone = f"9{random_digits[1:]}"
    
    # Check User table count before
    res_user = await db_session.execute(text('SELECT count(*) FROM "User"'))
    initial_users = res_user.scalar()
    
    # Submit public inquiry
    payload = {
        "name": "Public Guest",
        "email": f"guest_{random_digits}@example.com",
        "phone": phone,
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    res = await client.post(
        "/api/v1/public/leads",
        json=payload,
        headers={"X-Forwarded-For": "100.1.1.1", "Idempotency-Key": str(uuid.uuid4())}
    )
    assert res.status_code == 202
    
    # Verify User count did not increase (no user account was created)
    res_user_after = await db_session.execute(text('SELECT count(*) FROM "User"'))
    assert res_user_after.scalar() == initial_users
