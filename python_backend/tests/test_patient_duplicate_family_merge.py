import pytest
from httpx import AsyncClient
import uuid
from app.repositories import patient_repo, family_repo
from app.utils.phone import canonicalize_phone, get_phone_lookup_variants

pytestmark = pytest.mark.asyncio

def test_canonicalize_phone_indian_formats():
    # Test all variations of the same Indian 10-digit number
    expected = "+919310889252"
    assert canonicalize_phone("9310889252") == expected
    assert canonicalize_phone("+91 9310889252") == expected
    assert canonicalize_phone("91 9310889252") == expected
    assert canonicalize_phone("+919310889252") == expected
    assert canonicalize_phone("09310889252") == expected
    assert canonicalize_phone("+9310889252") == expected
    assert canonicalize_phone("+91-9310889252") == expected
    assert canonicalize_phone("+91 09310889252") == expected

    # International numbers
    assert canonicalize_phone("+14155552671") == "+14155552671"

def test_get_phone_lookup_variants():
    variants = get_phone_lookup_variants("9310889252")
    assert "+919310889252" in variants
    assert "9310889252" in variants
    assert "09310889252" in variants
    assert "919310889252" in variants
    assert "+9310889252" in variants

async def test_patient_precheck_endpoint(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone = f"+9198{str(uuid.uuid4().int)[:8]}"
    
    # 1. Phone with no existing patient
    res_empty = await client.get(f"/api/v1/patients/check-phone?phone={phone}", headers=staff_auth_headers)
    assert res_empty.status_code == 200
    data_empty = res_empty.json()
    assert data_empty["hasExisting"] is False
    assert len(data_empty["families"]) == 0
    assert len(data_empty["patients"]) == 0

    # 2. Create patient on this phone
    res_create = await client.post("/api/v1/patients", json={
        "fullName": "Precheck Head Patient",
        "phone": phone
    }, headers=staff_auth_headers)
    assert res_create.status_code == 201

    # 3. Check again with equivalent raw 10-digit format
    raw_10 = phone[-10:]
    res_found = await client.get(f"/api/v1/patients/check-phone?phone={raw_10}", headers=staff_auth_headers)
    assert res_found.status_code == 200
    data_found = res_found.json()
    assert data_found["hasExisting"] is True
    assert len(data_found["families"]) >= 1
    assert data_found["families"][0]["familyHead"]["fullName"] == "Precheck Head Patient"
    assert len(data_found["patients"]) >= 1

async def test_phone_format_equivalence_triggers_family_found(client: AsyncClient, staff_auth_headers: dict, db_session):
    # Register with 10 digits
    core_10 = f"98{str(uuid.uuid4().int)[:8]}"
    res1 = await client.post("/api/v1/patients", json={
        "fullName": "Primary Head",
        "phone": core_10
    }, headers=staff_auth_headers)
    assert res1.status_code == 201
    head_data = res1.json()
    assert head_data["isFamilyHead"] is True
    family_id = head_data["familyId"]

    # Try registering with +91 format and different name -> must trigger EXISTING_FAMILY_FOUND
    res2 = await client.post("/api/v1/patients", json={
        "fullName": "Secondary Member",
        "phone": f"+91 {core_10[:5]} {core_10[5:]}"
    }, headers=staff_auth_headers)
    assert res2.status_code == 409
    err2 = res2.json()["detail"]
    assert err2["code"] == "EXISTING_FAMILY_FOUND"
    assert err2["familyId"] == family_id
    assert err2["familyHead"]["fullName"] == "Primary Head"
    assert "candidates" in err2
    assert len(err2["candidates"]) >= 1

    # Re-submitting with confirmExistingFamily=True links to the family
    res3 = await client.post("/api/v1/patients", json={
        "fullName": "Secondary Member",
        "phone": f"+91{core_10}",
        "confirmExistingFamily": True,
        "targetFamilyId": family_id
    }, headers=staff_auth_headers)
    assert res3.status_code == 201
    member_data = res3.json()
    assert member_data["isFamilyHead"] is False
    assert member_data["familyId"] == family_id

    # Verify head was not changed and both patients are preserved
    head_after = await patient_repo.get_by_id(db_session, uuid.UUID(head_data["id"]))
    assert head_after.isFamilyHead is True
    assert head_after.fullName == "Primary Head"

async def test_multiple_candidate_families_selection(client: AsyncClient, staff_auth_headers: dict, db_session):
    core_10 = f"97{str(uuid.uuid4().int)[:8]}"
    phone1 = f"+91{core_10}"

    # Create Family 1
    p1_in = await client.post("/api/v1/patients", json={
        "fullName": "Head Family Alpha",
        "phone": phone1
    }, headers=staff_auth_headers)
    assert p1_in.status_code == 201
    fam1_id = p1_in.json()["familyId"]

    # Manually simulate a second distinct family on same canonical phone (legacy anomaly)
    fam2 = await family_repo.create(db_session, canonical_phone=phone1)
    p2 = await patient_repo.create(db_session, patient_in=patient_repo.PatientCreate(
        fullName="Head Family Beta",
        phone=phone1
    ), family_id=fam2.id, is_family_head=True)
    await family_repo.set_head_patient(db_session, fam2, p2.id)
    await db_session.commit()

    # Now register a 3rd person on this phone
    res_challenge = await client.post("/api/v1/patients", json={
        "fullName": "New Patient Gamma",
        "phone": core_10
    }, headers=staff_auth_headers)
    assert res_challenge.status_code == 409
    err = res_challenge.json()["detail"]
    assert err["code"] == "EXISTING_FAMILY_FOUND"
    assert len(err["candidates"]) == 2
    candidate_ids = {c["familyId"] for c in err["candidates"]}
    assert fam1_id in candidate_ids
    assert str(fam2.id) in candidate_ids

    # Staff explicitly selects Family Beta
    res_link = await client.post("/api/v1/patients", json={
        "fullName": "New Patient Gamma",
        "phone": core_10,
        "confirmExistingFamily": True,
        "targetFamilyId": str(fam2.id)
    }, headers=staff_auth_headers)
    assert res_link.status_code == 201
    linked_data = res_link.json()
    assert linked_data["familyId"] == str(fam2.id)
    assert linked_data["isFamilyHead"] is False

async def test_rule_c_exact_duplicate_rejected(client: AsyncClient, staff_auth_headers: dict):
    core_10 = f"96{str(uuid.uuid4().int)[:8]}"
    name = "Exact Duplicate Person"

    res1 = await client.post("/api/v1/patients", json={
        "fullName": name,
        "phone": f"+91 {core_10}"
    }, headers=staff_auth_headers)
    assert res1.status_code == 201

    # Exact duplicate submission
    res_dup = await client.post("/api/v1/patients", json={
        "fullName": "  exact duplicate   person  ",
        "phone": f"0{core_10}"
    }, headers=staff_auth_headers)
    assert res_dup.status_code == 409
    err = res_dup.json()["detail"]
    assert err["code"] == "PATIENT_ALREADY_EXISTS"
    assert "already exists" in err["message"].lower()

async def test_unauthorized_user_cannot_create_or_check(client: AsyncClient):
    res = await client.get("/api/v1/patients/check-phone?phone=9876543210")
    assert res.status_code in (401, 403)
    
    res2 = await client.post("/api/v1/patients", json={
        "fullName": "Hacker",
        "phone": "+919876543210"
    })
    assert res2.status_code in (401, 403)
