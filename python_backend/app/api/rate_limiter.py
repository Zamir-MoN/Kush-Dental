import logging
import asyncio
import time
from typing import Optional, Dict, List
from fastapi import Request, HTTPException, status, Depends
import redis.asyncio as aioredis
from redis.exceptions import RedisError

from app.core.config import settings
from app.api.dependencies import get_current_user
from app.models import User

logger = logging.getLogger(__name__)

_redis_pool: Optional[aioredis.ConnectionPool] = None
_redis_client: Optional[aioredis.Redis] = None

# ============================================================================
# Bounded Local In-Memory Fallback Limiter (Per-Worker Degraded Mode)
# Note: Operates per worker process and does NOT replace global Redis state.
# Global volumetric protection during Redis outages is enforced by Nginx Layer 7.
# ============================================================================
MAX_LOCAL_ENTRIES = 5000
_local_cache: Dict[str, List[float]] = {}

def _check_local_limiter(key: str, max_requests: int, window_seconds: int) -> bool:
    """
    Returns True if request is allowed under local bounded window,
    False if threshold exceeded.
    """
    global _local_cache
    now = time.time()
    cutoff = now - window_seconds

    # Evict oldest entries if capacity exceeded
    if len(_local_cache) >= MAX_LOCAL_ENTRIES and key not in _local_cache:
        # Prune expired keys
        keys_to_delete = [k for k, timestamps in _local_cache.items() if not timestamps or timestamps[-1] < cutoff]
        for k in keys_to_delete[:1000]:
            del _local_cache[k]
        if len(_local_cache) >= MAX_LOCAL_ENTRIES:
            # Force evict oldest 500 keys
            for k in list(_local_cache.keys())[:500]:
                del _local_cache[k]

    timestamps = _local_cache.get(key, [])
    # Filter out entries older than window
    timestamps = [t for t in timestamps if t > cutoff]

    if len(timestamps) >= max_requests:
        _local_cache[key] = timestamps
        return False

    timestamps.append(now)
    _local_cache[key] = timestamps
    return True

def _record_local_failure(key: str, window_seconds: int = 900):
    global _local_cache
    now = time.time()
    cutoff = now - window_seconds
    timestamps = [t for t in _local_cache.get(key, []) if t > cutoff]
    timestamps.append(now)
    _local_cache[key] = timestamps

def _clear_local_key(key: str):
    global _local_cache
    _local_cache.pop(key, None)

def get_redis() -> aioredis.Redis:
    global _redis_pool, _redis_client
    if _redis_client is None:
        _redis_pool = aioredis.ConnectionPool.from_url(
            settings.CELERY_BROKER_URL,
            decode_responses=True,
            max_connections=20,
            socket_timeout=2.0,
            socket_connect_timeout=2.0,
        )
        _redis_client = aioredis.Redis(connection_pool=_redis_pool)
    return _redis_client

def get_client_ip(request: Request) -> str:
    # Handle trusted proxies safely
    client_ip = request.client.host if request.client else "127.0.0.1"
    forwarded = request.headers.get("x-forwarded-for")
    
    if forwarded:
        # If client is a trusted proxy, parse the forwarded header
        if client_ip in settings.TRUSTED_PROXIES:
            ips = [ip.strip() for ip in forwarded.split(",")]
            # Iterate from right to left (most trustworthy to least)
            for ip in reversed(ips):
                if ip not in settings.TRUSTED_PROXIES:
                    return ip
            return ips[-1]
            
    return client_ip

async def check_login_rate_limit(request: Request):
    """
    Rate limiter for staff and patient authentication endpoints.
    SECURITY POLICY: FAIL CLOSED.
    If Redis is unavailable, falls back to local worker limiter; if repeated
    failures or brute force is detected locally, rejects with 429.
    """
    ip = get_client_ip(request)
    redis_key = f"login_rl:{ip}"
    max_attempts = int(getattr(settings, "LOGIN_MAX_ATTEMPTS", 10))
    
    try:
        redis_client = get_redis()
        attempts = await redis_client.get(redis_key)
        attempts = int(attempts) if attempts else 0
        
        if attempts > 0:
            # Progressive delay (tarpitting)
            delay = min(2 ** attempts, 10.0) # max 10 seconds delay
            await asyncio.sleep(delay)
            
        if attempts >= max_attempts:
            ttl = await redis_client.ttl(redis_key)
            retry_after = ttl if ttl and ttl > 0 else 900
            headers = {
                "Retry-After": str(retry_after),
                "X-RateLimit-Limit": str(max_attempts),
                "X-RateLimit-Remaining": "0",
                "X-RateLimit-Reset": str(retry_after),
            }
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many login attempts. Please try again later.",
                headers=headers,
            )
    except HTTPException:
        raise
    except (RedisError, asyncio.TimeoutError, Exception) as exc:
        logger.error(
            "CRITICAL ALERT: Redis unavailable for login rate limiting (%s). Enforcing fail-secure local policy for IP %s",
            exc,
            ip,
        )
        # Fail-secure local limiter fallback
        allowed = _check_local_limiter(f"login_local:{ip}", max_requests=max_attempts, window_seconds=900)
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many login attempts. Please try again later.",
                headers={"Retry-After": "900", "X-RateLimit-Limit": str(max_attempts)},
            )

async def record_login_failure(request: Request):
    ip = get_client_ip(request)
    redis_key = f"login_rl:{ip}"
    _record_local_failure(f"login_local:{ip}", window_seconds=900)
    
    try:
        redis_client = get_redis()
        count = await redis_client.incr(redis_key)
        if count == 1:
            await redis_client.expire(redis_key, 900) # Reset after 15 minutes
    except (RedisError, asyncio.TimeoutError, Exception) as exc:
        logger.warning("Failed to record login failure in Redis: %s", exc)

async def record_login_success(request: Request):
    ip = get_client_ip(request)
    redis_key = f"login_rl:{ip}"
    _clear_local_key(f"login_local:{ip}")
    
    try:
        redis_client = get_redis()
        await redis_client.delete(redis_key)
    except (RedisError, asyncio.TimeoutError, Exception) as exc:
        logger.warning("Failed to clear login rate limit in Redis: %s", exc)

async def check_public_lead_rate_limit(request: Request):
    """
    Rate limiter for public lead, booking, and urgent-visit forms.
    SECURITY POLICY: DEGRADED FAIL-SAFE (Nginx Layer 7 + Turnstile + Local Bounded Fallback).
    If Redis fails, legitimate appointment inquiries are not completely broken,
    while Nginx Layer 7 limit_req and Cloudflare Turnstile prevent automated flood.
    """
    ip = get_client_ip(request)
    
    # Parse rate limit setting
    limit_str = getattr(settings, "PUBLIC_LEAD_RATE_LIMIT", "5/minute")
    try:
        max_requests_str, window_str = limit_str.split("/")
        max_requests = int(max_requests_str)
        if window_str == "minute":
            window = 60
        elif window_str == "hour":
            window = 3600
        else:
            window = 60
    except ValueError:
        max_requests, window = 5, 60
        
    redis_key = f"public_lead_rl:{ip}"
    
    try:
        redis_client = get_redis()
        count = await redis_client.incr(redis_key)
        if count == 1:
            await redis_client.expire(redis_key, window)
            
        if count > max_requests:
            ttl = await redis_client.ttl(redis_key)
            retry_after = ttl if ttl and ttl > 0 else window
            headers = {
                "Retry-After": str(retry_after),
                "X-RateLimit-Limit": str(max_requests),
                "X-RateLimit-Remaining": "0",
                "X-RateLimit-Reset": str(retry_after),
            }
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait before trying again.",
                headers=headers,
            )
    except HTTPException:
        raise
    except (RedisError, asyncio.TimeoutError, Exception) as exc:
        logger.warning(
            "ALERT: Redis public lead rate limiter offline (%s). Operating in degraded mode for IP %s (Guarded by Nginx L7 & Turnstile).",
            exc,
            ip,
        )
        # Bounded local worker limiter fallback
        allowed = _check_local_limiter(f"public_lead_local:{ip}", max_requests=max_requests, window_seconds=window)
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait before trying again.",
                headers={"Retry-After": str(window), "X-RateLimit-Limit": str(max_requests)},
            )
