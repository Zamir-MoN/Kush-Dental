import pytest
from httpx import AsyncClient
import uuid
from app.repositories import patient_repo, family_repo

pytestmark = pytest.mark.asyncio

async def test_direct_registration_follows_family_rules(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone = f"+9198{str(uuid.uuid4().int)[:8]}"

    # 1. Rule A: Brand new phone creates patient and new FamilyGroup, designated as Head
    res1 = await client.post("/api/v1/patients", json={
        "fullName": "Direct Head Patient",
        "phone": phone,
        "email": "head@example.com"
    }, headers=staff_auth_headers)
    assert res1.status_code == 201
    p1 = res1.json()
    assert p1["isFamilyHead"] is True
    assert p1["familyId"] is not None

    family_id = p1["familyId"]

    # 2. Rule B: Same phone with different name triggers EXISTING_FAMILY_FOUND challenge
    res2 = await client.post("/api/v1/patients", json={
        "fullName": "Direct Family Member",
        "phone": phone,
        "email": "member@example.com"
    }, headers=staff_auth_headers)
    assert res2.status_code == 409
    err2 = res2.json()["detail"]
    assert err2["code"] == "EXISTING_FAMILY_FOUND"
    assert err2["familyId"] == family_id
    assert err2["familyHead"]["fullName"] == "Direct Head Patient"

    # 3. Rule B Confirmed: re-submitting with confirmExistingFamily=True creates member linked to family
    res3 = await client.post("/api/v1/patients", json={
        "fullName": "Direct Family Member",
        "phone": phone,
        "email": "member@example.com",
        "confirmExistingFamily": True,
        "targetFamilyId": family_id
    }, headers=staff_auth_headers)
    assert res3.status_code == 201
    p2 = res3.json()
    assert p2["isFamilyHead"] is False
    assert p2["familyId"] == family_id

    # 4. Verify family members list
    family = await family_repo.get_by_id(db_session, uuid.UUID(family_id))
    assert family is not None
    assert family.headPatientId == uuid.UUID(p1["id"])
    members = await patient_repo.get_by_family_id(db_session, uuid.UUID(family_id))
    assert len(members) == 2
    assert members[0].isFamilyHead is True
    assert members[0].fullName == "Direct Head Patient"
    assert members[1].isFamilyHead is False
    assert members[1].fullName == "Direct Family Member"

    # 5. Rule C: Same phone and same name rejected as duplicate
    res_dup = await client.post("/api/v1/patients", json={
        "fullName": "Direct Head Patient",
        "phone": phone
    }, headers=staff_auth_headers)
    assert res_dup.status_code == 409
    assert res_dup.json()["detail"]["code"] == "PATIENT_ALREADY_EXISTS"
