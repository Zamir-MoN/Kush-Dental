from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func
from datetime import datetime, date, time, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import List, Dict, Any, Optional
from uuid import UUID

from app.models import (
    Appointment, Patient, User, Role, AppointmentStatus, 
    Lead, LeadStatus, Contact, ContactStatus, Priority
)
from app.schemas.dashboard import (
    DashboardResponse, DashboardSummary, DashboardWeeklyChart,
    DashboardWeeklyDay, DashboardTrend
)

TODAY_APPOINTMENTS_LIMIT = 10
REQUESTED_APPOINTMENTS_LIMIT = 10
UPCOMING_APPOINTMENTS_LIMIT = 5
RECENT_LEADS_LIMIT = 5

KOLKATA_TZ = ZoneInfo("Asia/Kolkata")

def get_today_bounds_utc() -> tuple[datetime, datetime]:
    now_ist = datetime.now(KOLKATA_TZ)
    start_ist = datetime.combine(now_ist.date(), time.min, tzinfo=KOLKATA_TZ)
    next_day_ist = datetime.combine(now_ist.date() + timedelta(days=1), time.min, tzinfo=KOLKATA_TZ)
    return start_ist.astimezone(timezone.utc), next_day_ist.astimezone(timezone.utc)

def get_yesterday_bounds_utc() -> tuple[datetime, datetime]:
    now_ist = datetime.now(KOLKATA_TZ)
    yesterday_date = now_ist.date() - timedelta(days=1)
    yesterday_start_ist = datetime.combine(yesterday_date, time.min, tzinfo=KOLKATA_TZ)
    yesterday_end_ist = datetime.combine(now_ist.date(), time.min, tzinfo=KOLKATA_TZ)
    return yesterday_start_ist.astimezone(timezone.utc), yesterday_end_ist.astimezone(timezone.utc)

def get_week_bounds_utc(timeframe: str = 'this_week') -> tuple[datetime, datetime, date, date]:
    now_ist = datetime.now(KOLKATA_TZ)
    today_date = now_ist.date()
    # In Python weekday(): Mon is 0, Sun is 6
    distance_to_monday = today_date.weekday()
    this_monday = today_date - timedelta(days=distance_to_monday)

    if timeframe == 'last_week':
        target_monday = this_monday - timedelta(days=7)
    elif timeframe == 'next_week':
        target_monday = this_monday + timedelta(days=7)
    else:  # default 'this_week'
        target_monday = this_monday

    target_sunday = target_monday + timedelta(days=6)
    start_ist = datetime.combine(target_monday, time.min, tzinfo=KOLKATA_TZ)
    end_ist = datetime.combine(target_sunday + timedelta(days=1), time.min, tzinfo=KOLKATA_TZ)

    return start_ist.astimezone(timezone.utc), end_ist.astimezone(timezone.utc), target_monday, target_sunday

def calculate_trend(current: int, previous: Optional[int]) -> DashboardTrend:
    if previous is None or previous == 0:
        if current > 0:
            return DashboardTrend(
                current=current,
                previous=previous or 0,
                percentage=None,
                direction="up",
                formatted="—"
            )
        return DashboardTrend(
            current=current,
            previous=previous or 0,
            percentage=0,
            direction="neutral",
            formatted="0%"
        )

    delta = current - previous
    pct = round((delta / previous) * 100)
    direction = "up" if pct > 0 else "down" if pct < 0 else "neutral"
    formatted = f"{'+' if pct > 0 else ''}{pct}%"
    return DashboardTrend(
        current=current,
        previous=previous,
        percentage=pct,
        direction=direction,
        formatted=formatted
    )

def map_appointment(row) -> Dict[str, Any]:
    apt = row.Appointment
    patient = row.Patient
    doctor = row.User
    return {
        "id": apt.id,
        "startsAt": apt.startsAt,
        "endsAt": apt.endsAt,
        "treatment": apt.treatment,
        "status": apt.status,
        "patient": {
            "id": patient.id,
            "fullName": patient.fullName,
            "phone": patient.phone
        } if patient else None,
        "guestName": getattr(apt, 'guestName', None),
        "guestPhone": getattr(apt, 'guestPhone', None),
        "guestEmail": getattr(apt, 'guestEmail', None),
        "doctor": {
            "id": doctor.id,
            "name": doctor.email.split('@')[0]
        } if doctor else None
    }

async def get_weekly_chart_data(
    db: AsyncSession,
    timeframe: str = 'this_week',
    doctor_id: Optional[UUID] = None
) -> DashboardWeeklyChart:
    start_utc, end_utc, monday_date, sunday_date = get_week_bounds_utc(timeframe)

    stmt = select(
        func.date_trunc('day', func.timezone('Asia/Kolkata', Appointment.startsAt)).label('day_bucket'),
        func.count().label('count')
    ).where(
        Appointment.deletedAt.is_(None),
        Appointment.startsAt >= start_utc,
        Appointment.startsAt < end_utc
    )

    if doctor_id:
        stmt = stmt.where(Appointment.doctorId == doctor_id)

    stmt = stmt.group_by('day_bucket').order_by('day_bucket')
    rows = await db.execute(stmt)

    counts_by_date: Dict[str, int] = {}
    for row in rows.all():
        bucket = row.day_bucket
        if hasattr(bucket, 'strftime'):
            d_str = bucket.strftime('%Y-%m-%d')
        else:
            d_str = str(bucket)[:10]
        counts_by_date[d_str] = row.count

    now_ist = datetime.now(KOLKATA_TZ)
    today_str = now_ist.strftime('%Y-%m-%d')
    day_labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

    days: List[DashboardWeeklyDay] = []
    for idx in range(7):
        current_day_date = monday_date + timedelta(days=idx)
        date_str = current_day_date.strftime('%Y-%m-%d')
        count = counts_by_date.get(date_str, 0)
        days.append(DashboardWeeklyDay(
            day=day_labels[idx],
            dateStr=date_str,
            count=count,
            isToday=(date_str == today_str)
        ))

    total = sum(d.count for d in days)
    max_count = max(5, max((d.count for d in days), default=0))

    return DashboardWeeklyChart(
        timeframe=timeframe,
        startDateStr=monday_date.strftime('%Y-%m-%d'),
        endDateStr=sunday_date.strftime('%Y-%m-%d'),
        days=days,
        totalAppointments=total,
        maxCount=max_count
    )

async def get_dashboard_data(
    db: AsyncSession,
    current_user: User,
    timeframe: str = 'this_week',
    effective_doctor_id: Optional[UUID] = None
) -> DashboardResponse:
    start_utc, next_start_utc = get_today_bounds_utc()
    yesterday_start_utc, yesterday_end_utc = get_yesterday_bounds_utc()
    this_week_start_utc, this_week_end_utc, _, _ = get_week_bounds_utc('this_week')
    now_utc = datetime.now(timezone.utc)

    # Base query for appointments with doctor scoping applied
    base_apt_query = select(Appointment, Patient, User)\
        .outerjoin(Patient, Appointment.patientId == Patient.id)\
        .outerjoin(User, Appointment.doctorId == User.id)\
        .where(Appointment.deletedAt.is_(None))

    if effective_doctor_id:
        base_apt_query = base_apt_query.where(Appointment.doctorId == effective_doctor_id)

    # 1. Today's Appointments (bounded limit 10)
    today_apts_query = base_apt_query\
        .where(Appointment.startsAt >= start_utc, Appointment.startsAt < next_start_utc)\
        .order_by(Appointment.startsAt.asc())\
        .limit(TODAY_APPOINTMENTS_LIMIT)
    today_rows = await db.execute(today_apts_query)
    today_appointments = [map_appointment(r) for r in today_rows.all()]

    # 2. Pending Appointment Requests (status = REQUESTED, bounded limit 10)
    req_apts_query = base_apt_query\
        .where(Appointment.status == AppointmentStatus.REQUESTED)\
        .order_by(Appointment.startsAt.asc())\
        .limit(REQUESTED_APPOINTMENTS_LIMIT)
    req_rows = await db.execute(req_apts_query)
    requested_appointments = [map_appointment(r) for r in req_rows.all()]

    # 3. Upcoming Appointments (startsAt >= now, bounded limit 5)
    upcoming_apts_query = base_apt_query\
        .where(Appointment.startsAt >= now_utc)\
        .order_by(Appointment.startsAt.asc())\
        .limit(UPCOMING_APPOINTMENTS_LIMIT)
    upcoming_rows = await db.execute(upcoming_apts_query)
    upcoming_appointments = [map_appointment(r) for r in upcoming_rows.all()]

    # 4. Recent Past Appointments (limit 30 for historical pipeline)
    recent_apts_query = base_apt_query\
        .where(Appointment.startsAt < now_utc)\
        .order_by(Appointment.startsAt.desc())\
        .limit(30)
    recent_apts_rows = await db.execute(recent_apts_query)
    recent_appointments = [map_appointment(r) for r in recent_apts_rows.all()]

    # 5. Recent Leads (bounded limit 5, clinic-wide CRM triage)
    recent_leads_query = select(Lead)\
        .where(Lead.deletedAt.is_(None))\
        .order_by(Lead.createdAt.desc())\
        .limit(RECENT_LEADS_LIMIT)
    recent_leads_rows = await db.execute(recent_leads_query)
    recent_leads = [
        {
            "id": l.id,
            "name": l.name,
            "phone": l.phone,
            "desiredTreatment": l.desiredTreatment,
            "status": l.status,
            "createdAt": l.createdAt
        } for l in recent_leads_rows.scalars().all()
    ]

    # Helper for appointment count queries with doctor scoping
    def apt_count_query(*conditions):
        q = select(func.count()).select_from(Appointment).where(Appointment.deletedAt.is_(None), *conditions)
        if effective_doctor_id:
            q = q.where(Appointment.doctorId == effective_doctor_id)
        return q

    # 6. Summary Counts — Today & Comparisons
    count_today = (await db.execute(apt_count_query(
        Appointment.startsAt >= start_utc, Appointment.startsAt < next_start_utc
    ))).scalar() or 0

    count_conf_today = (await db.execute(apt_count_query(
        Appointment.startsAt >= start_utc, Appointment.startsAt < next_start_utc,
        Appointment.status == AppointmentStatus.CONFIRMED
    ))).scalar() or 0

    count_comp_today = (await db.execute(apt_count_query(
        Appointment.startsAt >= start_utc, Appointment.startsAt < next_start_utc,
        Appointment.status == AppointmentStatus.COMPLETED
    ))).scalar() or 0

    count_req = (await db.execute(apt_count_query(
        Appointment.status == AppointmentStatus.REQUESTED
    ))).scalar() or 0

    # Yesterday comparison counts
    count_yesterday_apts = (await db.execute(apt_count_query(
        Appointment.startsAt >= yesterday_start_utc, Appointment.startsAt < yesterday_end_utc
    ))).scalar() or 0

    count_yesterday_conf = (await db.execute(apt_count_query(
        Appointment.startsAt >= yesterday_start_utc, Appointment.startsAt < yesterday_end_utc,
        Appointment.status == AppointmentStatus.CONFIRMED
    ))).scalar() or 0

    count_yesterday_req = (await db.execute(apt_count_query(
        Appointment.status == AppointmentStatus.REQUESTED,
        Appointment.createdAt >= yesterday_start_utc, Appointment.createdAt < yesterday_end_utc
    ))).scalar() or 0

    # This week counts (for Appointment Analytics donut)
    count_this_week_total = (await db.execute(apt_count_query(
        Appointment.startsAt >= this_week_start_utc, Appointment.startsAt < this_week_end_utc
    ))).scalar() or 0

    count_this_week_conf = (await db.execute(apt_count_query(
        Appointment.startsAt >= this_week_start_utc, Appointment.startsAt < this_week_end_utc,
        Appointment.status == AppointmentStatus.CONFIRMED
    ))).scalar() or 0

    count_this_week_comp = (await db.execute(apt_count_query(
        Appointment.startsAt >= this_week_start_utc, Appointment.startsAt < this_week_end_utc,
        Appointment.status == AppointmentStatus.COMPLETED
    ))).scalar() or 0

    count_this_week_req = (await db.execute(apt_count_query(
        Appointment.startsAt >= this_week_start_utc, Appointment.startsAt < this_week_end_utc,
        Appointment.status == AppointmentStatus.REQUESTED
    ))).scalar() or 0

    # Overall cumulative totals
    count_total = (await db.execute(apt_count_query())).scalar() or 0
    count_total_conf = (await db.execute(apt_count_query(Appointment.status == AppointmentStatus.CONFIRMED))).scalar() or 0
    count_total_comp = (await db.execute(apt_count_query(Appointment.status == AppointmentStatus.COMPLETED))).scalar() or 0
    count_total_canc = (await db.execute(apt_count_query(Appointment.status == AppointmentStatus.CANCELLED))).scalar() or 0
    count_total_noshow = (await db.execute(apt_count_query(Appointment.status == AppointmentStatus.NO_SHOW))).scalar() or 0

    count_canc_today = (await db.execute(apt_count_query(
        Appointment.startsAt >= start_utc, Appointment.startsAt < next_start_utc,
        Appointment.status == AppointmentStatus.CANCELLED
    ))).scalar() or 0

    count_noshow_today = (await db.execute(apt_count_query(
        Appointment.startsAt >= start_utc, Appointment.startsAt < next_start_utc,
        Appointment.status == AppointmentStatus.NO_SHOW
    ))).scalar() or 0

    count_this_week_canc = (await db.execute(apt_count_query(
        Appointment.startsAt >= this_week_start_utc, Appointment.startsAt < this_week_end_utc,
        Appointment.status == AppointmentStatus.CANCELLED
    ))).scalar() or 0

    count_this_week_noshow = (await db.execute(apt_count_query(
        Appointment.startsAt >= this_week_start_utc, Appointment.startsAt < this_week_end_utc,
        Appointment.status == AppointmentStatus.NO_SHOW
    ))).scalar() or 0

    # Leads counts (Today & Yesterday)
    count_new_leads_query = select(func.count()).select_from(Lead)\
        .where(Lead.deletedAt.is_(None), Lead.status == LeadStatus.NEW)
    count_new_leads = (await db.execute(count_new_leads_query)).scalar() or 0

    count_yesterday_leads_query = select(func.count()).select_from(Lead)\
        .where(Lead.deletedAt.is_(None), Lead.createdAt >= yesterday_start_utc, Lead.createdAt < yesterday_end_utc)
    count_yesterday_leads = (await db.execute(count_yesterday_leads_query)).scalar() or 0

    # Contact Follow-ups (Accurate open, in-progress, completed, and urgent)
    count_open_query = select(func.count()).select_from(Contact)\
        .where(Contact.deletedAt.is_(None), Contact.status == ContactStatus.OPEN)
    count_open_follow_ups = (await db.execute(count_open_query)).scalar() or 0

    count_in_progress_query = select(func.count()).select_from(Contact)\
        .where(Contact.deletedAt.is_(None), Contact.status == ContactStatus.IN_PROGRESS)
    count_in_progress = (await db.execute(count_in_progress_query)).scalar() or 0

    count_completed_query = select(func.count()).select_from(Contact)\
        .where(Contact.deletedAt.is_(None), Contact.status == ContactStatus.COMPLETED)
    count_completed_follow_ups = (await db.execute(count_completed_query)).scalar() or 0

    count_urgent_query = select(func.count()).select_from(Contact)\
        .where(
            Contact.deletedAt.is_(None),
            Contact.priority == Priority.URGENT,
            Contact.status.in_([ContactStatus.OPEN, ContactStatus.IN_PROGRESS])
        )
    count_urgent = (await db.execute(count_urgent_query)).scalar() or 0

    # Calculate real grounded trends
    today_trend = calculate_trend(count_today, count_yesterday_apts)
    conf_trend = calculate_trend(count_conf_today, count_yesterday_conf)
    req_trend = calculate_trend(count_req, count_yesterday_req)
    leads_trend = calculate_trend(count_new_leads, count_yesterday_leads)

    # Weekly chart data via bounded SQL aggregation
    weekly_chart = await get_weekly_chart_data(db, timeframe=timeframe, doctor_id=effective_doctor_id)

    now_ist = datetime.now(KOLKATA_TZ)

    return DashboardResponse(
        summary=DashboardSummary(
            todayAppointments=count_today,
            requestedAppointments=count_req,
            confirmedToday=count_conf_today,
            newLeads=count_new_leads,
            openFollowUps=count_open_follow_ups,
            inProgressFollowUps=count_in_progress,
            completedFollowUps=count_completed_follow_ups,
            urgentVisits=count_urgent,
            completedToday=count_comp_today,
            thisWeekAppointments=count_this_week_total,
            thisWeekConfirmed=count_this_week_conf,
            thisWeekCompleted=count_this_week_comp,
            thisWeekRequested=count_this_week_req,
            totalAppointments=count_total,
            totalConfirmed=count_total_conf,
            totalCompleted=count_total_comp,
            totalCancelled=count_total_canc,
            totalNoShow=count_total_noshow,
            cancelledToday=count_canc_today,
            noShowToday=count_noshow_today,
            thisWeekCancelled=count_this_week_canc,
            thisWeekNoShow=count_this_week_noshow,
            todayAppointmentsTrend=today_trend,
            confirmedTodayTrend=conf_trend,
            requestedAppointmentsTrend=req_trend,
            newLeadsTrend=leads_trend
        ),
        todayAppointments=today_appointments,
        requestedAppointments=requested_appointments,
        upcomingAppointments=upcoming_appointments,
        recentAppointments=recent_appointments,
        recentLeads=recent_leads,
        weeklyChart=weekly_chart,
        effectiveDate=now_ist,
        effectiveDateStr=now_ist.strftime("%Y-%m-%d")
    )
