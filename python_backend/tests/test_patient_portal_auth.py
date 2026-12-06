import pytest
from httpx import AsyncClient
import uuid
from app.models import Role, Patient, FamilyGroup, FamilyAccount
from app.repositories import patient_repo, family_repo, family_account_repo
from app.schemas.patient import PatientCreate
from app.services import patient_portal_service
from app.utils.phone import canonicalize_phone

pytestmark = pytest.mark.asyncio

def make_test_phone():
    return f"+919{str(uuid.uuid4().int)[:9]}"

def make_test_email(prefix="pat"):
    return f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"

async def test_single_profile_auto_selection_on_login(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone = make_test_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_test_email("single")
    p = await patient_repo.create(db_session, PatientCreate(
        fullName="Single Profile Patient",
        phone=phone,
        email=email
    ))
    await db_session.commit()

    # Activate
    await client.post(f"/api/v1/patients/{p.id}/activate-account", headers=staff_auth_headers)

    # Patient Login
    res_login = await client.post("/api/v1/patient-portal/auth/login", json={
        "email": email,
        "password": raw_phone
    })
    assert res_login.status_code == 200
    data = res_login.json()
    assert data["requiresProfileSelection"] is False
    assert data["selectedPatient"] is not None
    assert data["selectedPatient"]["fullName"] == "Single Profile Patient"
    assert len(data["availableProfiles"]) == 1
    assert "access_token" in data
    assert "patient_refresh_token" in res_login.cookies


async def test_multiple_profile_requires_selection_and_selects_profile(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone = make_test_phone()
    raw_phone = phone.replace("+91", "").strip()
    canonical = canonicalize_phone(phone)
    head_email = make_test_email("head")
    mem2_email = make_test_email("mem2")
    mem3_email = make_test_email("mem3")

    # Create Head
    head = await patient_repo.create(db_session, PatientCreate(
        fullName="Danish Head",
        phone=phone,
        email=head_email
    ), is_family_head=True)
    fam = await family_repo.create(db_session, canonical_phone=canonical, head_patient_id=head.id)
    head.familyId = fam.id
    db_session.add(head)

    # Create Member 2
    mem2 = await patient_repo.create(db_session, PatientCreate(
        fullName="Family Member Two",
        phone=phone,
        email=mem2_email
    ), family_id=fam.id, is_family_head=False)

    # Create Member 3
    mem3 = await patient_repo.create(db_session, PatientCreate(
        fullName="Family Member Three",
        phone=phone,
        email=mem3_email
    ), family_id=fam.id, is_family_head=False)
    await db_session.commit()

    # Activate via head
    await client.post(f"/api/v1/patients/{head.id}/activate-account", headers=staff_auth_headers)

    # Login
    res_login = await client.post("/api/v1/patient-portal/auth/login", json={
        "email": head_email,
        "password": raw_phone
    })
    assert res_login.status_code == 200
    login_data = res_login.json()
    assert login_data["requiresProfileSelection"] is True
    assert login_data["selectedPatient"] is None
    assert len(login_data["availableProfiles"]) == 3
    names = [p["fullName"] for p in login_data["availableProfiles"]]
    assert "Danish Head" in names
    assert "Family Member Two" in names
    assert "Family Member Three" in names

    token = login_data["access_token"]
    csrf_token = res_login.cookies.get("csrf_token")
    headers = {
        "Authorization": f"Bearer {token}",
        "x-csrf-token": csrf_token,
        "Cookie": f"csrf_token={csrf_token}"
    }

    # Select Member Two
    res_select = await client.post("/api/v1/patient-portal/auth/select-profile", json={
        "patientId": str(mem2.id)
    }, headers=headers)
    assert res_select.status_code == 200
    select_data = res_select.json()
    assert select_data["requiresProfileSelection"] is False
    assert select_data["selectedPatient"]["fullName"] == "Family Member Two"
    assert select_data["selectedPatient"]["id"] == str(mem2.id)

    # Now verify me endpoint returns Member Two as selectedPatient
    new_token = select_data["access_token"]
    res_me = await client.get("/api/v1/patient-portal/me", headers={"Authorization": f"Bearer {new_token}"})
    assert res_me.status_code == 200
    me_data = res_me.json()
    assert me_data["selectedPatient"]["id"] == str(mem2.id)
    assert me_data["selectedPatient"]["fullName"] == "Family Member Two"


async def test_cross_family_profile_selection_forbidden(client: AsyncClient, staff_auth_headers: dict, db_session):
    phoneA = make_test_phone()
    raw_phoneA = phoneA.replace("+91", "").strip()
    emailA = make_test_email("familyA")

    phoneB = make_test_phone()
    emailB = make_test_email("familyB")

    # Family A
    pA = await patient_repo.create(db_session, PatientCreate(
        fullName="Family A Patient",
        phone=phoneA,
        email=emailA
    ))
    # Family B
    pB = await patient_repo.create(db_session, PatientCreate(
        fullName="Family B Patient",
        phone=phoneB,
        email=emailB
    ))
    await db_session.commit()

    await client.post(f"/api/v1/patients/{pA.id}/activate-account", headers=staff_auth_headers)
    await client.post(f"/api/v1/patients/{pB.id}/activate-account", headers=staff_auth_headers)

    # Login as Family A
    res_login = await client.post("/api/v1/patient-portal/auth/login", json={
        "email": emailA,
        "password": raw_phoneA
    })
    token = res_login.json()["access_token"]
    csrf_token = res_login.cookies.get("csrf_token")
    headers = {
        "Authorization": f"Bearer {token}",
        "x-csrf-token": csrf_token,
        "Cookie": f"csrf_token={csrf_token}"
    }

    # Attempt to select Family B's patient
    res_idor = await client.post("/api/v1/patient-portal/auth/select-profile", json={
        "patientId": str(pB.id)
    }, headers=headers)
    assert res_idor.status_code == 403
    assert "Unauthorized" in res_idor.json()["detail"]


async def test_patient_token_cannot_access_staff_routes(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone = make_test_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_test_email("regular")
    p = await patient_repo.create(db_session, PatientCreate(
        fullName="Regular Patient",
        phone=phone,
        email=email
    ))
    await db_session.commit()
    await client.post(f"/api/v1/patients/{p.id}/activate-account", headers=staff_auth_headers)

    res_login = await client.post("/api/v1/patient-portal/auth/login", json={
        "email": email,
        "password": raw_phone
    })
    patient_token = res_login.json()["access_token"]

    # Try accessing staff routes with patient token
    res_staff = await client.get("/api/v1/patients", headers={"Authorization": f"Bearer {patient_token}"})
    assert res_staff.status_code == 401

    res_users = await client.get("/api/v1/users", headers={"Authorization": f"Bearer {patient_token}"})
    assert res_users.status_code == 401


async def test_password_change_flow(client: AsyncClient, staff_auth_headers: dict, db_session):
    phone = make_test_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_test_email("pwdchange")
    p = await patient_repo.create(db_session, PatientCreate(
        fullName="Password Change Patient",
        phone=phone,
        email=email
    ))
    await db_session.commit()
    await client.post(f"/api/v1/patients/{p.id}/activate-account", headers=staff_auth_headers)

    res_login = await client.post("/api/v1/patient-portal/auth/login", json={
        "email": email,
        "password": raw_phone
    })
    token = res_login.json()["access_token"]
    csrf_token = res_login.cookies.get("csrf_token")
    headers = {
        "Authorization": f"Bearer {token}",
        "x-csrf-token": csrf_token,
        "Cookie": f"csrf_token={csrf_token}"
    }

    # Change password
    res_change = await client.post("/api/v1/patient-portal/auth/change-password", json={
        "currentPassword": raw_phone,
        "newPassword": "BrandNewSecurePassword123!"
    }, headers=headers)
    assert res_change.status_code == 200

    # Old password no longer works
    res_old = await client.post("/api/v1/patient-portal/auth/login", json={
        "email": email,
        "password": raw_phone
    })
    assert res_old.status_code == 401

    # New password works and mustChangePassword is False
    res_new = await client.post("/api/v1/patient-portal/auth/login", json={
        "email": email,
        "password": "BrandNewSecurePassword123!"
    })
    assert res_new.status_code == 200
    assert res_new.json()["mustChangePassword"] is False
