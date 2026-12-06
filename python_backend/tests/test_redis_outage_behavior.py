import pytest
import time
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi import HTTPException
from redis.exceptions import ConnectionError as RedisConnectionError

from app.api.rate_limiter import (
    check_login_rate_limit,
    check_public_lead_rate_limit,
    check_dxgen_rate_limit,
    record_login_failure,
    record_login_success,
    _check_local_limiter,
    _clear_local_key,
    _local_cache
)
from app.models import User

# ============================================================================
# Task 2: Redis Outage and Failure Behavior Tests
# ============================================================================

@pytest.fixture(autouse=True)
def clean_local_limiter():
    _local_cache.clear()
    yield
    _local_cache.clear()

@pytest.mark.asyncio
async def test_normal_operation_below_threshold():
    """Scenario 1: Redis online, request volume below threshold is allowed."""
    mock_redis = MagicMock()
    mock_redis.incr = AsyncMock(return_value=2)
    mock_redis.expire = AsyncMock(return_value=True)

    with patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
        request = MagicMock()
        request.client.host = "10.0.0.1"
        request.headers = {}
        # Should not raise
        await check_public_lead_rate_limit(request)
        mock_redis.incr.assert_called_once()

@pytest.mark.asyncio
async def test_normal_operation_exceeding_threshold_raises_429():
    """Scenario 2: Redis online, requests exceeding threshold receive HTTP 429 with RFC headers."""
    mock_redis = MagicMock()
    mock_redis.incr = AsyncMock(return_value=10) # Over default 5 limit
    mock_redis.ttl = AsyncMock(return_value=40)

    with patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
        request = MagicMock()
        request.client.host = "10.0.0.2"
        request.headers = {}
        with pytest.raises(HTTPException) as exc:
            await check_public_lead_rate_limit(request)
        assert exc.value.status_code == 429
        headers = exc.value.headers
        assert headers["Retry-After"] == "40"
        assert headers["X-RateLimit-Limit"] == "5"
        assert headers["X-RateLimit-Remaining"] == "0"
        assert headers["X-RateLimit-Reset"] == "40"

@pytest.mark.asyncio
async def test_redis_outage_login_rate_limiter_fails_secure():
    """Scenario 3: When Redis is unreachable, login limiter fails securely via local worker bounded limiter."""
    with patch("app.api.rate_limiter.get_redis", side_effect=RedisConnectionError("Redis connection refused")):
        request = MagicMock()
        request.client.host = "10.0.0.3"
        request.headers = {}

        # First 10 attempts allowed in degraded local mode
        for _ in range(10):
            await check_login_rate_limit(request)

        # 11th attempt exceeds local worker threshold -> FAIL CLOSED with 429
        with pytest.raises(HTTPException) as exc:
            await check_login_rate_limit(request)
        assert exc.value.status_code == 429
        assert "Too many login attempts" in exc.value.detail

@pytest.mark.asyncio
async def test_redis_outage_public_lead_degraded_fallback():
    """Scenario 4: When Redis fails, public booking falls back to local limiter (allowing legitimate submissions up to burst)."""
    with patch("app.api.rate_limiter.get_redis", side_effect=RedisConnectionError("Redis unreachable")):
        request = MagicMock()
        request.client.host = "10.0.0.4"
        request.headers = {}

        # First 5 calls pass
        for _ in range(5):
            await check_public_lead_rate_limit(request)

        # 6th call hits local limiter threshold -> raises 429
        with pytest.raises(HTTPException) as exc:
            await check_public_lead_rate_limit(request)
        assert exc.value.status_code == 429
        assert "Too many requests" in exc.value.detail

@pytest.mark.asyncio
async def test_redis_outage_dxgen_fails_closed():
    """Scenario 5: When Redis fails, AI diagnosis service strictly FAILS CLOSED (503)."""
    user = User(id="00000000-0000-0000-0000-000000000001", email="doc@kushdental.in")

    with patch("app.api.rate_limiter.get_redis", side_effect=RedisConnectionError("Redis offline")):
        with pytest.raises(HTTPException) as exc:
            await check_dxgen_rate_limit(user)
        assert exc.value.status_code == 503
        assert "temporarily unavailable" in exc.value.detail

@pytest.mark.asyncio
async def test_redis_recovery():
    """Scenario 6: When Redis recovers, the rate limiter seamlessly resumes using Redis."""
    # First call: Redis throws error
    with patch("app.api.rate_limiter.get_redis", side_effect=RedisConnectionError("Temporarily down")):
        request = MagicMock()
        request.client.host = "10.0.0.5"
        request.headers = {}
        await check_public_lead_rate_limit(request)

    # Second call: Redis is back online
    mock_redis = MagicMock()
    mock_redis.incr = AsyncMock(return_value=1)
    mock_redis.expire = AsyncMock(return_value=True)

    with patch("app.api.rate_limiter.get_redis", return_value=mock_redis):
        await check_public_lead_rate_limit(request)
        mock_redis.incr.assert_called_once()

def test_local_bounded_cache_pruning():
    """Scenario 7: Verify memory bounded limit prevents unbounded dict growth."""
    for i in range(5050):
        _check_local_limiter(f"ip_{i}", max_requests=10, window_seconds=60)
    # The cache should be bounded around 5000 entries
    assert len(_local_cache) <= 5000
