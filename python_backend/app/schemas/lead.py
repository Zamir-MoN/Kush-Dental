import re
from pydantic import BaseModel, ConfigDict, Field, model_validator, field_validator
from uuid import UUID
from datetime import datetime, timezone, timedelta
from typing import Optional, Any
from app.models import LeadStatus, Priority, Source, LeadQualification
from app.schemas.appointment import PatientLookupResponse
from app.utils.sanitization import sanitize_html

class LeadBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    phone: str = Field(..., min_length=1, max_length=20)
    email: Optional[str] = Field(None, max_length=100)
    desiredTreatment: Optional[str] = Field(None, max_length=200)
    notes: Optional[str] = Field(None, max_length=5000)

class LeadCreate(LeadBase):
    model_config = ConfigDict(extra="forbid")
    idempotencyKey: Optional[UUID] = None
    payloadFingerprint: Optional[str] = None
    priority: Optional[Priority] = Priority.NORMAL
    source: Optional[Source] = Source.INQUIRY

class PublicLeadCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    name: str = Field(..., min_length=2, max_length=100)
    phone: str = Field(..., min_length=7, max_length=20, pattern=r"^\+?[\d\s\-\(\)]+$")
    email: Optional[str] = Field(None, max_length=100, pattern=r"^[^@]+@[^@]+\.[^@]+$")
    desiredTreatment: Optional[str] = Field(None, max_length=200)
    website_url: Optional[str] = Field(None, max_length=500)
    captcha_token: Optional[str] = None
    startsAt: Optional[datetime] = None
    endsAt: Optional[datetime] = None
    privacyConsent: bool = Field(..., alias="privacy_consent")
    marketingConsent: Optional[bool] = Field(False, alias="marketing_consent")

    @field_validator("name", mode="before")
    @classmethod
    def validate_name(cls, v):
        if not isinstance(v, str):
            raise ValueError("Name must be a string")
        clean = v.strip()
        if len(clean) < 2:
            raise ValueError("Name must be at least 2 characters")
        return clean

    @field_validator("email", mode="before")
    @classmethod
    def validate_email(cls, v):
        if v is None:
            return None
        if not isinstance(v, str):
            raise ValueError("Email must be a string")
        clean = v.strip().lower()
        return clean if clean else None

    @field_validator("desiredTreatment", mode="before")
    @classmethod
    def validate_treatment(cls, v):
        if v is None:
            return None
        if not isinstance(v, str):
            raise ValueError("Treatment must be a string")
        clean = v.strip()
        return clean if clean else None

    @field_validator("startsAt", mode="before")
    @classmethod
    def validate_starts_at(cls, v):
        if v is None:
            return None
        if isinstance(v, str):
            try:
                dt = datetime.fromisoformat(v.replace("Z", "+00:00"))
            except Exception:
                raise ValueError("Invalid datetime format for startsAt")
        elif isinstance(v, datetime):
            dt = v
        else:
            raise ValueError("Invalid datetime type for startsAt")

        now = datetime.now(timezone.utc)
        tz_aware = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        if tz_aware < (now - timedelta(minutes=15)):
            raise ValueError("Appointment time cannot be in the past")
        return dt

    @field_validator("privacyConsent", mode="before")
    @classmethod
    def validate_privacy_consent(cls, v):
        if v is not True:
            raise ValueError("Privacy policy acknowledgement is required to submit.")
        return True

class PublicUrgentVisitCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    name: str = Field(..., min_length=2, max_length=100)
    phone: str = Field(..., min_length=7, max_length=20, pattern=r"^\+?[\d\s\-\(\)]+$")
    email: str = Field(..., max_length=100, pattern=r"^[^@]+@[^@]+\.[^@]+$")
    problemDescription: str = Field(..., min_length=5, max_length=5000)
    startedWhen: Optional[str] = Field(None, max_length=200)
    preferredContactMethod: Optional[str] = Field(None, max_length=50)
    website_url: Optional[str] = Field(None, max_length=500)
    captcha_token: Optional[str] = None
    privacyConsent: bool = Field(..., alias="privacy_consent")
    marketingConsent: Optional[bool] = Field(False, alias="marketing_consent")

    @field_validator("name", mode="before")
    @classmethod
    def validate_name(cls, v):
        if not isinstance(v, str):
            raise ValueError("Name must be a string")
        clean = v.strip()
        if len(clean) < 2:
            raise ValueError("Name must be at least 2 characters")
        return clean

    @field_validator("email", mode="before")
    @classmethod
    def validate_email(cls, v):
        if not isinstance(v, str):
            raise ValueError("Email must be a string")
        clean = v.strip().lower()
        if not clean:
            raise ValueError("Email cannot be empty")
        return clean

    @field_validator("problemDescription", mode="before")
    @classmethod
    def validate_problem_desc(cls, v):
        if not isinstance(v, str):
            raise ValueError("Problem description must be a string")
        clean = v.strip()
        if len(clean) < 5:
            raise ValueError("Problem description must be at least 5 characters")
        # Sanitize HTML to prevent stored XSS
        return sanitize_html(clean)

    @field_validator("privacyConsent", mode="before")
    @classmethod
    def validate_privacy_consent(cls, v):
        if v is not True:
            raise ValueError("Privacy policy acknowledgement is required to submit.")
        return True

class PublicLeadResponse(BaseModel):
    success: bool
    message: str

class LeadUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    phone: Optional[str] = Field(None, min_length=1, max_length=20)
    email: Optional[str] = None
    desiredTreatment: Optional[str] = Field(None, max_length=200)
    status: Optional[LeadStatus] = None
    priority: Optional[Priority] = None
    source: Optional[Source] = None
    notes: Optional[str] = None
    leadQualification: Optional[LeadQualification] = None
    negativeReason: Optional[str] = Field(None, max_length=1000)

    @model_validator(mode='after')
    def validate_qualification(self) -> 'LeadUpdate':
        if self.leadQualification == LeadQualification.NEGATIVE:
            if not self.negativeReason or not self.negativeReason.strip():
                raise ValueError("negativeReason is required when lead is marked NEGATIVE")
        elif self.leadQualification in (LeadQualification.POSITIVE, LeadQualification.UNREVIEWED):
            self.negativeReason = None
        return self

class LeadResponse(LeadBase):
    id: UUID
    status: LeadStatus
    priority: Priority
    source: Source
    createdAt: datetime
    updatedAt: datetime
    deletedAt: Optional[datetime] = None
    leadQualification: LeadQualification
    negativeReason: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

class LeadDetailResponse(LeadResponse):
    existingPatient: Optional[PatientLookupResponse] = None

class LeadConvertRequest(BaseModel):
    confirmExistingFamily: bool = False
    confirmAddToFamily: bool = False
    familyId: Optional[UUID] = None

    @property
    def is_confirmed(self) -> bool:
        return bool(self.confirmExistingFamily or self.confirmAddToFamily)

class LeadListResponse(BaseModel):
    total: int
    skip: int
    limit: int
    data: list[LeadResponse]

