from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator
from typing import Optional, List
from datetime import datetime
from uuid import UUID

class PatientBase(BaseModel):
    fullName: str = Field(..., min_length=1, max_length=100)
    phone: str = Field(..., min_length=10, max_length=20)
    email: Optional[EmailStr] = Field(None, max_length=100)

    @field_validator("email", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v

class PatientCreate(PatientBase):
    model_config = ConfigDict(extra="forbid")
    confirmExistingFamily: bool = False
    targetFamilyId: Optional[UUID] = None

class PatientResponse(PatientBase):
    id: UUID
    displayId: str
    familyId: Optional[UUID] = None
    isFamilyHead: bool = False
    createdAt: datetime
    updatedAt: datetime

    model_config = ConfigDict(from_attributes=True)

class FamilyMemberResponse(BaseModel):
    id: UUID
    displayId: Optional[str] = None
    fullName: str
    phone: str
    isFamilyHead: bool = False

    model_config = ConfigDict(from_attributes=True)

class FamilyGroupResponse(BaseModel):
    id: UUID
    canonicalPhone: str
    headPatientId: Optional[UUID] = None
    members: List[FamilyMemberResponse] = []

    model_config = ConfigDict(from_attributes=True)

class PatientUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fullName: Optional[str] = Field(None, min_length=1, max_length=100)
    phone: Optional[str] = Field(None, min_length=10, max_length=20)
    email: Optional[EmailStr] = Field(None, max_length=100)

    @field_validator("email", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v


from app.schemas.appointment import PatientLookupResponse

class PatientSearchResponse(BaseModel):
    total: int
    skip: int
    limit: int
    data: List[PatientLookupResponse]
