import pytest
from datetime import datetime, timezone, timedelta
from pydantic import ValidationError
from fastapi import HTTPException

from app.schemas.auth import LoginRequest, GoogleLoginRequest
from app.schemas.patient_account import (
    PatientAccountLoginRequest,
    PatientGoogleLoginRequest,
    ChangePasswordRequest
)
from app.schemas.lead import PublicLeadCreate, PublicUrgentVisitCreate
from app.api.rate_limiter import check_public_lead_rate_limit, check_login_rate_limit

# ============================================================================
# Phase 1: Input Validation Bounds & ReDoS/DoS Defense Tests
# ============================================================================

def test_login_request_password_max_length_enforced():
    """Passwords exceeding 128 characters must be rejected to prevent bcrypt CPU exhaustion DoS."""
    valid = LoginRequest(email="staff@kushdental.in", password="A" * 128)
    assert len(valid.password) == 128

    with pytest.raises(ValidationError) as exc:
        LoginRequest(email="staff@kushdental.in", password="A" * 129)
    assert any(e["type"] == "string_too_long" for e in exc.value.errors())

def test_login_request_extra_fields_forbidden():
    """Extra unexpected payload fields must be forbidden."""
    with pytest.raises(ValidationError) as exc:
        LoginRequest(email="staff@kushdental.in", password="ValidPassword123!", role="ADMIN")
    assert any("extra_forbidden" in e["type"] for e in exc.value.errors())

def test_google_login_request_credential_bounds():
    """Google OAuth credentials must be bounded between 10 and 4096 characters."""
    valid = GoogleLoginRequest(credential="jwt.token." + "x" * 100)
    assert len(valid.credential) > 10

    # Under 10 chars rejected
    with pytest.raises(ValidationError):
        GoogleLoginRequest(credential="short")

    # Over 4096 chars rejected
    with pytest.raises(ValidationError):
        GoogleLoginRequest(credential="x" * 4097)

def test_patient_portal_login_password_bounds():
    """Patient portal login password must enforce max length 128."""
    valid = PatientAccountLoginRequest(email="patient@example.com", password="Password123!")
    assert valid.password == "Password123!"

    with pytest.raises(ValidationError):
        PatientAccountLoginRequest(email="patient@example.com", password="P" * 129)

def test_patient_change_password_bounds():
    """Password changes must enforce min 8 chars and max 128 chars."""
    # Under 8 rejected
    with pytest.raises(ValidationError):
        ChangePasswordRequest(currentPassword="oldpassword", newPassword="short")

    # Over 128 rejected
    with pytest.raises(ValidationError):
        ChangePasswordRequest(currentPassword="oldpassword", newPassword="P" * 129)

    # Valid
    valid = ChangePasswordRequest(currentPassword="oldpassword", newPassword="NewSecurePassword123!")
    assert valid.newPassword == "NewSecurePassword123!"

def test_public_lead_name_sanitized_and_bounded():
    """Public lead name must be trimmed, minimum 2 chars, maximum 100 chars."""
    lead = PublicLeadCreate(
        name="  Dr. John Watson  ",
        phone="+91 98765 43210",
        privacy_consent=True
    )
    assert lead.name == "Dr. John Watson"

    with pytest.raises(ValidationError):
        PublicLeadCreate(name=" ", phone="9876543210", privacy_consent=True)

def test_public_lead_email_lowercased_and_trimmed():
    """Public lead email must be lowercased and stripped."""
    lead = PublicLeadCreate(
        name="John Doe",
        phone="9876543210",
        email="  JOHN.DOE@EXAMPLE.COM  ",
        privacy_consent=True
    )
    assert lead.email == "john.doe@example.com"

def test_public_lead_past_appointment_rejected():
    """Appointments scheduled more than 15 minutes in the past must be rejected."""
    past_time = datetime.now(timezone.utc) - timedelta(hours=2)
    with pytest.raises(ValidationError) as exc:
        PublicLeadCreate(
            name="John Doe",
            phone="9876543210",
            startsAt=past_time,
            privacy_consent=True
        )
    assert "Appointment time cannot be in the past" in str(exc.value)

def test_public_urgent_visit_xss_sanitization():
    """HTML injection and stored XSS attempts in problemDescription must be neutralized."""
    malicious = "<script>alert('XSS')</script>Severe throbbing toothache in lower left molar"
    urgent = PublicUrgentVisitCreate(
        name="Alice Smith",
        phone="9876543210",
        email="alice@example.com",
        problemDescription=malicious,
        privacy_consent=True
    )
    # The script tag should be stripped, keeping only safe text
    assert "<script>" not in urgent.problemDescription
    assert "Severe throbbing toothache" in urgent.problemDescription

# ============================================================================
# Phase 2: Form Honeypot & Rate Limiter Tests
# ============================================================================

def test_honeypot_field_acceptance_in_schema():
    """website_url honeypot field is accepted by the schema so bots fall into the trap."""
    bot_lead = PublicLeadCreate(
        name="Spam Bot",
        phone="9876543210",
        website_url="https://spam-link-casino.example",
        privacy_consent=True
    )
    assert bot_lead.website_url == "https://spam-link-casino.example"

@pytest.mark.asyncio
async def test_rate_limiter_429_headers_structure():
    """Verify rate limiter throws 429 with standard Retry-After and X-RateLimit headers."""
    # Direct test of rate limiting exception construction
    from unittest.mock import AsyncMock, patch, MagicMock

    mock_redis = MagicMock()
    mock_redis.incr = AsyncMock(return_value=100) # Exceeds limit
    mock_redis.ttl = AsyncMock(return_value=45)

    with patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
        request = MagicMock()
        request.client.host = "192.168.1.100"
        request.headers = {}

        with pytest.raises(HTTPException) as exc_info:
            await check_public_lead_rate_limit(request)

        assert exc_info.value.status_code == 429
        headers = exc_info.value.headers
        assert headers is not None
        assert headers["Retry-After"] == "45"
        assert headers["X-RateLimit-Limit"] == "5"
        assert headers["X-RateLimit-Remaining"] == "0"
        assert headers["X-RateLimit-Reset"] == "45"
