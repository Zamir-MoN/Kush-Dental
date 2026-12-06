import asyncio
from fastapi import HTTPException, status
from typing import Dict, Any, Optional
from app.utils.logger import logger

_google_request_adapter = None


def _get_google_request_adapter():
    global _google_request_adapter
    if _google_request_adapter is None:
        import requests
        from google.auth.transport import requests as google_requests

        session = requests.Session()
        _google_request_adapter = google_requests.Request(session=session)
    return _google_request_adapter


def verify_google_id_token(credential: str, client_id: Optional[str]) -> Dict[str, Any]:
    """
    Cryptographically verifies a Google Identity Services ID token (credential).
    Enforces:
    1. Server OAuth Client ID configuration guard.
    2. Non-empty string credential.
    3. Token signature, audience, and expiration via google.oauth2.id_token.
    4. Strict issuer validation (accounts.google.com or https://accounts.google.com).
    5. Explicit email_verified == True.
    6. Non-empty email claim, normalized to strip().lower().
    """
    if not client_id or not client_id.strip():
        logger.error("Google authentication failed: GOOGLE_CLIENT_ID is not configured")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google authentication is not configured on this server"
        )

    if not credential or not isinstance(credential, str) or not credential.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Google identity credential"
        )

    try:
        from google.oauth2 import id_token
        from google.auth import exceptions as google_exceptions
    except Exception as e:
        logger.error("Google authentication dependencies unavailable: %s", type(e).__name__, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google authentication service is temporarily unavailable. Please try again."
        )

    try:
        request_adapter = _get_google_request_adapter()
        id_info = id_token.verify_oauth2_token(
            credential.strip(),
            request_adapter,
            audience=client_id.strip(),
            clock_skew_in_seconds=10
        )
    except google_exceptions.TransportError as e:
        logger.error("Google token verification upstream/transport error: %s", type(e).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google authentication service is temporarily unavailable. Please try again."
        )
    except (ValueError, google_exceptions.GoogleAuthError) as e:
        logger.warning(f"Google token cryptographic verification failed: {type(e).__name__}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google identity token"
        )
    except Exception as e:
        logger.error("Unexpected Google token verification failure: %s", type(e).__name__, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google authentication service is temporarily unavailable. Please try again."
        )

    # Validate issuer claim
    issuer = id_info.get("iss")
    if issuer not in ("accounts.google.com", "https://accounts.google.com"):
        logger.warning(f"Google token rejected due to invalid issuer: {issuer}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token issuer"
        )

    # Validate email_verified claim
    if not id_info.get("email_verified"):
        logger.warning("Google token rejected: email is not verified by Google")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google email address is not verified"
        )

    # Validate email claim presence
    raw_email = id_info.get("email")
    if not raw_email or not isinstance(raw_email, str) or not raw_email.strip():
        logger.warning("Google token rejected: missing email claim")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token missing email claim"
        )

    # Attach normalized email
    id_info["email"] = raw_email.strip().lower()
    return id_info


async def verify_google_id_token_async(credential: str, client_id: Optional[str]) -> Dict[str, Any]:
    """Non-blocking wrapper around verify_google_id_token for async endpoints."""
    return await asyncio.to_thread(verify_google_id_token, credential, client_id)
