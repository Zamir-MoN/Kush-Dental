from pydantic import BaseModel, ConfigDict
from uuid import UUID
from typing import List, Optional
from datetime import datetime

class PatientSearchResult(BaseModel):
    id: UUID
    displayId: Optional[str] = None
    fullName: str
    phone: str
    email: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

class AppointmentSearchResult(BaseModel):
    id: UUID
    treatment: str
    startsAt: datetime
    status: str
    patientName: Optional[str] = None
    patientPhone: Optional[str] = None
    patientDisplayId: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

class LeadSearchResult(BaseModel):
    id: UUID
    name: str
    phone: str
    email: Optional[str] = None
    status: str
    desiredTreatment: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

class UnifiedSearchResponse(BaseModel):
    query: str
    patients: List[PatientSearchResult] = []
    appointments: List[AppointmentSearchResult] = []
    leads: List[LeadSearchResult] = []
    total: int = 0
