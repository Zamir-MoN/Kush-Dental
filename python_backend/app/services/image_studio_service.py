import asyncio
import hashlib
import hmac
import ipaddress
import logging
import os
import re
import secrets
import socket
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple
from urllib.parse import urljoin, urlparse, urlsplit

import httpx
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import DomainException
from app.models import (
    AuditResult,
    Blog,
    CoverImageDeliveryNonce,
    CoverImageGenerationRequest,
    CoverImageUploadTicket,
    ImageStudioCallbackCredential,
    ImageStudioClientConfig,
    ImageStudioOutboundCredential,
    Role,
    User,
)
from app.repositories import user_repo
from app.repositories.audit_repo import log_event
from app.schemas.cover_image_generation import (
    ALLOWED_STUDIO_ASPECT_RATIOS,
    ALLOWED_STUDIO_STYLES,
    BlogCoverImageStatusResponse,
    CallbackCredentialIssuedResponse,
    CallbackCredentialListResponse,
    CallbackCredentialMetadataResponse,
    CallbackEndpointDescriptors,
    CoverImageGenerationRequestResponse,
    CoverImageUploadCommitResponse,
    ImageStudioSettingsResponse,
    OutboundApiKeyIssuedResponse,
    OutboundApiKeyListResponse,
    OutboundApiKeyMetadataResponse,
    OutboundApiKeyPromoteResponse,
    StudioAuthTestResponse,
    StudioClientConfigMetadataResponse,
    StudioStatusCallbackRequest,
    StudioStatusCallbackResponse,
    UploadTicketResponse,
)
from app.services.image_service import (
    MAX_IMAGE_FILE_SIZE,
    SAFE_FILENAME_REGEX,
    save_atomic_webp,
    validate_and_convert_to_webp,
)

logger = logging.getLogger(__name__)

ACTIVE_GENERATION_STATUSES = frozenset({
    "PENDING_SUBMISSION",
    "PENDING_APPROVAL",
    "QUEUED",
    "PROCESSING",
    "CANCELLING",
})

DELIVERABLE_GENERATION_STATUSES = frozenset({
    "PENDING_APPROVAL",
    "QUEUED",
    "PROCESSING",
})

TERMINAL_GENERATION_STATUSES = frozenset({
    "COMPLETED",
    "REJECTED",
    "FAILED",
    "EXPIRED",
    "CANCELLED",
    "BLOG_DELETED",
})

ALLOWED_UPLOAD_CONTENT_TYPES = ("image/png", "image/jpeg", "image/webp")
NONCE_RE = re.compile(r"^[a-zA-Z0-9._-]{16,128}$")
SHA256_HEX_RE = re.compile(r"^[0-9a-f]{64}$")
KDG_OUTBOUND_KEY_RE = re.compile(r"^(kdg_live_[a-f0-9]{16})\.([A-Za-z0-9_-]{32,128})$")
KD_CALLBACK_KEY_RE = re.compile(r"^(kdi_live_[a-f0-9]{16})\.([A-Za-z0-9_-]{32,128})$")
STUDIO_API_KEY_RE = re.compile(r"^(igk_live_[a-f0-9]{16})\.[A-Za-z0-9_-]{32,128}$")
STUDIO_CLIENT_SINGLETON_KEY = "default"
DUMMY_HASH_HEX = "0" * 64
MAX_ACTIVE_OUTBOUND_CREDENTIALS = 2
MAX_ACTIVE_CALLBACK_CREDENTIALS = 2
CREDENTIAL_LAST_USED_THROTTLE_SECONDS = 60
STUDIO_STYLE_LOOKUP = {s.lower(): s for s in ALLOWED_STUDIO_STYLES}
AI_COVER_MEDIA_URL_RE = re.compile(r"^/api/v1/media/(blog_[a-f0-9]+\.webp)$")
ACTIVE_STAGE_ORDER = {
    "PENDING_SUBMISSION": 0,
    "PENDING_APPROVAL": 1,
    "QUEUED": 2,
    "PROCESSING": 3,
    "CANCELLING": 4,
}


def _get_max_upload_bytes() -> int:
    configured = int(getattr(settings, "IMAGE_STUDIO_MAX_UPLOAD_BYTES", MAX_IMAGE_FILE_SIZE))
    return max(1024, min(MAX_IMAGE_FILE_SIZE, configured))


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def _revoke_active_tickets_for_request(
    db: AsyncSession,
    request_id: uuid.UUID,
    now_utc: datetime,
) -> int:
    tickets_res = await db.execute(
        select(CoverImageUploadTicket).where(
            CoverImageUploadTicket.requestId == request_id,
            CoverImageUploadTicket.status == "ACTIVE",
        )
    )
    count = 0
    for ticket in tickets_res.scalars().all():
        ticket.status = "REVOKED"
        ticket.revokedAt = now_utc
        count += 1
    return count


def _normalize_role(role_val: Any) -> str:
    if isinstance(role_val, Role):
        return role_val.value
    val = getattr(role_val, "value", None)
    if val:
        return str(val).upper()
    return str(role_val or "").upper()


def _normalize_preset_style(raw: Optional[str]) -> str:
    if not isinstance(raw, str):
        return "Commercial Photography"
    cleaned = raw.strip().lower()
    return STUDIO_STYLE_LOOKUP.get(cleaned, "Commercial Photography")


def _normalize_preset_aspect_ratio(raw: Optional[str]) -> str:
    if not isinstance(raw, str):
        return "16:9"
    cleaned = raw.strip()
    return cleaned if cleaned in ALLOWED_STUDIO_ASPECT_RATIOS else "16:9"


def _resolve_presets_from_blog(
    blog: Blog,
    style_override: Optional[str] = None,
    aspect_ratio_override: Optional[str] = None,
) -> Tuple[str, str]:
    details = blog.imagePromptDetails if isinstance(blog.imagePromptDetails, dict) else {}
    raw_style = style_override or (details.get("style") if isinstance(details, dict) else None)
    raw_ratio = aspect_ratio_override or (details.get("aspectRatio") if isinstance(details, dict) else None)
    return _normalize_preset_style(raw_style), _normalize_preset_aspect_ratio(raw_ratio)


def _sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sanitize_error_message(message: Optional[str], fallback: str = "Image generation failed") -> str:
    raw = (message or fallback).strip()
    # Strip any accidental secret tokens (igk_..., kdg_..., kdi_..., kds_..., Bearer ...)
    raw = re.sub(r"Bearer\s+[A-Za-z0-9._~+/=-]+", "Bearer [REDACTED]", raw, flags=re.IGNORECASE)
    raw = re.sub(r"\bigk_[A-Za-z0-9_.-]{8,}\b", "[REDACTED_KEY]", raw)
    raw = re.sub(r"\bkdg_[A-Za-z0-9_.-]{8,}\b", "[REDACTED_KD_OUTBOUND_KEY]", raw)
    raw = re.sub(r"\bkdi_[A-Za-z0-9_.-]{8,}\b", "[REDACTED_KD_KEY]", raw)
    raw = re.sub(r"\bkds_[A-Za-z0-9_.-]{8,}\b", "[REDACTED_KD_SECRET]", raw)
    return raw[:400] or fallback


# ---------------------------------------------------------------------------
# Kush Dental-Owned Callback Credential Crypto & Lifecycle Helpers
# ---------------------------------------------------------------------------

def _derive_kd_secret_key(purpose: str) -> bytes:
    master = (
        (getattr(settings, "IMAGE_STUDIO_CREDENTIAL_ENCRYPTION_KEY", None) or "").strip()
        or (getattr(settings, "JWT_SECRET", None) or "").strip()
    )
    if not master:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Credential encryption key is not configured.",
        )
    return hmac.new(
        master.encode("utf-8"),
        f"kush-dental:image-studio:{purpose}:v1".encode("utf-8"),
        hashlib.sha256,
    ).digest()


def hash_kd_callback_api_key(raw_key: str) -> str:
    key = _derive_kd_secret_key("callback-api-key-hash")
    return hmac.new(key, raw_key.encode("utf-8"), hashlib.sha256).hexdigest()


def encrypt_kd_signing_secret(plaintext: str) -> str:
    clean = (plaintext or "").strip()
    if not clean:
        raise ValueError("Cannot encrypt empty signing secret")
    key = _derive_kd_secret_key("callback-signing-secret-enc")
    iv = os.urandom(12)
    aesgcm = AESGCM(key)
    ct_and_tag = aesgcm.encrypt(iv, clean.encode("utf-8"), None)
    ct, tag = ct_and_tag[:-16], ct_and_tag[-16:]
    return f"v1:{iv.hex()}:{tag.hex()}:{ct.hex()}"


def decrypt_kd_signing_secret(encoded: str) -> str:
    if not encoded or not isinstance(encoded, str):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored callback signing secret is invalid.",
        )
    parts = encoded.split(":")
    if len(parts) != 4 or parts[0] != "v1":
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored callback signing secret is corrupt.",
        )
    try:
        iv = bytes.fromhex(parts[1])
        tag = bytes.fromhex(parts[2])
        ct = bytes.fromhex(parts[3])
        key = _derive_kd_secret_key("callback-signing-secret-enc")
        plaintext = AESGCM(key).decrypt(iv, ct + tag, None)
        return plaintext.decode("utf-8")
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to decrypt stored callback signing secret.",
        )


def mask_kd_key_prefix(key_prefix: str) -> str:
    raw = (key_prefix or "").strip()
    m = re.match(r"^(kdi_live_)([a-f0-9]{16})$", raw)
    if not m:
        return f"{raw[:9]}••••" if raw else "••••"
    return f"{m.group(1)}{m.group(2)[:4]}••••••••{m.group(2)[-4:]}"


def encrypt_studio_api_key(plaintext: str) -> str:
    clean = (plaintext or "").strip()
    if not clean:
        raise ValueError("Cannot encrypt empty Studio API key")
    key = _derive_kd_secret_key("studio-client-api-key-enc")
    iv = os.urandom(12)
    aesgcm = AESGCM(key)
    ct_and_tag = aesgcm.encrypt(iv, clean.encode("utf-8"), None)
    ct, tag = ct_and_tag[:-16], ct_and_tag[-16:]
    return f"v1:{iv.hex()}:{tag.hex()}:{ct.hex()}"


def decrypt_studio_api_key(encoded: str) -> str:
    if not encoded or not isinstance(encoded, str):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored Studio API key is invalid.",
        )
    parts = encoded.split(":")
    if len(parts) != 4 or parts[0] != "v1":
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored Studio API key is corrupt.",
        )
    try:
        iv = bytes.fromhex(parts[1])
        tag = bytes.fromhex(parts[2])
        ct = bytes.fromhex(parts[3])
        key = _derive_kd_secret_key("studio-client-api-key-enc")
        plaintext = AESGCM(key).decrypt(iv, ct + tag, None)
        return plaintext.decode("utf-8")
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to decrypt stored Studio API key.",
        )


def mask_studio_key_prefix(key_prefix: Optional[str]) -> Optional[str]:
    raw = (key_prefix or "").strip()
    if not raw:
        return None
    m = re.match(r"^((?:kdg|igk)_live_)([a-f0-9]{16})$", raw)
    if not m:
        return f"{raw[:9]}••••" if len(raw) >= 9 else "••••"
    return f"{m.group(1)}{m.group(2)[:4]}••••••••{m.group(2)[-4:]}"


# ---------------------------------------------------------------------------
# Kush Dental-Owned Outbound API Key Crypto & Lifecycle (kdg_live_*)
# ---------------------------------------------------------------------------

def hash_kd_outbound_api_key(raw_key: str) -> str:
    key = _derive_kd_secret_key("outbound-api-key-hash")
    return hmac.new(key, raw_key.encode("utf-8"), hashlib.sha256).hexdigest()


def verify_kd_outbound_api_key_hash(raw_key: str, stored_hash: str) -> bool:
    if not raw_key or not stored_hash:
        return False
    return hmac.compare_digest(hash_kd_outbound_api_key(raw_key), stored_hash)


def encrypt_kd_outbound_api_key(plaintext: str) -> str:
    clean = (plaintext or "").strip()
    if not clean:
        raise ValueError("Cannot encrypt empty outbound API key")
    key = _derive_kd_secret_key("outbound-api-key-enc")
    iv = os.urandom(12)
    aesgcm = AESGCM(key)
    ct_and_tag = aesgcm.encrypt(iv, clean.encode("utf-8"), None)
    ct, tag = ct_and_tag[:-16], ct_and_tag[-16:]
    return f"v1:{iv.hex()}:{tag.hex()}:{ct.hex()}"


def decrypt_kd_outbound_api_key(encoded: str) -> str:
    if not encoded or not isinstance(encoded, str):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored Kush Dental outbound API key is invalid.",
        )
    parts = encoded.split(":")
    if len(parts) != 4 or parts[0] != "v1":
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored Kush Dental outbound API key is corrupt.",
        )
    try:
        iv = bytes.fromhex(parts[1])
        tag = bytes.fromhex(parts[2])
        ct = bytes.fromhex(parts[3])
        key = _derive_kd_secret_key("outbound-api-key-enc")
        plaintext = AESGCM(key).decrypt(iv, ct + tag, None)
        return plaintext.decode("utf-8")
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to decrypt stored Kush Dental outbound API key.",
        )


def mask_kdg_key_prefix(key_prefix: str) -> str:
    raw = (key_prefix or "").strip()
    m = re.match(r"^(kdg_live_)([a-f0-9]{16})$", raw)
    if not m:
        return f"{raw[:9]}••••" if raw else "••••"
    return f"{m.group(1)}{m.group(2)[:4]}••••••••{m.group(2)[-4:]}"


def generate_kd_outbound_credential_material() -> Dict[str, str]:
    """
    Generates a cryptographically strong Kush Dental-owned outbound API key
    with 64-bit unique prefix and 256-bit random secret (kdg_live_<16hex>.<secret>).
    """
    prefix_hex = secrets.token_hex(8)
    key_prefix = f"kdg_live_{prefix_hex}"
    secret_part = secrets.token_urlsafe(32)
    raw_api_key = f"{key_prefix}.{secret_part}"
    return {
        "keyPrefix": key_prefix,
        "rawApiKey": raw_api_key,
        "keyHash": hash_kd_outbound_api_key(raw_api_key),
        "apiKeyEnc": encrypt_kd_outbound_api_key(raw_api_key),
    }


def _to_outbound_credential_dto(row: ImageStudioOutboundCredential) -> OutboundApiKeyMetadataResponse:
    return OutboundApiKeyMetadataResponse(
        id=row.id,
        label=row.label,
        maskedKeyPrefix=mask_kdg_key_prefix(row.keyPrefix),
        status=row.status,
        expiresAt=row.expiresAt,
        lastUsedAt=row.lastUsedAt,
        activatedAt=getattr(row, "activatedAt", None),
        revokedAt=row.revokedAt,
        revokeReason=row.revokeReason,
        rotatedFromId=row.rotatedFromId,
        createdAt=row.createdAt,
    )


def _is_not_expired(expires_at: Optional[datetime], now_utc: datetime) -> bool:
    if expires_at is None:
        return True
    exp = expires_at if expires_at.tzinfo is not None else expires_at.replace(tzinfo=timezone.utc)
    return exp > now_utc


async def list_outbound_credentials(db: AsyncSession) -> OutboundApiKeyListResponse:
    res = await db.execute(
        select(ImageStudioOutboundCredential).order_by(
            ImageStudioOutboundCredential.activatedAt.desc().nulls_last(),
            ImageStudioOutboundCredential.createdAt.desc(),
        )
    )
    rows = list(res.scalars().all())
    now_utc = datetime.now(timezone.utc)
    active_count = sum(1 for r in rows if r.status == "ACTIVE" and _is_not_expired(r.expiresAt, now_utc))
    staged_count = sum(1 for r in rows if r.status == "STAGED" and _is_not_expired(r.expiresAt, now_utc))
    return OutboundApiKeyListResponse(
        credentials=[_to_outbound_credential_dto(r) for r in rows],
        activeCount=active_count,
        stagedCount=staged_count,
    )


async def issue_outbound_credential(
    db: AsyncSession,
    *,
    label: Optional[str] = "Image Generator Studio Outbound",
    expires_at: Optional[datetime] = None,
    actor_user_id: Optional[uuid.UUID] = None,
) -> OutboundApiKeyIssuedResponse:
    now_utc = datetime.now(timezone.utc)
    if expires_at is not None:
        exp = expires_at if expires_at.tzinfo is not None else expires_at.replace(tzinfo=timezone.utc)
        if exp <= now_utc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Credential expiresAt must be in the future.",
            )
        expires_at = exp

    staged_res = await db.execute(
        select(ImageStudioOutboundCredential).where(ImageStudioOutboundCredential.status == "STAGED")
    )
    staged_rows = list(staged_res.scalars().all())
    if len(staged_rows) >= 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A STAGED Kush Dental outbound API key already exists. Verify & activate it or revoke the staged draft before generating a new key.",
        )

    active_res = await db.execute(
        select(ImageStudioOutboundCredential)
        .where(ImageStudioOutboundCredential.status == "ACTIVE")
        .order_by(
            ImageStudioOutboundCredential.activatedAt.desc().nulls_last(),
            ImageStudioOutboundCredential.createdAt.desc(),
        )
    )
    active_rows = [r for r in active_res.scalars().all() if _is_not_expired(r.expiresAt, now_utc)]

    clean_label = (label or "Image Generator Studio Outbound").strip()[:120] or "Image Generator Studio Outbound"
    mat = generate_kd_outbound_credential_material()
    cred_id = uuid.uuid4()
    row = ImageStudioOutboundCredential(
        id=cred_id,
        label=clean_label,
        keyPrefix=mat["keyPrefix"],
        keyHash=mat["keyHash"],
        apiKeyEnc=mat["apiKeyEnc"],
        status="STAGED",
        createdByUserId=actor_user_id,
        activatedByUserId=None,
        activatedAt=None,
        expiresAt=expires_at,
        createdAt=now_utc,
    )
    db.add(row)
    await log_event(
        db,
        "IMAGE_STUDIO_OUTBOUND_CREDENTIAL_STAGED",
        "ImageStudioOutboundCredential",
        AuditResult.SUCCESS,
        actor_user_id,
        cred_id,
        metadata_={
            "credentialId": str(cred_id),
            "maskedKeyPrefix": mask_kdg_key_prefix(mat["keyPrefix"]),
            "label": clean_label,
            "status": "STAGED",
        },
    )
    await db.commit()
    await db.refresh(row)
    return OutboundApiKeyIssuedResponse(
        success=True,
        credential=_to_outbound_credential_dto(row),
        revokedCredential=None,
        activeCredential=_to_outbound_credential_dto(active_rows[0]) if active_rows else None,
        apiKey=mat["rawApiKey"],
        shownOnce=True,
    )


async def rotate_outbound_credential(
    db: AsyncSession,
    *,
    credential_id: uuid.UUID,
    label: Optional[str] = None,
    reason: Optional[str] = None,
    expires_at: Optional[datetime] = None,
    actor_user_id: Optional[uuid.UUID] = None,
) -> OutboundApiKeyIssuedResponse:
    now_utc = datetime.now(timezone.utc)
    if expires_at is not None:
        exp = expires_at if expires_at.tzinfo is not None else expires_at.replace(tzinfo=timezone.utc)
        if exp <= now_utc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Credential expiresAt must be in the future.",
            )
        expires_at = exp

    old_res = await db.execute(
        select(ImageStudioOutboundCredential)
        .where(ImageStudioOutboundCredential.id == credential_id)
        .with_for_update()
    )
    old_row = old_res.scalar_one_or_none()
    if not old_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Outbound API key not found")
    if old_row.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only ACTIVE outbound API keys can be rotated.",
        )

    staged_res = await db.execute(
        select(ImageStudioOutboundCredential).where(ImageStudioOutboundCredential.status == "STAGED")
    )
    if staged_res.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A STAGED replacement key already exists. Verify & activate it or revoke the staged draft first.",
        )

    # Zero-gap rotation: DO NOT revoke old_row yet! Keep old_row ACTIVE while new_row starts STAGED.
    clean_label = (label or old_row.label or "Image Generator Studio Outbound").strip()[:120]
    mat = generate_kd_outbound_credential_material()
    new_id = uuid.uuid4()
    new_row = ImageStudioOutboundCredential(
        id=new_id,
        label=clean_label,
        keyPrefix=mat["keyPrefix"],
        keyHash=mat["keyHash"],
        apiKeyEnc=mat["apiKeyEnc"],
        status="STAGED",
        createdByUserId=actor_user_id,
        activatedByUserId=None,
        activatedAt=None,
        rotatedFromId=old_row.id,
        expiresAt=expires_at,
        createdAt=now_utc,
    )
    db.add(new_row)
    await log_event(
        db,
        "IMAGE_STUDIO_OUTBOUND_CREDENTIAL_ROTATION_STAGED",
        "ImageStudioOutboundCredential",
        AuditResult.SUCCESS,
        actor_user_id,
        new_id,
        metadata_={
            "oldCredentialId": str(old_row.id),
            "newCredentialId": str(new_id),
            "oldMaskedKeyPrefix": mask_kdg_key_prefix(old_row.keyPrefix),
            "newMaskedKeyPrefix": mask_kdg_key_prefix(mat["keyPrefix"]),
            "newStatus": "STAGED",
            "oldStatusPreserved": old_row.status,
            "reason": (reason or "Zero-gap rotation replacement staged")[:300],
        },
    )
    await db.commit()
    await db.refresh(old_row)
    await db.refresh(new_row)
    return OutboundApiKeyIssuedResponse(
        success=True,
        credential=_to_outbound_credential_dto(new_row),
        revokedCredential=None,
        activeCredential=_to_outbound_credential_dto(old_row),
        apiKey=mat["rawApiKey"],
        shownOnce=True,
    )


async def _record_outbound_promotion_failure(
    db: AsyncSession,
    *,
    row: ImageStudioOutboundCredential,
    actor_user_id: Optional[uuid.UUID],
    failure_code: str,
    detail: str,
    http_status: Optional[int] = None,
) -> None:
    await log_event(
        db,
        "IMAGE_STUDIO_OUTBOUND_CREDENTIAL_PROMOTION_FAILED",
        "ImageStudioOutboundCredential",
        AuditResult.FAILURE,
        actor_user_id,
        row.id,
        metadata_={
            "credentialId": str(row.id),
            "maskedKeyPrefix": mask_kdg_key_prefix(row.keyPrefix),
            "failureCode": failure_code,
            "httpStatus": http_status,
            "detail": _sanitize_error_message(detail, "Verification failed")[:300],
            "statusPreserved": row.status,
        },
    )
    await db.commit()


async def promote_outbound_credential(
    db: AsyncSession,
    *,
    credential_id: uuid.UUID,
    expected_integration_id: Optional[str] = None,
    actor_user_id: Optional[uuid.UUID] = None,
) -> OutboundApiKeyPromoteResponse:
    """
    Verifies a STAGED Kush Dental kdg_live_* key directly against Image Generator
    Studio (GET /api/v1/external/me). Only when Studio confirms HTTP 200 with
    valid integration.id, integration.status='APPROVED', client-owned credential
    status='ACTIVE', and matching credential prefix/identity does this function
    atomically promote the STAGED credential to ACTIVE while keeping existing
    ACTIVE / legacy credentials untouched for safe rollback.
    Safe to retry idempotently once ACTIVE.
    """
    now_utc = datetime.now(timezone.utc)
    res = await db.execute(
        select(ImageStudioOutboundCredential)
        .where(ImageStudioOutboundCredential.id == credential_id)
        .with_for_update()
    )
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Outbound API key not found")
    if row.status == "REVOKED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot activate a revoked outbound API key.",
        )
    if row.status == "ACTIVE":
        if not _is_not_expired(row.expiresAt, now_utc):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This outbound API key has already expired and cannot be re-activated.",
            )
        prev_active_res = await db.execute(
            select(ImageStudioOutboundCredential)
            .where(
                ImageStudioOutboundCredential.status == "ACTIVE",
                ImageStudioOutboundCredential.id != row.id,
            )
            .order_by(
                ImageStudioOutboundCredential.activatedAt.desc().nulls_last(),
                ImageStudioOutboundCredential.createdAt.desc(),
            )
        )
        prev_active = prev_active_res.scalars().first()
        return OutboundApiKeyPromoteResponse(
            success=True,
            credential=_to_outbound_credential_dto(row),
            previousActiveCredential=_to_outbound_credential_dto(prev_active) if prev_active else None,
            studioStatus="APPROVED",
            integrationId=None,
            integrationName=None,
            message="Kush Dental outbound API key is already ACTIVE.",
            promotedAt=row.activatedAt or row.createdAt,
        )
    if row.status != "STAGED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot activate outbound API key from status '{row.status}'.",
        )
    if not _is_not_expired(row.expiresAt, now_utc):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This staged outbound API key has already expired. Revoke it and generate a new one.",
        )

    raw_key = decrypt_kd_outbound_api_key(row.apiKeyEnc)
    if not verify_kd_outbound_api_key_hash(raw_key, row.keyHash):
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code="KEY_INTEGRITY_FAILED",
            detail="Stored staged Kush Dental outbound API key integrity check failed.",
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored staged Kush Dental outbound API key integrity check failed.",
        )

    try:
        resolved = await resolve_studio_client_config(db, strict_base_url=True)
        base_url = resolved.get("baseUrl")
    except StudioConfigurationError as cfg_err:
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code="STUDIO_BASE_URL_INVALID" if cfg_err.status_code == 400 else "STUDIO_BASE_URL_MISSING",
            detail=str(cfg_err.detail),
        )
        raise
    if not base_url:
        detail = "Configure and save the Image Generator Studio Base URL before verifying & activating this key."
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code="STUDIO_BASE_URL_MISSING",
            detail=detail,
        )
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    target_url = _join_studio_url(base_url, "/api/v1/external/me")
    headers = _build_studio_outbound_headers(raw_key, json_content=False)
    try:
        timeout_cfg = httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, follow_redirects=False) as client:
            resp = await client.get(target_url, headers=headers)
    except httpx.TimeoutException:
        detail = "Timed out reaching Image Generator Studio to verify staged key activation. Staged key was NOT activated."
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code="STUDIO_TIMEOUT",
            detail=detail,
        )
        raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=detail)
    except httpx.RequestError:
        detail = "Unable to reach Image Generator Studio to verify staged key activation. Staged key was NOT activated."
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code="STUDIO_UNREACHABLE",
            detail=detail,
        )
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)

    data: Dict[str, Any] = {}
    try:
        parsed = resp.json()
        if isinstance(parsed, dict):
            data = parsed
    except Exception:
        data = {}

    integ = data.get("integration") if isinstance(data.get("integration"), dict) else {}
    cred_info = data.get("credential") if isinstance(data.get("credential"), dict) else {}
    integ_id = str(integ.get("id") or "").strip()
    integ_status = str(integ.get("status") or "").upper()
    cred_id = str(cred_info.get("id") or "").strip()
    cred_status = str(cred_info.get("status") or "").upper()
    cred_key_source = str(cred_info.get("keySource") or "").upper()
    cred_key_prefix = str(cred_info.get("keyPrefix") or "").strip()
    integ_name = str(integ.get("name")) if integ.get("name") else None
    expected_id = (
        expected_integration_id
        or getattr(settings, "IMAGE_STUDIO_EXPECTED_INTEGRATION_ID", None)
        or ""
    ).strip()

    if resp.status_code != 200 or data.get("success") is not True or integ_status != "APPROVED":
        err_code = str(data.get("code") or "").upper() or f"HTTP_{resp.status_code}"
        err_msg = _sanitize_error_message(
            data.get("error") or data.get("detail"),
            "Studio has not promoted or approved this key yet.",
        )
        if err_code == "CREDENTIAL_STAGED":
            detail = "This key is still STAGED on Image Generator Studio. Have a Studio administrator run Test Connection and click Approve & Promote Staged first."
        elif resp.status_code == 401:
            detail = f"Image Generator Studio rejected this staged key ({err_code or 'UNAUTHORIZED'}). Verify it was pasted into Studio and promoted to ACTIVE."
        elif resp.status_code == 403:
            detail = f"Studio integration is not APPROVED yet ({err_msg})."
        else:
            detail = f"Cannot promote staged key until Studio returns APPROVED/ACTIVE (received HTTP {resp.status_code}: {err_msg})."
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code=err_code,
            detail=detail,
            http_status=resp.status_code,
        )
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    if not integ_id or (expected_id and integ_id != expected_id):
        detail = (
            "Studio integration ID mismatch detected during verification. Staged key was NOT activated."
            if expected_id and integ_id
            else "Studio /external/me response omitted integration ID. Staged key was NOT activated."
        )
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code="INTEGRATION_ID_MISMATCH",
            detail=detail,
            http_status=resp.status_code,
        )
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    if cred_status != "ACTIVE" or cred_key_source != "CLIENT_OWNED":
        detail = (
            f"Studio must report an ACTIVE client-owned credential (received status={cred_status or 'MISSING'}, source={cred_key_source or 'MISSING'}). Staged key was NOT activated."
        )
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code="CREDENTIAL_STATUS_OR_SOURCE_INVALID",
            detail=detail,
            http_status=resp.status_code,
        )
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    expected_masked = mask_kdg_key_prefix(row.keyPrefix)
    if not cred_id or not cred_key_prefix or cred_key_prefix not in (row.keyPrefix, expected_masked):
        detail = "Studio credential identity did not match the staged Kush Dental API key prefix. Staged key was NOT activated."
        await _record_outbound_promotion_failure(
            db,
            row=row,
            actor_user_id=actor_user_id,
            failure_code="CREDENTIAL_IDENTITY_MISMATCH",
            detail=detail,
            http_status=resp.status_code,
        )
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    prev_active_res = await db.execute(
        select(ImageStudioOutboundCredential)
        .where(
            ImageStudioOutboundCredential.status == "ACTIVE",
            ImageStudioOutboundCredential.id != row.id,
        )
        .order_by(
            ImageStudioOutboundCredential.activatedAt.desc().nulls_last(),
            ImageStudioOutboundCredential.createdAt.desc(),
        )
    )
    prev_active = prev_active_res.scalars().first()

    row.status = "ACTIVE"
    row.activatedByUserId = actor_user_id
    row.activatedAt = now_utc
    row.lastUsedAt = now_utc

    await log_event(
        db,
        "IMAGE_STUDIO_OUTBOUND_CREDENTIAL_PROMOTED",
        "ImageStudioOutboundCredential",
        AuditResult.SUCCESS,
        actor_user_id,
        row.id,
        metadata_={
            "credentialId": str(row.id),
            "maskedKeyPrefix": mask_kdg_key_prefix(row.keyPrefix),
            "previousActiveCredentialId": str(prev_active.id) if prev_active else None,
            "studioStatus": integ_status,
            "integrationId": integ_id,
            "integrationName": integ_name,
            "studioCredentialId": cred_id,
            "keySource": cred_key_source,
        },
    )
    await db.commit()
    await db.refresh(row)

    return OutboundApiKeyPromoteResponse(
        success=True,
        credential=_to_outbound_credential_dto(row),
        previousActiveCredential=_to_outbound_credential_dto(prev_active) if prev_active else None,
        studioStatus=integ_status,
        integrationId=integ_id,
        integrationName=integ_name,
        message="Staged Kush Dental API key verified with Studio (APPROVED / ACTIVE) and promoted to ACTIVE. Existing credentials stay available for rollback until explicitly revoked.",
        promotedAt=now_utc,
    )


async def revoke_outbound_credential(
    db: AsyncSession,
    *,
    credential_id: uuid.UUID,
    reason: Optional[str] = None,
    actor_user_id: Optional[uuid.UUID] = None,
) -> OutboundApiKeyMetadataResponse:
    res = await db.execute(
        select(ImageStudioOutboundCredential)
        .where(ImageStudioOutboundCredential.id == credential_id)
        .with_for_update()
    )
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Outbound API key not found")
    if row.status == "REVOKED":
        return _to_outbound_credential_dto(row)

    now_utc = datetime.now(timezone.utc)
    row.status = "REVOKED"
    row.revokedByUserId = actor_user_id
    row.revokedAt = now_utc
    row.revokeReason = (reason or "Revoked by administrator").strip()[:300]

    await log_event(
        db,
        "IMAGE_STUDIO_OUTBOUND_CREDENTIAL_REVOKED",
        "ImageStudioOutboundCredential",
        AuditResult.SUCCESS,
        actor_user_id,
        row.id,
        metadata_={
            "credentialId": str(row.id),
            "maskedKeyPrefix": mask_kdg_key_prefix(row.keyPrefix),
            "reason": row.revokeReason,
        },
    )
    await db.commit()
    await db.refresh(row)
    return _to_outbound_credential_dto(row)


async def _touch_outbound_credential_last_used(
    db: AsyncSession,
    credential_id: Optional[uuid.UUID],
) -> None:
    if not credential_id:
        return
    try:
        res = await db.execute(
            select(ImageStudioOutboundCredential).where(ImageStudioOutboundCredential.id == credential_id)
        )
        row = res.scalar_one_or_none()
        if not row:
            return
        now_utc = datetime.now(timezone.utc)
        prev = row.lastUsedAt
        if prev is not None and prev.tzinfo is None:
            prev = prev.replace(tzinfo=timezone.utc)
        if prev is None or (now_utc - prev).total_seconds() >= CREDENTIAL_LAST_USED_THROTTLE_SECONDS:
            row.lastUsedAt = now_utc
            await db.commit()
    except Exception:
        await db.rollback()


def _build_studio_outbound_headers(
    api_key: str,
    *,
    idempotency_key: Optional[str] = None,
    json_content: bool = False,
) -> Dict[str, str]:
    headers: Dict[str, str] = {
        "Authorization": f"Bearer {api_key}",
        "Accept": "application/json",
        "X-KD-Timestamp": str(int(time.time())),
        "X-KD-Nonce": secrets.token_hex(16),
    }
    if json_content:
        headers["Content-Type"] = "application/json"
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key
    return headers


def _extract_studio_key_prefix(raw_key: str) -> str:
    clean = (raw_key or "").strip()
    m = KDG_OUTBOUND_KEY_RE.match(clean) or STUDIO_API_KEY_RE.match(clean)
    if m:
        return m.group(1)
    return clean[:12]


class StudioConfigurationError(HTTPException):
    """Raised when Image Generator Studio Base URL configuration is missing or invalid."""

    def __init__(self, detail: str, status_code: int = status.HTTP_503_SERVICE_UNAVAILABLE):
        super().__init__(status_code=status_code, detail=detail)


_METADATA_BLOCKED_HOSTS = frozenset({
    "metadata.google.internal",
    "metadata",
    "169.254.169.254",
    "fd00:ec2::254",
})
_DISALLOWED_HOST_SUFFIXES = (".localhost", ".local", ".internal", ".home.arpa")
_DISALLOWED_HOSTNAMES = frozenset({"localhost", "host.docker.internal", "gateway.docker.internal"})


def _is_unsafe_ip(ip_obj: ipaddress._BaseAddress) -> bool:
    candidate = getattr(ip_obj, "ipv4_mapped", None) or ip_obj
    return bool(
        candidate.is_loopback
        or candidate.is_private
        or candidate.is_link_local
        or candidate.is_reserved
        or candidate.is_multicast
        or candidate.is_unspecified
        or not candidate.is_global
    )


def _is_obfuscated_numeric_host(hostname: str) -> bool:
    labels = [lbl for lbl in hostname.split(".") if lbl]
    if not labels:
        return False
    if len(labels) == 1 and labels[0].isdigit():
        return True
    if any(lbl.startswith("0x") for lbl in labels):
        return True
    if all(lbl.isdigit() for lbl in labels):
        try:
            ipaddress.IPv4Address(hostname)
        except ValueError:
            return True
    return False


def _validate_studio_hostname(hostname: str, *, allow_private_network: bool) -> None:
    normalized_host = hostname.strip().rstrip(".").lower()
    allowed_hosts = {
        h.strip().rstrip(".").lower()
        for h in (getattr(settings, "IMAGE_GENERATOR_STUDIO_ALLOWED_HOSTS", None) or [])
        if isinstance(h, str) and h.strip()
    }
    if normalized_host in allowed_hosts:
        return

    if normalized_host in _METADATA_BLOCKED_HOSTS:
        raise StudioConfigurationError(
            "Studio Base URL host is not permitted by network security policy.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    if allow_private_network:
        return

    if (
        normalized_host in _DISALLOWED_HOSTNAMES
        or any(normalized_host.endswith(suffix) for suffix in _DISALLOWED_HOST_SUFFIXES)
        or _is_obfuscated_numeric_host(normalized_host)
    ):
        raise StudioConfigurationError(
            "Studio Base URL host is not permitted by network security policy.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    try:
        parsed_ip = ipaddress.ip_address(normalized_host)
    except ValueError:
        parsed_ip = None

    if parsed_ip is not None:
        if _is_unsafe_ip(parsed_ip):
            raise StudioConfigurationError(
                "Studio Base URL host is not permitted by network security policy.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return

    try:
        addr_infos = socket.getaddrinfo(normalized_host, None, type=socket.SOCK_STREAM)
    except OSError:
        addr_infos = []

    for info in addr_infos:
        sockaddr = info[4]
        raw_ip = sockaddr[0].split("%", 1)[0] if sockaddr else ""
        if not raw_ip:
            continue
        try:
            resolved_ip = ipaddress.ip_address(raw_ip)
        except ValueError:
            continue
        if _is_unsafe_ip(resolved_ip):
            raise StudioConfigurationError(
                "Studio Base URL resolves to a restricted network destination.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )


def normalize_and_validate_studio_url(
    raw_url: str,
    *,
    allow_private_network: bool = False,
) -> str:
    clean = (raw_url or "").strip()
    if not clean:
        raise StudioConfigurationError(
            "Studio Base URL must not be empty.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if "\\" in clean or any(ch.isspace() or ord(ch) < 32 for ch in clean):
        raise StudioConfigurationError(
            "Studio Base URL contains invalid whitespace or characters.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if "?" in clean or "#" in clean:
        raise StudioConfigurationError(
            "Studio Base URL must not contain credentials, query parameters, or fragments.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    parsed = urlsplit(clean)
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("http", "https") or not parsed.hostname:
        raise StudioConfigurationError(
            "Studio Base URL must be a valid http:// or https:// URL.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise StudioConfigurationError(
            "Studio Base URL must not contain credentials, query parameters, or fragments.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    try:
        port = parsed.port
    except ValueError:
        raise StudioConfigurationError(
            "Studio Base URL contains an invalid port.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if port is not None and not (1 <= port <= 65535):
        raise StudioConfigurationError(
            "Studio Base URL port must be between 1 and 65535.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    hostname = parsed.hostname.strip().rstrip(".").lower()
    _validate_studio_hostname(hostname, allow_private_network=allow_private_network)

    collapsed_path = re.sub(r"/+", "/", parsed.path or "")
    segments = [seg for seg in collapsed_path.split("/") if seg]
    if any(seg in (".", "..") for seg in segments):
        raise StudioConfigurationError(
            "Studio Base URL path must not contain relative dot segments.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    normalized_path = f"/{'/'.join(segments)}" if segments else ""

    formatted_host = f"[{hostname}]" if ":" in hostname else hostname
    port_suffix = f":{port}" if port is not None else ""
    return f"{scheme}://{formatted_host}{port_suffix}{normalized_path}"


def _normalize_studio_base_url(raw_url: str) -> str:
    return normalize_and_validate_studio_url(raw_url, allow_private_network=False)


def _join_studio_url(base_url: str, endpoint_path: str) -> str:
    return f"{base_url.rstrip('/')}/{endpoint_path.lstrip('/')}"


def resolve_effective_studio_base_url(
    dashboard_url: Optional[str],
    *,
    strict: bool = True,
) -> Tuple[Optional[str], Literal["DATABASE", "ENV", "NONE"]]:
    """
    Centralized Studio Base URL resolver:
    1. Dashboard-configured override when non-empty (fails loudly if invalid; never falls back to .env).
    2. Python backend .env IMAGE_GENERATOR_STUDIO_BASE_URL when dashboard URL is empty/unset.
    3. Raises StudioConfigurationError (or returns (None, 'NONE') when strict=False) if neither is set.
    """
    if isinstance(dashboard_url, str) and dashboard_url.strip():
        normalized_db = normalize_and_validate_studio_url(
            dashboard_url,
            allow_private_network=False,
        )
        return normalized_db, "DATABASE"

    env_url = getattr(settings, "IMAGE_GENERATOR_STUDIO_BASE_URL", None)
    if isinstance(env_url, str) and env_url.strip():
        normalized_env = normalize_and_validate_studio_url(
            env_url,
            allow_private_network=True,
        )
        return normalized_env, "ENV"

    if strict:
        raise StudioConfigurationError(
            "Image Generator Studio Base URL is not configured.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return None, "NONE"


async def resolve_studio_base_url(
    db: AsyncSession,
    *,
    strict: bool = True,
) -> Tuple[Optional[str], Literal["DATABASE", "ENV", "NONE"]]:
    res = await db.execute(
        select(ImageStudioClientConfig).where(
            ImageStudioClientConfig.singletonKey == STUDIO_CLIENT_SINGLETON_KEY
        )
    )
    row = res.scalar_one_or_none()
    return resolve_effective_studio_base_url(
        row.studioBaseUrl if row else None,
        strict=strict,
    )


async def resolve_studio_client_config(
    db: AsyncSession,
    *,
    strict_base_url: bool = False,
) -> Dict[str, Any]:
    """
    Resolves Kush Dental's outbound Image Generator Studio configuration:
    1. Base URL via resolve_effective_studio_base_url():
       DB ImageStudioClientConfig.studioBaseUrl -> env IMAGE_GENERATOR_STUDIO_BASE_URL.
    2. API Key:
       - Primary (target architecture): Active non-expired Kush Dental-owned
         ImageStudioOutboundCredential (kdg_live_*), verified against its stored HMAC hash.
       - Controlled legacy cutover fallback ONLY when IMAGE_STUDIO_ALLOW_LEGACY_STUDIO_KEY=True:
         legacy ImageStudioClientConfig.studioApiKeyEnc -> env IMAGE_STUDIO_API_KEY.
    Never logs, caches stalely, or echoes plaintext API keys or env URLs to API callers.
    """
    now_utc = datetime.now(timezone.utc)
    res = await db.execute(
        select(ImageStudioClientConfig).where(
            ImageStudioClientConfig.singletonKey == STUDIO_CLIENT_SINGLETON_KEY
        )
    )
    row = res.scalar_one_or_none()

    env_api_key = (getattr(settings, "IMAGE_STUDIO_API_KEY", None) or "").strip() or None
    allow_legacy = bool(getattr(settings, "IMAGE_STUDIO_ALLOW_LEGACY_STUDIO_KEY", False))

    base_url: Optional[str] = None
    dashboard_base_url: Optional[str] = None
    base_url_source: Literal["DATABASE", "ENV", "NONE"] = "NONE"
    base_url_error: Optional[str] = None

    try:
        resolved_url, resolved_source = resolve_effective_studio_base_url(
            row.studioBaseUrl if row else None,
            strict=strict_base_url,
        )
        base_url = resolved_url
        base_url_source = resolved_source
        if resolved_source == "DATABASE":
            dashboard_base_url = resolved_url
    except StudioConfigurationError as cfg_err:
        if strict_base_url:
            raise
        raw_db_url = (row.studioBaseUrl or "").strip() if row and row.studioBaseUrl else None
        if raw_db_url:
            base_url_source = "DATABASE"
            dashboard_base_url = raw_db_url
        base_url_error = str(cfg_err.detail)

    # 1. Primary: Strictly ACTIVE non-expired Kush Dental-owned outbound API key (kdg_live_*)
    # Ordered by most recently promoted/activated first so zero-gap rotation picks the new key
    # while keeping older ACTIVE keys available for rollback until revoked. STAGED keys are NEVER used.
    out_res = await db.execute(
        select(ImageStudioOutboundCredential)
        .where(ImageStudioOutboundCredential.status == "ACTIVE")
        .order_by(
            ImageStudioOutboundCredential.activatedAt.desc().nulls_last(),
            ImageStudioOutboundCredential.createdAt.desc(),
        )
    )
    active_outbound: Optional[ImageStudioOutboundCredential] = None
    for cand in out_res.scalars().all():
        if not _is_not_expired(cand.expiresAt, now_utc):
            continue
        active_outbound = cand
        break

    staged_res = await db.execute(
        select(ImageStudioOutboundCredential)
        .where(ImageStudioOutboundCredential.status == "STAGED")
        .order_by(ImageStudioOutboundCredential.createdAt.desc())
    )
    staged_outbound: Optional[ImageStudioOutboundCredential] = None
    for cand in staged_res.scalars().all():
        if _is_not_expired(cand.expiresAt, now_utc):
            staged_outbound = cand
            break

    outbound_credential_id: Optional[uuid.UUID] = None
    if active_outbound is not None:
        raw_outbound = decrypt_kd_outbound_api_key(active_outbound.apiKeyEnc)
        if not verify_kd_outbound_api_key_hash(raw_outbound, active_outbound.keyHash):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Stored Kush Dental outbound API key integrity check failed.",
            )
        api_key: Optional[str] = raw_outbound
        api_key_source = "KUSH_DENTAL_OWNED"
        masked_prefix: Optional[str] = mask_kdg_key_prefix(active_outbound.keyPrefix)
        outbound_credential_id = active_outbound.id
    elif allow_legacy and row and row.studioApiKeyEnc:
        api_key = decrypt_studio_api_key(row.studioApiKeyEnc)
        api_key_source = "LEGACY_DATABASE"
        masked_prefix = mask_studio_key_prefix(row.studioApiKeyPrefix)
    elif allow_legacy and env_api_key:
        api_key = env_api_key
        api_key_source = "LEGACY_ENV"
        masked_prefix = mask_studio_key_prefix(_extract_studio_key_prefix(env_api_key))
    else:
        api_key = None
        api_key_source = "NONE"
        masked_prefix = None

    return {
        "baseUrl": base_url,
        "dashboardBaseUrl": dashboard_base_url,
        "baseUrlSource": base_url_source,
        "baseUrlError": base_url_error,
        "apiKey": api_key,
        "apiKeySource": api_key_source,
        "maskedKeyPrefix": masked_prefix,
        "outboundCredentialId": outbound_credential_id,
        "legacyStudioKeyAllowed": allow_legacy,
        "hasStagedOutboundKey": staged_outbound is not None,
        "maskedStagedKeyPrefix": mask_kdg_key_prefix(staged_outbound.keyPrefix) if staged_outbound else None,
        "updatedAt": (
            (active_outbound.activatedAt or active_outbound.createdAt)
            if active_outbound
            else (row.updatedAt if row else None)
        ),
        "ready": bool(base_url and not base_url_error and api_key),
    }


def _to_studio_client_config_metadata(resolved: Dict[str, Any]) -> StudioClientConfigMetadataResponse:
    return StudioClientConfigMetadataResponse(
        studioBaseUrl=resolved.get("dashboardBaseUrl"),
        studioBaseUrlConfigured=bool(resolved.get("baseUrl") and not resolved.get("baseUrlError")),
        studioBaseUrlSource=resolved["baseUrlSource"],
        studioBaseUrlError=resolved.get("baseUrlError"),
        studioApiKeyConfigured=bool(resolved["apiKey"]),
        maskedStudioApiKeyPrefix=resolved["maskedKeyPrefix"],
        studioApiKeySource=resolved["apiKeySource"],
        legacyStudioKeyAllowed=bool(resolved.get("legacyStudioKeyAllowed", False)),
        hasStagedOutboundKey=bool(resolved.get("hasStagedOutboundKey", False)),
        maskedStagedKeyPrefix=resolved.get("maskedStagedKeyPrefix"),
        updatedAt=resolved["updatedAt"],
    )


async def get_image_studio_settings(
    db: AsyncSession,
    *,
    request_base_url: Optional[str] = None,
) -> ImageStudioSettingsResponse:
    callback_base_url = (
        (getattr(settings, "IMAGE_STUDIO_CALLBACK_BASE_URL", None) or "").strip().rstrip("/")
        or (request_base_url or "").strip().rstrip("/")
    )
    prefix = "/api/v1/integrations/image-studio"
    endpoints = CallbackEndpointDescriptors(
        uploadTicket=f"{callback_base_url}{prefix}/requests/{{requestId}}/upload-ticket" if callback_base_url else f"{prefix}/requests/{{requestId}}/upload-ticket",
        uploadPrefix=f"{callback_base_url}{prefix}/uploads/" if callback_base_url else f"{prefix}/uploads/",
        statusCallback=f"{callback_base_url}{prefix}/requests/{{requestId}}/status" if callback_base_url else f"{prefix}/requests/{{requestId}}/status",
    )
    outbound_creds = await list_outbound_credentials(db)
    cb_creds = await list_callback_credentials(db)
    resolved = await resolve_studio_client_config(db)
    outbound_key_ready = bool(outbound_creds.activeCount > 0 or resolved["apiKey"])
    staged_outbound_key_ready = bool(outbound_creds.stagedCount > 0)
    callback_ready = bool(cb_creds.activeCount > 0 or cb_creds.envFallbackConfigured)
    studio_ready = bool(resolved["ready"] and callback_ready)
    return ImageStudioSettingsResponse(
        callbackBaseUrl=callback_base_url,
        callbackEndpoints=endpoints,
        outboundCredentials=outbound_creds,
        callbackCredentials=cb_creds,
        studioClientConfig=_to_studio_client_config_metadata(resolved),
        outboundKeyReady=outbound_key_ready,
        stagedOutboundKeyReady=staged_outbound_key_ready,
        callbackReady=callback_ready,
        studioReady=studio_ready,
    )


async def save_studio_client_config(
    db: AsyncSession,
    *,
    studio_base_url: Optional[str] = None,
    clear_base_url: bool = False,
    studio_api_key: Optional[str] = None,
    actor_user_id: Optional[uuid.UUID] = None,
) -> StudioClientConfigMetadataResponse:
    is_clearing_url = clear_base_url or (
        studio_base_url is not None and not studio_base_url.strip()
    )
    if studio_base_url is None and not clear_base_url and studio_api_key is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide studioBaseUrl to update.",
        )

    normalized_url: Optional[str] = None
    if studio_base_url is not None and not is_clearing_url:
        normalized_url = _normalize_studio_base_url(studio_base_url)

    encrypted_key: Optional[str] = None
    key_prefix: Optional[str] = None
    if studio_api_key is not None:
        if not bool(getattr(settings, "IMAGE_STUDIO_ALLOW_LEGACY_STUDIO_KEY", False)):
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="Studio-issued igk_live_* API keys are retired. Generate a Kush Dental-owned kdg_live_* outbound API key instead.",
            )
        clean_key = studio_api_key.strip()
        m = STUDIO_API_KEY_RE.match(clean_key)
        if not m:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Legacy Studio API key must be a valid igk_live_* key.",
            )
        key_prefix = m.group(1)
        encrypted_key = encrypt_studio_api_key(clean_key)

    now_utc = datetime.now(timezone.utc)
    res = await db.execute(
        select(ImageStudioClientConfig)
        .where(ImageStudioClientConfig.singletonKey == STUDIO_CLIENT_SINGLETON_KEY)
        .with_for_update()
    )
    row = res.scalar_one_or_none()
    if row is None:
        row = ImageStudioClientConfig(
            id=uuid.uuid4(),
            singletonKey=STUDIO_CLIENT_SINGLETON_KEY,
            studioBaseUrl=None if is_clearing_url else normalized_url,
            studioApiKeyEnc=encrypted_key,
            studioApiKeyPrefix=key_prefix,
            updatedByUserId=actor_user_id,
            createdAt=now_utc,
            updatedAt=now_utc,
        )
        db.add(row)
    else:
        if is_clearing_url:
            row.studioBaseUrl = None
        elif normalized_url is not None:
            row.studioBaseUrl = normalized_url
        if encrypted_key is not None:
            row.studioApiKeyEnc = encrypted_key
            row.studioApiKeyPrefix = key_prefix
        row.updatedByUserId = actor_user_id
        row.updatedAt = now_utc

    await log_event(
        db,
        "IMAGE_STUDIO_CLIENT_CONFIG_UPDATED",
        "ImageStudioClientConfig",
        AuditResult.SUCCESS,
        actor_user_id,
        row.id,
        metadata_={
            "updatedBaseUrl": normalized_url is not None,
            "clearedBaseUrl": is_clearing_url,
            "updatedLegacyApiKey": encrypted_key is not None,
            "maskedStudioApiKeyPrefix": mask_studio_key_prefix(row.studioApiKeyPrefix),
        },
    )
    await db.commit()

    resolved = await resolve_studio_client_config(db)
    return _to_studio_client_config_metadata(resolved)


async def clear_studio_client_config(
    db: AsyncSession,
    *,
    actor_user_id: Optional[uuid.UUID] = None,
) -> StudioClientConfigMetadataResponse:
    now_utc = datetime.now(timezone.utc)
    res = await db.execute(
        select(ImageStudioClientConfig)
        .where(ImageStudioClientConfig.singletonKey == STUDIO_CLIENT_SINGLETON_KEY)
        .with_for_update()
    )
    row = res.scalar_one_or_none()
    if row is not None and row.studioApiKeyEnc:
        active_out_res = await db.execute(
            select(ImageStudioOutboundCredential).where(ImageStudioOutboundCredential.status == "ACTIVE")
        )
        has_active_kd_key = any(
            _is_not_expired(c.expiresAt, now_utc) for c in active_out_res.scalars().all()
        )
        allow_legacy = bool(getattr(settings, "IMAGE_STUDIO_ALLOW_LEGACY_STUDIO_KEY", False))
        has_env_legacy = bool((getattr(settings, "IMAGE_STUDIO_API_KEY", None) or "").strip())
        if not has_active_kd_key and not (allow_legacy and has_env_legacy):
            detail = (
                "Cannot remove the currently working legacy Studio fallback key while no Kush Dental kdg_live_* outbound key is ACTIVE. Generate, stage, verify, and activate a kdg_live_* key first."
            )
            await log_event(
                db,
                "IMAGE_STUDIO_CLIENT_KEY_CLEAR_BLOCKED",
                "ImageStudioClientConfig",
                AuditResult.FAILURE,
                actor_user_id,
                row.id,
                metadata_={
                    "maskedStudioApiKeyPrefix": mask_studio_key_prefix(row.studioApiKeyPrefix),
                    "reason": "LEGACY_FALLBACK_PROTECTED",
                },
            )
            await db.commit()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    if row is not None:
        row.studioApiKeyEnc = None
        row.studioApiKeyPrefix = None
        row.updatedByUserId = actor_user_id
        row.updatedAt = now_utc
        await log_event(
            db,
            "IMAGE_STUDIO_CLIENT_KEY_CLEARED",
            "ImageStudioClientConfig",
            AuditResult.SUCCESS,
            actor_user_id,
            row.id,
            metadata_={"clearedStoredApiKey": True},
        )
        await db.commit()

    resolved = await resolve_studio_client_config(db)
    return _to_studio_client_config_metadata(resolved)


async def test_studio_client_auth(db: AsyncSession) -> StudioAuthTestResponse:
    now_utc = datetime.now(timezone.utc)
    resolved = await resolve_studio_client_config(db, strict_base_url=False)
    base_url = resolved["baseUrl"]
    base_url_error = resolved.get("baseUrlError")
    api_key = resolved["apiKey"]

    if base_url_error:
        return StudioAuthTestResponse(
            success=True,
            reachable=False,
            authenticated=False,
            studioStatus="INVALID_BASE_URL",
            integrationName=None,
            message=base_url_error,
            checkedAt=now_utc,
        )

    if not base_url or not api_key:
        return StudioAuthTestResponse(
            success=True,
            reachable=False,
            authenticated=False,
            studioStatus="NOT_CONFIGURED",
            integrationName=None,
            message="Generate a Kush Dental outbound API key (kdg_live_*), submit it to Image Generator Studio, and ensure a Studio Base URL is configured.",
            checkedAt=now_utc,
        )

    target_url = _join_studio_url(base_url, "/api/v1/external/me")
    headers = _build_studio_outbound_headers(api_key, json_content=False)
    try:
        timeout_cfg = httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, follow_redirects=False) as client:
            resp = await client.get(target_url, headers=headers)
    except httpx.TimeoutException:
        return StudioAuthTestResponse(
            success=True,
            reachable=False,
            authenticated=False,
            studioStatus="UNREACHABLE",
            integrationName=None,
            message="Timed out connecting to Image Generator Studio.",
            checkedAt=now_utc,
        )
    except httpx.RequestError:
        return StudioAuthTestResponse(
            success=True,
            reachable=False,
            authenticated=False,
            studioStatus="UNREACHABLE",
            integrationName=None,
            message="Unable to reach Image Generator Studio at the configured Base URL.",
            checkedAt=now_utc,
        )

    data: Dict[str, Any] = {}
    try:
        parsed = resp.json()
        if isinstance(parsed, dict):
            data = parsed
    except Exception:
        data = {}

    if resp.status_code == 200 and data.get("success") is True:
        await _touch_outbound_credential_last_used(db, resolved.get("outboundCredentialId"))
        integ = data.get("integration") if isinstance(data.get("integration"), dict) else {}
        integ_status = str(integ.get("status") or "APPROVED").upper()
        integ_name = str(integ.get("name")) if integ.get("name") else None
        return StudioAuthTestResponse(
            success=True,
            reachable=True,
            authenticated=True,
            studioStatus=integ_status,
            integrationName=integ_name,
            message="Connected and authenticated with Image Generator Studio using Kush Dental's API key. Integration is approved and ready.",
            checkedAt=now_utc,
        )

    err_code = str(data.get("code") or "").upper()
    err_msg = _sanitize_error_message(data.get("error") or data.get("detail"), "Studio rejected the request.")
    if resp.status_code == 401:
        return StudioAuthTestResponse(
            success=True,
            reachable=True,
            authenticated=False,
            studioStatus=err_code or "INVALID_API_KEY",
            integrationName=None,
            message="Image Generator Studio rejected the Kush Dental API key (not registered, invalid, or revoked).",
            checkedAt=now_utc,
        )
    if resp.status_code == 403:
        status_label = err_code or "NOT_APPROVED"
        return StudioAuthTestResponse(
            success=True,
            reachable=True,
            authenticated=False,
            studioStatus=status_label,
            integrationName=None,
            message=err_msg,
            checkedAt=now_utc,
        )

    return StudioAuthTestResponse(
        success=True,
        reachable=True,
        authenticated=False,
        studioStatus="UNEXPECTED_RESPONSE",
        integrationName=None,
        message=f"Image Generator Studio returned unexpected HTTP {resp.status_code}.",
        checkedAt=now_utc,
    )


def generate_kd_callback_credential_material() -> Dict[str, str]:
    prefix_hex = secrets.token_hex(8)
    key_prefix = f"kdi_live_{prefix_hex}"
    secret_part = secrets.token_urlsafe(32)
    raw_api_key = f"{key_prefix}.{secret_part}"
    raw_signing_secret = f"kds_live_{secrets.token_urlsafe(32)}"
    return {
        "keyPrefix": key_prefix,
        "rawApiKey": raw_api_key,
        "keyHash": hash_kd_callback_api_key(raw_api_key),
        "rawSigningSecret": raw_signing_secret,
        "signingSecretEnc": encrypt_kd_signing_secret(raw_signing_secret),
        "signingSecretFingerprint": _sha256_hex(raw_signing_secret.encode("utf-8"))[:8],
    }


def _to_callback_credential_dto(row: ImageStudioCallbackCredential) -> CallbackCredentialMetadataResponse:
    return CallbackCredentialMetadataResponse(
        id=row.id,
        label=row.label,
        maskedKeyPrefix=mask_kd_key_prefix(row.keyPrefix),
        signingSecretFingerprint=row.signingSecretFingerprint,
        status=row.status,
        expiresAt=row.expiresAt,
        lastUsedAt=row.lastUsedAt,
        revokedAt=row.revokedAt,
        revokeReason=row.revokeReason,
        rotatedFromId=row.rotatedFromId,
        createdAt=row.createdAt,
    )


def _is_env_callback_fallback_configured() -> bool:
    env_api_key = (getattr(settings, "IMAGE_STUDIO_CALLBACK_API_KEY", None) or "").strip()
    env_secret = (getattr(settings, "IMAGE_STUDIO_DELIVERY_SECRET", None) or "").strip()
    return bool(env_api_key and env_secret)


async def list_callback_credentials(db: AsyncSession) -> CallbackCredentialListResponse:
    res = await db.execute(
        select(ImageStudioCallbackCredential).order_by(ImageStudioCallbackCredential.createdAt.desc())
    )
    rows = list(res.scalars().all())
    dtos = [_to_callback_credential_dto(r) for r in rows]
    active_count = sum(1 for r in rows if r.status == "ACTIVE")
    return CallbackCredentialListResponse(
        credentials=dtos,
        activeCount=active_count,
        envFallbackConfigured=_is_env_callback_fallback_configured(),
    )


async def issue_callback_credential(
    db: AsyncSession,
    *,
    label: Optional[str] = "Image Generator Studio",
    expires_at: Optional[datetime] = None,
    actor_user_id: Optional[uuid.UUID] = None,
) -> CallbackCredentialIssuedResponse:
    now_utc = datetime.now(timezone.utc)
    if expires_at is not None:
        exp = expires_at if expires_at.tzinfo is not None else expires_at.replace(tzinfo=timezone.utc)
        if exp <= now_utc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Credential expiresAt must be in the future.",
            )
        expires_at = exp

    active_res = await db.execute(
        select(ImageStudioCallbackCredential).where(ImageStudioCallbackCredential.status == "ACTIVE")
    )
    active_rows = list(active_res.scalars().all())
    if len(active_rows) >= MAX_ACTIVE_CALLBACK_CREDENTIALS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Maximum of {MAX_ACTIVE_CALLBACK_CREDENTIALS} active callback credentials reached. Rotate or revoke an existing credential first.",
        )

    clean_label = (label or "Image Generator Studio").strip()[:120] or "Image Generator Studio"
    mat = generate_kd_callback_credential_material()
    cred_id = uuid.uuid4()
    row = ImageStudioCallbackCredential(
        id=cred_id,
        label=clean_label,
        keyPrefix=mat["keyPrefix"],
        keyHash=mat["keyHash"],
        signingSecretEnc=mat["signingSecretEnc"],
        signingSecretFingerprint=mat["signingSecretFingerprint"],
        status="ACTIVE",
        createdByUserId=actor_user_id,
        expiresAt=expires_at,
        createdAt=now_utc,
    )
    db.add(row)
    await log_event(
        db,
        "IMAGE_STUDIO_CALLBACK_CREDENTIAL_ISSUED",
        "ImageStudioCallbackCredential",
        AuditResult.SUCCESS,
        actor_user_id,
        cred_id,
        metadata_={
            "credentialId": str(cred_id),
            "maskedKeyPrefix": mask_kd_key_prefix(mat["keyPrefix"]),
            "signingSecretFingerprint": mat["signingSecretFingerprint"],
            "label": clean_label,
        },
    )
    await db.commit()
    await db.refresh(row)
    return CallbackCredentialIssuedResponse(
        success=True,
        credential=_to_callback_credential_dto(row),
        revokedCredential=None,
        apiKey=mat["rawApiKey"],
        deliverySigningSecret=mat["rawSigningSecret"],
        shownOnce=True,
    )


async def rotate_callback_credential(
    db: AsyncSession,
    *,
    credential_id: uuid.UUID,
    label: Optional[str] = None,
    reason: Optional[str] = None,
    expires_at: Optional[datetime] = None,
    actor_user_id: Optional[uuid.UUID] = None,
) -> CallbackCredentialIssuedResponse:
    now_utc = datetime.now(timezone.utc)
    if expires_at is not None:
        exp = expires_at if expires_at.tzinfo is not None else expires_at.replace(tzinfo=timezone.utc)
        if exp <= now_utc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Credential expiresAt must be in the future.",
            )
        expires_at = exp

    old_res = await db.execute(
        select(ImageStudioCallbackCredential)
        .where(ImageStudioCallbackCredential.id == credential_id)
        .with_for_update()
    )
    old_row = old_res.scalar_one_or_none()
    if not old_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Callback credential not found")
    if old_row.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only ACTIVE callback credentials can be rotated.",
        )

    clean_reason = (reason or "Rotated to replacement credential").strip()[:300]
    old_row.status = "REVOKED"
    old_row.revokedByUserId = actor_user_id
    old_row.revokedAt = now_utc
    old_row.revokeReason = clean_reason

    # Invalidate any unredeemed upload tickets issued before credential rotation
    active_tickets_res = await db.execute(
        select(CoverImageUploadTicket).where(CoverImageUploadTicket.status == "ACTIVE")
    )
    revoked_tickets = 0
    for ticket in active_tickets_res.scalars().all():
        ticket.status = "REVOKED"
        ticket.revokedAt = now_utc
        revoked_tickets += 1

    clean_label = (label or old_row.label or "Image Generator Studio").strip()[:120]
    mat = generate_kd_callback_credential_material()
    new_id = uuid.uuid4()
    new_row = ImageStudioCallbackCredential(
        id=new_id,
        label=clean_label,
        keyPrefix=mat["keyPrefix"],
        keyHash=mat["keyHash"],
        signingSecretEnc=mat["signingSecretEnc"],
        signingSecretFingerprint=mat["signingSecretFingerprint"],
        status="ACTIVE",
        createdByUserId=actor_user_id,
        rotatedFromId=old_row.id,
        expiresAt=expires_at,
        createdAt=now_utc,
    )
    db.add(new_row)
    await log_event(
        db,
        "IMAGE_STUDIO_CALLBACK_CREDENTIAL_ROTATED",
        "ImageStudioCallbackCredential",
        AuditResult.SUCCESS,
        actor_user_id,
        new_id,
        metadata_={
            "oldCredentialId": str(old_row.id),
            "newCredentialId": str(new_id),
            "oldMaskedKeyPrefix": mask_kd_key_prefix(old_row.keyPrefix),
            "newMaskedKeyPrefix": mask_kd_key_prefix(mat["keyPrefix"]),
            "newSigningSecretFingerprint": mat["signingSecretFingerprint"],
            "revokedUploadTicketCount": revoked_tickets,
        },
    )
    await db.commit()
    await db.refresh(old_row)
    await db.refresh(new_row)
    return CallbackCredentialIssuedResponse(
        success=True,
        credential=_to_callback_credential_dto(new_row),
        revokedCredential=_to_callback_credential_dto(old_row),
        apiKey=mat["rawApiKey"],
        deliverySigningSecret=mat["rawSigningSecret"],
        shownOnce=True,
    )


async def revoke_callback_credential(
    db: AsyncSession,
    *,
    credential_id: uuid.UUID,
    reason: Optional[str] = None,
    actor_user_id: Optional[uuid.UUID] = None,
) -> CallbackCredentialMetadataResponse:
    res = await db.execute(
        select(ImageStudioCallbackCredential)
        .where(ImageStudioCallbackCredential.id == credential_id)
        .with_for_update()
    )
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Callback credential not found")
    if row.status == "REVOKED":
        return _to_callback_credential_dto(row)

    now_utc = datetime.now(timezone.utc)
    row.status = "REVOKED"
    row.revokedByUserId = actor_user_id
    row.revokedAt = now_utc
    row.revokeReason = (reason or "Revoked by administrator").strip()[:300]

    # Invalidate any unredeemed upload tickets issued before credential revocation
    active_tickets_res = await db.execute(
        select(CoverImageUploadTicket).where(CoverImageUploadTicket.status == "ACTIVE")
    )
    revoked_tickets = 0
    for ticket in active_tickets_res.scalars().all():
        ticket.status = "REVOKED"
        ticket.revokedAt = now_utc
        revoked_tickets += 1

    await log_event(
        db,
        "IMAGE_STUDIO_CALLBACK_CREDENTIAL_REVOKED",
        "ImageStudioCallbackCredential",
        AuditResult.SUCCESS,
        actor_user_id,
        row.id,
        metadata_={
            "credentialId": str(row.id),
            "maskedKeyPrefix": mask_kd_key_prefix(row.keyPrefix),
            "reason": row.revokeReason,
            "revokedUploadTicketCount": revoked_tickets,
        },
    )
    await db.commit()
    await db.refresh(row)
    return _to_callback_credential_dto(row)


# ---------------------------------------------------------------------------
# D3: Blog-Specific Authorization Helpers (Backend-Enforced)
# ---------------------------------------------------------------------------

async def assert_user_can_edit_blog(db: AsyncSession, user: User, blog: Blog) -> None:
    """
    Enforce D3 & Stage 1E-S2 per-blog edit authorization:
    - STAFF: explicitly denied access to all blog management operations (HTTP 403).
    - ADMIN: authorized to edit any non-deleted blog.
    - DOCTOR: authorized for blogs they authored AND legacy drafts authored by STAFF
      (clinical review workflow); DENIED on blogs authored by another DOCTOR or ADMIN.
    """
    role = _normalize_role(user.role)
    if role == "STAFF":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff members do not have access to blog management.",
        )

    if role == "ADMIN":
        return

    if role == "DOCTOR":
        if blog.authorId == user.id:
            return
        author = await user_repo.get_by_id(db, blog.authorId)
        if author is not None and _normalize_role(author.role) == "STAFF":
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Doctors can only edit their own blog posts or staff-authored drafts.",
        )

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Not enough permissions",
    )


async def assert_user_can_manage_cover_image(db: AsyncSession, user: User, blog: Blog) -> None:
    """
    Enforce D3 cover-image generation & cancellation authorization:
    - Only DOCTOR and ADMIN roles may initiate or cancel cover-image generation.
    - Must also satisfy per-blog edit authorization for this exact Blog.id.
    """
    role = _normalize_role(user.role)
    if role not in ("DOCTOR", "ADMIN"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only doctors and administrators can generate or manage AI cover images.",
        )
    await assert_user_can_edit_blog(db, user, blog)


async def assert_user_can_view_cover_image_status(db: AsyncSession, user: User, blog: Blog) -> None:
    """
    Enforce D3 & Stage 1E-S2 read authorization for safe cover-image generation status metadata.
    STAFF is explicitly denied; DOCTOR and ADMIN permissions are preserved.
    """
    role = _normalize_role(user.role)
    if role == "STAFF":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff members do not have access to blog management.",
        )
    if role == "ADMIN":
        return
    if role == "DOCTOR":
        if blog.authorId == user.id:
            return
        author = await user_repo.get_by_id(db, blog.authorId)
        if author is not None and _normalize_role(author.role) == "STAFF":
            return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view cover image generation status for this blog post.",
    )


async def reverify_requester_authorized_for_blog(
    db: AsyncSession,
    requester_user_id: uuid.UUID,
    blog: Blog,
) -> User:
    """
    Re-verifies on Studio delivery callbacks (GET upload-ticket & PUT upload) that
    the original requester is still an active non-deleted DOCTOR/ADMIN authorized
    for this exact Blog.id (D3).
    """
    requester = await user_repo.get_by_id(db, requester_user_id)
    if requester is None or getattr(requester, "deletedAt", None) is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Originating user account is no longer active.",
        )
    await assert_user_can_manage_cover_image(db, requester, blog)
    return requester


# ---------------------------------------------------------------------------
# HMAC-SHA256 Signing & Anti-Replay Verification (Studio -> Kush Dental)
# ---------------------------------------------------------------------------

def compute_delivery_signature(
    secret: str,
    timestamp_str: str,
    nonce: str,
    method: str,
    path: str,
    body_sha256: str,
) -> str:
    canonical = f"{timestamp_str}.{nonce}.{method.upper()}.{path}.{body_sha256.lower()}"
    digest = hmac.new(secret.encode("utf-8"), canonical.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"v1={digest}"


def _extract_kd_callback_api_key(
    authorization_header: Optional[str],
    x_kd_api_key: Optional[str],
) -> str:
    if isinstance(authorization_header, str) and authorization_header.strip():
        m = re.match(r"^Bearer\s+(.+)$", authorization_header.strip(), flags=re.IGNORECASE)
        if m and m.group(1):
            return m.group(1).strip()
    if isinstance(x_kd_api_key, str) and x_kd_api_key.strip():
        return x_kd_api_key.strip()
    return ""


async def _resolve_kd_callback_credential(
    db: AsyncSession,
    *,
    raw_api_key: str,
    now_utc: datetime,
) -> Tuple[str, Optional[ImageStudioCallbackCredential]]:
    """
    Authenticates Studio using Kush Dental-issued credentials:
    1. Checks DB-stored ImageStudioCallbackCredential records (ACTIVE, non-expired).
    2. Falls back to backend env pair (IMAGE_STUDIO_CALLBACK_API_KEY + IMAGE_STUDIO_DELIVERY_SECRET)
       ONLY when both env vars are configured.
    3. Fails closed with HTTP 503 if no Kush Dental callback credentials are configured.
    4. Fails with HTTP 401 on missing, malformed, unknown, revoked, or expired API key.
    """
    active_res = await db.execute(
        select(ImageStudioCallbackCredential).where(ImageStudioCallbackCredential.status == "ACTIVE")
    )
    active_rows = list(active_res.scalars().all())

    env_api_key = (getattr(settings, "IMAGE_STUDIO_CALLBACK_API_KEY", None) or "").strip()
    env_secret = (getattr(settings, "IMAGE_STUDIO_DELIVERY_SECRET", None) or "").strip()
    has_env_pair = bool(env_api_key and env_secret)

    if not active_rows and not has_env_pair:
        logger.error("Kush Dental Image Studio callback credentials are not configured.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Kush Dental Image Studio callback credentials are not configured.",
        )

    clean_key = (raw_api_key or "").strip()
    if not clean_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing Kush Dental API credential",
        )

    # 1. Constant-time lookup against Kush Dental DB-issued credentials
    matched_row: Optional[ImageStudioCallbackCredential] = None
    key_match = KD_CALLBACK_KEY_RE.match(clean_key)
    if key_match:
        prefix = key_match.group(1)
        candidate_hash = hash_kd_callback_api_key(clean_key)
        row_res = await db.execute(
            select(ImageStudioCallbackCredential).where(
                ImageStudioCallbackCredential.keyPrefix == prefix
            )
        )
        candidate_row = row_res.scalar_one_or_none()
        stored_hash = candidate_row.keyHash if candidate_row is not None else DUMMY_HASH_HEX
        if hmac.compare_digest(candidate_hash, stored_hash) and candidate_row is not None:
            if candidate_row.status != "ACTIVE":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid or missing Kush Dental API credential",
                )
            if candidate_row.expiresAt is not None:
                exp = candidate_row.expiresAt
                if exp.tzinfo is None:
                    exp = exp.replace(tzinfo=timezone.utc)
                if exp <= now_utc:
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Invalid or missing Kush Dental API credential",
                    )
            matched_row = candidate_row

    if matched_row is not None:
        signing_secret = decrypt_kd_signing_secret(matched_row.signingSecretEnc)
        return signing_secret, matched_row

    # 2. Optional env fallback (requires BOTH IMAGE_STUDIO_CALLBACK_API_KEY and IMAGE_STUDIO_DELIVERY_SECRET)
    if has_env_pair and hmac.compare_digest(clean_key, env_api_key):
        return env_secret, None

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing Kush Dental API credential",
    )


async def verify_studio_callback_auth(
    db: AsyncSession,
    *,
    authorization_header: Optional[str] = None,
    x_kd_api_key: Optional[str] = None,
    integration_id: Optional[str],
    timestamp_str: Optional[str],
    nonce: Optional[str],
    signature: Optional[str],
    method: str,
    path: str,
    body_sha256: str,
) -> str:
    """
    Authenticates inbound Studio -> Kush Dental requests using Kush Dental-issued
    API authentication credentials + Kush Dental-issued delivery-signing secret
    (HMAC-SHA256) + timestamp window + committed anti-replay nonce.
    """
    now_utc = datetime.now(timezone.utc)
    raw_api_key = _extract_kd_callback_api_key(authorization_header, x_kd_api_key)
    delivery_secret, matched_cred = await _resolve_kd_callback_credential(
        db,
        raw_api_key=raw_api_key,
        now_utc=now_utc,
    )

    clean_integration_id = (integration_id or "").strip()
    if not clean_integration_id or len(clean_integration_id) > 128:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing integration identifier")

    clean_ts = (timestamp_str or "").strip()
    if not clean_ts or not clean_ts.isdigit():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or missing timestamp")
    ts_int = int(clean_ts)
    now_epoch = int(time.time())
    max_skew = max(30, int(getattr(settings, "IMAGE_STUDIO_HMAC_MAX_SKEW_SECONDS", 300)))
    if abs(now_epoch - ts_int) > max_skew:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Request timestamp outside allowed window")

    clean_nonce = (nonce or "").strip()
    if not NONCE_RE.match(clean_nonce):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or missing request nonce")

    clean_sig = (signature or "").strip()
    if not clean_sig.startswith("v1="):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or missing signature")

    expected_sig = compute_delivery_signature(
        delivery_secret,
        clean_ts,
        clean_nonce,
        method,
        path,
        body_sha256,
    )
    if not hmac.compare_digest(clean_sig, expected_sig):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid HMAC signature")

    # Anti-replay nonce persistence (committed immediately so even downstream 4xx responses burn the nonce)
    nonce_hash = _sha256_hex(f"{clean_integration_id}:{clean_nonce}".encode("utf-8"))
    existing_res = await db.execute(
        select(CoverImageDeliveryNonce).where(CoverImageDeliveryNonce.nonceHash == nonce_hash)
    )
    if existing_res.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Replay nonce rejected")

    db.add(
        CoverImageDeliveryNonce(
            nonceHash=nonce_hash,
            integrationId=clean_integration_id,
            expiresAt=now_utc + timedelta(seconds=max_skew * 2),
            createdAt=now_utc,
        )
    )
    if matched_cred is not None:
        prev_used = matched_cred.lastUsedAt
        if prev_used is not None and prev_used.tzinfo is None:
            prev_used = prev_used.replace(tzinfo=timezone.utc)
        if prev_used is None or (now_utc - prev_used).total_seconds() >= CREDENTIAL_LAST_USED_THROTTLE_SECONDS:
            matched_cred.lastUsedAt = now_utc

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Replay nonce rejected")

    return clean_integration_id


# Backward-compatible alias
verify_studio_hmac_request = verify_studio_callback_auth


# ---------------------------------------------------------------------------
# Outbound Push Client (Kush Dental Backend -> Image Generator Studio POST)
# ---------------------------------------------------------------------------

async def _resolve_outbound_url_and_key(
    endpoint_path: str,
    *,
    db: Optional[AsyncSession] = None,
    studio_base_url: Optional[str] = None,
    studio_api_key: Optional[str] = None,
    base_url_source: Optional[str] = None,
    allow_legacy_env_key: bool = False,
) -> Tuple[str, str]:
    """
    Centralizes outbound URL & credential resolution across all Studio HTTP callers.
    Never silently ignores invalid overrides or falls back past configured rules.
    """
    resolved_cfg: Optional[Dict[str, Any]] = None
    if db is not None and (studio_base_url is None or studio_api_key is None):
        resolved_cfg = await resolve_studio_client_config(db, strict_base_url=True)

    if studio_base_url is not None:
        if not studio_base_url.strip():
            raise StudioConfigurationError(
                "Image Generator Studio Base URL is not configured.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        resolved_base = normalize_and_validate_studio_url(
            studio_base_url,
            allow_private_network=(base_url_source == "ENV"),
        )
    elif resolved_cfg is not None:
        resolved_base = resolved_cfg["baseUrl"] or ""
    else:
        resolved_base_val, _ = resolve_effective_studio_base_url(None, strict=True)
        resolved_base = resolved_base_val or ""

    if studio_api_key is not None:
        resolved_key = studio_api_key.strip()
    elif resolved_cfg is not None:
        resolved_key = (resolved_cfg.get("apiKey") or "").strip()
    elif allow_legacy_env_key and getattr(settings, "IMAGE_STUDIO_ALLOW_LEGACY_STUDIO_KEY", False):
        resolved_key = (getattr(settings, "IMAGE_STUDIO_API_KEY", None) or "").strip()
    else:
        resolved_key = ""

    return _join_studio_url(resolved_base, endpoint_path), resolved_key


async def push_generation_request_to_studio(
    *,
    kd_request_id: uuid.UUID,
    blog_id: uuid.UUID,
    exact_prompt: str,
    title: Optional[str],
    style: str,
    aspect_ratio: str,
    db: Optional[AsyncSession] = None,
    studio_base_url: Optional[str] = None,
    studio_api_key: Optional[str] = None,
    base_url_source: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Pushes the exact, unmodified Blog.imagePrompt directly to Image Generator Studio's
    authenticated POST /api/v1/external/generation-requests endpoint.
    Never logs the raw prompt or Studio API key.
    """
    target_url, api_key = await _resolve_outbound_url_and_key(
        "/api/v1/external/generation-requests",
        db=db,
        studio_base_url=studio_base_url,
        studio_api_key=studio_api_key,
        base_url_source=base_url_source,
        allow_legacy_env_key=True,
    )
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Image Generator Studio integration is not configured. Open Image Studio Settings to generate a Kush Dental API key and configure the Studio Base URL.",
        )

    timeout_seconds = float(getattr(settings, "IMAGE_STUDIO_TIMEOUT_SECONDS", 20))

    payload: Dict[str, Any] = {
        "prompt": exact_prompt,
        "preserveExactPrompt": True,
        "style": style,
        "aspectRatio": aspect_ratio,
        "blogReference": str(blog_id),
        "externalRequestId": str(kd_request_id),
    }
    if title and title.strip():
        payload["title"] = title.strip()[:200]

    headers = _build_studio_outbound_headers(
        api_key,
        idempotency_key=str(kd_request_id),
        json_content=True,
    )

    try:
        timeout_cfg = httpx.Timeout(connect=10.0, read=timeout_seconds, write=10.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, follow_redirects=False) as client:
            response = await client.post(target_url, headers=headers, json=payload)
    except httpx.TimeoutException:
        logger.error("Image Studio POST timed out for request %s (blog %s)", kd_request_id, blog_id)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Image Generator Studio timed out while accepting the request. Please retry.",
        )
    except httpx.RequestError as exc:
        logger.error(
            "Image Studio POST connection failure for request %s (%s)",
            kd_request_id,
            type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Image Generator Studio. Please try again shortly.",
        )

    if response.status_code in (200, 201):
        try:
            data = response.json()
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Image Generator Studio returned an invalid JSON response.",
            )
        studio_req = data.get("request") if isinstance(data, dict) else None
        if not isinstance(studio_req, dict) or not studio_req.get("id"):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Image Generator Studio returned an incomplete generation acknowledgement.",
            )
        return studio_req

    # Classify upstream non-2xx safely without leaking secrets or prompts
    upstream_code = None
    upstream_msg = None
    try:
        err_json = response.json()
        if isinstance(err_json, dict):
            upstream_code = err_json.get("code")
            upstream_msg = err_json.get("error") or err_json.get("detail")
    except Exception:
        pass

    logger.warning(
        "Image Studio POST rejected request %s (blog %s) with HTTP %s (code=%s)",
        kd_request_id,
        blog_id,
        response.status_code,
        upstream_code,
    )

    if response.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Image Generator Studio rejected server integration credentials.",
        )
    if response.status_code == 429:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Image Generator Studio rate limit reached. Please try again shortly.",
        )
    if response.status_code == 400:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_sanitize_error_message(upstream_msg, "Image generation request was rejected by Studio."),
        )
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="Image Generator Studio could not accept the cover image generation request.",
    )


async def push_cancel_to_studio(
    studio_request_id: str,
    reason: Optional[str] = None,
    *,
    db: Optional[AsyncSession] = None,
    studio_base_url: Optional[str] = None,
    studio_api_key: Optional[str] = None,
    base_url_source: Optional[str] = None,
) -> bool:
    """
    Best-effort push cancel to Image Generator Studio when a doctor cancels a request
    or deletes a blog. Never raises on network failure so local state remains authoritative.
    """
    if not studio_request_id:
        return False
    try:
        target_url, api_key = await _resolve_outbound_url_and_key(
            f"/api/v1/external/generation-requests/{studio_request_id}/cancel",
            db=db,
            studio_base_url=studio_base_url,
            studio_api_key=studio_api_key,
            base_url_source=base_url_source,
            allow_legacy_env_key=True,
        )
    except StudioConfigurationError as cfg_err:
        logger.warning(
            "Best-effort Studio cancel skipped for studioRequestId=%s (%s)",
            studio_request_id,
            cfg_err.detail,
        )
        return False
    if not api_key:
        return False

    headers = _build_studio_outbound_headers(api_key, json_content=True)
    body = {"reason": (reason or "Cancelled by Kush Dental").strip()[:300]}

    try:
        timeout_cfg = httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, follow_redirects=False) as client:
            res = await client.post(target_url, headers=headers, json=body)
            return res.status_code in (200, 202, 404, 409)
    except Exception as exc:
        logger.warning(
            "Best-effort Studio cancel notification failed for studioRequestId=%s (%s)",
            studio_request_id,
            type(exc).__name__,
        )
        return False


async def fetch_studio_generation_request_status(
    *,
    studio_request_id: str,
    db: Optional[AsyncSession] = None,
    studio_base_url: Optional[str] = None,
    studio_api_key: Optional[str] = None,
    base_url_source: Optional[str] = None,
) -> Tuple[str, Optional[Dict[str, Any]]]:
    """
    Targeted reconciliation fetch against Image Generator Studio's
    GET /api/v1/external/generation-requests/{studioRequestId} endpoint.
    Returns ('OK', request_dict), ('NOT_FOUND', None), or ('UNAVAILABLE', None).
    """
    if not studio_request_id:
        return "UNAVAILABLE", None
    try:
        target_url, api_key = await _resolve_outbound_url_and_key(
            f"/api/v1/external/generation-requests/{studio_request_id}",
            db=db,
            studio_base_url=studio_base_url,
            studio_api_key=studio_api_key,
            base_url_source=base_url_source,
        )
    except StudioConfigurationError:
        return "UNAVAILABLE", None
    if not api_key:
        return "UNAVAILABLE", None

    headers = _build_studio_outbound_headers(api_key, json_content=False)

    try:
        timeout_cfg = httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, follow_redirects=False) as client:
            res = await client.get(target_url, headers=headers)
    except Exception as exc:
        logger.warning(
            "Studio status reconciliation lookup failed for studioRequestId=%s (%s)",
            studio_request_id,
            type(exc).__name__,
        )
        return "UNAVAILABLE", None

    if res.status_code == 404:
        return "NOT_FOUND", None
    if res.status_code == 200:
        try:
            body = res.json()
        except Exception:
            return "UNAVAILABLE", None
        req_obj = body.get("request") if isinstance(body, dict) else None
        if isinstance(req_obj, dict) and req_obj.get("id"):
            return "OK", req_obj
    return "UNAVAILABLE", None


async def reconcile_cover_image_request(
    db: AsyncSession,
    req_row: CoverImageGenerationRequest,
    *,
    force: bool = False,
    resolved_studio: Optional[Dict[str, Any]] = None,
    now_utc: Optional[datetime] = None,
) -> bool:
    """
    Priority 1 missed-callback & stale-lock recovery for an active CoverImageGenerationRequest:
    - Recovers stale PENDING_SUBMISSION requests interrupted before Studio ack.
    - Reconciles missed Studio terminal statuses (REJECTED, FAILED, EXPIRED, CANCELLED)
      and permanent remote delivery failures (COMPLETED + deliveryStatus=FAILED) via
      targeted GET /api/v1/external/generation-requests/{studioRequestId}.
    - NEVER marks a request COMPLETED unless an actual PUT upload committed locally.
    - Expires active requests exceeding maximum lifetime if Studio cannot be reached.
    Returns True if the database state was updated and committed.
    """
    if not req_row or req_row.status in TERMINAL_GENERATION_STATUSES:
        return False

    now = _ensure_utc(now_utc) or datetime.now(timezone.utc)
    sub_stale_secs = max(15, int(getattr(settings, "IMAGE_STUDIO_SUBMISSION_STALE_SECONDS", 120)))
    cooldown_secs = max(5, int(getattr(settings, "IMAGE_STUDIO_RECONCILE_COOLDOWN_SECONDS", 60)))
    max_age_secs = max(300, int(getattr(settings, "IMAGE_STUDIO_ACTIVE_REQUEST_MAX_AGE_SECONDS", 345600)))

    created_at = _ensure_utc(req_row.createdAt) or now
    origin_at = _ensure_utc(req_row.submittedAt) or created_at
    updated_at = _ensure_utc(req_row.updatedAt) or created_at
    age_secs = (now - origin_at).total_seconds()
    since_update_secs = (now - updated_at).total_seconds()

    # 1. Stale PENDING_SUBMISSION without a Studio request ID -> fail cleanly to unlock blog
    if req_row.status == "PENDING_SUBMISSION" and not req_row.studioRequestId:
        if (now - created_at).total_seconds() < sub_stale_secs:
            return False

        lock_res = await db.execute(
            select(CoverImageGenerationRequest)
            .where(CoverImageGenerationRequest.id == req_row.id)
            .with_for_update()
        )
        fresh = lock_res.scalar_one_or_none()
        if not fresh or fresh.status != "PENDING_SUBMISSION" or fresh.studioRequestId:
            return False

        fresh.status = "FAILED"
        fresh.failureCode = "STUDIO_PUSH_INTERRUPTED"
        fresh.failureMessage = "Cover image generation submission did not complete. Please retry."
        fresh.updatedAt = now
        await _revoke_active_tickets_for_request(db, fresh.id, now)
        await log_event(
            db,
            "COVER_IMAGE_STALE_RECOVERED",
            "Blog",
            AuditResult.FAILURE,
            fresh.requestedByUserId,
            fresh.blogId,
            metadata_={
                "requestId": str(fresh.id),
                "failureCode": fresh.failureCode,
            },
        )
        await db.commit()
        return True

    if not force and since_update_secs < cooldown_secs and age_secs < max_age_secs:
        return False

    cfg = resolved_studio or await resolve_studio_client_config(db, strict_base_url=False)
    outcome = "UNAVAILABLE"
    studio_req: Optional[Dict[str, Any]] = None
    if cfg.get("ready") and req_row.studioRequestId:
        outcome, studio_req = await fetch_studio_generation_request_status(
            studio_request_id=req_row.studioRequestId,
            studio_base_url=cfg.get("baseUrl") or "",
            studio_api_key=cfg.get("apiKey") or "",
            base_url_source=cfg.get("baseUrlSource"),
        )

    lock_res = await db.execute(
        select(CoverImageGenerationRequest)
        .where(CoverImageGenerationRequest.id == req_row.id)
        .with_for_update()
    )
    fresh = lock_res.scalar_one_or_none()
    if not fresh or fresh.status in TERMINAL_GENERATION_STATUSES:
        return False

    if outcome == "NOT_FOUND":
        fresh.status = "FAILED"
        fresh.failureCode = "STUDIO_REQUEST_NOT_FOUND"
        fresh.failureMessage = "Generation request no longer exists in Image Generator Studio."
        fresh.updatedAt = now
        await _revoke_active_tickets_for_request(db, fresh.id, now)
        await log_event(
            db,
            "COVER_IMAGE_RECONCILED_TERMINAL",
            "Blog",
            AuditResult.FAILURE,
            fresh.requestedByUserId,
            fresh.blogId,
            metadata_={
                "requestId": str(fresh.id),
                "studioRequestId": fresh.studioRequestId,
                "status": "FAILED",
                "failureCode": fresh.failureCode,
            },
        )
        await db.commit()
        return True

    if outcome == "OK" and studio_req is not None:
        ext_id = studio_req.get("externalRequestId")
        blog_ref = studio_req.get("blogReference")
        if (ext_id and str(ext_id) != str(fresh.id)) or (blog_ref and str(blog_ref) != str(fresh.blogId)):
            fresh.status = "FAILED"
            fresh.failureCode = "STUDIO_CORRELATION_MISMATCH"
            fresh.failureMessage = "Generation request correlation check failed. Please retry."
            fresh.updatedAt = now
            await _revoke_active_tickets_for_request(db, fresh.id, now)
            await db.commit()
            return True

        remote_status = str(studio_req.get("status") or "").upper()
        remote_delivery = str(studio_req.get("deliveryStatus") or "").upper()

        if remote_status in ("REJECTED", "FAILED", "EXPIRED", "CANCELLED"):
            fresh.status = remote_status
            fresh.updatedAt = now
            if remote_status == "REJECTED":
                fresh.rejectionReason = _sanitize_error_message(
                    studio_req.get("rejectionReason"),
                    "Rejected by administrator",
                )
            elif remote_status == "FAILED":
                fresh.failureCode = str(studio_req.get("failureCode") or "STUDIO_GENERATION_FAILED")[:100]
                fresh.failureMessage = _sanitize_error_message(
                    studio_req.get("failureMessage"),
                    "Image generation failed",
                )
            elif remote_status == "CANCELLED":
                fresh.cancelledAt = now
                if studio_req.get("cancelReason"):
                    fresh.cancelReason = _sanitize_error_message(studio_req.get("cancelReason"), "Cancelled")
            await _revoke_active_tickets_for_request(db, fresh.id, now)
            await log_event(
                db,
                "COVER_IMAGE_RECONCILED_TERMINAL",
                "Blog",
                AuditResult.FAILURE,
                fresh.requestedByUserId,
                fresh.blogId,
                metadata_={
                    "requestId": str(fresh.id),
                    "studioRequestId": fresh.studioRequestId,
                    "status": remote_status,
                    "failureCode": fresh.failureCode,
                },
            )
            await db.commit()
            return True

        if remote_status == "COMPLETED":
            # Never mark COMPLETED locally unless the PUT binary upload actually committed!
            if remote_delivery == "FAILED":
                fresh.status = "FAILED"
                fresh.failureCode = "DELIVERY_FAILED"
                fresh.failureMessage = _sanitize_error_message(
                    studio_req.get("failureMessage")
                    or "Image generation succeeded, but delivery to Kush Dental failed.",
                    "Image delivery failed",
                )
                fresh.updatedAt = now
                await _revoke_active_tickets_for_request(db, fresh.id, now)
                await log_event(
                    db,
                    "COVER_IMAGE_RECONCILED_TERMINAL",
                    "Blog",
                    AuditResult.FAILURE,
                    fresh.requestedByUserId,
                    fresh.blogId,
                    metadata_={
                        "requestId": str(fresh.id),
                        "studioRequestId": fresh.studioRequestId,
                        "status": "FAILED",
                        "failureCode": "DELIVERY_FAILED",
                    },
                )
                await db.commit()
                return True

            if remote_delivery in ("DELIVERED", "SKIPPED"):
                fresh.status = "FAILED"
                fresh.failureCode = "DELIVERY_NOT_COMMITTED"
                fresh.failureMessage = "Remote delivery finished without committing a cover image. Please retry."
                fresh.updatedAt = now
                await _revoke_active_tickets_for_request(db, fresh.id, now)
                await log_event(
                    db,
                    "COVER_IMAGE_RECONCILED_TERMINAL",
                    "Blog",
                    AuditResult.FAILURE,
                    fresh.requestedByUserId,
                    fresh.blogId,
                    metadata_={
                        "requestId": str(fresh.id),
                        "studioRequestId": fresh.studioRequestId,
                        "status": "FAILED",
                        "failureCode": "DELIVERY_NOT_COMMITTED",
                    },
                )
                await db.commit()
                return True

            # Delivery still PENDING/DELIVERING -> ensure processing & reset cooldown unless max age exceeded
            changed = False
            if ACTIVE_STAGE_ORDER.get(fresh.status, -1) < ACTIVE_STAGE_ORDER["PROCESSING"]:
                fresh.status = "PROCESSING"
                changed = True
            if age_secs < max_age_secs:
                fresh.updatedAt = now
                await db.commit()
                return changed

        elif remote_status in ("QUEUED", "PROCESSING", "CANCELLING"):
            changed = False
            if ACTIVE_STAGE_ORDER.get(remote_status, -1) > ACTIVE_STAGE_ORDER.get(fresh.status, -1):
                fresh.status = remote_status
                changed = True
            if age_secs < max_age_secs:
                fresh.updatedAt = now
                await db.commit()
                return changed

        elif remote_status == "PENDING_APPROVAL":
            if age_secs < max_age_secs:
                fresh.updatedAt = now
                await db.commit()
                return False

    # Hard safety expiration if active request exceeds maximum lifetime
    if age_secs >= max_age_secs:
        fresh.status = "EXPIRED"
        fresh.failureCode = "REQUEST_MAX_AGE_EXCEEDED"
        fresh.failureMessage = "Generation request exceeded maximum active lifetime and was expired cleanly."
        fresh.updatedAt = now
        await _revoke_active_tickets_for_request(db, fresh.id, now)
        await log_event(
            db,
            "COVER_IMAGE_STALE_RECOVERED",
            "Blog",
            AuditResult.FAILURE,
            fresh.requestedByUserId,
            fresh.blogId,
            metadata_={
                "requestId": str(fresh.id),
                "studioRequestId": fresh.studioRequestId,
                "status": "EXPIRED",
                "failureCode": fresh.failureCode,
            },
        )
        await db.commit()
        return True

    return False


# ---------------------------------------------------------------------------
# Doctor-Facing Operations (D1 Push + D3 Isolation)
# ---------------------------------------------------------------------------

async def initiate_cover_image_generation(
    db: AsyncSession,
    *,
    blog_id: uuid.UUID,
    user: User,
    style_override: Optional[str] = None,
    aspect_ratio_override: Optional[str] = None,
    idempotency_key: Optional[str] = None,
) -> CoverImageGenerationRequestResponse:
    """
    Two-phase push orchestration:
    Phase 1 (short DB tx): lock Blog FOR UPDATE, enforce D3 authorization,
      verify non-empty Blog.imagePrompt exists for this exact Blog.id, handle
      optional client Idempotency-Key UUID cleanly, prevent duplicate active
      requests, reserve CoverImageGenerationRequest row, commit.
    Phase 2 (outside DB tx): push exact unmodified prompt to Studio POST API.
    Phase 3 (short DB tx): update request to PENDING_APPROVAL (or FAILED on error),
      write safe audit event, commit, return safe DTO (zero raw prompt).
    """
    user_id = user.id

    parsed_idem_uuid: Optional[uuid.UUID] = None
    if idempotency_key is not None and idempotency_key.strip():
        clean_idem = idempotency_key.strip()
        try:
            parsed_idem_uuid = uuid.UUID(clean_idem)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Idempotency-Key must be a valid UUID.",
            )

    # Phase 1: Validate & reserve active slot atomically
    blog_res = await db.execute(
        select(Blog)
        .where(Blog.id == blog_id, Blog.deletedAt.is_(None))
        .with_for_update()
    )
    blog = blog_res.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Blog post not found")

    await assert_user_can_manage_cover_image(db, user, blog)

    # Idempotent replay handling when caller retries with the same Idempotency-Key UUID
    if parsed_idem_uuid is not None:
        existing_idem_res = await db.execute(
            select(CoverImageGenerationRequest).where(
                CoverImageGenerationRequest.id == parsed_idem_uuid
            )
        )
        existing_idem = existing_idem_res.scalar_one_or_none()
        if existing_idem is not None:
            if existing_idem.blogId != blog_id or existing_idem.requestedByUserId != user_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Idempotency-Key has already been used for a different blog generation request.",
                )
            return CoverImageGenerationRequestResponse.model_validate(existing_idem, from_attributes=True)

    # Strictly use the exact existing saved prompt for THIS blog_id — never generate/fallback
    exact_prompt = blog.imagePrompt
    if not isinstance(exact_prompt, str) or not exact_prompt.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This blog post does not have a saved image prompt. Generate blog content with AI first or upload a cover image manually.",
        )

    # Prevent duplicate active generation requests for this blog (reconcile stale locks first)
    active_res = await db.execute(
        select(CoverImageGenerationRequest).where(
            CoverImageGenerationRequest.blogId == blog_id,
            CoverImageGenerationRequest.status.in_(tuple(ACTIVE_GENERATION_STATUSES)),
        )
    )
    existing_active = active_res.scalar_one_or_none()
    if existing_active is not None:
        now_check = datetime.now(timezone.utc)
        created_check = _ensure_utc(existing_active.createdAt) or now_check
        if (now_check - created_check).total_seconds() >= 5:
            await reconcile_cover_image_request(db, existing_active, force=True, now_utc=now_check)
            active_res = await db.execute(
                select(CoverImageGenerationRequest).where(
                    CoverImageGenerationRequest.blogId == blog_id,
                    CoverImageGenerationRequest.status.in_(tuple(ACTIVE_GENERATION_STATUSES)),
                )
            )
            existing_active = active_res.scalar_one_or_none()
        if existing_active is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An image generation request is already in progress for this blog post.",
            )

    style, aspect_ratio = _resolve_presets_from_blog(
        blog,
        style_override=style_override,
        aspect_ratio_override=aspect_ratio_override,
    )
    blog_title_snapshot = blog.title
    prompt_sha256 = _sha256_hex(exact_prompt.encode("utf-8"))
    now_utc = datetime.now(timezone.utc)
    kd_request_id = parsed_idem_uuid or uuid.uuid4()

    req_row = CoverImageGenerationRequest(
        id=kd_request_id,
        blogId=blog_id,
        requestedByUserId=user_id,
        status="PENDING_SUBMISSION",
        promptSha256=prompt_sha256,
        style=style,
        aspectRatio=aspect_ratio,
        createdAt=now_utc,
        updatedAt=now_utc,
    )
    db.add(req_row)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An image generation request is already in progress for this blog post.",
        )

    # Phase 2: Push exact unmodified prompt directly to Image Generator Studio (outside DB tx)
    resolved_studio: Dict[str, Any] = {}
    try:
        resolved_studio = await resolve_studio_client_config(db, strict_base_url=True)
        push_kwargs: Dict[str, Any] = {
            "kd_request_id": kd_request_id,
            "blog_id": blog_id,
            "exact_prompt": exact_prompt,
            "title": blog_title_snapshot,
            "style": style,
            "aspect_ratio": aspect_ratio,
            "studio_base_url": resolved_studio["baseUrl"] or "",
            "studio_api_key": resolved_studio["apiKey"] or "",
            "base_url_source": resolved_studio["baseUrlSource"],
        }
        studio_ack = await push_generation_request_to_studio(**push_kwargs)
    except HTTPException as push_err:
        # Phase 3 (failure): release active slot cleanly so doctor can retry
        fail_now = datetime.now(timezone.utc)
        fail_code = (
            "STUDIO_NOT_CONFIGURED"
            if push_err.status_code == 503
            else "STUDIO_TIMEOUT"
            if push_err.status_code == 504
            else "STUDIO_RATE_LIMITED"
            if push_err.status_code == 429
            else "STUDIO_PUSH_FAILED"
        )
        fail_msg = _sanitize_error_message(str(push_err.detail))
        try:
            row_res = await db.execute(
                select(CoverImageGenerationRequest).where(CoverImageGenerationRequest.id == kd_request_id)
            )
            failed_row = row_res.scalar_one_or_none()
            if failed_row is not None and failed_row.status == "PENDING_SUBMISSION":
                failed_row.status = "FAILED"
                failed_row.failureCode = fail_code
                failed_row.failureMessage = fail_msg
                failed_row.updatedAt = fail_now
            await log_event(
                db,
                "COVER_IMAGE_GENERATION_FAILED",
                "Blog",
                AuditResult.FAILURE,
                user_id,
                blog_id,
                metadata_={
                    "requestId": str(kd_request_id),
                    "failureCode": fail_code,
                    "promptSha256": prompt_sha256,
                },
            )
            await db.commit()
        except Exception as rec_err:
            await db.rollback()
            logger.error("Failed recording push failure for request %s: %s", kd_request_id, type(rec_err).__name__)
        raise

    # Phase 3 (success): persist Studio correlation IDs & PENDING_APPROVAL state
    ack_now = datetime.now(timezone.utc)
    studio_req_id = str(studio_ack.get("id"))
    studio_int_id = str(studio_ack.get("integrationId")) if studio_ack.get("integrationId") else None
    studio_status = str(studio_ack.get("status") or "PENDING_APPROVAL").upper()
    if studio_status not in ("PENDING_APPROVAL", "QUEUED", "PROCESSING"):
        studio_status = "PENDING_APPROVAL"

    row_res = await db.execute(
        select(CoverImageGenerationRequest).where(CoverImageGenerationRequest.id == kd_request_id)
    )
    persisted = row_res.scalar_one_or_none()
    if persisted is None:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Generation request record lost")

    persisted.status = studio_status
    persisted.studioRequestId = studio_req_id
    persisted.studioIntegrationId = studio_int_id
    persisted.submittedAt = ack_now
    persisted.updatedAt = ack_now

    await log_event(
        db,
        "COVER_IMAGE_GENERATION_REQUESTED",
        "Blog",
        AuditResult.SUCCESS,
        user_id,
        blog_id,
        metadata_={
            "requestId": str(kd_request_id),
            "studioRequestId": studio_req_id,
            "studioIntegrationId": studio_int_id,
            "promptSha256": prompt_sha256,
            "style": style,
            "aspectRatio": aspect_ratio,
        },
    )
    await db.commit()
    await db.refresh(persisted)
    await _touch_outbound_credential_last_used(db, resolved_studio.get("outboundCredentialId"))

    return CoverImageGenerationRequestResponse.model_validate(persisted, from_attributes=True)


async def get_blog_cover_image_status(
    db: AsyncSession,
    *,
    blog_id: uuid.UUID,
    user: User,
) -> BlogCoverImageStatusResponse:
    blog_res = await db.execute(
        select(Blog).where(Blog.id == blog_id, Blog.deletedAt.is_(None))
    )
    blog = blog_res.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Blog post not found")

    await assert_user_can_view_cover_image_status(db, user, blog)

    reqs_res = await db.execute(
        select(CoverImageGenerationRequest)
        .where(CoverImageGenerationRequest.blogId == blog_id)
        .order_by(CoverImageGenerationRequest.createdAt.desc())
        .limit(10)
    )
    rows = list(reqs_res.scalars().all())
    latest = rows[0] if rows else None
    active = next((r for r in rows if r.status in ACTIVE_GENERATION_STATUSES), None)

    resolved_studio = await resolve_studio_client_config(db)
    if active is not None:
        reconciled = await reconcile_cover_image_request(
            db,
            active,
            force=False,
            resolved_studio=resolved_studio,
        )
        if reconciled:
            reqs_res = await db.execute(
                select(CoverImageGenerationRequest)
                .where(CoverImageGenerationRequest.blogId == blog_id)
                .order_by(CoverImageGenerationRequest.createdAt.desc())
                .limit(10)
            )
            rows = list(reqs_res.scalars().all())
            latest = rows[0] if rows else None
            active = next((r for r in rows if r.status in ACTIVE_GENERATION_STATUSES), None)

    has_prompt = bool(isinstance(blog.imagePrompt, str) and blog.imagePrompt.strip())
    cb_creds = await list_callback_credentials(db)
    callback_ready = bool(cb_creds.activeCount > 0 or cb_creds.envFallbackConfigured)
    studio_ready = bool(resolved_studio["ready"] and callback_ready)
    return BlogCoverImageStatusResponse(
        blogId=blog.id,
        hasImagePrompt=has_prompt,
        imagePromptUpdatedAt=blog.imagePromptUpdatedAt if has_prompt else None,
        coverImage=blog.coverImage,
        coverImageUpdatedAt=blog.coverImageUpdatedAt,
        activeRequest=CoverImageGenerationRequestResponse.model_validate(active, from_attributes=True) if active else None,
        latestRequest=CoverImageGenerationRequestResponse.model_validate(latest, from_attributes=True) if latest else None,
        studioReady=studio_ready,
    )


async def cancel_cover_image_generation(
    db: AsyncSession,
    *,
    blog_id: uuid.UUID,
    request_id: uuid.UUID,
    user: User,
    reason: Optional[str] = None,
) -> CoverImageGenerationRequestResponse:
    user_id = user.id

    blog_res = await db.execute(
        select(Blog)
        .where(Blog.id == blog_id, Blog.deletedAt.is_(None))
        .with_for_update()
    )
    blog = blog_res.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Blog post not found")

    await assert_user_can_manage_cover_image(db, user, blog)

    req_res = await db.execute(
        select(CoverImageGenerationRequest)
        .where(
            CoverImageGenerationRequest.id == request_id,
            CoverImageGenerationRequest.blogId == blog_id,
        )
        .with_for_update()
    )
    req_row = req_res.scalar_one_or_none()
    if not req_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Generation request not found for this blog")

    if req_row.status == "COMPLETED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cover image generation has already completed and been applied.",
        )

    if req_row.status == "CANCELLED":
        return CoverImageGenerationRequestResponse.model_validate(req_row, from_attributes=True)

    if req_row.status in TERMINAL_GENERATION_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel generation request from terminal status '{req_row.status}'.",
        )

    now_utc = datetime.now(timezone.utc)
    studio_request_id = req_row.studioRequestId
    clean_reason = (reason or "Cancelled by doctor").strip()[:300]

    req_row.status = "CANCELLED"
    req_row.cancelReason = clean_reason
    req_row.cancelledAt = now_utc
    req_row.updatedAt = now_utc

    # Revoke any active upload tickets for this request so late PUT uploads are rejected
    tickets_res = await db.execute(
        select(CoverImageUploadTicket).where(
            CoverImageUploadTicket.requestId == req_row.id,
            CoverImageUploadTicket.status == "ACTIVE",
        )
    )
    for t in tickets_res.scalars().all():
        t.status = "REVOKED"
        t.revokedAt = now_utc

    await log_event(
        db,
        "COVER_IMAGE_GENERATION_CANCELLED",
        "Blog",
        AuditResult.SUCCESS,
        user_id,
        blog_id,
        metadata_={"requestId": str(request_id), "studioRequestId": studio_request_id},
    )
    await db.commit()
    await db.refresh(req_row)
    dto = CoverImageGenerationRequestResponse.model_validate(req_row, from_attributes=True)

    if studio_request_id:
        resolved_studio = await resolve_studio_client_config(db, strict_base_url=False)
        if resolved_studio.get("baseUrl") and not resolved_studio.get("baseUrlError") and resolved_studio.get("apiKey"):
            await push_cancel_to_studio(
                studio_request_id,
                reason=clean_reason,
                studio_base_url=resolved_studio["baseUrl"],
                studio_api_key=resolved_studio["apiKey"],
                base_url_source=resolved_studio["baseUrlSource"],
            )

    return dto


async def mark_blog_deleted_and_revoke_cover_image_jobs(
    db: AsyncSession,
    *,
    blog_id: uuid.UUID,
    now_utc: datetime,
) -> List[str]:
    """
    Called inside delete_blog()'s transaction BEFORE commit.
    Marks all active CoverImageGenerationRequest rows for blog_id as BLOG_DELETED
    and revokes all ACTIVE upload tickets so delayed deliveries can never commit.
    Returns studioRequestIds for post-commit best-effort Studio cancellation.
    """
    reqs_res = await db.execute(
        select(CoverImageGenerationRequest).where(
            CoverImageGenerationRequest.blogId == blog_id,
            CoverImageGenerationRequest.status.in_(tuple(ACTIVE_GENERATION_STATUSES)),
        )
    )
    studio_ids: List[str] = []
    for req_row in reqs_res.scalars().all():
        req_row.status = "BLOG_DELETED"
        req_row.cancelReason = "Blog post was deleted"
        req_row.cancelledAt = now_utc
        req_row.updatedAt = now_utc
        if req_row.studioRequestId:
            studio_ids.append(req_row.studioRequestId)

    tickets_res = await db.execute(
        select(CoverImageUploadTicket).where(
            CoverImageUploadTicket.blogId == blog_id,
            CoverImageUploadTicket.status == "ACTIVE",
        )
    )
    for t in tickets_res.scalars().all():
        t.status = "REVOKED"
        t.revokedAt = now_utc

    return studio_ids


# ---------------------------------------------------------------------------
# Studio -> Kush Dental Delivery Operations (GET Ticket, PUT Bytes, POST Status)
# ---------------------------------------------------------------------------

def _build_upload_url(opaque_token: str, fallback_base_url: Optional[str] = None) -> str:
    base = (settings.IMAGE_STUDIO_CALLBACK_BASE_URL or fallback_base_url or "").strip().rstrip("/")
    path = f"/api/v1/integrations/image-studio/uploads/{opaque_token}"
    if not base:
        return path
    return f"{base}{path}"


async def verify_staged_outbound_key_prefix(
    db: AsyncSession,
    staged_key_prefix: Optional[str],
) -> Optional[Dict[str, Any]]:
    """
    Verifies a non-secret kdg_live_<16hex> prefix presented on an authenticated
    Studio Test Connection probe (GET upload-ticket 404). Confirms the staged key
    exists in STAGED or ACTIVE state without exposing plaintext keys or hashes.
    """
    if not staged_key_prefix:
        return None
    clean_prefix = staged_key_prefix.strip()
    if not re.match(r"^kdg_live_[a-f0-9]{16}$", clean_prefix):
        return {
            "matched": False,
            "keyPrefix": None,
            "status": "INVALID_FORMAT",
            "reason": "Invalid staged key prefix format.",
        }
    res = await db.execute(
        select(ImageStudioOutboundCredential).where(ImageStudioOutboundCredential.keyPrefix == clean_prefix)
    )
    cred = res.scalar_one_or_none()
    if not cred:
        return {
            "matched": False,
            "keyPrefix": clean_prefix,
            "status": "NOT_FOUND",
            "reason": "Staged key prefix does not match any credential in Kush Dental.",
        }
    now_utc = datetime.now(timezone.utc)
    if cred.status == "REVOKED":
        return {
            "matched": False,
            "keyPrefix": clean_prefix,
            "status": "REVOKED",
            "reason": "Matched credential has been revoked in Kush Dental.",
        }
    if not _is_not_expired(cred.expiresAt, now_utc):
        return {
            "matched": False,
            "keyPrefix": clean_prefix,
            "status": "EXPIRED",
            "reason": "Matched credential has expired.",
        }
    if cred.status not in ("STAGED", "ACTIVE"):
        return {
            "matched": False,
            "keyPrefix": clean_prefix,
            "status": cred.status,
            "reason": f"Credential has unexpected status '{cred.status}'.",
        }
    return {
        "matched": True,
        "keyPrefix": clean_prefix,
        "status": cred.status,
        "credentialId": str(cred.id),
    }


async def issue_upload_ticket(
    db: AsyncSession,
    *,
    request_id: uuid.UUID,
    integration_id: str,
    studio_request_id: Optional[str],
    blog_id_header: Optional[str] = None,
    request_base_url: Optional[str] = None,
) -> UploadTicketResponse:
    """
    GET /api/v1/integrations/image-studio/requests/{request_id}/upload-ticket
    Validates exact request/blog binding, non-deleted blog, active requester D3
    authorization, and deliverable state, then issues a single-use short-lived
    PUT upload token bound strictly to (request_id, blog_id, studio_request_id).
    """
    req_res = await db.execute(
        select(CoverImageGenerationRequest)
        .where(CoverImageGenerationRequest.id == request_id)
        .with_for_update()
    )
    req_row = req_res.scalar_one_or_none()
    if not req_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cover image generation request not found")

    if req_row.studioIntegrationId and req_row.studioIntegrationId != integration_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Integration mismatch for generation request")

    clean_studio_req_id = (studio_request_id or "").strip()
    if not clean_studio_req_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing X-KD-Studio-Request-Id header")
    if req_row.studioRequestId and req_row.studioRequestId != clean_studio_req_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Studio request ID mismatch")

    clean_blog_id_header = (blog_id_header or "").strip()
    if clean_blog_id_header and clean_blog_id_header != str(req_row.blogId):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Blog ID mismatch for generation request")

    if req_row.status == "COMPLETED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="ALREADY_COMPLETED")
    if req_row.status == "BLOG_DELETED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="BLOG_DELETED")
    if req_row.status == "CANCELLED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="REQUEST_CANCELLED")
    if req_row.status not in DELIVERABLE_GENERATION_STATUSES:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"REQUEST_NOT_DELIVERABLE:{req_row.status}")

    blog_res = await db.execute(select(Blog).where(Blog.id == req_row.blogId))
    blog = blog_res.scalar_one_or_none()
    if not blog or blog.deletedAt is not None:
        now_utc = datetime.now(timezone.utc)
        req_row.status = "BLOG_DELETED"
        req_row.updatedAt = now_utc
        await db.commit()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="BLOG_DELETED")

    # D3: Re-verify originating Doctor/Admin is still active & authorized for this exact blog
    await reverify_requester_authorized_for_blog(db, req_row.requestedByUserId, blog)

    now_utc = datetime.now(timezone.utc)
    ttl_seconds = max(30, min(600, int(getattr(settings, "IMAGE_STUDIO_UPLOAD_TICKET_TTL_SECONDS", 120))))
    expires_at = now_utc + timedelta(seconds=ttl_seconds)

    # Revoke any previous unconsumed ticket for this request so only the latest ticket is active
    old_tickets_res = await db.execute(
        select(CoverImageUploadTicket).where(
            CoverImageUploadTicket.requestId == req_row.id,
            CoverImageUploadTicket.status == "ACTIVE",
        )
    )
    for old_t in old_tickets_res.scalars().all():
        old_t.status = "REVOKED"
        old_t.revokedAt = now_utc

    opaque_token = secrets.token_urlsafe(32)
    token_hash = _sha256_hex(opaque_token.encode("utf-8"))

    ticket = CoverImageUploadTicket(
        id=uuid.uuid4(),
        requestId=req_row.id,
        blogId=blog.id,
        studioIntegrationId=integration_id,
        studioRequestId=clean_studio_req_id,
        tokenHash=token_hash,
        status="ACTIVE",
        expiresAt=expires_at,
        createdAt=now_utc,
    )
    db.add(ticket)
    await db.commit()

    return UploadTicketResponse(
        success=True,
        requestId=req_row.id,
        blogId=blog.id,
        studioRequestId=clean_studio_req_id,
        uploadUrl=_build_upload_url(opaque_token, fallback_base_url=request_base_url),
        method="PUT",
        expiresAt=expires_at,
        maxBytes=_get_max_upload_bytes(),
        allowedContentTypes=list(ALLOWED_UPLOAD_CONTENT_TYPES),
    )


async def commit_uploaded_cover_image(
    db: AsyncSession,
    *,
    opaque_token: str,
    raw_bytes: bytes,
    content_type: Optional[str],
    content_sha256: Optional[str],
    integration_id: str,
    studio_request_id: Optional[str],
    studio_image_id: Optional[str],
    blog_id_header: Optional[str] = None,
) -> CoverImageUploadCommitResponse:
    """
    PUT /api/v1/integrations/image-studio/uploads/{opaque_token}
    Validates single-use ticket, SHA-256 digest, raster image bytes, Blog ID
    isolation, requester D3 authorization, converts to WebP, persists atomically,
    and updates ONLY the original Blog.coverImage + coverImageUpdatedAt (never
    publishing the blog and never altering Blog.imagePrompt).
    """
    clean_ct = (content_type or "").split(";")[0].strip().lower()
    if clean_ct not in ALLOWED_UPLOAD_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported Content-Type. Expected image/png, image/jpeg, or image/webp.",
        )

    max_upload_bytes = _get_max_upload_bytes()
    if len(raw_bytes) > max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Upload exceeds maximum limit of {max_upload_bytes // (1024 * 1024)}MB",
        )

    clean_sha = (content_sha256 or "").strip().lower()
    if not SHA256_HEX_RE.match(clean_sha):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing or invalid X-Content-Sha256 header.",
        )

    actual_sha = _sha256_hex(raw_bytes)
    if not hmac.compare_digest(actual_sha, clean_sha):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image digest does not match X-Content-Sha256.",
        )

    token_hash = _sha256_hex(opaque_token.encode("utf-8"))
    ticket_res = await db.execute(
        select(CoverImageUploadTicket)
        .where(CoverImageUploadTicket.tokenHash == token_hash)
        .with_for_update()
    )
    ticket = ticket_res.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid upload authorization token")

    now_utc = datetime.now(timezone.utc)
    if ticket.status != "ACTIVE" or ticket.usedAt is not None or ticket.revokedAt is not None:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Upload authorization token is already used or revoked")

    ticket_expires = ticket.expiresAt
    if ticket_expires.tzinfo is None:
        ticket_expires = ticket_expires.replace(tzinfo=timezone.utc)
    if ticket_expires <= now_utc:
        ticket.status = "EXPIRED"
        await db.commit()
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Upload authorization token has expired")

    if ticket.studioIntegrationId != integration_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Integration mismatch for upload token")

    clean_studio_req_id = (studio_request_id or "").strip()
    if not clean_studio_req_id or clean_studio_req_id != ticket.studioRequestId:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Studio request ID mismatch for upload token")

    clean_blog_id_header = (blog_id_header or "").strip()
    if clean_blog_id_header and clean_blog_id_header != str(ticket.blogId):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Blog ID mismatch for upload token")

    # Lock both CoverImageGenerationRequest and original Blog strictly by ticket.blogId
    req_res = await db.execute(
        select(CoverImageGenerationRequest)
        .where(
            CoverImageGenerationRequest.id == ticket.requestId,
            CoverImageGenerationRequest.blogId == ticket.blogId,
        )
        .with_for_update()
    )
    req_row = req_res.scalar_one_or_none()
    if not req_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bound generation request not found")

    if req_row.status == "COMPLETED":
        ticket.status = "REVOKED"
        ticket.revokedAt = now_utc
        await db.commit()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="ALREADY_COMPLETED")
    if req_row.status == "CANCELLED":
        ticket.status = "REVOKED"
        ticket.revokedAt = now_utc
        await db.commit()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="REQUEST_CANCELLED")
    if req_row.status == "BLOG_DELETED":
        ticket.status = "REVOKED"
        ticket.revokedAt = now_utc
        await db.commit()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="BLOG_DELETED")
    if req_row.status not in DELIVERABLE_GENERATION_STATUSES:
        ticket.status = "REVOKED"
        ticket.revokedAt = now_utc
        await db.commit()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"REQUEST_NOT_DELIVERABLE:{req_row.status}")

    blog_res = await db.execute(
        select(Blog)
        .where(Blog.id == ticket.blogId)
        .with_for_update()
    )
    blog = blog_res.scalar_one_or_none()
    if not blog or blog.deletedAt is not None:
        ticket.status = "REVOKED"
        ticket.revokedAt = now_utc
        req_row.status = "BLOG_DELETED"
        req_row.updatedAt = now_utc
        await db.commit()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="BLOG_DELETED")

    # D3: Re-verify originating Doctor/Admin authorization on delivery callback
    await reverify_requester_authorized_for_blog(db, req_row.requestedByUserId, blog)

    # Validate raster image and convert to WebP off the asyncio event loop BEFORE touching Blog.coverImage
    try:
        webp_bytes, _meta = await asyncio.to_thread(
            validate_and_convert_to_webp,
            input_bytes=raw_bytes,
            category="blog",
            max_dimension=2560,
            quality=84,
            is_logo=False,
        )
    except DomainException as img_err:
        raise HTTPException(status_code=img_err.status_code, detail=img_err.message)

    # Persist WebP atomically on disk off the event loop
    filename, saved_path = await asyncio.to_thread(
        save_atomic_webp,
        webp_bytes=webp_bytes,
        target_dir=settings.MEDIA_UPLOAD_DIR,
        prefix="blog",
    )
    media_url = f"/api/v1/media/{filename}"

    # Commit ONLY to the original Blog ID — never auto-publish, never touch imagePrompt
    blog_id_snapshot = blog.id
    req_id_snapshot = req_row.id
    requester_id_snapshot = req_row.requestedByUserId
    clean_studio_img_id = (studio_image_id or "").strip()[:128] or None

    try:
        ticket.status = "USED"
        ticket.usedAt = now_utc
        ticket.uploadedSha256 = actual_sha
        ticket.uploadedBytes = len(raw_bytes)

        blog.coverImage = media_url
        blog.coverImageUpdatedAt = now_utc
        blog.updatedAt = now_utc

        req_row.status = "COMPLETED"
        req_row.deliveredCoverImageUrl = media_url
        req_row.studioImageId = clean_studio_img_id
        req_row.completedAt = now_utc
        req_row.updatedAt = now_utc

        await log_event(
            db,
            "COVER_IMAGE_DELIVERED",
            "Blog",
            AuditResult.SUCCESS,
            requester_id_snapshot,
            blog_id_snapshot,
            metadata_={
                "requestId": str(req_id_snapshot),
                "studioRequestId": clean_studio_req_id,
                "studioImageId": clean_studio_img_id,
                "mediaFilename": filename,
                "uploadedBytes": len(raw_bytes),
            },
        )
        await db.commit()
    except Exception as commit_err:
        await db.rollback()
        # Clean up newly written file so zero orphans remain and existing coverImage stays intact
        try:
            if saved_path and os.path.exists(saved_path):
                os.remove(saved_path)
        except Exception:
            pass
        logger.error(
            "Failed committing delivered cover image for blog %s (%s)",
            blog_id_snapshot,
            type(commit_err).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to commit delivered cover image.",
        )

    return CoverImageUploadCommitResponse(
        success=True,
        requestId=req_id_snapshot,
        blogId=blog_id_snapshot,
        status="COMPLETED",
        coverImage=media_url,
        coverImageUpdatedAt=now_utc,
    )


async def apply_studio_status_callback(
    db: AsyncSession,
    *,
    request_id: uuid.UUID,
    integration_id: str,
    payload: StudioStatusCallbackRequest,
    blog_id_header: Optional[str] = None,
) -> StudioStatusCallbackResponse:
    """
    POST /api/v1/integrations/image-studio/requests/{request_id}/status
    Applies push lifecycle updates from Studio (QUEUED, PROCESSING, REJECTED,
    FAILED, EXPIRED, CANCELLED). Strictly pins to (request_id, blogId, studioRequestId)
    and never reverts terminal states.
    """
    req_res = await db.execute(
        select(CoverImageGenerationRequest)
        .where(CoverImageGenerationRequest.id == request_id)
        .with_for_update()
    )
    req_row = req_res.scalar_one_or_none()
    if not req_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cover image generation request not found")

    if req_row.studioIntegrationId and req_row.studioIntegrationId != integration_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Integration mismatch for status callback")

    if req_row.studioRequestId and req_row.studioRequestId != payload.studioRequestId:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Studio request ID mismatch")

    if payload.blogReference and payload.blogReference != str(req_row.blogId):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Blog reference mismatch")

    clean_blog_id_header = (blog_id_header or "").strip()
    if clean_blog_id_header and clean_blog_id_header != str(req_row.blogId):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Blog reference mismatch")

    # Never revert an already terminal state (e.g. COMPLETED, CANCELLED, BLOG_DELETED),
    # while committing the verified replay nonce flushed in verify_studio_hmac_request.
    if req_row.status in TERMINAL_GENERATION_STATUSES:
        req_id_snapshot = req_row.id
        blog_id_snapshot = req_row.blogId
        status_snapshot = req_row.status
        await db.commit()
        return StudioStatusCallbackResponse(
            success=True,
            requestId=req_id_snapshot,
            blogId=blog_id_snapshot,
            status=status_snapshot,
        )

    now_utc = datetime.now(timezone.utc)
    req_row.status = payload.status
    req_row.updatedAt = now_utc

    if payload.status == "REJECTED":
        req_row.rejectionReason = _sanitize_error_message(payload.rejectionReason, "Rejected by administrator")
    elif payload.status == "FAILED":
        req_row.failureCode = (payload.failureCode or "STUDIO_GENERATION_FAILED")[:100]
        req_row.failureMessage = _sanitize_error_message(payload.failureMessage, "Image generation failed")
    elif payload.status == "CANCELLED":
        req_row.cancelledAt = now_utc

    # Revoke any active upload tickets if transitioning to a non-deliverable terminal status
    if payload.status in TERMINAL_GENERATION_STATUSES:
        tickets_res = await db.execute(
            select(CoverImageUploadTicket).where(
                CoverImageUploadTicket.requestId == req_row.id,
                CoverImageUploadTicket.status == "ACTIVE",
            )
        )
        for t in tickets_res.scalars().all():
            t.status = "REVOKED"
            t.revokedAt = now_utc

    await log_event(
        db,
        f"COVER_IMAGE_STATUS_{payload.status}",
        "Blog",
        AuditResult.SUCCESS if payload.status in ("QUEUED", "PROCESSING") else AuditResult.FAILURE,
        req_row.requestedByUserId,
        req_row.blogId,
        metadata_={
            "requestId": str(req_row.id),
            "studioRequestId": payload.studioRequestId,
            "status": payload.status,
            "failureCode": req_row.failureCode,
        },
    )
    await db.commit()

    return StudioStatusCallbackResponse(
        success=True,
        requestId=req_row.id,
        blogId=req_row.blogId,
        status=req_row.status,
    )


# ---------------------------------------------------------------------------
# Priority 5 — Storage & Nonce Housekeeping
# ---------------------------------------------------------------------------

async def cleanup_expired_cover_image_nonces(
    db: AsyncSession,
    *,
    now_utc: Optional[datetime] = None,
    buffer_seconds: Optional[int] = None,
) -> int:
    """
    Safely purges expired replay nonces from CoverImageDeliveryNonce without
    touching active nonces within their skew window.
    """
    now = _ensure_utc(now_utc) or datetime.now(timezone.utc)
    buf = (
        int(buffer_seconds)
        if buffer_seconds is not None
        else int(getattr(settings, "IMAGE_STUDIO_NONCE_RETENTION_BUFFER_SECONDS", 60))
    )
    cutoff = now - timedelta(seconds=max(0, buf))
    res = await db.execute(
        delete(CoverImageDeliveryNonce).where(CoverImageDeliveryNonce.expiresAt <= cutoff)
    )
    await db.commit()
    return int(getattr(res, "rowcount", 0) or 0)


async def cleanup_superseded_cover_images(
    db: AsyncSession,
    *,
    now_utc: Optional[datetime] = None,
    retention_hours: Optional[int] = None,
    media_dir: Optional[str] = None,
    batch_limit: int = 200,
) -> Dict[str, int]:
    """
    Safely prunes superseded AI-delivered blog_*.webp files past the retention window.
    Invariants:
    - ONLY considers files tracked in CoverImageGenerationRequest.deliveredCoverImageUrl
      (status='COMPLETED') whose completedAt <= cutoff.
    - NEVER deletes any image referenced by ANY Blog.coverImage row.
    - NEVER deletes files associated with any ACTIVE generation request or upload ticket.
    - Preserves all database records (CoverImageGenerationRequest, CoverImageUploadTicket, AuditLog).
    """
    eff_hours = (
        int(retention_hours)
        if retention_hours is not None
        else int(getattr(settings, "IMAGE_STUDIO_SUPERSEDED_MEDIA_RETENTION_HOURS", 168))
    )
    if eff_hours <= 0:
        return {"checked": 0, "deleted": 0, "preservedReferenced": 0, "preservedRecent": 0}

    now = _ensure_utc(now_utc) or datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=eff_hours)
    target_dir = os.path.abspath(media_dir or settings.MEDIA_UPLOAD_DIR)
    if not os.path.isdir(target_dir):
        return {"checked": 0, "deleted": 0, "preservedReferenced": 0, "preservedRecent": 0}

    # Gather ALL Blog.coverImage references across the entire Blog table (never delete any referenced asset)
    blog_res = await db.execute(select(Blog.coverImage).where(Blog.coverImage.is_not(None)))
    referenced_names: set[str] = set()
    for raw_url in blog_res.scalars().all():
        if not isinstance(raw_url, str) or not raw_url.strip():
            continue
        m = AI_COVER_MEDIA_URL_RE.match(raw_url.strip())
        if m:
            referenced_names.add(m.group(1))

    # Also protect any URLs still attached to non-terminal requests
    reqs_res = await db.execute(
        select(CoverImageGenerationRequest)
        .where(CoverImageGenerationRequest.deliveredCoverImageUrl.is_not(None))
    )
    all_delivered = list(reqs_res.scalars().all())
    newest_completion_by_name: Dict[str, datetime] = {}
    for r in all_delivered:
        url = (r.deliveredCoverImageUrl or "").strip()
        m = AI_COVER_MEDIA_URL_RE.match(url)
        if not m:
            continue
        fname = m.group(1)
        if r.status in ACTIVE_GENERATION_STATUSES:
            referenced_names.add(fname)
            continue
        comp = _ensure_utc(r.completedAt) or _ensure_utc(r.updatedAt) or _ensure_utc(r.createdAt)
        if comp is not None:
            prev = newest_completion_by_name.get(fname)
            if prev is None or comp > prev:
                newest_completion_by_name[fname] = comp

    checked = 0
    deleted = 0
    preserved_referenced = 0
    preserved_recent = 0

    for fname, completed_at in newest_completion_by_name.items():
        if checked >= batch_limit:
            break
        checked += 1

        if not SAFE_FILENAME_REGEX.match(fname):
            continue
        if fname in referenced_names:
            preserved_referenced += 1
            continue
        if completed_at > cutoff:
            preserved_recent += 1
            continue

        file_path = os.path.abspath(os.path.join(target_dir, fname))
        try:
            if os.path.commonpath([target_dir, file_path]) != target_dir:
                continue
        except ValueError:
            continue

        if os.path.islink(file_path) or not os.path.isfile(file_path):
            continue
        try:
            await asyncio.to_thread(os.remove, file_path)
            deleted += 1
        except FileNotFoundError:
            pass
        except Exception as rm_err:
            logger.warning("Failed removing superseded cover WebP %s (%s)", fname, type(rm_err).__name__)

    return {
        "checked": checked,
        "deleted": deleted,
        "preservedReferenced": preserved_referenced,
        "preservedRecent": preserved_recent,
    }


async def run_image_studio_housekeeping(
    db: AsyncSession,
    *,
    batch_limit: int = 20,
) -> Dict[str, Any]:
    """
    Periodic maintenance run (executed by dispatcher):
    1. Reconcile / expire stale active CoverImageGenerationRequest records.
    2. Delete expired CoverImageDeliveryNonce rows.
    3. Prune superseded AI cover WebP files safely past retention.
    """
    now = datetime.now(timezone.utc)
    reqs_res = await db.execute(
        select(CoverImageGenerationRequest)
        .where(CoverImageGenerationRequest.status.in_(tuple(ACTIVE_GENERATION_STATUSES)))
        .limit(batch_limit)
    )
    active_rows = list(reqs_res.scalars().all())
    resolved_studio = await resolve_studio_client_config(db) if active_rows else None
    reconciled_count = 0
    for row in active_rows:
        try:
            if await reconcile_cover_image_request(
                db,
                row,
                force=False,
                resolved_studio=resolved_studio,
                now_utc=now,
            ):
                reconciled_count += 1
        except Exception as rec_err:
            logger.warning(
                "Housekeeping reconciliation error for request %s (%s)",
                row.id,
                type(rec_err).__name__,
            )

    nonces_deleted = await cleanup_expired_cover_image_nonces(db, now_utc=now)
    media_stats = await cleanup_superseded_cover_images(db, now_utc=now)
    return {
        "reconciledRequests": reconciled_count,
        "noncesDeleted": nonces_deleted,
        "media": media_stats,
    }
