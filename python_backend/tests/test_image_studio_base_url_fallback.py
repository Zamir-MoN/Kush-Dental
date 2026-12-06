import hashlib
import hmac
import json
import socket
import time
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy import delete, select, update

from app.core.config import settings
from app.models import (
    Blog,
    BlogStatus,
    CoverImageGenerationRequest,
    ImageStudioCallbackCredential,
    ImageStudioClientConfig,
    ImageStudioOutboundCredential,
)
from app.services.image_studio_service import (
    StudioConfigurationError,
    _join_studio_url,
    cancel_cover_image_generation,
    decrypt_kd_outbound_api_key,
    encrypt_kd_outbound_api_key,
    fetch_studio_generation_request_status,
    get_image_studio_settings,
    initiate_cover_image_generation,
    issue_callback_credential,
    issue_outbound_credential,
    normalize_and_validate_studio_url,
    promote_outbound_credential,
    reconcile_cover_image_request,
    resolve_effective_studio_base_url,
    resolve_studio_base_url,
    resolve_studio_client_config,
    run_image_studio_housekeeping,
    save_studio_client_config,
    test_studio_client_auth as svc_test_studio_client_auth,
)
from app.utils.security import create_access_token


def _make_httpx_mock(handler):
    class _FakeClient:
        def __init__(self, *args, **kwargs):
            self.kwargs = kwargs

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def get(self, url, **kwargs):
            return await handler("GET", url, **kwargs)

        async def post(self, url, **kwargs):
            return await handler("POST", url, **kwargs)

    return _FakeClient


@pytest.fixture
def env_studio_url(monkeypatch):
    monkeypatch.setattr(settings, "IMAGE_GENERATOR_STUDIO_BASE_URL", "https://env-studio.example.com:8443")
    monkeypatch.setattr(settings, "IMAGE_GENERATOR_STUDIO_ALLOWED_HOSTS", [])
    return "https://env-studio.example.com:8443"


@pytest.fixture
def clear_env_studio_url(monkeypatch):
    monkeypatch.setattr(settings, "IMAGE_GENERATOR_STUDIO_BASE_URL", None)
    monkeypatch.setattr(settings, "IMAGE_GENERATOR_STUDIO_ALLOWED_HOSTS", [])


async def _reset_studio_tables(db_session):
    await db_session.rollback()
    await db_session.execute(delete(CoverImageGenerationRequest))
    await db_session.execute(delete(ImageStudioClientConfig))
    await db_session.execute(delete(ImageStudioOutboundCredential))
    await db_session.execute(delete(ImageStudioCallbackCredential))
    await db_session.commit()


@pytest.mark.asyncio
async def test_resolver_priority_dashboard_env_empty_and_malformed(db_session, monkeypatch):
    # Ensure clean singleton & credential tables
    await _reset_studio_tables(db_session)

    # 1. Both empty -> clear StudioConfigurationError
    monkeypatch.setattr(settings, "IMAGE_GENERATOR_STUDIO_BASE_URL", "")
    with pytest.raises(StudioConfigurationError) as exc_info:
        await resolve_studio_base_url(db_session, strict=True)
    assert exc_info.value.status_code == 503
    assert "not configured" in str(exc_info.value.detail).lower()

    # Non-strict returns (None, 'NONE')
    url_val, source = await resolve_studio_base_url(db_session, strict=False)
    assert url_val is None
    assert source == "NONE"

    # 2. Env fallback configured, dashboard empty/null -> uses .env URL
    monkeypatch.setattr(
        settings,
        "IMAGE_GENERATOR_STUDIO_BASE_URL",
        "http://129.225.86.100:8000///",
    )
    url_val, source = await resolve_studio_base_url(db_session, strict=True)
    assert url_val == "http://129.225.86.100:8000"
    assert source == "ENV"

    # 3. Trailing slashes + legitimate base path normalized cleanly
    assert (
        normalize_and_validate_studio_url("https://studio.example.com//sub///api///", allow_private_network=False)
        == "https://studio.example.com/sub/api"
    )
    assert (
        _join_studio_url("https://studio.example.com/sub///", "/api/v1/external/me")
        == "https://studio.example.com/sub/api/v1/external/me"
    )

    # 4. Dashboard override configured -> Dashboard takes priority over .env
    await save_studio_client_config(
        db_session,
        studio_base_url="https://dashboard-override.example.com///",
    )
    url_val, source = await resolve_studio_base_url(db_session, strict=True)
    assert url_val == "https://dashboard-override.example.com"
    assert source == "DATABASE"

    # 5. Dashboard URL changed -> subsequent calls reflect new URL immediately (no stale cache)
    await save_studio_client_config(
        db_session,
        studio_base_url="https://second-override.example.com/studio/",
    )
    url_val, source = await resolve_studio_base_url(db_session, strict=True)
    assert url_val == "https://second-override.example.com/studio"
    assert source == "DATABASE"

    # 6. Dashboard cleared -> genuinely NULL in DB (env URL NEVER persisted into DB!), .env active
    cleared_meta = await save_studio_client_config(
        db_session,
        studio_base_url="",
        clear_base_url=True,
    )
    assert cleared_meta.studioBaseUrl is None
    assert cleared_meta.studioBaseUrlConfigured is True
    assert cleared_meta.studioBaseUrlSource == "ENV"

    row = (
        await db_session.execute(
            select(ImageStudioClientConfig).where(ImageStudioClientConfig.singletonKey == "default")
        )
    ).scalar_one()
    assert row.studioBaseUrl is None

    url_val, source = await resolve_studio_base_url(db_session, strict=True)
    assert url_val == "http://129.225.86.100:8000"
    assert source == "ENV"

    # 7. Corrupt / invalid non-empty dashboard value in DB must NEVER silently fall back to .env
    row.studioBaseUrl = "ftp://bad.example.com"
    await db_session.commit()
    with pytest.raises(StudioConfigurationError) as bad_exc:
        await resolve_studio_base_url(db_session, strict=True)
    assert bad_exc.value.status_code == 400


@pytest.mark.asyncio
async def test_ssrf_and_malformed_url_validation(client, db_session, doctor_auth_headers, env_studio_url, monkeypatch):
    await _reset_studio_tables(db_session)

    unsafe_or_malformed = [
        "javascript:alert(1)",
        "file:///etc/passwd",
        "ftp://studio.example.com",
        "not-a-url",
        "https://user:pass@studio.example.com",
        "https://studio.example.com?token=abc",
        "https://studio.example.com#frag",
        "https://studio.example.com/..\\etc",
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://sub.localhost:8000",
        "http://169.254.169.254",
        "http://metadata.google.internal",
        "http://10.0.0.12:8000",
        "http://172.16.5.10:8000",
        "http://192.168.1.50:8000",
        "http://[::1]:8000",
        "http://[::ffff:127.0.0.1]:8000",
        "http://2130706433:8000",
        "http://internal-service.local:8000",
        "http://internal-service.internal:8000",
    ]
    for bad_url in unsafe_or_malformed:
        resp = await client.put(
            "/api/v1/integrations/image-studio/studio-config",
            json={"studioBaseUrl": bad_url},
            headers=doctor_auth_headers,
        )
        assert resp.status_code == 400, f"Expected 400 for {bad_url}, got {resp.status_code}"

    # DNS resolving to loopback/private IP must also be rejected for dashboard overrides
    orig_getaddrinfo = socket.getaddrinfo

    def selective_getaddrinfo(host, port, *args, **kwargs):
        if host == "rebind.example.com":
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", port or 0))]
        return orig_getaddrinfo(host, port, *args, **kwargs)

    with patch("app.services.image_studio_service.socket.getaddrinfo", side_effect=selective_getaddrinfo):
        resp = await client.put(
            "/api/v1/integrations/image-studio/studio-config",
            json={"studioBaseUrl": "https://rebind.example.com"},
            headers=doctor_auth_headers,
        )
        assert resp.status_code == 400

    # Explicit admin allowlist permits configured internal host cleanly
    monkeypatch.setattr(settings, "IMAGE_GENERATOR_STUDIO_ALLOWED_HOSTS", ["studio.internal"])
    assert (
        normalize_and_validate_studio_url("http://studio.internal:8000/", allow_private_network=False)
        == "http://studio.internal:8000"
    )

    # Confirm invalid DB save never polluted DB or fell back silently
    settings_resp = await client.get(
        "/api/v1/integrations/image-studio/settings",
        headers=doctor_auth_headers,
    )
    assert settings_resp.status_code == 200
    cfg = settings_resp.json()["studioClientConfig"]
    assert cfg["studioBaseUrl"] is None
    assert cfg["studioBaseUrlSource"] == "ENV"
    assert cfg["studioBaseUrlConfigured"] is True
    assert "env-studio.example.com" not in json.dumps(settings_resp.json())


@pytest.mark.asyncio
async def test_settings_api_never_exposes_env_url_and_handles_clear_override(
    client, db_session, doctor_auth_headers, monkeypatch
):
    await _reset_studio_tables(db_session)
    monkeypatch.setattr(settings, "IMAGE_GENERATOR_STUDIO_BASE_URL", "http://129.225.86.100:8000")

    # Save override via dashboard API
    put_res = await client.put(
        "/api/v1/integrations/image-studio/studio-config",
        json={"studioBaseUrl": "https://override-one.example.com/"},
        headers=doctor_auth_headers,
    )
    assert put_res.status_code == 200
    put_body = put_res.json()
    assert put_body["studioBaseUrl"] == "https://override-one.example.com"
    assert put_body["studioBaseUrlSource"] == "DATABASE"
    assert put_body["studioBaseUrlConfigured"] is True

    # Clear override with null -> .env fallback active, env URL NEVER leaked in JSON
    clear_null = await client.put(
        "/api/v1/integrations/image-studio/studio-config",
        json={"studioBaseUrl": None},
        headers=doctor_auth_headers,
    )
    assert clear_null.status_code == 200
    clr_body = clear_null.json()
    assert clr_body["studioBaseUrl"] is None
    assert clr_body["studioBaseUrlSource"] == "ENV"
    assert clr_body["studioBaseUrlConfigured"] is True
    assert "129.225.86.100" not in json.dumps(clr_body)

    # Clear override with empty string also works identically
    clear_empty = await client.put(
        "/api/v1/integrations/image-studio/studio-config",
        json={"studioBaseUrl": "   "},
        headers=doctor_auth_headers,
    )
    assert clear_empty.status_code == 200
    assert clear_empty.json()["studioBaseUrl"] is None
    assert clear_empty.json()["studioBaseUrlSource"] == "ENV"

    # DB row must literally store NULL (never fallback copy)
    row = (
        await db_session.execute(
            select(ImageStudioClientConfig).where(ImageStudioClientConfig.singletonKey == "default")
        )
    ).scalar_one()
    assert row.studioBaseUrl is None


@pytest.mark.asyncio
async def test_outbound_paths_and_callbacks_with_env_fallback_and_override(
    client, db_session, doctor_user, doctor_auth_headers, monkeypatch
):
    await db_session.execute(delete(CoverImageGenerationRequest))
    await db_session.execute(delete(ImageStudioClientConfig))
    await db_session.execute(delete(ImageStudioOutboundCredential))
    await db_session.execute(delete(ImageStudioCallbackCredential))
    await db_session.commit()

    monkeypatch.setattr(
        settings,
        "IMAGE_STUDIO_CREDENTIAL_ENCRYPTION_KEY",
        "a" * 64,
    )
    monkeypatch.setattr(settings, "IMAGE_GENERATOR_STUDIO_BASE_URL", "http://129.225.86.100:8000/")

    # Issue and activate Kush Dental kdg_live_* outbound credential + callback credential
    issued_out = await issue_outbound_credential(db_session, label="Test Outbound", actor_user_id=doctor_user.id)
    assert issued_out.apiKey.startswith("kdg_live_")
    cb_issued = await issue_callback_credential(db_session, label="Test Callback", actor_user_id=doctor_user.id)

    recorded_calls = []

    async def fake_handler(method, url, **kwargs):
        recorded_calls.append((method, url, kwargs.get("headers") or {}, kwargs.get("json")))
        resp = MagicMock()
        if url.endswith("/api/v1/external/me"):
            resp.status_code = 200
            resp.json.return_value = {
                "success": True,
                "integration": {"id": "studio-int-1", "name": "Kush Dental Studio", "status": "APPROVED"},
                "credential": {
                    "id": "cred-1",
                    "status": "ACTIVE",
                    "keySource": "CLIENT_OWNED",
                    "keyPrefix": issued_out.credential.maskedKeyPrefix.split("...")[0],
                },
            }
        elif url.endswith("/api/v1/external/generation-requests"):
            resp.status_code = 201
            resp.json.return_value = {
                "success": True,
                "request": {
                    "id": "studio-req-9001",
                    "integrationId": "studio-int-1",
                    "status": "QUEUED",
                },
            }
        elif "/cancel" in url:
            resp.status_code = 200
            resp.json.return_value = {"success": True}
        elif "/api/v1/external/generation-requests/studio-req-9001" in url:
            resp.status_code = 200
            resp.json.return_value = {
                "success": True,
                "request": {
                    "id": "studio-req-9001",
                    "integrationId": "studio-int-1",
                    "status": "PROCESSING",
                },
            }
        else:
            resp.status_code = 404
            resp.json.return_value = {}
        return resp

    fake_client_cls = _make_httpx_mock(fake_handler)

    with patch("app.services.image_studio_service.httpx.AsyncClient", fake_client_cls):
        # 1. Promote staged kdg_live_* key using .env fallback
        prom = await promote_outbound_credential(
            db_session,
            credential_id=issued_out.credential.id,
            actor_user_id=doctor_user.id,
        )
        assert prom.studioStatus == "APPROVED"
        assert recorded_calls[-1][1] == "http://129.225.86.100:8000/api/v1/external/me"
        assert recorded_calls[-1][2]["Authorization"] == f"Bearer {issued_out.apiKey}"

        # 2. Connection verification using .env fallback (never exposing URL in response)
        auth_res = await svc_test_studio_client_auth(db_session)
        assert auth_res.reachable is True
        assert auth_res.authenticated is True
        assert recorded_calls[-1][1] == "http://129.225.86.100:8000/api/v1/external/me"
        assert "129.225.86.100" not in auth_res.message

        # 3. Create blog post & submit cover image generation using .env fallback
        blog = Blog(
            id=uuid.uuid4(),
            title="Test Blog Post",
            slug=f"test-blog-{uuid.uuid4().hex[:8]}",
            content="<p>Clinical content</p>",
            imagePrompt="Clean dental operatory natural daylight",
            status=BlogStatus.DRAFT,
            authorId=doctor_user.id,
            updatedAt=datetime.now(timezone.utc),
        )
        db_session.add(blog)
        await db_session.commit()

        gen_req = await initiate_cover_image_generation(
            db_session,
            blog_id=blog.id,
            user=doctor_user,
        )
        assert recorded_calls[-1][0] == "POST"
        assert recorded_calls[-1][1] == "http://129.225.86.100:8000/api/v1/external/generation-requests"
        assert recorded_calls[-1][2]["Authorization"] == f"Bearer {issued_out.apiKey}"
        assert "X-KD-Timestamp" in recorded_calls[-1][2]

        # 4. Override URL in dashboard -> reconciliation/housekeeping & cancel immediately use new dashboard URL!
        await save_studio_client_config(
            db_session,
            studio_base_url="https://override-studio.example.com/base///",
            actor_user_id=doctor_user.id,
        )
        stale_ts = datetime.now(timezone.utc) - timedelta(minutes=5)
        await db_session.execute(
            update(CoverImageGenerationRequest)
            .where(CoverImageGenerationRequest.id == gen_req.id)
            .values(updatedAt=stale_ts, submittedAt=stale_ts)
        )
        await db_session.commit()
        hk = await run_image_studio_housekeeping(db_session)
        assert "reconciledRequests" in hk
        assert recorded_calls[-1][0] == "GET"
        assert recorded_calls[-1][1] == "https://override-studio.example.com/base/api/v1/external/generation-requests/studio-req-9001"
        assert recorded_calls[-1][2]["Authorization"] == f"Bearer {issued_out.apiKey}"

        # 5. Verify callback authentication (kdi_live_* + kds_live_* HMAC-SHA256) still succeeds!
        ts = str(int(time.time()))
        nonce = uuid.uuid4().hex + uuid.uuid4().hex
        path = f"/api/v1/integrations/image-studio/requests/{gen_req.id}/upload-ticket"
        empty_sha = hashlib.sha256(b"").hexdigest()
        canonical = f"{ts}.{nonce}.GET.{path}.{empty_sha}"
        sig = "v1=" + hmac.new(cb_issued.deliverySigningSecret.encode(), canonical.encode(), hashlib.sha256).hexdigest()

        ticket_res = await client.get(
            path,
            headers={
                "X-KD-Api-Key": cb_issued.apiKey,
                "X-KD-Integration-Id": "studio-int-1",
                "X-KD-Studio-Request-Id": "studio-req-9001",
                "X-KD-Blog-Id": str(blog.id),
                "X-KD-Timestamp": ts,
                "X-KD-Nonce": nonce,
                "X-KD-Signature": sig,
            },
        )
        assert ticket_res.status_code == 200
        assert "uploadUrl" in ticket_res.json()

        # 6. Cancel generation uses dashboard override URL
        await cancel_cover_image_generation(
            db_session,
            blog_id=blog.id,
            request_id=gen_req.id,
            user=doctor_user,
            reason="Test cancel",
        )
        assert recorded_calls[-1][0] == "POST"
        assert recorded_calls[-1][1] == "https://override-studio.example.com/base/api/v1/external/generation-requests/studio-req-9001/cancel"

    # Verify standalone fetch helper falls back to .env when no studio_base_url or db is passed
    with patch("app.services.image_studio_service.httpx.AsyncClient", fake_client_cls):
        st, _ = await fetch_studio_generation_request_status(
            studio_request_id="studio-req-9001",
            studio_api_key=issued_out.apiKey,
        )
        assert st == "OK"
        assert recorded_calls[-1][1] == "http://129.225.86.100:8000/api/v1/external/generation-requests/studio-req-9001"
    await _reset_studio_tables(db_session)
