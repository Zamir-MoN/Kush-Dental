import hashlib
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import require_roles, verify_csrf_token
from app.db.session import get_db
from app.models import Role, User
from app.schemas.cover_image_generation import (
    CallbackCredentialCreateRequest,
    CallbackCredentialIssuedResponse,
    CallbackCredentialListResponse,
    CallbackCredentialMetadataResponse,
    CallbackCredentialRevokeRequest,
    CallbackCredentialRotateRequest,
    CoverImageUploadCommitResponse,
    ImageStudioSettingsResponse,
    OutboundApiKeyCreateRequest,
    OutboundApiKeyIssuedResponse,
    OutboundApiKeyListResponse,
    OutboundApiKeyMetadataResponse,
    OutboundApiKeyPromoteRequest,
    OutboundApiKeyPromoteResponse,
    OutboundApiKeyRevokeRequest,
    OutboundApiKeyRotateRequest,
    StudioAuthTestResponse,
    StudioClientConfigMetadataResponse,
    StudioClientConfigUpdateRequest,
    StudioStatusCallbackRequest,
    StudioStatusCallbackResponse,
    UploadTicketResponse,
)
from app.services.image_service import MAX_IMAGE_FILE_SIZE
from app.services.image_studio_service import (
    _get_max_upload_bytes,
    apply_studio_status_callback,
    clear_studio_client_config,
    commit_uploaded_cover_image,
    get_image_studio_settings,
    issue_callback_credential,
    issue_outbound_credential,
    issue_upload_ticket,
    list_callback_credentials,
    list_outbound_credentials,
    promote_outbound_credential,
    revoke_callback_credential,
    revoke_outbound_credential,
    resolve_studio_client_config,
    rotate_callback_credential,
    rotate_outbound_credential,
    save_studio_client_config,
    test_studio_client_auth,
    verify_staged_outbound_key_prefix,
    verify_studio_callback_auth,
)

router = APIRouter()

EMPTY_BODY_SHA256 = hashlib.sha256(b"").hexdigest()


async def _read_bounded_request_bytes(request: Request, max_bytes: int) -> bytes:
    cl = request.headers.get("content-length")
    if cl:
        try:
            if int(cl) > max_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"Upload exceeds maximum limit of {max_bytes // (1024 * 1024)}MB",
                )
        except ValueError:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid Content-Length header")

    buf = bytearray()
    async for chunk in request.stream():
        buf.extend(chunk)
        if len(buf) > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Upload exceeds maximum limit of {max_bytes // (1024 * 1024)}MB",
            )
    return bytes(buf)


# ---------------------------------------------------------------------------
# Kush Dental-Owned Outbound API Key Management (kdg_live_*, DOCTOR / ADMIN only)
# ---------------------------------------------------------------------------

@router.get("/outbound-credentials", response_model=OutboundApiKeyListResponse)
async def get_image_studio_outbound_credentials(
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    List non-secret metadata for Kush Dental-generated outbound API keys (kdg_live_*)
    used to authenticate Kush Dental -> Image Generator Studio requests.
    NEVER returns raw keys, key hashes, or encrypted ciphertexts.
    STAFF is explicitly blocked (HTTP 403).
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await list_outbound_credentials(db)


@router.post(
    "/outbound-credentials",
    response_model=OutboundApiKeyIssuedResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_token)],
)
async def create_image_studio_outbound_credential(
    response: Response,
    body: Optional[OutboundApiKeyCreateRequest] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Generate a new Kush Dental-owned outbound API key (kdg_live_*) using a
    cryptographically secure random generator. Plaintext is shown ONLY ONCE in
    this response for submission into Image Generator Studio and is never
    retrievable again.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await issue_outbound_credential(
        db,
        label=body.label if body else "Image Generator Studio Outbound",
        expires_at=body.expiresAt if body else None,
        actor_user_id=user.id,
    )


@router.post(
    "/outbound-credentials/{credential_id}/rotate",
    response_model=OutboundApiKeyIssuedResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_token)],
)
async def rotate_image_studio_outbound_credential(
    credential_id: uuid.UUID,
    response: Response,
    body: Optional[OutboundApiKeyRotateRequest] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Atomically revoke an active Kush Dental outbound API key and generate a fresh
    replacement kdg_live_* key. Plaintext is shown once for submission into Studio.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await rotate_outbound_credential(
        db,
        credential_id=credential_id,
        label=body.label if body else None,
        reason=body.reason if body else None,
        expires_at=body.expiresAt if body else None,
        actor_user_id=user.id,
    )


@router.post(
    "/outbound-credentials/{credential_id}/revoke",
    response_model=OutboundApiKeyMetadataResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_csrf_token)],
)
async def revoke_image_studio_outbound_credential(
    credential_id: uuid.UUID,
    response: Response,
    body: Optional[OutboundApiKeyRevokeRequest] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """Immediately revoke a Kush Dental-owned outbound API key (kdg_live_*)."""
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await revoke_outbound_credential(
        db,
        credential_id=credential_id,
        reason=body.reason if body else None,
        actor_user_id=user.id,
    )


@router.post(
    "/outbound-credentials/{credential_id}/promote",
    response_model=OutboundApiKeyPromoteResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_csrf_token)],
)
async def promote_image_studio_outbound_credential(
    credential_id: uuid.UUID,
    response: Response,
    body: Optional[OutboundApiKeyPromoteRequest] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Verify a STAGED Kush Dental kdg_live_* API key live against Image Generator
    Studio (GET /api/v1/external/me) and promote it STAGED -> ACTIVE only after
    Studio confirms integration.status='APPROVED', client-owned credential
    status='ACTIVE', and matching credential/integration identity. Safe to retry
    idempotently; preserves existing ACTIVE / legacy credentials for rollback.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await promote_outbound_credential(
        db,
        credential_id=credential_id,
        expected_integration_id=body.expectedIntegrationId if body else None,
        actor_user_id=user.id,
    )


# ---------------------------------------------------------------------------
# Kush Dental-Owned Callback Credential Management (DOCTOR / ADMIN only)
# ---------------------------------------------------------------------------

@router.get("/credentials", response_model=CallbackCredentialListResponse)
async def get_image_studio_callback_credentials(
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    List non-secret metadata for Kush Dental-issued Image Studio callback credentials.
    NEVER returns raw API keys, key hashes, or delivery-signing secrets.
    STAFF is explicitly blocked (HTTP 403).
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await list_callback_credentials(db)


@router.post(
    "/credentials",
    response_model=CallbackCredentialIssuedResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_token)],
)
async def create_image_studio_callback_credential(
    response: Response,
    body: Optional[CallbackCredentialCreateRequest] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Issue a new Kush Dental-owned API key + delivery-signing secret pair for
    Image Generator Studio. Plaintext values are shown once in this response
    for transfer into Studio and are never retrievable again.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await issue_callback_credential(
        db,
        label=body.label if body else "Image Generator Studio",
        expires_at=body.expiresAt if body else None,
        actor_user_id=user.id,
    )


@router.post(
    "/credentials/{credential_id}/rotate",
    response_model=CallbackCredentialIssuedResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_token)],
)
async def rotate_image_studio_callback_credential(
    credential_id: uuid.UUID,
    response: Response,
    body: Optional[CallbackCredentialRotateRequest] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Atomically revoke an active Kush Dental callback credential and issue a
    replacement API key + delivery-signing secret pair.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await rotate_callback_credential(
        db,
        credential_id=credential_id,
        label=body.label if body else None,
        reason=body.reason if body else None,
        expires_at=body.expiresAt if body else None,
        actor_user_id=user.id,
    )


@router.post(
    "/credentials/{credential_id}/revoke",
    response_model=CallbackCredentialMetadataResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_csrf_token)],
)
async def revoke_image_studio_callback_credential(
    credential_id: uuid.UUID,
    response: Response,
    body: Optional[CallbackCredentialRevokeRequest] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """Immediately revoke a Kush Dental-issued Image Studio callback credential."""
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await revoke_callback_credential(
        db,
        credential_id=credential_id,
        reason=body.reason if body else None,
        actor_user_id=user.id,
    )


# ---------------------------------------------------------------------------
# Doctor/Admin Image Studio Settings & Encrypted Studio API Key Storage
# ---------------------------------------------------------------------------

@router.get("/settings", response_model=ImageStudioSettingsResponse)
async def get_studio_integration_settings(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Returns safe, non-secret settings for the Kush Dental Doctor/Admin Image Studio
    Integration panel: callback base URL, exact callback endpoint templates, masked
    Kush Dental callback credentials, and masked Studio API key metadata.
    STAFF is explicitly blocked (HTTP 403).
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    fallback_base = str(request.base_url).rstrip("/")
    return await get_image_studio_settings(db, request_base_url=fallback_base)


@router.put(
    "/studio-config",
    response_model=StudioClientConfigMetadataResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_csrf_token)],
)
async def update_studio_client_config(
    body: StudioClientConfigUpdateRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Write-only endpoint allowing DOCTOR/ADMIN to save or update the Image Generator
    Studio Base URL and/or Studio-issued igk_live_* API key encrypted at rest in DB.
    Never echoes the plaintext API key back in responses or audit logs.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    clear_base_url = "studioBaseUrl" in body.model_fields_set and (
        body.studioBaseUrl is None or not body.studioBaseUrl.strip()
    )
    return await save_studio_client_config(
        db,
        studio_base_url=body.studioBaseUrl,
        clear_base_url=clear_base_url,
        studio_api_key=body.studioApiKey,
        actor_user_id=user.id,
    )


@router.delete(
    "/studio-config",
    response_model=StudioClientConfigMetadataResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_csrf_token)],
)
async def delete_studio_client_config_key(
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """Removes the encrypted Studio API key stored in Kush Dental's database."""
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await clear_studio_client_config(db, actor_user_id=user.id)


@router.post(
    "/test-studio-auth",
    response_model=StudioAuthTestResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_csrf_token)],
)
async def test_studio_connection_auth(
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Verifies Kush Dental's configured Studio Base URL and igk_live_* API key
    against Image Generator Studio's GET /api/v1/external/me endpoint.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return await test_studio_client_auth(db)


# ---------------------------------------------------------------------------
# Studio -> Kush Dental Inbound Delivery & Status Callbacks
# ---------------------------------------------------------------------------

@router.get("/requests/{request_id}/upload-ticket", response_model=UploadTicketResponse)
async def get_cover_image_upload_ticket(
    request_id: uuid.UUID,
    request: Request,
    response: Response,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    x_kd_api_key: Optional[str] = Header(None, alias="X-KD-Api-Key"),
    x_kd_integration_id: Optional[str] = Header(None, alias="X-KD-Integration-Id"),
    x_kd_studio_request_id: Optional[str] = Header(None, alias="X-KD-Studio-Request-Id"),
    x_kd_blog_id: Optional[str] = Header(None, alias="X-KD-Blog-Id"),
    x_kd_timestamp: Optional[str] = Header(None, alias="X-KD-Timestamp"),
    x_kd_nonce: Optional[str] = Header(None, alias="X-KD-Nonce"),
    x_kd_signature: Optional[str] = Header(None, alias="X-KD-Signature"),
    x_kd_staged_key_prefix: Optional[str] = Header(None, alias="X-KD-Staged-Key-Prefix"),
    db: AsyncSession = Depends(get_db),
):
    """
    Studio -> Kush Dental GET endpoint issuing a temporary, short-lived, single-use
    PUT upload URL strictly bound to (request_id, blog_id, studio_request_id).
    Authenticated with Kush Dental-issued API credential + HMAC-SHA256 signing secret.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"

    integration_id = await verify_studio_callback_auth(
        db,
        authorization_header=authorization,
        x_kd_api_key=x_kd_api_key,
        integration_id=x_kd_integration_id,
        timestamp_str=x_kd_timestamp,
        nonce=x_kd_nonce,
        signature=x_kd_signature,
        method="GET",
        path=request.url.path,
        body_sha256=EMPTY_BODY_SHA256,
    )

    fallback_base = str(request.base_url).rstrip("/")
    try:
        return await issue_upload_ticket(
            db,
            request_id=request_id,
            integration_id=integration_id,
            studio_request_id=x_kd_studio_request_id,
            blog_id_header=x_kd_blog_id,
            request_base_url=fallback_base,
        )
    except HTTPException as exc:
        if exc.status_code == status.HTTP_404_NOT_FOUND and x_kd_staged_key_prefix:
            staged_check = await verify_staged_outbound_key_prefix(db, x_kd_staged_key_prefix)
            return JSONResponse(
                status_code=status.HTTP_404_NOT_FOUND,
                headers={"Cache-Control": "no-store, no-cache, must-revalidate, private"},
                content={
                    "detail": exc.detail,
                    "stagedKeyCheck": staged_check,
                },
            )
        raise


@router.put("/uploads/{opaque_token}", response_model=CoverImageUploadCommitResponse)
async def put_cover_image_upload(
    opaque_token: str,
    request: Request,
    response: Response,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    x_kd_api_key: Optional[str] = Header(None, alias="X-KD-Api-Key"),
    content_type: Optional[str] = Header(None, alias="Content-Type"),
    x_content_sha256: Optional[str] = Header(None, alias="X-Content-Sha256"),
    x_kd_integration_id: Optional[str] = Header(None, alias="X-KD-Integration-Id"),
    x_kd_studio_request_id: Optional[str] = Header(None, alias="X-KD-Studio-Request-Id"),
    x_kd_studio_image_id: Optional[str] = Header(None, alias="X-KD-Studio-Image-Id"),
    x_kd_blog_id: Optional[str] = Header(None, alias="X-KD-Blog-Id"),
    x_kd_timestamp: Optional[str] = Header(None, alias="X-KD-Timestamp"),
    x_kd_nonce: Optional[str] = Header(None, alias="X-KD-Nonce"),
    x_kd_signature: Optional[str] = Header(None, alias="X-KD-Signature"),
    db: AsyncSession = Depends(get_db),
):
    """
    Studio -> Kush Dental PUT endpoint accepting raw binary raster image bytes
    (<= 10 MB), validating Kush Dental API credential + HMAC + SHA-256 + single-use
    ticket + Blog ID isolation + D3 authorization, converting to WebP, and committing
    strictly to the originating Blog ID.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"

    raw_bytes = await _read_bounded_request_bytes(request, _get_max_upload_bytes())
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty upload payload")

    body_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    integration_id = await verify_studio_callback_auth(
        db,
        authorization_header=authorization,
        x_kd_api_key=x_kd_api_key,
        integration_id=x_kd_integration_id,
        timestamp_str=x_kd_timestamp,
        nonce=x_kd_nonce,
        signature=x_kd_signature,
        method="PUT",
        path=request.url.path,
        body_sha256=body_sha256,
    )

    return await commit_uploaded_cover_image(
        db,
        opaque_token=opaque_token,
        raw_bytes=raw_bytes,
        content_type=content_type,
        content_sha256=x_content_sha256,
        integration_id=integration_id,
        studio_request_id=x_kd_studio_request_id,
        studio_image_id=x_kd_studio_image_id,
        blog_id_header=x_kd_blog_id,
    )


@router.post("/requests/{request_id}/status", response_model=StudioStatusCallbackResponse)
async def post_studio_status_callback(
    request_id: uuid.UUID,
    request: Request,
    response: Response,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    x_kd_api_key: Optional[str] = Header(None, alias="X-KD-Api-Key"),
    x_kd_integration_id: Optional[str] = Header(None, alias="X-KD-Integration-Id"),
    x_kd_blog_id: Optional[str] = Header(None, alias="X-KD-Blog-Id"),
    x_kd_timestamp: Optional[str] = Header(None, alias="X-KD-Timestamp"),
    x_kd_nonce: Optional[str] = Header(None, alias="X-KD-Nonce"),
    x_kd_signature: Optional[str] = Header(None, alias="X-KD-Signature"),
    db: AsyncSession = Depends(get_db),
):
    """
    Studio -> Kush Dental push lifecycle status callback (QUEUED, PROCESSING,
    REJECTED, FAILED, EXPIRED, CANCELLED). Authenticated with Kush Dental-issued
    API credential + HMAC-SHA256 signing secret + anti-replay nonce.
    """
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"

    raw_body = await _read_bounded_request_bytes(request, 64 * 1024)
    body_sha256 = hashlib.sha256(raw_body).hexdigest()

    integration_id = await verify_studio_callback_auth(
        db,
        authorization_header=authorization,
        x_kd_api_key=x_kd_api_key,
        integration_id=x_kd_integration_id,
        timestamp_str=x_kd_timestamp,
        nonce=x_kd_nonce,
        signature=x_kd_signature,
        method="POST",
        path=request.url.path,
        body_sha256=body_sha256,
    )

    try:
        payload = StudioStatusCallbackRequest.model_validate_json(raw_body)
    except Exception:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid status callback payload")

    return await apply_studio_status_callback(
        db,
        request_id=request_id,
        integration_id=integration_id,
        payload=payload,
        blog_id_header=x_kd_blog_id,
    )
