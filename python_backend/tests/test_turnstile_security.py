import pytest
import uuid
import httpx
from datetime import datetime, timezone, timedelta
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi import HTTPException
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from redis.exceptions import ConnectionError as RedisConnectionError

from app.services.captcha_service import (
    verify_turnstile_token,
    _hash_token,
    _clear_local_spent_tokens,
    get_allowed_hostnames,
    PRODUCTION_ALLOWED_HOSTNAMES,
    DEV_TEST_ALLOWED_HOSTNAMES,
)
from app.core.config import settings

# ============================================================================
# Turnstile Verification, Hostname Allowlist & Replay Protection Suite
# ============================================================================

@pytest.fixture(autouse=True)
def clean_local_state():
    _clear_local_spent_tokens()
    yield
    _clear_local_spent_tokens()

@pytest.mark.asyncio
async def test_turnstile_missing_or_invalid_token():
    """Verify missing, empty, or whitespace tokens are rejected immediately."""
    assert await verify_turnstile_token(None) is False
    assert await verify_turnstile_token("") is False
    assert await verify_turnstile_token("   ") is False

@pytest.mark.asyncio
async def test_turnstile_valid_production_hostname():
    """Verify that in production, only kushdental.in and www.kushdental.in are allowed."""
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)
    mock_redis.set = AsyncMock(return_value=True)

    for host in ["kushdental.in", "www.kushdental.in"]:
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "success": True,
            "challenge_ts": "2026-11-06T05:00:00.000Z",
            "hostname": host
        }

        with patch("httpx.AsyncClient.post", return_value=mock_resp), \
             patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
             patch.object(settings, "NODE_ENV", "production"), \
             patch.object(settings, "TURNSTILE_SECRET_KEY", "0x4AAAAAA_production_secret"):
            result = await verify_turnstile_token(f"token_{host}")
            assert result is True, f"Hostname {host} should be accepted in production"

@pytest.mark.asyncio
async def test_turnstile_production_rejects_localhost_and_examples():
    """Verify that in production with real credentials, localhost, 127.0.0.1, and example hostnames are rejected (fail closed)."""
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)

    unauthorized_in_prod = [
        "localhost",
        "127.0.0.1",
        "testserver",
        "example.com",
        "challenges.cloudflare.com",
        "phishing-site.xyz",
        "subdomain.attacker.com"
    ]

    for host in unauthorized_in_prod:
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "success": True,
            "challenge_ts": "2026-11-06T05:00:00.000Z",
            "hostname": host
        }

        with patch("httpx.AsyncClient.post", return_value=mock_resp), \
             patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
             patch.object(settings, "NODE_ENV", "production"), \
             patch.object(settings, "TURNSTILE_SECRET_KEY", "0x4AAAAAA_production_secret"):
            result = await verify_turnstile_token(f"token_{host}")
            assert result is False, f"Hostname {host} must be rejected in production with real keys"

@pytest.mark.asyncio
async def test_turnstile_production_rejects_dummy_secret_key_fails_closed():
    """Verify that in production, if dummy testing secret keys are configured, verification fails closed."""
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)

    with patch.object(settings, "NODE_ENV", "production"), \
         patch.object(settings, "TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA"), \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
        result = await verify_turnstile_token("token_kushdental")
        assert result is False, "Production must fail closed if dummy test credentials are configured"

@pytest.mark.asyncio
async def test_turnstile_production_rejects_dummy_token():
    """Verify that in production, dummy test tokens are rejected immediately."""
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)

    with patch.object(settings, "NODE_ENV", "production"), \
         patch.object(settings, "TURNSTILE_SECRET_KEY", "0x4AAAAAA_production_secret"), \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
        result = await verify_turnstile_token("1x00000000000000000000AA")
        assert result is False, "Production must reject dummy testing tokens"

@pytest.mark.asyncio
async def test_turnstile_production_rejects_testing_key_metadata_and_example_com():
    """Verify that in production, Cloudflare responses with test metadata or example.com are rejected."""
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "success": True,
        "challenge_ts": "2026-11-06T05:00:00.000Z",
        "hostname": "example.com",
        "metadata": {"result_with_testing_key": True}
    }

    with patch("httpx.AsyncClient.post", return_value=mock_resp), \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
         patch.object(settings, "NODE_ENV", "production"), \
         patch.object(settings, "TURNSTILE_SECRET_KEY", "0x4AAAAAA_production_secret"):
        result = await verify_turnstile_token("real_token_for_example_com")
        assert result is False, "Production must strictly reject test responses and example.com"

@pytest.mark.asyncio
async def test_turnstile_production_configuration_override_cannot_broaden_allowlist():
    """
    CRITICAL REGRESSION TEST:
    Verify that in production (NODE_ENV=production) with real keys, setting TURNSTILE_ALLOWED_HOSTNAMES
    in configuration or environment variables CANNOT broaden the allowlist to include
    development, local, or unauthorized hostnames.
    """
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)

    unauthorized_hosts = [
        "localhost",
        "127.0.0.1",
        "testserver",
        "example.com",
        "challenges.cloudflare.com",
        "attacker.com",
        "fake-kushdental.in"
    ]

    with patch.object(settings, "NODE_ENV", "production"), \
         patch.object(settings, "TURNSTILE_SECRET_KEY", "0x4AAAAAA_production_secret"), \
         patch.object(settings, "TURNSTILE_ALLOWED_HOSTNAMES", unauthorized_hosts):
        allowed = get_allowed_hostnames()
        # Verify get_allowed_hostnames stripped all unauthorized entries
        for host in unauthorized_hosts:
            assert host not in allowed, f"Host {host} must not be present in production allowed hosts"
        # Verify it defaulted safely to PRODUCTION_ALLOWED_HOSTNAMES
        assert allowed == PRODUCTION_ALLOWED_HOSTNAMES

        # Verify verify_turnstile_token fails closed for all unauthorized hosts
        for host in unauthorized_hosts:
            mock_resp = MagicMock()
            mock_resp.status_code = 200
            mock_resp.json.return_value = {
                "success": True,
                "challenge_ts": "2026-11-06T05:00:00.000Z",
                "hostname": host
            }
            with patch("httpx.AsyncClient.post", return_value=mock_resp), \
                 patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
                result = await verify_turnstile_token(f"token_{host}")
                assert result is False, f"Unauthorized host {host} must be rejected in production even when in TURNSTILE_ALLOWED_HOSTNAMES"

@pytest.mark.asyncio
async def test_turnstile_production_configuration_override_with_mixed_hostnames():
    """
    Verify that in production with real keys, if TURNSTILE_ALLOWED_HOSTNAMES contains a mix of valid
    production domains and unauthorized dev domains, only the valid production domains
    are preserved.
    """
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)
    mock_redis.set = AsyncMock(return_value=True)

    mixed_hosts = ["kushdental.in", "localhost", "evil.com", "www.kushdental.in"]

    with patch.object(settings, "NODE_ENV", "production"), \
         patch.object(settings, "TURNSTILE_SECRET_KEY", "0x4AAAAAA_production_secret"), \
         patch.object(settings, "TURNSTILE_ALLOWED_HOSTNAMES", mixed_hosts):
        allowed = get_allowed_hostnames()
        assert "localhost" not in allowed
        assert "evil.com" not in allowed
        assert "kushdental.in" in allowed
        assert "www.kushdental.in" in allowed

        # 1. kushdental.in succeeds
        mock_resp_prod = MagicMock()
        mock_resp_prod.status_code = 200
        mock_resp_prod.json.return_value = {
            "success": True,
            "challenge_ts": "2026-11-06T05:00:00.000Z",
            "hostname": "kushdental.in"
        }
        with patch("httpx.AsyncClient.post", return_value=mock_resp_prod), \
             patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
            assert await verify_turnstile_token("token_kush") is True

        # 2. localhost fails closed
        mock_resp_local = MagicMock()
        mock_resp_local.status_code = 200
        mock_resp_local.json.return_value = {
            "success": True,
            "challenge_ts": "2026-11-06T05:00:00.000Z",
            "hostname": "localhost"
        }
        with patch("httpx.AsyncClient.post", return_value=mock_resp_local), \
             patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
            assert await verify_turnstile_token("token_local") is False

@pytest.mark.asyncio
async def test_turnstile_dev_allows_local_and_test_hostnames():
    """Verify that in development/test, local and test hostnames are accepted."""
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)
    mock_redis.set = AsyncMock(return_value=True)

    allowed_in_dev = [
        "kushdental.in",
        "www.kushdental.in",
        "localhost",
        "127.0.0.1",
        "testserver",
        "example.com",
        "challenges.cloudflare.com"
    ]

    for host in allowed_in_dev:
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "success": True,
            "challenge_ts": "2026-11-06T05:00:00.000Z",
            "hostname": host
        }

        with patch("httpx.AsyncClient.post", return_value=mock_resp), \
             patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
             patch.object(settings, "NODE_ENV", "development"):
            result = await verify_turnstile_token(f"token_{host}")
            assert result is True, f"Hostname {host} should be accepted in development"

@pytest.mark.asyncio
async def test_turnstile_missing_or_empty_hostname_rejected():
    """Verify that missing, empty, or whitespace hostname in verification response fails closed."""
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)

    for bad_host in [None, "", "   "]:
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "success": True,
            "challenge_ts": "2026-11-06T05:00:00.000Z",
            "hostname": bad_host
        }

        with patch("httpx.AsyncClient.post", return_value=mock_resp), \
             patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
            result = await verify_turnstile_token("token_missing_host")
            assert result is False, "Missing or blank hostname must fail closed"

@pytest.mark.asyncio
async def test_turnstile_action_validation():
    """Verify that expected action is enforced when configured."""
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(return_value=None)
    mock_redis.set = AsyncMock(return_value=True)

    # 1. Matching action -> PASS
    mock_resp_match = MagicMock()
    mock_resp_match.status_code = 200
    mock_resp_match.json.return_value = {
        "success": True,
        "hostname": "kushdental.in",
        "action": "submit_appointment"
    }

    with patch("httpx.AsyncClient.post", return_value=mock_resp_match), \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
         patch.object(settings, "NODE_ENV", "production"):
        assert await verify_turnstile_token(
            "token_act_1",
            expected_action="submit_appointment"
        ) is True

    # 2. Mismatched action -> FAIL
    mock_resp_mismatch = MagicMock()
    mock_resp_mismatch.status_code = 200
    mock_resp_mismatch.json.return_value = {
        "success": True,
        "hostname": "kushdental.in",
        "action": "submit_urgent_visit"
    }

    with patch("httpx.AsyncClient.post", return_value=mock_resp_mismatch), \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
         patch.object(settings, "NODE_ENV", "production"):
        assert await verify_turnstile_token(
            "token_act_2",
            expected_action="submit_appointment"
        ) is False

@pytest.mark.asyncio
async def test_turnstile_normal_redis_replay_protection():
    """Verify normal Redis replay protection blocks reused token without outbound Cloudflare request."""
    token = "unique_token_redis_test"
    token_hash = _hash_token(token)

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "success": True,
        "hostname": "kushdental.in"
    }

    mock_redis = MagicMock()
    # First call: not used. Second call: already used.
    mock_redis.get = AsyncMock(side_effect=[None, "1"])
    mock_redis.set = AsyncMock(return_value=True)

    with patch("httpx.AsyncClient.post", return_value=mock_resp) as mock_cf, \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
         patch.object(settings, "NODE_ENV", "production"):
        # First verification succeeds
        assert await verify_turnstile_token(token) is True
        assert mock_cf.call_count == 1
        mock_redis.set.assert_called_once()

        # Second verification (replay) fails via Redis
        assert await verify_turnstile_token(token) is False
        # Cloudflare was not contacted again
        assert mock_cf.call_count == 1

@pytest.mark.asyncio
async def test_turnstile_replay_protection_during_redis_outage():
    """Verify token replay protection remains active during total Redis outage."""
    token = "outage_test_token_999"

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "success": True,
        "hostname": "kushdental.in"
    }

    # Simulate Redis connection failure on get and set
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(side_effect=RedisConnectionError("Redis connection refused"))
    mock_redis.set = AsyncMock(side_effect=RedisConnectionError("Redis connection refused"))

    with patch("httpx.AsyncClient.post", return_value=mock_resp) as mock_cf, \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
         patch.object(settings, "NODE_ENV", "production"):
        # 1. First submission succeeds and records in local memory fallback
        assert await verify_turnstile_token(token) is True
        assert mock_cf.call_count == 1

        # 2. Replay submission on same worker is blocked by local memory fallback
        assert await verify_turnstile_token(token) is False
        assert mock_cf.call_count == 1 # Blocked before calling Cloudflare

@pytest.mark.asyncio
async def test_turnstile_cloudflare_duplicate_rejection_during_redis_outage():
    """Verify that if token hits another worker during Redis outage, Cloudflare rejects with timeout-or-duplicate."""
    token = "outage_cf_dup_token"

    # Cloudflare returns standard duplicate rejection response
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "success": False,
        "error-codes": ["timeout-or-duplicate"]
    }

    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(side_effect=RedisConnectionError("Redis down"))

    with patch("httpx.AsyncClient.post", return_value=mock_resp), \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
        result = await verify_turnstile_token(token)
        assert result is False, "Cloudflare duplicate rejection must return False"

@pytest.mark.asyncio
async def test_turnstile_cross_worker_replay_simulation_during_redis_outage():
    """
    CRITICAL ARCHITECTURAL VERIFICATION:
    Simulates cross-worker token replay during a complete Redis outage.
    
    1. Worker 1 receives fresh token T1. Redis is DOWN.
       Worker 1 calls Cloudflare -> Success.
       Worker 1 saves T1 into Worker 1's local memory cache.
       Verification succeeds (True).
       
    2. Replay attack hits Worker 1 again:
       Worker 1 checks its local memory cache -> finds T1 -> BLOCKED immediately (False).
       No outbound request to Cloudflare.
       
    3. Replay attack hits Worker 2 (a separate OS process with separate memory):
       Worker 2 has NO access to Worker 1's local memory.
       Worker 2's local memory is EMPTY.
       Worker 2 checks Redis -> Redis is DOWN.
       Worker 2 checks its local memory -> Cache miss.
       Worker 2 forwards T1 to Cloudflare.
       Cloudflare's edge tracking detects duplicate -> returns {"success": False, "error-codes": ["timeout-or-duplicate"]}.
       Worker 2 rejects verification (False).
       
    CONCLUSION: In a multi-worker environment during a Redis outage, cross-worker
    replay protection relies entirely on Cloudflare's server-side single-use verification.
    The in-memory cache protects only within a single worker process.
    """
    token = "cross_worker_simulation_token_123"
    
    mock_redis_down = MagicMock()
    mock_redis_down.get = AsyncMock(side_effect=RedisConnectionError("Redis outage"))
    mock_redis_down.set = AsyncMock(side_effect=RedisConnectionError("Redis outage"))

    # Step 1: Worker 1 processes token for first time
    mock_cf_worker1_first = MagicMock()
    mock_cf_worker1_first.status_code = 200
    mock_cf_worker1_first.json.return_value = {
        "success": True,
        "hostname": "kushdental.in"
    }

    with patch("httpx.AsyncClient.post", return_value=mock_cf_worker1_first) as cf_call, \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis_down), \
         patch.object(settings, "NODE_ENV", "production"):
        worker1_res1 = await verify_turnstile_token(token)
        assert worker1_res1 is True, "Worker 1 should accept fresh token"
        assert cf_call.call_count == 1

        # Step 2: Same token hits Worker 1 again (same process memory)
        worker1_res2 = await verify_turnstile_token(token)
        assert worker1_res2 is False, "Worker 1 local memory must block intra-worker replay"
        assert cf_call.call_count == 1, "Cloudflare should not be called again by Worker 1"

    # Step 3: Same token hits Worker 2 (isolated memory space - simulated by clearing local cache)
    _clear_local_spent_tokens()

    mock_cf_worker2_duplicate = MagicMock()
    mock_cf_worker2_duplicate.status_code = 200
    mock_cf_worker2_duplicate.json.return_value = {
        "success": False,
        "error-codes": ["timeout-or-duplicate"]
    }

    with patch("httpx.AsyncClient.post", return_value=mock_cf_worker2_duplicate) as cf_call_w2, \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis_down), \
         patch.object(settings, "NODE_ENV", "production"):
        worker2_res = await verify_turnstile_token(token)
        assert worker2_res is False, "Worker 2 must reject duplicate token via Cloudflare response"
        assert cf_call_w2.call_count == 1, "Worker 2 had to query Cloudflare because Worker 1 memory was isolated"

@pytest.mark.asyncio
async def test_turnstile_redis_recovery():
    """Verify that when Redis recovers after an outage, normal Redis tracking resumes seamlessly."""
    token1 = "recovery_token_1"
    token2 = "recovery_token_2"

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "success": True,
        "hostname": "kushdental.in"
    }

    # Outage on token 1, recovered on token 2
    mock_redis = MagicMock()
    mock_redis.get = AsyncMock(side_effect=[
        RedisConnectionError("Redis down"), # token1 check
        None,                               # token2 check (recovered)
        "1"                                 # token2 replay (recovered)
    ])
    mock_redis.set = AsyncMock(side_effect=[
        RedisConnectionError("Redis down"), # token1 set
        True,                               # token2 set (recovered)
    ])

    with patch("httpx.AsyncClient.post", return_value=mock_resp) as mock_cf, \
         patch("app.api.rate_limiter.get_redis", return_value=mock_redis), \
         patch.object(settings, "NODE_ENV", "production"):
        # Token 1 works via fallback
        assert await verify_turnstile_token(token1) is True

        # Token 2 succeeds and writes to Redis
        assert await verify_turnstile_token(token2) is True
        assert mock_redis.set.call_count == 2

        # Token 2 replay blocked via Redis
        assert await verify_turnstile_token(token2) is False

@pytest.mark.asyncio
async def test_turnstile_secret_never_exposed_in_logs_or_errors():
    """Ensure secret key is never leaked in exceptions or details."""
    with patch("httpx.AsyncClient.post", side_effect=httpx.TimeoutException("Read timeout")):
        with pytest.raises(HTTPException) as exc:
            await verify_turnstile_token("some_token")
        assert exc.value.status_code == 503
        assert settings.TURNSTILE_SECRET_KEY not in str(exc.value.detail)

@pytest.mark.asyncio
async def test_failed_verification_does_not_create_lead(client: AsyncClient, db_session: AsyncSession):
    """Verify that failed Turnstile verification does not persist leads, appointments, or notifications."""
    test_phone = "+919876543219"
    now = datetime.now(timezone.utc)
    ik = str(uuid.uuid4())

    payload = {
        "name": "Attacker Bot",
        "email": "attacker@evil.com",
        "phone": test_phone,
        "captcha_token": "fraudulent_token",
        "startsAt": (now + timedelta(days=1)).isoformat(),
        "privacyConsent": True
    }

    with patch("app.services.captcha_service.verify_turnstile_token", return_value=False):
        response = await client.post(
            "/api/v1/public/leads",
            json=payload,
            headers={"Idempotency-Key": ik}
        )
        assert response.status_code == 400
        assert "Human verification failed" in response.json()["detail"]

    # Verify database was NOT touched
    from app.utils.phone import normalize_phone
    norm = normalize_phone(test_phone)
    result = await db_session.execute(text("SELECT id FROM \"Lead\" WHERE phone = :p"), {"p": norm})
    assert result.fetchone() is None
