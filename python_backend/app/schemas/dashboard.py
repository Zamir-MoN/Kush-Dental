from pydantic import BaseModel, ConfigDict
from typing import List, Optional
from uuid import UUID
from datetime import datetime
from app.models import AppointmentStatus, LeadStatus

class DashboardPatient(BaseModel):
    id: UUID
    fullName: str
    phone: str

    model_config = ConfigDict(from_attributes=True)

class DashboardDoctor(BaseModel):
    id: UUID
    name: str

    model_config = ConfigDict(from_attributes=True)

class DashboardAppointment(BaseModel):
    id: UUID
    startsAt: datetime
    endsAt: datetime
    treatment: str
    status: AppointmentStatus
    patient: Optional[DashboardPatient] = None
    guestName: Optional[str] = None
    guestPhone: Optional[str] = None
    guestEmail: Optional[str] = None
    doctor: Optional[DashboardDoctor] = None

    model_config = ConfigDict(from_attributes=True)

class DashboardLead(BaseModel):
    id: UUID
    name: str
    phone: str
    desiredTreatment: Optional[str] = None
    status: LeadStatus
    createdAt: datetime

    model_config = ConfigDict(from_attributes=True)

class DashboardTrend(BaseModel):
    current: int
    previous: int
    percentage: Optional[int] = None
    direction: str  # 'up', 'down', 'neutral'
    formatted: str  # e.g. "+12%", "-8%", "0%", or "—"

class DashboardWeeklyDay(BaseModel):
    day: str  # 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'
    dateStr: str  # 'YYYY-MM-DD'
    count: int
    isToday: bool

class DashboardWeeklyChart(BaseModel):
    timeframe: str  # 'this_week', 'last_week', 'next_week'
    startDateStr: str
    endDateStr: str
    days: List[DashboardWeeklyDay]
    totalAppointments: int
    maxCount: int

class DashboardSummary(BaseModel):
    todayAppointments: int
    requestedAppointments: int
    confirmedToday: int
    newLeads: int
    openFollowUps: int
    inProgressFollowUps: int
    completedFollowUps: int = 0
    urgentVisits: int
    completedToday: int = 0
    thisWeekAppointments: int = 0
    thisWeekConfirmed: int = 0
    thisWeekCompleted: int = 0
    thisWeekRequested: int = 0
    totalAppointments: Optional[int] = 0
    totalConfirmed: Optional[int] = 0
    totalCompleted: Optional[int] = 0
    totalCancelled: Optional[int] = 0
    totalNoShow: Optional[int] = 0
    cancelledToday: Optional[int] = 0
    noShowToday: Optional[int] = 0
    thisWeekCancelled: Optional[int] = 0
    thisWeekNoShow: Optional[int] = 0
    todayAppointmentsTrend: Optional[DashboardTrend] = None
    confirmedTodayTrend: Optional[DashboardTrend] = None
    requestedAppointmentsTrend: Optional[DashboardTrend] = None
    newLeadsTrend: Optional[DashboardTrend] = None

class DashboardResponse(BaseModel):
    summary: DashboardSummary
    todayAppointments: List[DashboardAppointment]
    requestedAppointments: List[DashboardAppointment]
    upcomingAppointments: List[DashboardAppointment]
    recentAppointments: Optional[List[DashboardAppointment]] = []
    recentLeads: List[DashboardLead]
    weeklyChart: Optional[DashboardWeeklyChart] = None
    effectiveDate: datetime
    effectiveDateStr: str
