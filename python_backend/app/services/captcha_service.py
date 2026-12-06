import hashlib
import logging
import time
from typing import Optional, Set
import httpx
from fastapi import HTTPException
from app.core.config import settings

logger = logging.getLogger(__name__)

VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

# Production: ONLY official clinic hostnames are permitted
PRODUCTION_ALLOWED_HOSTNAMES = frozenset({"kushdental.in", "www.kushdental.in"})

# Development & Automated Testing: Local and Cloudflare test harness hostnames permitted
DEV_TEST_ALLOWED_HOSTNAMES = frozenset({
    "kushdental.in",
    "www.kushdental.in",
    "localhost",
    "127.0.0.1",
    "testserver",
    "example.com",
    "challenges.cloudflare.com",
})

# In-memory bounded fallback cache for spent tokens during Redis outages
_LOCAL_SPENT_TOKENS: dict[str, float] = {}
_MAX_LOCAL_SPENT_TOKENS = 5000

def _is_dummy_test_secret(secret: Optional[str]) -> bool:
    """Returns True if the secret key is Cloudflare's official dummy testing secret key."""
    if not secret:
        return False
    clean = secret.strip()
    return clean.startswith("1x00000000000000000000") or clean.startswith("2x00000000000000000000") or clean.startswith("3x00000000000000000000")

def get_allowed_hostnames() -> frozenset[str]:
    """
    Returns the strict set of authorized hostnames.
    In production (NODE_ENV == 'production'), ONLY official clinic domains
    ('kushdental.in', 'www.kushdental.in') are permitted. Environment
    configuration CANNOT broaden this allowlist to include localhost or dev hostnames.
    In development and testing (NODE_ENV != 'production'), local and test hostnames
    are permitted and can be customized via settings.TURNSTILE_ALLOWED_HOSTNAMES.
    """
    is_production = getattr(settings, "NODE_ENV", "development") == "production"
    configured = getattr(settings, "TURNSTILE_ALLOWED_HOSTNAMES", None)

    if is_production:
        # In production, ONLY official clinic hostnames are ever permitted.
        # Environment configuration cannot broaden beyond PRODUCTION_ALLOWED_HOSTNAMES.
        if configured:
            filtered = frozenset(
                h.lower().strip() for h in configured
                if h and h.lower().strip() in PRODUCTION_ALLOWED_HOSTNAMES
            )
            return filtered if filtered else PRODUCTION_ALLOWED_HOSTNAMES
        return PRODUCTION_ALLOWED_HOSTNAMES

    # Non-production (development / test)
    if configured:
        return frozenset(h.lower().strip() for h in configured if h and h.strip())
    return DEV_TEST_ALLOWED_HOSTNAMES

def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()

def _check_local_spent_token(token_hash: str) -> bool:
    """Returns True if token was already spent locally and has not expired."""
    now = time.time()
    exp = _LOCAL_SPENT_TOKENS.get(token_hash)
    if exp is not None:
        if exp > now:
            return True
        else:
            _LOCAL_SPENT_TOKENS.pop(token_hash, None)
    return False

def _record_local_spent_token(token_hash: str, ttl: int = 300) -> None:
    """Records a spent token in local memory with bounded size."""
    now = time.time()
    if len(_LOCAL_SPENT_TOKENS) >= _MAX_LOCAL_SPENT_TOKENS:
        expired = [k for k, v in _LOCAL_SPENT_TOKENS.items() if v <= now]
        for k in expired:
            _LOCAL_SPENT_TOKENS.pop(k, None)
        if len(_LOCAL_SPENT_TOKENS) >= _MAX_LOCAL_SPENT_TOKENS:
            oldest_key = next(iter(_LOCAL_SPENT_TOKENS))
            _LOCAL_SPENT_TOKENS.pop(oldest_key, None)
    _LOCAL_SPENT_TOKENS[token_hash] = now + ttl

def _clear_local_spent_tokens() -> None:
    """Helper for testing environments."""
    _LOCAL_SPENT_TOKENS.clear()

async def verify_turnstile_token(
    token: Optional[str],
    remote_ip: Optional[str] = None,
    expected_action: Optional[str] = None,
) -> bool:
    """
    Verifies a Cloudflare Turnstile token server-side with multi-layer replay
    protection, strict environment-aware domain locking, and action validation.

    Returns True if valid and verified.
    Returns False if token is missing, invalid, expired, replayed, or from an unauthorized hostname.
    Raises HTTPException(503) if Cloudflare service times out or is unreachable.
    """
    if not token or not isinstance(token, str) or not token.strip():
        logger.debug("Turnstile verification rejected: missing or empty token")
        return False

    clean_token = token.strip()
    secret_in_use = getattr(settings, "TURNSTILE_SECRET_KEY", "") or ""
    is_production = getattr(settings, "NODE_ENV", "development") == "production"

    # Production Security Gate: Real production credentials mandatory; fail closed on dummy/empty keys
    if is_production:
        if not secret_in_use or _is_dummy_test_secret(secret_in_use):
            logger.error(
                "Turnstile verification failed closed: production environment requires real credentials, "
                "but dummy or empty secret key is configured."
            )
            return False

        if clean_token.startswith("1x00000000000000000000") or clean_token.startswith("2x00000000000000000000") or clean_token.startswith("3x00000000000000000000"):
            logger.warning("Turnstile verification rejected in production: dummy testing token submitted.")
            return False

    # Official Cloudflare test token always succeeds in test environments without Redis replay depletion
    if settings.NODE_ENV == 'test' and clean_token.startswith("1x00000000000000000000"):
        return True

    token_hash = _hash_token(clean_token)

    # 1. Multi-Layer Token Replay Defense (Redis primary + Local Memory Fallback)
    try:
        from app.api.rate_limiter import get_redis
        redis_client = get_redis()
        is_used = await redis_client.get(f"turnstile_used:{token_hash}")
        if is_used:
            logger.warning(
                "Turnstile token replay rejected via Redis (already used). Hash: %s... IP: %s",
                token_hash[:12],
                remote_ip or "unknown",
            )
            return False
    except Exception as redis_err:
        logger.warning(
            "Redis turnstile replay cache check skipped (%s); checking local worker fallback",
            redis_err,
        )
        if _check_local_spent_token(token_hash):
            logger.warning(
                "Turnstile token replay rejected via local fallback (already used). Hash: %s... IP: %s",
                token_hash[:12],
                remote_ip or "unknown",
            )
            return False

    # 2. Server-side verification with Cloudflare Turnstile API
    data = {
        "secret": settings.TURNSTILE_SECRET_KEY,
        "response": clean_token,
    }
    if remote_ip:
        data["remoteip"] = remote_ip

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.post(VERIFY_URL, data=data)

        if response.status_code == 200:
            result = response.json()
            success = result.get("success", False)

            if not success:
                error_codes = result.get("error-codes", [])
                if "invalid-input-secret" in error_codes:
                    logger.error(
                        "Cloudflare Turnstile verification rejected: Secret key is invalid. Check TURNSTILE_SECRET_KEY in .env. Error codes: %s",
                        error_codes,
                    )
                elif "timeout-or-duplicate" in error_codes:
                    logger.warning(
                        "Cloudflare Turnstile verification rejected: Token timeout or already consumed. (Token hash: %s...). Error codes: %s",
                        token_hash[:12],
                        error_codes,
                    )
                else:
                    logger.info(
                        "Cloudflare Turnstile verification failed. Error codes: %s (Token hash: %s...)",
                        error_codes,
                        token_hash[:12],
                    )
                return False

            # 3. Hostname Verification (Strict Domain Lock)
            # Cloudflare's server-side response guarantees the hostname where the challenge was solved.
            # Never trust client/browser-supplied host headers.
            hostname = result.get("hostname")
            if not hostname or not isinstance(hostname, str) or not hostname.strip():
                logger.warning(
                    "Turnstile verification rejected: missing or empty hostname in Cloudflare response (token hash %s...)",
                    token_hash[:12],
                )
                return False

            normalized_host = hostname.lower().strip()
            allowed_hosts = get_allowed_hostnames()
            metadata = result.get("metadata", {})

            # In production: strictly fail closed on testing keys and non-clinic hostnames
            if is_production:
                if bool(metadata.get("result_with_testing_key")):
                    logger.warning(
                        "Turnstile verification rejected in production: Cloudflare metadata indicates testing key was used (token hash %s...)",
                        token_hash[:12],
                    )
                    return False

                if normalized_host not in PRODUCTION_ALLOWED_HOSTNAMES:
                    logger.warning(
                        "Turnstile verification rejected in production: unauthorized hostname '%s' (allowed: %s, token hash %s...)",
                        normalized_host,
                        PRODUCTION_ALLOWED_HOSTNAMES,
                        token_hash[:12],
                    )
                    return False

            if normalized_host not in allowed_hosts:
                logger.warning(
                    "Turnstile verification rejected: unauthorized hostname '%s' (allowed: %s, token hash %s...)",
                    normalized_host,
                    allowed_hosts,
                    token_hash[:12],
                )
                return False

            # 4. Action Verification (if configured/expected)
            action = result.get("action")
            if expected_action:
                if not action or action.strip() != expected_action.strip():
                    logger.warning(
                        "Turnstile verification rejected: action mismatch. Expected '%s', got '%s' (token hash %s...)",
                        expected_action,
                        action,
                        token_hash[:12],
                    )
                    return False

            # 5. Mark token as spent in both Redis (primary) and local memory (fallback)
            _record_local_spent_token(token_hash, ttl=300)
            try:
                from app.api.rate_limiter import get_redis
                redis_client = get_redis()
                await redis_client.set(f"turnstile_used:{token_hash}", "1", ex=300)
            except Exception as redis_err:
                logger.warning("Failed to record spent Turnstile token in Redis (%s); local fallback active", redis_err)

            return True

        elif response.status_code >= 500:
            logger.error("Cloudflare Turnstile verification server error HTTP %d", response.status_code)
            raise HTTPException(
                status_code=503,
                detail="Human verification temporarily unavailable. Please try again.",
            )
        else:
            logger.warning("Cloudflare Turnstile returned HTTP %d", response.status_code)
            return False

    except (httpx.TimeoutException, httpx.RequestError, httpx.NetworkError) as net_err:
        logger.error("Cloudflare Turnstile network error or timeout: %s", type(net_err).__name__)
        raise HTTPException(
            status_code=503,
            detail="Human verification temporarily unavailable. Please try again.",
        )
