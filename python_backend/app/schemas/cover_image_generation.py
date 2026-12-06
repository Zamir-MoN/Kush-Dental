from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field


ALLOWED_STUDIO_STYLES = (
    "Commercial Photography",
    "Editorial",
    "Minimal",
    "3D Render",
    "Realistic",
)

ALLOWED_STUDIO_ASPECT_RATIOS = ("16:9", "1:1", "9:16", "4:5")


class CoverImageGenerateOptionsRequest(BaseModel):
    """
    Optional visual preset overrides when initiating cover-image generation.
    Strictly NEVER accepts a prompt override — the backend always uses the
    exact saved Blog.imagePrompt for the requested Blog.id (D1 & D2).
    """
    model_config = ConfigDict(extra="ignore")

    style: Optional[str] = Field(default=None, max_length=80)
    aspectRatio: Optional[str] = Field(default=None, max_length=16)


class CoverImageCancelRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    reason: Optional[str] = Field(default=None, max_length=300)


class CoverImageGenerationRequestResponse(BaseModel):
    """
    Safe Doctor/Admin-facing DTO representing a cover-image generation job.
    Strictly contains ZERO prompt text or prompt details (D2).
    """
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    blogId: UUID
    requestedByUserId: UUID
    status: str
    studioRequestId: Optional[str] = None
    studioImageId: Optional[str] = None
    style: str
    aspectRatio: str
    deliveredCoverImageUrl: Optional[str] = None
    failureCode: Optional[str] = None
    failureMessage: Optional[str] = None
    rejectionReason: Optional[str] = None
    cancelReason: Optional[str] = None
    submittedAt: Optional[datetime] = None
    completedAt: Optional[datetime] = None
    cancelledAt: Optional[datetime] = None
    createdAt: datetime
    updatedAt: datetime


class BlogCoverImageStatusResponse(BaseModel):
    """
    Safe metadata snapshot for a specific Blog ID's cover-image generation state.
    Exposes ONLY safe metadata (hasImagePrompt, imagePromptUpdatedAt, coverImage,
    coverImageUpdatedAt, activeRequest, latestRequest) — never raw prompt text.
    """
    blogId: UUID
    hasImagePrompt: bool
    imagePromptUpdatedAt: Optional[datetime] = None
    coverImage: Optional[str] = None
    coverImageUpdatedAt: Optional[datetime] = None
    activeRequest: Optional[CoverImageGenerationRequestResponse] = None
    latestRequest: Optional[CoverImageGenerationRequestResponse] = None
    studioReady: Optional[bool] = None


class UploadTicketResponse(BaseModel):
    success: bool = True
    requestId: UUID
    blogId: UUID
    studioRequestId: str
    uploadUrl: str
    method: Literal["PUT"] = "PUT"
    expiresAt: datetime
    maxBytes: int
    allowedContentTypes: List[str]


class CoverImageUploadCommitResponse(BaseModel):
    success: bool = True
    requestId: UUID
    blogId: UUID
    status: str
    coverImage: str
    coverImageUpdatedAt: datetime


class StudioStatusCallbackRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    studioRequestId: str = Field(..., min_length=1, max_length=128)
    blogReference: Optional[str] = Field(default=None, max_length=128)
    status: Literal["QUEUED", "PROCESSING", "CANCELLING", "REJECTED", "FAILED", "EXPIRED", "CANCELLED"]
    rejectionReason: Optional[str] = Field(default=None, max_length=500)
    failureCode: Optional[str] = Field(default=None, max_length=100)
    failureMessage: Optional[str] = Field(default=None, max_length=400)


class StudioStatusCallbackResponse(BaseModel):
    success: bool = True
    requestId: UUID
    blogId: UUID
    status: str


class CallbackCredentialCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: Optional[str] = Field(default="Image Generator Studio", min_length=2, max_length=120)
    expiresAt: Optional[datetime] = None


class CallbackCredentialRotateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: Optional[str] = Field(default=None, min_length=2, max_length=120)
    reason: Optional[str] = Field(default=None, max_length=300)
    expiresAt: Optional[datetime] = None


class CallbackCredentialRevokeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: Optional[str] = Field(default=None, max_length=300)


class CallbackCredentialMetadataResponse(BaseModel):
    """
    Non-secret metadata for a Kush Dental-issued Image Studio callback credential.
    NEVER includes plaintext API key, key hash, or delivery-signing secret.
    """
    id: UUID
    label: str
    maskedKeyPrefix: str
    signingSecretFingerprint: str
    status: str
    expiresAt: Optional[datetime] = None
    lastUsedAt: Optional[datetime] = None
    revokedAt: Optional[datetime] = None
    revokeReason: Optional[str] = None
    rotatedFromId: Optional[UUID] = None
    createdAt: datetime


class CallbackCredentialListResponse(BaseModel):
    credentials: List[CallbackCredentialMetadataResponse]
    activeCount: int
    envFallbackConfigured: bool


class CallbackCredentialIssuedResponse(BaseModel):
    """
    Show-once issuance/rotation response containing the newly generated Kush Dental
    API key and delivery-signing secret for immediate transfer into Image Generator Studio.
    """
    success: bool = True
    credential: CallbackCredentialMetadataResponse
    revokedCredential: Optional[CallbackCredentialMetadataResponse] = None
    apiKey: str
    deliverySigningSecret: str
    shownOnce: bool = True


class OutboundApiKeyCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: Optional[str] = Field(default="Image Generator Studio Outbound", min_length=2, max_length=120)
    expiresAt: Optional[datetime] = None


class OutboundApiKeyRotateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: Optional[str] = Field(default=None, min_length=2, max_length=120)
    reason: Optional[str] = Field(default=None, max_length=300)
    expiresAt: Optional[datetime] = None


class OutboundApiKeyRevokeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: Optional[str] = Field(default=None, max_length=300)


class OutboundApiKeyPromoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expectedIntegrationId: Optional[str] = Field(default=None, max_length=120)


class OutboundApiKeyMetadataResponse(BaseModel):
    """
    Non-secret metadata for a Kush Dental-owned outbound API key (kdg_live_*)
    used to authenticate Kush Dental -> Image Generator Studio requests.
    NEVER includes plaintext API key, key hash, or encrypted ciphertext.
    """
    id: UUID
    label: str
    maskedKeyPrefix: str
    status: str
    expiresAt: Optional[datetime] = None
    lastUsedAt: Optional[datetime] = None
    activatedAt: Optional[datetime] = None
    revokedAt: Optional[datetime] = None
    revokeReason: Optional[str] = None
    rotatedFromId: Optional[UUID] = None
    createdAt: datetime


class OutboundApiKeyListResponse(BaseModel):
    credentials: List[OutboundApiKeyMetadataResponse]
    activeCount: int
    stagedCount: int = 0


class OutboundApiKeyIssuedResponse(BaseModel):
    """
    Show-once issuance/rotation response containing the newly generated STAGED
    Kush Dental kdg_live_* API key for submission into Image Generator Studio.
    """
    success: bool = True
    credential: OutboundApiKeyMetadataResponse
    revokedCredential: Optional[OutboundApiKeyMetadataResponse] = None
    activeCredential: Optional[OutboundApiKeyMetadataResponse] = None
    apiKey: str
    shownOnce: bool = True


class OutboundApiKeyPromoteResponse(BaseModel):
    """
    Result of verifying a STAGED Kush Dental kdg_live_* key live against Studio
    and explicitly promoting it to ACTIVE with zero-gap cutover.
    """
    success: bool = True
    credential: OutboundApiKeyMetadataResponse
    previousActiveCredential: Optional[OutboundApiKeyMetadataResponse] = None
    studioStatus: str
    integrationId: Optional[str] = None
    integrationName: Optional[str] = None
    message: str
    promotedAt: datetime


class StudioClientConfigUpdateRequest(BaseModel):
    """
    Doctor/Admin request to save or update the Image Generator Studio Base URL.
    Legacy studioApiKey (igk_live_*) is rejected unless IMAGE_STUDIO_ALLOW_LEGACY_STUDIO_KEY=true.
    """
    model_config = ConfigDict(extra="forbid")

    studioBaseUrl: Optional[str] = Field(default=None, max_length=500)
    studioApiKey: Optional[str] = Field(default=None, min_length=24, max_length=256)


class CallbackEndpointDescriptors(BaseModel):
    uploadTicket: str
    uploadPrefix: str
    statusCallback: str


class StudioClientConfigMetadataResponse(BaseModel):
    """
    Non-secret metadata describing Kush Dental's outbound connection to Image
    Generator Studio. NEVER returns any plaintext API key or server-side .env Base URL.
    """
    studioBaseUrl: Optional[str] = None
    studioBaseUrlConfigured: bool = False
    studioBaseUrlSource: Literal["DATABASE", "ENV", "NONE"]
    studioBaseUrlError: Optional[str] = None
    studioApiKeyConfigured: bool
    maskedStudioApiKeyPrefix: Optional[str] = None
    studioApiKeySource: Literal["KUSH_DENTAL_OWNED", "LEGACY_DATABASE", "LEGACY_ENV", "NONE"]
    legacyStudioKeyAllowed: bool = False
    hasStagedOutboundKey: bool = False
    maskedStagedKeyPrefix: Optional[str] = None
    updatedAt: Optional[datetime] = None


class ImageStudioSettingsResponse(BaseModel):
    """
    Complete non-secret settings snapshot for the Kush Dental Doctor/Admin
    Image Studio Integration panel.
    """
    callbackBaseUrl: str
    callbackEndpoints: CallbackEndpointDescriptors
    outboundCredentials: OutboundApiKeyListResponse
    callbackCredentials: CallbackCredentialListResponse
    studioClientConfig: StudioClientConfigMetadataResponse
    outboundKeyReady: bool
    stagedOutboundKeyReady: bool = False
    callbackReady: bool
    studioReady: bool


class StudioAuthTestResponse(BaseModel):
    """
    Result of verifying Kush Dental's configured Studio API key against
    Image Generator Studio's GET /api/v1/external/me endpoint.
    """
    success: bool = True
    reachable: bool
    authenticated: bool
    studioStatus: str
    integrationName: Optional[str] = None
    message: str
    checkedAt: datetime
