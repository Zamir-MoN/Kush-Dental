import pytest
import uuid
from unittest.mock import patch
from httpx import AsyncClient
from pydantic import ValidationError

from app.schemas.blog import BlogCreate, BlogUpdate, validate_url_scheme
from app.models import Role, User
from app.utils.security import create_access_token


# ==============================================================================
# KD-SEC-01: Protocol-relative URL and path validation
# ==============================================================================

def test_kd_sec_01_reject_protocol_relative_and_network_shares():
    rejected_urls = [
        "//evil.com/payload.png",
        "//malicious-site.com",
        "//attacker.org/exploit.jpg",
        "  //evil.com/spaced.png  ",
        "/\\evil.com/test",
        "\\evil.com\\share",
        "\\\\attacker.com\\share\\file.png",
        "javascript:alert(1)",
        "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTs8L3NjcmlwdD4=",
        "ftp://files.example.com/test.png",
        "blob:https://example.com/test"
    ]
    for url in rejected_urls:
        with pytest.raises(ValidationError):
            BlogCreate(
                title="Test Blog",
                slug="test-blog-slug",
                content="Valid content here",
                coverImage=url
            )
        with pytest.raises(ValidationError):
            BlogUpdate(coverImage=url)

def test_kd_sec_01_allow_legitimate_urls_and_local_paths():
    allowed_urls = [
        ("https://example.com/image.png", "https://example.com/image.png"),
        ("http://example.com/image.jpg", "http://example.com/image.jpg"),
        ("/api/v1/media/banner.png", "/api/v1/media/banner.png"),
        ("/uploads/dentistry-2026.webp", "/uploads/dentistry-2026.webp"),
        ("  https://example.com/image.png  ", "https://example.com/image.png"),
        ("  /api/v1/media/banner.png  ", "/api/v1/media/banner.png"),
    ]
    for raw_url, expected in allowed_urls:
        blog = BlogCreate(
            title="Valid Blog",
            slug="valid-blog-slug",
            content="Valid content here",
            coverImage=raw_url
        )
        assert blog.coverImage == expected

# ==============================================================================
# KD-SEC-02: Public urgent visit exception detail disclosure
# ==============================================================================

@pytest.mark.asyncio
async def test_kd_sec_02_unexpected_exception_masks_internal_details(client: AsyncClient):
    """
    Unexpected exceptions during urgent visit creation must return generic 500 error
    without leaking internal traceback, database query strings, or exception types.
    """
    payload = {
        "name": f"Urgent Test {uuid.uuid4().hex[:6]}",
        "phone": f"+919{uuid.uuid4().int % 1000000000:09d}",
        "email": f"urgent_{uuid.uuid4().hex[:8]}@example.com",
        "problemDescription": "Severe acute pain",
        "startedWhen": "1 hour ago",
        "preferredContactMethod": "Phone call",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }

    # Simulate an internal unhandled database/service exception
    with patch("app.services.urgent_visit_service.validate_no_active_urgent_visit", side_effect=RuntimeError("psycopg2.OperationalError: FATAL: internal db connection leaked credentials")):
        resp = await client.post(
            "/api/v1/public/urgent-visits",
            json=payload,
            headers={"Idempotency-Key": str(uuid.uuid4())}
        )
        assert resp.status_code == 500
        data = resp.json()
        assert "An unexpected error occurred while processing your urgent visit request" in data["detail"]
        assert "psycopg2" not in data["detail"]
        assert "OperationalError" not in data["detail"]
        assert "credentials" not in data["detail"]

@pytest.mark.asyncio
async def test_kd_sec_02_intentional_http_exceptions_preserved(client: AsyncClient):
    """
    Intentional HTTPExceptions (e.g. 400 for bad UUID) must retain their specific status codes.
    """
    payload = {
        "name": "Invalid Idempotency",
        "phone": "+919876543210",
        "email": "invalid@example.com",
        "problemDescription": "Severe acute tooth pain",
        "startedWhen": "Today",
        "preferredContactMethod": "Phone call",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    resp = await client.post(
        "/api/v1/public/urgent-visits",
        json=payload,
        headers={"Idempotency-Key": "not-a-valid-uuid"}
    )
    assert resp.status_code == 400
    assert "Invalid Idempotency-Key format" in resp.json()["detail"]

# ==============================================================================
# KD-SEC-03: Patient token rejection in staff authentication dependency
# ==============================================================================

@pytest.mark.asyncio
async def test_kd_sec_03_patient_token_rejected_on_staff_endpoints(
    client: AsyncClient,
    doctor_user: User
):
    """
    A patient token with type='PATIENT_PORTAL' must be rejected with 401 on staff endpoints
    before performing staff-user authorization or database lookup.
    """
    # Patient token with subject that does NOT exist as a staff User
    patient_token = create_access_token({
        "sub": str(uuid.uuid4()),
        "email": "patient@example.com",
        "patientId": str(uuid.uuid4()),
        "type": "PATIENT_PORTAL"
    })
    headers = {"Authorization": f"Bearer {patient_token}"}

    # Test staff/doctor endpoints
    resp_users = await client.get("/api/v1/users", headers=headers)
    assert resp_users.status_code == 401
    assert "patient tokens are not permitted on staff endpoints" in resp_users.json()["detail"]

    resp_apts = await client.get("/api/v1/appointments", headers=headers)
    assert resp_apts.status_code == 401
    assert "patient tokens are not permitted on staff endpoints" in resp_apts.json()["detail"]

    resp_patients = await client.get("/api/v1/patients", headers=headers)
    assert resp_patients.status_code == 401
    assert "patient tokens are not permitted on staff endpoints" in resp_patients.json()["detail"]

@pytest.mark.asyncio
async def test_kd_sec_03_patient_token_matching_staff_id_rejected(
    client: AsyncClient,
    staff_user: User
):
    """
    Even if a patient token happens to contain the UUID of an existing staff member as its 'sub',
    the type='PATIENT_PORTAL' check MUST reject it before trusting it as a staff session.
    """
    colliding_patient_token = create_access_token({
        "sub": str(staff_user.id),
        "email": staff_user.email,
        "type": "PATIENT_PORTAL"
    })
    headers = {"Authorization": f"Bearer {colliding_patient_token}"}
    resp = await client.get("/api/v1/patients", headers=headers)
    assert resp.status_code == 401
    assert "patient tokens are not permitted on staff endpoints" in resp.json()["detail"]

@pytest.mark.asyncio
async def test_kd_sec_03_malformed_token_claims_rejected(client: AsyncClient):
    """
    Tokens with missing or malformed claims must fail securely with 401.
    """
    # 1. Missing sub
    token_no_sub = create_access_token({"role": "STAFF"})
    resp1 = await client.get("/api/v1/patients", headers={"Authorization": f"Bearer {token_no_sub}"})
    assert resp1.status_code == 401
    assert "Invalid token" in resp1.json()["detail"]

    # 2. Non-UUID sub
    token_bad_sub = create_access_token({"sub": "admin-username", "role": "STAFF"})
    resp2 = await client.get("/api/v1/patients", headers={"Authorization": f"Bearer {token_bad_sub}"})
    assert resp2.status_code == 401
    assert "Invalid token" in resp2.json()["detail"]

    # 3. Non-dict payload (e.g. malformed JWT string)
    resp3 = await client.get("/api/v1/patients", headers={"Authorization": "Bearer not.a.valid.jwt"})
    assert resp3.status_code == 401
    assert "Invalid token" in resp3.json()["detail"]
