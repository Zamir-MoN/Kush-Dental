import builtins
import uuid
import httpx
import pytest
from google.auth import exceptions as google_exceptions
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from unittest.mock import AsyncMock, MagicMock, patch

from app.core.config import settings
from app.models import Contact, FamilyAccount, Lead, OutboxEvent, Priority, Role, Source
from app.repositories import family_account_repo, patient_repo, user_repo
from app.schemas.patient import PatientCreate
from app.schemas.user import UserCreate
from app.utils.google_auth import verify_google_id_token
from app.utils.security import get_password_hash


TEST_CAPTCHA = "1x00000000000000000000AA"


def _unique_phone() -> str:
    return f"+9198{str(uuid.uuid4().int)[:8]}"


def _unique_email(prefix: str = "incident") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"


def _public_headers(idempotency_key: str | None = None) -> dict:
    ip = f"100.{(uuid.uuid4().int % 200) + 1}.{(uuid.uuid4().int % 250) + 1}.{(uuid.uuid4().int % 250) + 1}"
    return {
        "Idempotency-Key": idempotency_key or str(uuid.uuid4()),
        "X-Forwarded-For": ip,
    }


# =========================================================================
# 1. GOOGLE LOGIN REMEDIATION & SECURITY GUARD TESTS
# =========================================================================


@pytest.mark.asyncio
async def test_google_auth_missing_dependency_returns_503_not_401(client: AsyncClient):
    real_import = builtins.__import__

    def fake_import(name, globals=None, locals=None, fromlist=(), level=0):
        if name.startswith("google.oauth2") or name.startswith("google.auth"):
            raise ModuleNotFoundError("No module named 'google'")
        return real_import(name, globals, locals, fromlist, level)

    with patch.object(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com"), \
         patch("builtins.__import__", side_effect=fake_import):
        resp = await client.post(
            "/api/v1/auth/google",
            json={"credential": "header.payload.signature"},
        )
        assert resp.status_code == 503
        assert "temporarily unavailable" in resp.json()["detail"].lower()


@pytest.mark.asyncio
async def test_google_auth_transport_error_returns_503_not_401(client: AsyncClient):
    with patch.object(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com"), \
         patch(
             "google.oauth2.id_token.verify_oauth2_token",
             side_effect=google_exceptions.TransportError("SSL certificate verify failed"),
         ):
        for endpoint in ("/api/v1/auth/google", "/api/v1/patient-portal/auth/google"):
            resp = await client.post(
                endpoint,
                json={"credential": "header.payload.signature"},
                headers={"X-Forwarded-For": f"10.0.0.{(uuid.uuid4().int % 200) + 1}"},
            )
            assert resp.status_code == 503
            assert "temporarily unavailable" in resp.json()["detail"].lower()


@pytest.mark.asyncio
async def test_google_auth_invalid_or_expired_token_claims_return_401(client: AsyncClient):
    with patch.object(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com"):
        # Invalid signature / expired token
        with patch("google.oauth2.id_token.verify_oauth2_token", side_effect=ValueError("Token expired")):
            resp = await client.post(
                "/api/v1/auth/google",
                json={"credential": "expired.google.token"},
                headers={"X-Forwarded-For": "10.0.1.1"},
            )
            assert resp.status_code == 401
            assert resp.json()["detail"] == "Invalid or expired Google identity token"

        # Invalid issuer
        with patch(
            "google.oauth2.id_token.verify_oauth2_token",
            return_value={"iss": "https://evil.example.com", "email_verified": True, "email": "u@example.com"},
        ):
            resp = await client.post(
                "/api/v1/auth/google",
                json={"credential": "bad.issuer.token"},
                headers={"X-Forwarded-For": "10.0.1.2"},
            )
            assert resp.status_code == 401

        # Unverified Google email
        with patch(
            "google.oauth2.id_token.verify_oauth2_token",
            return_value={"iss": "https://accounts.google.com", "email_verified": False, "email": "u@example.com"},
        ):
            resp = await client.post(
                "/api/v1/auth/google",
                json={"credential": "unverified.email.token"},
                headers={"X-Forwarded-For": "10.0.1.3"},
            )
            assert resp.status_code == 401


@pytest.mark.asyncio
async def test_google_auth_patient_and_doctor_allowlist_and_activation_guards(
    client: AsyncClient, db_session: AsyncSession, staff_auth_headers: dict
):
    phone = _unique_phone()
    email = _unique_email("pat_google")
    patient = await patient_repo.create(
        db_session,
        PatientCreate(fullName="Activated Google Patient", phone=phone, email=email),
    )
    await db_session.commit()

    # Before activation -> 403 and no FamilyAccount auto-created
    with patch.object(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com"), \
         patch(
             "google.oauth2.id_token.verify_oauth2_token",
             return_value={"iss": "https://accounts.google.com", "email_verified": True, "email": email, "sub": "sub1"},
         ):
        r_unact = await client.post(
            "/api/v1/auth/google",
            json={"credential": "unactivated.patient.token"},
            headers={"X-Forwarded-For": "10.0.2.1"},
        )
        assert r_unact.status_code == 403
        assert (await family_account_repo.get_by_email(db_session, email)) is None

    # Activate patient portal account
    act_resp = await client.post(f"/api/v1/patients/{patient.id}/activate-account", headers=staff_auth_headers)
    assert act_resp.status_code == 200

    # Activated patient succeeds via both unified and patient-portal endpoints
    with patch.object(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com"), \
         patch(
             "google.oauth2.id_token.verify_oauth2_token",
             return_value={"iss": "https://accounts.google.com", "email_verified": True, "email": email, "sub": "sub1"},
         ):
        r1 = await client.post(
            "/api/v1/auth/google",
            json={"credential": "active.patient.token"},
            headers={"X-Forwarded-For": "10.0.2.2"},
        )
        assert r1.status_code == 200
        assert r1.json()["role"] == "PATIENT"
        assert "patient_refresh_token" in r1.cookies

        r2 = await client.post(
            "/api/v1/patient-portal/auth/google",
            json={"credential": "active.patient.token"},
            headers={"X-Forwarded-For": "10.0.2.3"},
        )
        assert r2.status_code == 200
        assert "patient_refresh_token" in r2.cookies

    # Deactivated FamilyAccount must be rejected (403)
    acct = (await db_session.execute(select(FamilyAccount).where(FamilyAccount.email == email))).scalar_one()
    acct.isActive = False
    await db_session.commit()

    with patch.object(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com"), \
         patch(
             "google.oauth2.id_token.verify_oauth2_token",
             return_value={"iss": "https://accounts.google.com", "email_verified": True, "email": email, "sub": "sub1"},
         ):
        r_deact = await client.post(
            "/api/v1/auth/google",
            json={"credential": "deactivated.patient.token"},
            headers={"X-Forwarded-For": "10.0.2.4"},
        )
        assert r_deact.status_code == 403

    # Allowlisted DOCTOR identity succeeds cleanly
    doc_email = (settings.SEED_DOCTOR_EMAIL or "doctor@kushdental.com").strip().lower()
    doc_user = await user_repo.get_by_email(db_session, doc_email)
    if not doc_user:
        doc_user = await user_repo.create(
            db_session,
            UserCreate(email=doc_email, role=Role.DOCTOR, password="doc_temp_password"),
            get_password_hash("doc_temp_password"),
        )
        await db_session.commit()

    with patch.object(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com"), \
         patch(
             "google.oauth2.id_token.verify_oauth2_token",
             return_value={"iss": "https://accounts.google.com", "email_verified": True, "email": doc_email, "sub": "sub_doc"},
         ):
        r_doc = await client.post(
            "/api/v1/auth/google",
            json={"credential": "valid.doctor.token"},
            headers={"X-Forwarded-For": "10.0.2.5"},
        )
        assert r_doc.status_code == 200
        assert r_doc.json()["role"] == "DOCTOR"
        assert "refresh_token" in r_doc.cookies


def test_verify_google_id_token_requires_configured_client_id():
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc:
        verify_google_id_token("some.jwt.token", "")
    assert exc.value.status_code == 503


# =========================================================================
# 2. CONTACT INQUIRY & TURNSTILE REMEDIATION TESTS
# =========================================================================


@pytest.mark.asyncio
async def test_public_lead_does_not_import_worker_celery(client: AsyncClient, db_session: AsyncSession):
    real_import = builtins.__import__

    def block_worker(name, globals=None, locals=None, fromlist=(), level=0):
        if name == "app.worker" or name.startswith("celery"):
            raise ModuleNotFoundError("No module named 'celery'")
        return real_import(name, globals, locals, fromlist, level)

    idem = str(uuid.uuid4())
    with patch("builtins.__import__", side_effect=block_worker):
        res = await client.post(
            "/api/v1/public/leads",
            json={
                "name": "Danish Ansari",
                "email": _unique_email("lead_nocelery"),
                "phone": _unique_phone(),
                "privacyConsent": True,
                "captcha_token": TEST_CAPTCHA,
            },
            headers=_public_headers(idem),
        )
        assert res.status_code == 202
        lead = (await db_session.execute(select(Lead).where(Lead.idempotencyKey == uuid.UUID(idem)))).scalar_one_or_none()
        assert lead is not None
        assert lead.source == Source.INQUIRY


@pytest.mark.asyncio
async def test_public_lead_notification_failure_does_not_rollback_lead(client: AsyncClient, db_session: AsyncSession):
    idem = str(uuid.uuid4())
    with patch(
        "app.services.notification_service.notify_new_lead",
        new=AsyncMock(side_effect=RuntimeError("simulated notification failure")),
    ):
        res = await client.post(
            "/api/v1/public/leads",
            json={
                "name": "Notif Resilient Lead",
                "email": _unique_email("lead_notif_fail"),
                "phone": _unique_phone(),
                "privacyConsent": True,
                "captcha_token": TEST_CAPTCHA,
            },
            headers=_public_headers(idem),
        )
        assert res.status_code == 202
        lead = (await db_session.execute(select(Lead).where(Lead.idempotencyKey == uuid.UUID(idem)))).scalar_one_or_none()
        assert lead is not None


@pytest.mark.asyncio
async def test_public_lead_and_urgent_visit_turnstile_outage_returns_503(client: AsyncClient):
    mock_cf_client = MagicMock()
    mock_cf_client.__aenter__ = AsyncMock(return_value=mock_cf_client)
    mock_cf_client.__aexit__ = AsyncMock(return_value=False)
    mock_cf_client.post = AsyncMock(side_effect=httpx.ConnectError("SSL verify failed"))

    with patch("app.services.captcha_service.httpx.AsyncClient", return_value=mock_cf_client):
        res_lead = await client.post(
            "/api/v1/public/leads",
            json={
                "name": "Turnstile Outage Lead",
                "email": _unique_email("outage_lead"),
                "phone": _unique_phone(),
                "privacyConsent": True,
                "captcha_token": "live_token_sample",
            },
            headers=_public_headers(),
        )
        assert res_lead.status_code == 503
        assert "temporarily unavailable" in res_lead.json()["detail"].lower()

        res_urgent = await client.post(
            "/api/v1/public/urgent-visits",
            json={
                "name": "Turnstile Outage Urgent",
                "email": _unique_email("outage_urgent"),
                "phone": _unique_phone(),
                "problemDescription": "Severe molar pain",
                "privacyConsent": True,
                "captcha_token": "live_token_sample",
            },
            headers=_public_headers(),
        )
        assert res_urgent.status_code == 503
        assert "temporarily unavailable" in res_urgent.json()["detail"].lower()


@pytest.mark.asyncio
async def test_public_lead_and_urgent_visit_rejected_turnstile_returns_400_and_persists_nothing(
    client: AsyncClient, db_session: AsyncSession
):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {"success": False, "error-codes": ["invalid-input-response"]}

    mock_cf_client = MagicMock()
    mock_cf_client.__aenter__ = AsyncMock(return_value=mock_cf_client)
    mock_cf_client.__aexit__ = AsyncMock(return_value=False)
    mock_cf_client.post = AsyncMock(return_value=mock_resp)

    lead_idem = str(uuid.uuid4())
    urgent_idem = str(uuid.uuid4())
    with patch("app.services.captcha_service.httpx.AsyncClient", return_value=mock_cf_client), \
         patch.object(settings, "NODE_ENV", "production"), \
         patch.object(settings, "TURNSTILE_SECRET_KEY", "0x4AAAAAA_real_secret"):
        res_lead = await client.post(
            "/api/v1/public/leads",
            json={
                "name": "Rejected Turnstile Lead",
                "email": _unique_email("rej_lead"),
                "phone": _unique_phone(),
                "privacyConsent": True,
                "captcha_token": "bad_token_12345",
            },
            headers=_public_headers(lead_idem),
        )
        assert res_lead.status_code == 400

        res_urgent = await client.post(
            "/api/v1/public/urgent-visits",
            json={
                "name": "Rejected Turnstile Urgent",
                "email": _unique_email("rej_urgent"),
                "phone": _unique_phone(),
                "problemDescription": "Broken tooth",
                "privacyConsent": True,
                "captcha_token": "bad_token_67890",
            },
            headers=_public_headers(urgent_idem),
        )
        assert res_urgent.status_code == 400

    assert (await db_session.execute(select(Lead).where(Lead.idempotencyKey == uuid.UUID(lead_idem)))).scalar_one_or_none() is None
    assert (await db_session.execute(select(Lead).where(Lead.idempotencyKey == uuid.UUID(urgent_idem)))).scalar_one_or_none() is None


# =========================================================================
# 3. URGENT DENTAL VISIT PERSISTENCE & NOTIFICATION ISOLATION TESTS
# =========================================================================


@pytest.mark.asyncio
async def test_urgent_visit_notification_failure_does_not_rollback_records(
    client: AsyncClient, db_session: AsyncSession
):
    idem = str(uuid.uuid4())
    phone = _unique_phone()
    email = _unique_email("urgent_notif_fail")
    payload = {
        "name": "Famecity Roleplay",
        "email": email,
        "phone": phone,
        "problemDescription": "Acute abscess and swelling",
        "startedWhen": "Today morning",
        "preferredContactMethod": "PHONE",
        "privacyConsent": True,
        "captcha_token": TEST_CAPTCHA,
    }

    with patch(
        "app.services.notification_service.notify_urgent_visit",
        new=AsyncMock(side_effect=RuntimeError("simulated notification outage")),
    ):
        res = await client.post(
            "/api/v1/public/urgent-visits",
            json=payload,
            headers=_public_headers(idem),
        )
        assert res.status_code == 202

    lead = (await db_session.execute(select(Lead).where(Lead.idempotencyKey == uuid.UUID(idem)))).scalar_one_or_none()
    assert lead is not None
    assert lead.priority == Priority.URGENT
    assert lead.source == Source.URGENT_VISIT

    contact = (await db_session.execute(select(Contact).where(Contact.leadId == lead.id))).scalar_one_or_none()
    assert contact is not None

    outbox = (await db_session.execute(select(OutboxEvent).where(OutboxEvent.aggregateId == str(lead.id)))).scalar_one_or_none()
    assert outbox is not None

    # Retrying exact same Idempotency-Key + payload returns 202 cleanly without creating duplicates
    retry_res = await client.post(
        "/api/v1/public/urgent-visits",
        json=payload,
        headers=_public_headers(idem),
    )
    assert retry_res.status_code == 202

    leads = (await db_session.execute(select(Lead).where(Lead.idempotencyKey == uuid.UUID(idem)))).scalars().all()
    assert len(leads) == 1
