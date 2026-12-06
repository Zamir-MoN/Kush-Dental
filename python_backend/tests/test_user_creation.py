import pytest
import uuid
from httpx import AsyncClient
from sqlalchemy.future import select
from app.models import Role, AuditLog, User
from app.utils.security import verify_password

pytestmark = pytest.mark.asyncio

async def test_missing_csrf_rejected(client: AsyncClient):
    payload = {
        "email": f"test_{uuid.uuid4().hex[:8]}@example.com",
        "password": "Password123!",
        "role": "STAFF"
    }
    resp = await client.post("/api/v1/users", json=payload)
    assert resp.status_code == 403

async def test_unauthenticated_cannot_create_user(client: AsyncClient, csrf_token: str):
    payload = {
        "email": f"test_{uuid.uuid4().hex[:8]}@example.com",
        "password": "Password123!",
        "role": "STAFF"
    }
    headers = {
        "x-csrf-token": csrf_token,
        "Cookie": f"csrf_token={csrf_token}"
    }
    resp = await client.post("/api/v1/users", json=payload, headers=headers)
    assert resp.status_code == 401

async def test_staff_cannot_create_user(client: AsyncClient, staff_auth_headers: dict):
    payload = {
        "email": f"test_{uuid.uuid4().hex[:8]}@example.com",
        "password": "Password123!",
        "role": "STAFF"
    }
    resp = await client.post("/api/v1/users", json=payload, headers=staff_auth_headers)
    assert resp.status_code == 403

async def test_doctor_can_create_staff_user(client: AsyncClient, doctor_auth_headers: dict, db_session):
    unique_email = f"staff_{uuid.uuid4().hex[:8]}@kushdental.in"
    payload = {
        "email": unique_email,
        "password": "SecurePassword123!",
        "role": "STAFF"
    }
    resp = await client.post("/api/v1/users", json=payload, headers=doctor_auth_headers)
    assert resp.status_code == 201
    data = resp.json()

    # Schema safety: check returned fields
    assert "id" in data
    assert data["email"] == unique_email
    assert data["role"] == "STAFF"
    assert "createdAt" in data
    assert "updatedAt" in data
    assert "password" not in data
    assert "passwordHash" not in data
    assert "token" not in data

    # Verify password hash stored in DB
    user_id = data["id"]
    db_res = await db_session.execute(select(User).where(User.id == user_id))
    db_user = db_res.scalar_one_or_none()
    assert db_user is not None
    assert db_user.passwordHash is not None
    assert db_user.passwordHash != "SecurePassword123!"
    assert verify_password("SecurePassword123!", db_user.passwordHash)

    # Verify audit event
    audit_res = await db_session.execute(
        select(AuditLog).where(
            AuditLog.resourceId == user_id,
            AuditLog.action == "USER_CREATED"
        )
    )
    audit = audit_res.scalar_one_or_none()
    assert audit is not None
    assert audit.result.value == "SUCCESS"

async def test_doctor_can_create_doctor_user(client: AsyncClient, doctor_auth_headers: dict):
    unique_email = f"doc_{uuid.uuid4().hex[:8]}@kushdental.in"
    payload = {
        "email": unique_email,
        "password": "DocSecurePassword123!",
        "role": "DOCTOR"
    }
    resp = await client.post("/api/v1/users", json=payload, headers=doctor_auth_headers)
    assert resp.status_code == 201
    data = resp.json()
    assert data["email"] == unique_email
    assert data["role"] == "DOCTOR"
    assert "passwordHash" not in data

async def test_admin_role_creation_forbidden(client: AsyncClient, doctor_auth_headers: dict):
    payload = {
        "email": f"admin_{uuid.uuid4().hex[:8]}@kushdental.in",
        "password": "AdminPassword123!",
        "role": "ADMIN"
    }
    resp = await client.post("/api/v1/users", json=payload, headers=doctor_auth_headers)
    assert resp.status_code == 422

async def test_short_password_rejected(client: AsyncClient, doctor_auth_headers: dict):
    payload = {
        "email": f"short_{uuid.uuid4().hex[:8]}@kushdental.in",
        "password": "sh", # < 4 characters
        "role": "STAFF"
    }
    resp = await client.post("/api/v1/users", json=payload, headers=doctor_auth_headers)
    assert resp.status_code == 422

async def test_extra_fields_rejected(client: AsyncClient, doctor_auth_headers: dict):
    payload = {
        "email": f"extra_{uuid.uuid4().hex[:8]}@kushdental.in",
        "password": "ValidPassword123!",
        "role": "STAFF",
        "isAdmin": True,
        "permissions": ["ALL"]
    }
    resp = await client.post("/api/v1/users", json=payload, headers=doctor_auth_headers)
    assert resp.status_code == 422

async def test_duplicate_email_returns_409(client: AsyncClient, doctor_auth_headers: dict):
    email = f"duplicate_{uuid.uuid4().hex[:8]}@kushdental.in"
    payload = {
        "email": email,
        "password": "ValidPassword123!",
        "role": "STAFF"
    }
    resp1 = await client.post("/api/v1/users", json=payload, headers=doctor_auth_headers)
    assert resp1.status_code == 201

    # Attempt to create again with identical email
    resp2 = await client.post("/api/v1/users", json=payload, headers=doctor_auth_headers)
    assert resp2.status_code == 409
    assert "already registered" in resp2.json()["detail"].lower()

async def test_created_user_can_login(client: AsyncClient, doctor_auth_headers: dict):
    email = f"login_test_{uuid.uuid4().hex[:8]}@kushdental.in"
    password = "MyLoginPassword123!"
    payload = {
        "email": email,
        "password": password,
        "role": "STAFF"
    }
    resp = await client.post("/api/v1/users", json=payload, headers=doctor_auth_headers)
    assert resp.status_code == 201

    # Authenticate with credentials
    login_resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login_resp.status_code == 200
    login_data = login_resp.json()
    assert "user" in login_data
    assert login_data["user"]["email"] == email
    assert login_data["user"]["role"] == "STAFF"
