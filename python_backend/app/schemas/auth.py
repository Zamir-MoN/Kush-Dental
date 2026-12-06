from pydantic import BaseModel, EmailStr, Field, ConfigDict
from typing import Optional, List
from app.schemas.user import UserResponse
from app.schemas.patient_account import PatientProfileSummary, FamilyAccountSummary

class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

class GoogleLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    credential: str = Field(..., min_length=10, max_length=4096)

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Optional[UserResponse] = None
    role: Optional[str] = None
    redirect_url: Optional[str] = None
    mustChangePassword: Optional[bool] = None
    requiresProfileSelection: Optional[bool] = None
    selectedPatient: Optional[PatientProfileSummary] = None
    availableProfiles: Optional[List[PatientProfileSummary]] = None
    account: Optional[FamilyAccountSummary] = None

class UnifiedLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    redirect_url: str
    user: Optional[UserResponse] = None
    mustChangePassword: Optional[bool] = None
    requiresProfileSelection: Optional[bool] = None
    selectedPatient: Optional[PatientProfileSummary] = None
    availableProfiles: Optional[List[PatientProfileSummary]] = None
    account: Optional[FamilyAccountSummary] = None


