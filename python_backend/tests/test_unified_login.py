import pytest
from httpx import AsyncClient
import uuid
from datetime import datetime, timezone
from unittest.mock import patch

from app.models import Role, User, FamilyAccount, Patient, FamilyGroup
from app.repositories import user_repo, patient_repo, family_repo, family_account_repo
from app.schemas.user import UserCreate
from app.schemas.patient import PatientCreate
from app.utils.security import get_password_hash, create_access_token
from app.core.config import settings

pytestmark = pytest.mark.asyncio

def make_phone():
    return f"+919{str(uuid.uuid4().int)[:9]}"

def make_email(prefix="unified"):
    return f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"

# 1. Valid Doctor Login
async def test_unified_login_doctor_success(client: AsyncClient, db_session, csrf_token):
    email = make_email("doc")
    password = "docpassword123"
    doc = await user_repo.create(
        db_session,
        UserCreate(email=email, role=Role.DOCTOR, password=password),
        get_password_hash(password)
    )
    await db_session.commit()

    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["role"] == "DOCTOR"
    assert data["redirect_url"] == "/staff/dashboard"
    assert data["user"]["email"] == email
    assert "access_token" in data
    assert "refresh_token" in resp.cookies

# 2. Valid Staff Login
async def test_unified_login_staff_success(client: AsyncClient, db_session, csrf_token):
    email = make_email("staff")
    password = "staffpassword123"
    staff = await user_repo.create(
        db_session,
        UserCreate(email=email, role=Role.STAFF, password=password),
        get_password_hash(password)
    )
    await db_session.commit()

    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["role"] == "STAFF"
    assert data["redirect_url"] == "/staff/dashboard"
    assert data["user"]["email"] == email
    assert "access_token" in data
    assert "refresh_token" in resp.cookies

# 3. Valid Patient Login (Single Profile - Auto Selected)
async def test_unified_login_patient_single_profile(client: AsyncClient, db_session, csrf_token, staff_auth_headers):
    phone = make_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_email("patient")

    patient = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Rahul Sharma", phone=phone, email=email)
    )
    await db_session.commit()

    # Activate via staff endpoint
    act_resp = await client.post(f"/api/v1/patients/{patient.id}/activate-account", headers=staff_auth_headers)
    assert act_resp.status_code == 200

    # Login through unified /api/v1/auth/login
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": raw_phone},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["role"] == "PATIENT"
    assert data["redirect_url"] == "/book"
    assert data["requiresProfileSelection"] is False
    assert data["selectedPatient"] is not None
    assert data["selectedPatient"]["fullName"] == "Rahul Sharma"
    assert "access_token" in data
    assert "patient_refresh_token" in resp.cookies

# 4. Valid Patient Login (Multiple Profiles - Requires Profile Selection)
async def test_unified_login_patient_multiple_profiles(client: AsyncClient, db_session, csrf_token, staff_auth_headers):
    phone = make_phone()
    raw_phone = phone.replace("+91", "").strip()
    email_head = make_email("head")
    email_member = make_email("member")

    head = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Vikram Head", phone=phone, email=email_head),
        is_family_head=True
    )
    fam = await family_repo.create(db_session, canonical_phone=phone, head_patient_id=head.id)
    head.familyId = fam.id
    db_session.add(head)

    member = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Ananya Member", phone=phone, email=email_member),
        family_id=fam.id,
        is_family_head=False
    )
    await db_session.commit()

    # Activate
    await client.post(f"/api/v1/patients/{head.id}/activate-account", headers=staff_auth_headers)

    # Login through unified /api/v1/auth/login
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email_head, "password": raw_phone},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["role"] == "PATIENT"
    assert data["redirect_url"] == "/book"
    assert data["requiresProfileSelection"] is True
    assert data["selectedPatient"] is None
    assert len(data["availableProfiles"]) == 2

# 5. Invalid Password Rejection
async def test_unified_login_invalid_password(client: AsyncClient, db_session, csrf_token):
    email = make_email("doc_wrong")
    doc = await user_repo.create(
        db_session,
        UserCreate(email=email, role=Role.DOCTOR, password="correctpassword"),
        get_password_hash("correctpassword")
    )
    await db_session.commit()

    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "wrongpassword123"},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 401
    assert "Invalid email or password" in resp.json()["detail"]

# 6. Inactive / Deactivated Doctor Rejection
async def test_unified_login_inactive_doctor_rejected(client: AsyncClient, db_session, csrf_token):
    email = make_email("doc_inactive")
    doc = await user_repo.create(
        db_session,
        UserCreate(email=email, role=Role.DOCTOR, password="password123"),
        get_password_hash("password123")
    )
    doc.deletedAt = datetime.now(timezone.utc)
    db_session.add(doc)
    await db_session.commit()

    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "password123"},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 403
    assert "deactivated" in resp.json()["detail"].lower()

# 7. Inactive / Deactivated Patient Rejection
async def test_unified_login_inactive_patient_rejected(client: AsyncClient, db_session, csrf_token, staff_auth_headers):
    phone = make_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_email("pat_inactive")

    patient = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Inactive Patient", phone=phone, email=email)
    )
    await db_session.commit()

    # Activate first to create family account
    await client.post(f"/api/v1/patients/{patient.id}/activate-account", headers=staff_auth_headers)

    # Deactivate family account
    account = await family_account_repo.get_by_email(db_session, email)
    assert account is not None
    account.isActive = False
    db_session.add(account)
    await db_session.commit()

    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": raw_phone},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 403
    assert "deactivated" in resp.json()["detail"].lower()

# 8. Patient Token Rejected on Staff Endpoints (Strict Boundary)
async def test_patient_token_rejected_on_staff_dashboard(client: AsyncClient, db_session, staff_auth_headers):
    phone = make_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_email("pat_probe")

    patient = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Probe Patient", phone=phone, email=email)
    )
    await db_session.commit()

    await client.post(f"/api/v1/patients/{patient.id}/activate-account", headers=staff_auth_headers)

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": raw_phone}
    )
    assert login_resp.status_code == 200
    patient_token = login_resp.json()["access_token"]

    # Attempt to access protected staff dashboard API
    staff_resp = await client.get(
        "/api/v1/dashboard",
        headers={"Authorization": f"Bearer {patient_token}"}
    )
    assert staff_resp.status_code in (401, 403)

# 9. Staff Token Rejected on Patient Portal Endpoints
async def test_staff_token_rejected_on_patient_endpoints(client: AsyncClient, staff_auth_headers):
    resp = await client.get(
        "/api/v1/patient-portal/me",
        headers=staff_auth_headers
    )
    assert resp.status_code in (401, 403)

# 10. Unauthenticated Access Denied
async def test_unauthenticated_access_denied(client: AsyncClient):
    resp = await client.get("/api/v1/dashboard")
    assert resp.status_code == 401

# 11. Role Escalation Prevention: Frontend Manipulated Role Ignored
async def test_frontend_cannot_manipulate_role(client: AsyncClient, db_session, csrf_token):
    email = make_email("staff_manip")
    password = "staffpassword123"
    staff = await user_repo.create(
        db_session,
        UserCreate(email=email, role=Role.STAFF, password=password),
        get_password_hash(password)
    )
    await db_session.commit()

    # Client tries sending role="DOCTOR" or role="ADMIN" in payload (extra fields are forbidden)
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password, "role": "ADMIN"},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 422  # Extra fields forbidden by schema

# 12. Google Auth Unauthorized Email Rejected
async def test_google_auth_unauthorized_email_rejected(client: AsyncClient):
    unauth_email = "unauthorized_stranger_123@gmail.com"
    fake_id_info = {
        "iss": "https://accounts.google.com",
        "email_verified": True,
        "email": unauth_email,
        "sub": "fake_google_sub"
    }

    with patch("google.oauth2.id_token.verify_oauth2_token", return_value=fake_id_info):
        resp = await client.post(
            "/api/v1/auth/google",
            json={"credential": "valid_looking_fake_token_12345"}
        )
        assert resp.status_code == 403
        assert "not authorized" in resp.json()["detail"].lower()

# 13. Google Auth Authorized Staff Allowed
async def test_google_auth_allowlisted_staff_success(client: AsyncClient, db_session):
    staff_email = (settings.SEED_STAFF_EMAIL or "dadc1947@gmail.com").strip().lower()

    # Ensure user exists in test DB
    user = await user_repo.get_by_email(db_session, staff_email)
    if not user:
        user = await user_repo.create(
            db_session,
            UserCreate(email=staff_email, role=Role.STAFF, password="temp_password"),
            get_password_hash("temp_password")
        )
        await db_session.commit()

    fake_id_info = {
        "iss": "https://accounts.google.com",
        "email_verified": True,
        "email": staff_email,
        "sub": "fake_google_staff_sub"
    }

    with patch("google.oauth2.id_token.verify_oauth2_token", return_value=fake_id_info):
        resp = await client.post(
            "/api/v1/auth/google",
            json={"credential": "valid_looking_fake_staff_token"}
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["role"] == "STAFF"
        assert data["redirect_url"] == "/staff/dashboard"
        assert "access_token" in data
        assert "refresh_token" in resp.cookies

# 14. Google Auth Patient Allowed
async def test_google_auth_patient_success(client: AsyncClient, db_session, staff_auth_headers):
    phone = make_phone()
    email = make_email("google_patient")

    patient = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Google Patient", phone=phone, email=email)
    )
    await db_session.commit()

    # Activate
    await client.post(f"/api/v1/patients/{patient.id}/activate-account", headers=staff_auth_headers)

    fake_id_info = {
        "iss": "https://accounts.google.com",
        "email_verified": True,
        "email": email,
        "sub": "fake_google_patient_sub"
    }

    with patch("google.oauth2.id_token.verify_oauth2_token", return_value=fake_id_info):
        resp = await client.post(
            "/api/v1/auth/google",
            json={"credential": "valid_looking_fake_patient_token"}
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["role"] == "PATIENT"
        assert data["redirect_url"] == "/book"
        assert "patient_refresh_token" in resp.cookies

# 15. Backward-Compatible Patient Portal Auth Endpoint Remains Functional
async def test_legacy_patient_portal_auth_endpoint_functional(client: AsyncClient, db_session, staff_auth_headers):
    phone = make_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_email("pat_compat")

    patient = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Compat Patient", phone=phone, email=email)
    )
    await db_session.commit()

    await client.post(f"/api/v1/patients/{patient.id}/activate-account", headers=staff_auth_headers)

    # Directly hit /api/v1/patient-portal/auth/login
    resp = await client.post(
        "/api/v1/patient-portal/auth/login",
        json={"email": email, "password": raw_phone}
    )
    assert resp.status_code == 200
    assert "access_token" in resp.json()
    assert "patient_refresh_token" in resp.cookies
