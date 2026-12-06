from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator
from typing import Optional, List
from datetime import datetime
from uuid import UUID

class PatientAccountLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

class PatientProfileSummary(BaseModel):
    id: UUID
    displayId: Optional[str] = None
    fullName: str
    phone: str
    email: Optional[str] = None
    isFamilyHead: bool = False
    familyId: Optional[UUID] = None

    model_config = ConfigDict(from_attributes=True)

class FamilyAccountSummary(BaseModel):
    id: UUID
    email: str
    phone: Optional[str] = None
    familyId: UUID
    mustChangePassword: bool = True
    isActive: bool = True
    createdAt: datetime

    model_config = ConfigDict(from_attributes=True)

class PatientPortalTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    mustChangePassword: bool
    requiresProfileSelection: bool
    selectedPatient: Optional[PatientProfileSummary] = None
    availableProfiles: List[PatientProfileSummary] = []

class SelectProfileRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    patientId: UUID

class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    currentPassword: str = Field(..., min_length=1, max_length=128)
    newPassword: str = Field(..., min_length=8, max_length=128)

class PatientAccountStatusResponse(BaseModel):
    status: str # 'NOT_ACTIVATED' | 'ACTIVE' | 'ATTENTION_REQUIRED' | 'DEACTIVATED'
    email: Optional[str] = None
    phone: Optional[str] = None
    familyId: Optional[UUID] = None
    isHead: bool = False
    mustChangePassword: Optional[bool] = None
    createdAt: Optional[datetime] = None
    message: Optional[str] = None

class ActivatePatientAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: Optional[EmailStr] = None

    @field_validator("email", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v

class ActivatePatientAccountResponse(BaseModel):
    success: bool
    status: str
    email: str
    familyId: UUID
    isNewAccount: bool
    message: str
    patient: PatientProfileSummary

class PatientPortalMeResponse(BaseModel):
    account: FamilyAccountSummary
    selectedPatient: Optional[PatientProfileSummary] = None
    availableProfiles: List[PatientProfileSummary] = []

class PatientGoogleLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    credential: str = Field(..., min_length=10, max_length=4096)

