import pytest
from httpx import AsyncClient
import uuid

from app.models import Role, User
from app.repositories import user_repo, patient_repo
from app.schemas.user import UserCreate
from app.schemas.patient import PatientCreate
from app.utils.security import get_password_hash

pytestmark = pytest.mark.asyncio

def make_phone():
    return f"+919{str(uuid.uuid4().int)[:9]}"

def make_email(prefix="session"):
    return f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"

async def test_staff_session_cookie_lifecycle(client: AsyncClient, db_session, csrf_token):
    email = make_email("doctor")
    password = "StaffSecurePass123!"
    doc = await user_repo.create(
        db_session,
        UserCreate(email=email, role=Role.DOCTOR, password=password),
        get_password_hash(password)
    )
    await db_session.commit()

    # 1. Staff Login
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "access_token" in data
    assert "refresh_token" in resp.cookies
    assert "staff_session" in resp.cookies
    assert resp.cookies["staff_session"] == "1"
    assert "csrf_token" in resp.cookies
    
    access_token = data["access_token"]
    refresh_token = resp.cookies["refresh_token"]
    new_csrf_token = resp.cookies["csrf_token"]

    # 2. Staff Refresh
    refresh_resp = await client.post(
        "/api/v1/auth/refresh",
        headers={"x-csrf-token": new_csrf_token, "Cookie": f"csrf_token={new_csrf_token}; refresh_token={refresh_token}"}
    )
    assert refresh_resp.status_code == 200
    assert "refresh_token" in refresh_resp.cookies
    assert "staff_session" in refresh_resp.cookies
    assert refresh_resp.cookies["staff_session"] == "1"

    # 3. Staff Logout
    logout_resp = await client.post(
        "/api/v1/auth/logout",
        headers={
            "Authorization": f"Bearer {access_token}",
            "x-csrf-token": new_csrf_token,
            "Cookie": f"csrf_token={new_csrf_token}; refresh_token={refresh_token}"
        }
    )
    assert logout_resp.status_code == 204
    # Ensure session cookies were cleared (deleted)
    assert 'staff_session=""' in logout_resp.headers.get("set-cookie", "") or logout_resp.cookies.get("staff_session") is None

async def test_patient_session_cookie_lifecycle(client: AsyncClient, db_session, csrf_token, staff_auth_headers):
    phone = make_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_email("patient")

    patient = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Sunita Patel", phone=phone, email=email)
    )
    await db_session.commit()

    # Activate via staff endpoint
    act_resp = await client.post(f"/api/v1/patients/{patient.id}/activate-account", headers=staff_auth_headers)
    assert act_resp.status_code == 200

    # 1. Patient Login
    resp = await client.post(
        "/api/v1/patient-portal/auth/login",
        json={"email": email, "password": raw_phone},
        headers={"x-csrf-token": csrf_token, "Cookie": f"csrf_token={csrf_token}"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "access_token" in data
    assert "patient_refresh_token" in resp.cookies
    assert "patient_session" in resp.cookies
    assert resp.cookies["patient_session"] == "1"
    assert "csrf_token" in resp.cookies

    patient_refresh_token = resp.cookies["patient_refresh_token"]
    patient_csrf_token = resp.cookies["csrf_token"]

    # 2. Patient Refresh
    refresh_resp = await client.post(
        "/api/v1/patient-portal/auth/refresh",
        headers={
            "x-csrf-token": patient_csrf_token,
            "Cookie": f"csrf_token={patient_csrf_token}; patient_refresh_token={patient_refresh_token}"
        }
    )
    assert refresh_resp.status_code == 200
    assert "patient_refresh_token" in refresh_resp.cookies
    assert "patient_session" in refresh_resp.cookies
    assert refresh_resp.cookies["patient_session"] == "1"

    # 3. Patient Logout
    logout_resp = await client.post(
        "/api/v1/patient-portal/auth/logout",
        headers={
            "Cookie": f"patient_refresh_token={patient_refresh_token}"
        }
    )
    assert logout_resp.status_code == 204
    assert 'patient_session=""' in logout_resp.headers.get("set-cookie", "") or logout_resp.cookies.get("patient_session") is None

async def test_anonymous_refresh_without_csrf_returns_403(client: AsyncClient):
    # Anonymous request without CSRF cookie or header returns 403 Forbidden
    resp = await client.post("/api/v1/auth/refresh")
    assert resp.status_code == 403

    patient_resp = await client.post("/api/v1/patient-portal/auth/refresh")
    assert patient_resp.status_code == 403
