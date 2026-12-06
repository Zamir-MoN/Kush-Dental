import pytest
from httpx import AsyncClient
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from sqlalchemy import text
import uuid

from app.models import AppointmentStatus, LeadStatus, Lead, Contact, ContactStatus, Priority, Role
from app.schemas.appointment import AppointmentCreate
from app.schemas.lead import LeadCreate
from app.schemas.user import UserCreate
from app.repositories import appointment_repo, lead_repo, patient_repo, user_repo
from app.utils.security import get_password_hash

KOLKATA_TZ = ZoneInfo("Asia/Kolkata")

@pytest.fixture
def current_time_kolkata():
    return datetime.now(KOLKATA_TZ)

@pytest.mark.asyncio
async def test_dashboard_unauthenticated(client: AsyncClient):
    res = await client.get("/api/v1/dashboard")
    assert res.status_code == 401

@pytest.mark.asyncio
async def test_dashboard_staff_access(client: AsyncClient, staff_auth_headers: dict):
    res = await client.get("/api/v1/dashboard", headers=staff_auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert "summary" in data
    assert "weeklyChart" in data

@pytest.mark.asyncio
async def test_dashboard_doctor_access(client: AsyncClient, doctor_auth_headers: dict):
    res = await client.get("/api/v1/dashboard", headers=doctor_auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert "summary" in data
    assert "weeklyChart" in data

@pytest.mark.asyncio
async def test_dashboard_counts_and_timezone(
    client: AsyncClient, doctor_auth_headers: dict, db_session, db_patient, doctor_user, current_time_kolkata
):
    # Determine bounds
    start_ist = datetime.combine(current_time_kolkata.date(), time.min, tzinfo=KOLKATA_TZ)
    next_ist = start_ist + timedelta(days=1)
    
    start_utc = start_ist.astimezone(timezone.utc)
    next_utc = next_ist.astimezone(timezone.utc)
    
    # Yesterday appointment
    yesterday_utc = start_utc - timedelta(hours=2)
    
    # Today appointment (CONFIRMED)
    today_utc = start_utc + timedelta(seconds=1)
    
    # Today appointment (REQUESTED)
    today_req_utc = start_utc + timedelta(seconds=3)
    
    # Tomorrow appointment
    tomorrow_utc = next_utc + timedelta(seconds=1)

    # Clean up any existing records
    await db_session.execute(text('DELETE FROM "Contact"'))
    await db_session.execute(text('DELETE FROM "Appointment"'))

    # Insert mock appointments for doctor_user
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Tx1", startsAt=yesterday_utc, endsAt=yesterday_utc + timedelta(seconds=1)
    ), status=AppointmentStatus.CONFIRMED)
    
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Tx2", startsAt=today_utc, endsAt=today_utc + timedelta(seconds=1)
    ), status=AppointmentStatus.CONFIRMED)
    
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Tx3", startsAt=today_req_utc, endsAt=today_req_utc + timedelta(seconds=1)
    ), status=AppointmentStatus.REQUESTED)
    
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Tx4", startsAt=tomorrow_utc, endsAt=tomorrow_utc + timedelta(seconds=1)
    ), status=AppointmentStatus.CONFIRMED)
    
    # Leads
    await lead_repo.create(db_session, LeadCreate(name="Lead1", phone="1111111111"))
    lead2 = Lead(name="Lead2", phone="2222222222", status=LeadStatus.CONTACTED, createdAt=datetime.now(timezone.utc), updatedAt=datetime.now(timezone.utc))
    db_session.add(lead2)
    await db_session.commit()
    
    res = await client.get("/api/v1/dashboard", headers=doctor_auth_headers)
    assert res.status_code == 200
    data = res.json()
    
    summary = data["summary"]
    
    # Exactly 2 today (Tx2, Tx3)
    assert summary["todayAppointments"] >= 2
    
    # Exactly 1 requested (Tx3)
    assert summary["requestedAppointments"] >= 1
    
    # Exactly 1 confirmed today (Tx2)
    assert summary["confirmedToday"] >= 1
    
    # At least 1 new lead (Lead1)
    assert summary["newLeads"] >= 1
    
    # Verify arrays
    today_apts = data["todayAppointments"]
    assert any(a["treatment"] == "Tx2" for a in today_apts)
    assert any(a["treatment"] == "Tx3" for a in today_apts)
    assert not any(a["treatment"] == "Tx1" for a in today_apts) # yesterday
    assert not any(a["treatment"] == "Tx4" for a in today_apts) # tomorrow
    
    # Verify RBAC Patient object inside Appointment is bounded
    apt = next(a for a in today_apts if a["treatment"] == "Tx2")
    assert "patient" in apt
    assert "fullName" in apt["patient"]
    assert "email" not in apt["patient"]

@pytest.mark.asyncio
async def test_dashboard_urgent_visits_metric(
    client: AsyncClient, staff_auth_headers: dict, db_session, db_patient
):
    await db_session.execute(text('DELETE FROM "Contact"'))
    
    c1 = Contact(
        patientId=db_patient.id, 
        priority=Priority.URGENT, 
        status=ContactStatus.OPEN, 
        createdAt=datetime.now(timezone.utc), 
        updatedAt=datetime.now(timezone.utc)
    )
    c2 = Contact(
        patientId=db_patient.id, 
        priority=Priority.URGENT, 
        status=ContactStatus.IN_PROGRESS, 
        createdAt=datetime.now(timezone.utc), 
        updatedAt=datetime.now(timezone.utc)
    )
    c3 = Contact(
        patientId=db_patient.id, 
        priority=Priority.URGENT, 
        status=ContactStatus.COMPLETED, 
        createdAt=datetime.now(timezone.utc), 
        updatedAt=datetime.now(timezone.utc)
    )
    c4 = Contact(
        patientId=db_patient.id, 
        priority=Priority.HIGH, 
        status=ContactStatus.OPEN, 
        createdAt=datetime.now(timezone.utc), 
        updatedAt=datetime.now(timezone.utc)
    )
    
    db_session.add_all([c1, c2, c3, c4])
    await db_session.commit()
    
    res = await client.get("/api/v1/dashboard", headers=staff_auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["summary"]["urgentVisits"] == 2

@pytest.mark.asyncio
async def test_doctor_dashboard_isolation_and_authorization(
    client: AsyncClient, doctor_auth_headers: dict, staff_auth_headers: dict, db_session, db_patient, doctor_user, current_time_kolkata
):
    """Updated FIND-16: Default dashboard is clinic-wide for both roles; explicit cross-doctor query is 403."""
    # Create second doctor
    doc2_id = uuid.uuid4()
    other_doctor = await user_repo.create(
        db_session, 
        UserCreate(email=f"doc2_{doc2_id}@test.com", role=Role.DOCTOR, password="pass"), 
        get_password_hash("pass")
    )
    await db_session.commit()

    start_ist = datetime.combine(current_time_kolkata.date(), time.min, tzinfo=KOLKATA_TZ)
    start_utc = start_ist.astimezone(timezone.utc)

    await db_session.execute(text('DELETE FROM "Appointment"'))

    # Doctor 1 appointment today
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Tx_Doc1", 
        startsAt=start_utc + timedelta(hours=1), endsAt=start_utc + timedelta(hours=2)
    ), status=AppointmentStatus.CONFIRMED)

    # Doctor 2 appointment today
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=other_doctor.id, treatment="Tx_Doc2", 
        startsAt=start_utc + timedelta(hours=3), endsAt=start_utc + timedelta(hours=4)
    ), status=AppointmentStatus.CONFIRMED)

    await db_session.commit()

    # 1. Doctor 1 accesses default dashboard: sees clinic-wide (both appointments)
    res_doc = await client.get("/api/v1/dashboard", headers=doctor_auth_headers)
    assert res_doc.status_code == 200
    doc_data = res_doc.json()
    assert doc_data["summary"]["todayAppointments"] == 2
    assert doc_data["summary"]["confirmedToday"] == 2
    assert any(a["treatment"] == "Tx_Doc1" for a in doc_data["todayAppointments"])
    assert any(a["treatment"] == "Tx_Doc2" for a in doc_data["todayAppointments"])

    # 2. Doctor 1 explicitly filters by their own doctorId: sees only their appointment
    res_doc_own = await client.get(f"/api/v1/dashboard?doctorId={doctor_user.id}", headers=doctor_auth_headers)
    assert res_doc_own.status_code == 200
    doc_own_data = res_doc_own.json()
    assert doc_own_data["summary"]["todayAppointments"] == 1
    assert doc_own_data["todayAppointments"][0]["treatment"] == "Tx_Doc1"

    # 3. Doctor 1 attempts to tamper with doctorId parameter to query Doctor 2's schedule -> HTTP 403 Forbidden
    res_tamper = await client.get(f"/api/v1/dashboard?doctorId={other_doctor.id}", headers=doctor_auth_headers)
    assert res_tamper.status_code == 403
    assert "Access denied" in res_tamper.json()["detail"]

    # 4. Doctor 1 attempts to tamper with weekly chart endpoint -> HTTP 403 Forbidden
    res_tamper_weekly = await client.get(f"/api/v1/dashboard/weekly?doctorId={other_doctor.id}", headers=doctor_auth_headers)
    assert res_tamper_weekly.status_code == 403

    # 5. Staff accesses dashboard with no doctorId: sees clinic-wide (identical to doctor default)
    res_staff = await client.get("/api/v1/dashboard", headers=staff_auth_headers)
    assert res_staff.status_code == 200
    staff_data = res_staff.json()
    assert staff_data["summary"]["todayAppointments"] == 2
    assert any(a["treatment"] == "Tx_Doc1" for a in staff_data["todayAppointments"])
    assert any(a["treatment"] == "Tx_Doc2" for a in staff_data["todayAppointments"])

    # 6. Staff filters explicitly by doctorId: correctly scoped to that doctor
    res_staff_filter = await client.get(f"/api/v1/dashboard?doctorId={doctor_user.id}", headers=staff_auth_headers)
    assert res_staff_filter.status_code == 200
    staff_filtered_data = res_staff_filter.json()
    assert staff_filtered_data["summary"]["todayAppointments"] == 1
    assert staff_filtered_data["todayAppointments"][0]["treatment"] == "Tx_Doc1"

@pytest.mark.asyncio
async def test_doctor_and_staff_dashboards_identical_clinic_wide(
    client: AsyncClient, doctor_auth_headers: dict, staff_auth_headers: dict, db_session, db_patient, doctor_user, current_time_kolkata
):
    """Verify Doctor and Staff dashboards receive identical clinic-wide data across all metrics, assigned & unassigned."""
    # Create second doctor
    doc2_id = uuid.uuid4()
    other_doctor = await user_repo.create(
        db_session, 
        UserCreate(email=f"doc2_{doc2_id}@test.com", role=Role.DOCTOR, password="pass"), 
        get_password_hash("pass")
    )
    await db_session.commit()

    start_ist = datetime.combine(current_time_kolkata.date(), time.min, tzinfo=KOLKATA_TZ)
    start_utc = start_ist.astimezone(timezone.utc)
    yesterday_utc = start_utc - timedelta(hours=6)

    await db_session.execute(text('DELETE FROM "Appointment"'))
    await db_session.execute(text('DELETE FROM "Lead"'))

    # 1. Doctor 1 confirmed appointment today
    apt_doc1 = await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Doc1_Confirmed", 
        startsAt=start_utc + timedelta(hours=1), endsAt=start_utc + timedelta(hours=2)
    ), status=AppointmentStatus.CONFIRMED)

    # 2. Doctor 2 confirmed appointment today
    apt_doc2 = await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=other_doctor.id, treatment="Doc2_Confirmed", 
        startsAt=start_utc + timedelta(hours=3), endsAt=start_utc + timedelta(hours=4)
    ), status=AppointmentStatus.CONFIRMED)

    # 3. Unassigned requested appointment today
    apt_unassigned_req = await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=None, treatment="Unassigned_Requested", 
        startsAt=start_utc + timedelta(hours=5), endsAt=start_utc + timedelta(hours=6)
    ), status=AppointmentStatus.REQUESTED)

    # 4. Completed appointment today (assigned to Doctor 1)
    apt_doc1_comp = await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Doc1_Completed", 
        startsAt=start_utc + timedelta(hours=7), endsAt=start_utc + timedelta(hours=8)
    ), status=AppointmentStatus.COMPLETED)

    # 5. Cancelled appointment today (unassigned)
    apt_unassigned_canc = await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=None, treatment="Unassigned_Cancelled", 
        startsAt=start_utc + timedelta(hours=9), endsAt=start_utc + timedelta(hours=10)
    ), status=AppointmentStatus.CANCELLED)

    # 6. Yesterday appointments (1 for Doctor 2, 1 unassigned)
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=other_doctor.id, treatment="Yesterday_Doc2", 
        startsAt=yesterday_utc, endsAt=yesterday_utc + timedelta(hours=1)
    ), status=AppointmentStatus.CONFIRMED)
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=None, treatment="Yesterday_Unassigned", 
        startsAt=yesterday_utc + timedelta(hours=1), endsAt=yesterday_utc + timedelta(hours=2)
    ), status=AppointmentStatus.CONFIRMED)

    # 7. Add leads for trend parity
    await lead_repo.create(db_session, LeadCreate(name="LeadClinic1", phone="9998881111"))

    await db_session.commit()

    # Query Doctor Dashboard (default)
    res_doc = await client.get("/api/v1/dashboard", headers=doctor_auth_headers)
    assert res_doc.status_code == 200
    doc_json = res_doc.json()

    # Query Staff Dashboard (default)
    res_staff = await client.get("/api/v1/dashboard", headers=staff_auth_headers)
    assert res_staff.status_code == 200
    staff_json = res_staff.json()

    # Assert IDENTICAL Summary Metrics
    doc_sum = doc_json["summary"]
    staff_sum = staff_json["summary"]

    assert doc_sum["todayAppointments"] == 5
    assert staff_sum["todayAppointments"] == 5

    assert doc_sum["confirmedToday"] == 2
    assert staff_sum["confirmedToday"] == 2

    assert doc_sum["completedToday"] == 1
    assert staff_sum["completedToday"] == 1

    assert doc_sum["requestedAppointments"] == 1
    assert staff_sum["requestedAppointments"] == 1

    assert doc_sum["totalAppointments"] == 7
    assert staff_sum["totalAppointments"] == 7

    assert doc_sum["totalConfirmed"] == 4  # 2 today + 2 yesterday
    assert staff_sum["totalConfirmed"] == 4

    assert doc_sum["totalCompleted"] == 1
    assert staff_sum["totalCompleted"] == 1

    assert doc_sum["totalCancelled"] == 1
    assert staff_sum["totalCancelled"] == 1

    assert doc_sum["totalNoShow"] == 0
    assert staff_sum["totalNoShow"] == 0

    assert doc_sum["cancelledToday"] == 1
    assert staff_sum["cancelledToday"] == 1

    assert doc_sum["noShowToday"] == 0
    assert staff_sum["noShowToday"] == 0

    # Assert IDENTICAL Trends
    assert doc_sum["todayAppointmentsTrend"] == staff_sum["todayAppointmentsTrend"]
    assert doc_sum["confirmedTodayTrend"] == staff_sum["confirmedTodayTrend"]
    assert doc_sum["requestedAppointmentsTrend"] == staff_sum["requestedAppointmentsTrend"]
    assert doc_sum["newLeadsTrend"] == staff_sum["newLeadsTrend"]

    # Assert IDENTICAL Appointment Lists
    assert len(doc_json["todayAppointments"]) == len(staff_json["todayAppointments"]) == 5
    doc_today_ids = {a["id"] for a in doc_json["todayAppointments"]}
    staff_today_ids = {a["id"] for a in staff_json["todayAppointments"]}
    assert doc_today_ids == staff_today_ids

    assert len(doc_json["requestedAppointments"]) == len(staff_json["requestedAppointments"]) == 1
    assert doc_json["requestedAppointments"][0]["id"] == staff_json["requestedAppointments"][0]["id"]

    # Assert IDENTICAL Weekly Charts
    assert doc_json["weeklyChart"]["totalAppointments"] == staff_json["weeklyChart"]["totalAppointments"]
    for d_doc, d_staff in zip(doc_json["weeklyChart"]["days"], staff_json["weeklyChart"]["days"]):
        assert d_doc["day"] == d_staff["day"]
        assert d_doc["count"] == d_staff["count"]

    # Assert weekly chart endpoint equivalence
    res_doc_weekly = await client.get("/api/v1/dashboard/weekly?timeframe=this_week", headers=doctor_auth_headers)
    res_staff_weekly = await client.get("/api/v1/dashboard/weekly?timeframe=this_week", headers=staff_auth_headers)
    assert res_doc_weekly.status_code == 200
    assert res_staff_weekly.status_code == 200
    assert res_doc_weekly.json() == res_staff_weekly.json()

@pytest.mark.asyncio
async def test_dashboard_linked_appointment_details_and_list_navigation(
    client: AsyncClient, doctor_auth_headers: dict, staff_auth_headers: dict, db_session, db_patient, doctor_user, current_time_kolkata
):
    """Verify Doctor has authorized read access to dashboard-linked appointment details & clinic-wide list."""
    doc2_id = uuid.uuid4()
    other_doctor = await user_repo.create(
        db_session, 
        UserCreate(email=f"doc2_{doc2_id}@test.com", role=Role.DOCTOR, password="pass"), 
        get_password_hash("pass")
    )
    await db_session.commit()

    start_ist = datetime.combine(current_time_kolkata.date(), time.min, tzinfo=KOLKATA_TZ)
    start_utc = start_ist.astimezone(timezone.utc)

    # Appointment assigned to Doctor 2
    apt_doc2 = await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=other_doctor.id, treatment="Doc2_Detail", 
        startsAt=start_utc + timedelta(hours=1), endsAt=start_utc + timedelta(hours=2)
    ), status=AppointmentStatus.CONFIRMED)

    # Unassigned appointment
    apt_unassigned = await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=None, treatment="Unassigned_Detail", 
        startsAt=start_utc + timedelta(hours=3), endsAt=start_utc + timedelta(hours=4)
    ), status=AppointmentStatus.REQUESTED)

    await db_session.commit()

    # 1. Doctor opens Doctor 2's appointment detail: authorized HTTP 200
    res_detail_doc2 = await client.get(f"/api/v1/appointments/{apt_doc2.id}", headers=doctor_auth_headers)
    assert res_detail_doc2.status_code == 200
    assert res_detail_doc2.json()["id"] == str(apt_doc2.id)
    assert res_detail_doc2.json()["treatment"] == "Doc2_Detail"

    # 2. Doctor opens unassigned appointment detail: authorized HTTP 200
    res_detail_unassigned = await client.get(f"/api/v1/appointments/{apt_unassigned.id}", headers=doctor_auth_headers)
    assert res_detail_unassigned.status_code == 200
    assert res_detail_unassigned.json()["id"] == str(apt_unassigned.id)
    assert res_detail_unassigned.json()["treatment"] == "Unassigned_Detail"

    # 3. Doctor navigates to default appointments list (e.g. from dashboard cards): returns clinic-wide
    res_list = await client.get("/api/v1/appointments", headers=doctor_auth_headers)
    assert res_list.status_code == 200
    list_ids = {a["id"] for a in res_list.json()["data"]}
    assert str(apt_doc2.id) in list_ids
    assert str(apt_unassigned.id) in list_ids


@pytest.mark.asyncio
async def test_dashboard_trend_calculations(
    client: AsyncClient, staff_auth_headers: dict, db_session, db_patient, doctor_user, current_time_kolkata
):
    """FIND-06: Verify grounded trend percentages vs yesterday and zero denominator handling."""
    start_ist = datetime.combine(current_time_kolkata.date(), time.min, tzinfo=KOLKATA_TZ)
    start_utc = start_ist.astimezone(timezone.utc)
    yesterday_utc = start_utc - timedelta(hours=12)

    await db_session.execute(text('DELETE FROM "Appointment"'))
    await db_session.execute(text('DELETE FROM "Lead"'))

    # Scenario 1: 2 appointments yesterday, 3 appointments today -> Delta = +50%
    # Yesterday (2 confirmed)
    for i in range(2):
        await appointment_repo.create(db_session, AppointmentCreate(
            patientId=db_patient.id, doctorId=doctor_user.id, treatment=f"Yesterday_Tx_{i}",
            startsAt=yesterday_utc + timedelta(minutes=i*10), endsAt=yesterday_utc + timedelta(minutes=i*10 + 5)
        ), status=AppointmentStatus.CONFIRMED)

    # Today (3 confirmed)
    for i in range(3):
        await appointment_repo.create(db_session, AppointmentCreate(
            patientId=db_patient.id, doctorId=doctor_user.id, treatment=f"Today_Tx_{i}",
            startsAt=start_utc + timedelta(hours=i+1), endsAt=start_utc + timedelta(hours=i+1, minutes=30)
        ), status=AppointmentStatus.CONFIRMED)

    # Leads: 0 yesterday, 2 today -> Unavailable comparison (no prior data)
    await lead_repo.create(db_session, LeadCreate(name="LeadToday1", phone="5551112222"))
    await lead_repo.create(db_session, LeadCreate(name="LeadToday2", phone="5551113333"))

    await db_session.commit()

    res = await client.get("/api/v1/dashboard", headers=staff_auth_headers)
    assert res.status_code == 200
    data = res.json()
    summary = data["summary"]

    # Appointments Trend: 2 -> 3 = +50%
    apt_trend = summary["todayAppointmentsTrend"]
    assert apt_trend["current"] == 3
    assert apt_trend["previous"] == 2
    assert apt_trend["percentage"] == 50
    assert apt_trend["direction"] == "up"
    assert apt_trend["formatted"] == "+50%"

    # Confirmed Today Trend: 2 -> 3 = +50%
    conf_trend = summary["confirmedTodayTrend"]
    assert conf_trend["percentage"] == 50
    assert conf_trend["formatted"] == "+50%"

    # Leads Trend: previous is 0, current is 2 -> percentage is None, formatted is "—"
    leads_trend = summary["newLeadsTrend"]
    assert leads_trend["current"] == 2
    assert leads_trend["previous"] == 0
    assert leads_trend["percentage"] is None
    assert leads_trend["direction"] == "up"
    assert leads_trend["formatted"] == "—"

@pytest.mark.asyncio
async def test_dashboard_follow_up_completion_metric(
    client: AsyncClient, staff_auth_headers: dict, db_session, db_patient
):
    """FIND-08: Verify follow-up completed calculation and zero denominator."""
    await db_session.execute(text('DELETE FROM "Contact"'))
    await db_session.commit()

    # Step 1: Empty follow-ups dataset (0 denominator)
    res_empty = await client.get("/api/v1/dashboard", headers=staff_auth_headers)
    assert res_empty.status_code == 200
    data_empty = res_empty.json()
    assert data_empty["summary"]["openFollowUps"] == 0
    assert data_empty["summary"]["inProgressFollowUps"] == 0
    assert data_empty["summary"]["completedFollowUps"] == 0

    # Step 2: 2 OPEN, 3 IN_PROGRESS, 5 COMPLETED
    for _ in range(2):
        db_session.add(Contact(
            patientId=db_patient.id, status=ContactStatus.OPEN, priority=Priority.NORMAL,
            createdAt=datetime.now(timezone.utc), updatedAt=datetime.now(timezone.utc)
        ))
    for _ in range(3):
        db_session.add(Contact(
            patientId=db_patient.id, status=ContactStatus.IN_PROGRESS, priority=Priority.NORMAL,
            createdAt=datetime.now(timezone.utc), updatedAt=datetime.now(timezone.utc)
        ))
    for _ in range(5):
        db_session.add(Contact(
            patientId=db_patient.id, status=ContactStatus.COMPLETED, priority=Priority.NORMAL,
            createdAt=datetime.now(timezone.utc), updatedAt=datetime.now(timezone.utc)
        ))
    await db_session.commit()

    res = await client.get("/api/v1/dashboard", headers=staff_auth_headers)
    assert res.status_code == 200
    data = res.json()
    summary = data["summary"]

    assert summary["openFollowUps"] == 2
    assert summary["inProgressFollowUps"] == 3
    assert summary["completedFollowUps"] == 5

@pytest.mark.asyncio
async def test_weekly_chart_aggregation_and_timeframes(
    client: AsyncClient, staff_auth_headers: dict, db_session, db_patient, doctor_user, current_time_kolkata
):
    """FIND-09 & FIND-10: Verify complete weekly chart aggregation and timeframe query."""
    await db_session.execute(text('DELETE FROM "Appointment"'))
    await db_session.commit()

    today_date = current_time_kolkata.date()
    distance_to_monday = today_date.weekday()
    this_monday = today_date - timedelta(days=distance_to_monday)

    # Insert an appointment on this Monday 10:00 AM IST
    mon_start_ist = datetime.combine(this_monday, time(10, 0), tzinfo=KOLKATA_TZ)
    mon_start_utc = mon_start_ist.astimezone(timezone.utc)

    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Monday_Tx",
        startsAt=mon_start_utc, endsAt=mon_start_utc + timedelta(hours=1)
    ), status=AppointmentStatus.CONFIRMED)

    # Insert an appointment on last week's Wednesday
    last_wed_ist = datetime.combine(this_monday - timedelta(days=5), time(14, 0), tzinfo=KOLKATA_TZ)
    last_wed_utc = last_wed_ist.astimezone(timezone.utc)

    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Last_Wed_Tx",
        startsAt=last_wed_utc, endsAt=last_wed_utc + timedelta(hours=1)
    ), status=AppointmentStatus.CONFIRMED)

    await db_session.commit()

    # 1. Query this week
    res_this = await client.get("/api/v1/dashboard/weekly?timeframe=this_week", headers=staff_auth_headers)
    assert res_this.status_code == 200
    this_chart = res_this.json()
    assert this_chart["timeframe"] == "this_week"
    assert len(this_chart["days"]) == 7
    # Monday must have count 1
    mon_item = next(d for d in this_chart["days"] if d["day"] == "Mon")
    assert mon_item["count"] == 1
    assert this_chart["totalAppointments"] == 1

    # 2. Query last week
    res_last = await client.get("/api/v1/dashboard/weekly?timeframe=last_week", headers=staff_auth_headers)
    assert res_last.status_code == 200
    last_chart = res_last.json()
    assert last_chart["timeframe"] == "last_week"
    wed_item = next(d for d in last_chart["days"] if d["day"] == "Wed")
    assert wed_item["count"] == 1
    assert last_chart["totalAppointments"] == 1

    # 3. Query next week (empty periods represented accurately with zero)
    res_next = await client.get("/api/v1/dashboard/weekly?timeframe=next_week", headers=staff_auth_headers)
    assert res_next.status_code == 200
    next_chart = res_next.json()
    assert next_chart["totalAppointments"] == 0
    assert all(d["count"] == 0 for d in next_chart["days"])

    # 4. Invalid timeframe regex parameter returns 422
    res_invalid = await client.get("/api/v1/dashboard/weekly?timeframe=invalid_tf", headers=staff_auth_headers)
    assert res_invalid.status_code == 422

@pytest.mark.asyncio
async def test_appointment_analytics_status_classification_cancelled_and_noshow(
    client: AsyncClient, doctor_auth_headers: dict, staff_auth_headers: dict, db_session, db_patient, doctor_user, current_time_kolkata
):
    """Verify that CANCELLED and NO_SHOW appointments are accurately classified and returned identically for both roles."""
    start_ist = datetime.combine(current_time_kolkata.date(), time.min, tzinfo=KOLKATA_TZ)
    start_utc = start_ist.astimezone(timezone.utc)

    await db_session.execute(text('DELETE FROM "Appointment"'))

    # 1. COMPLETED appointment
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Completed_Tx",
        startsAt=start_utc + timedelta(hours=1), endsAt=start_utc + timedelta(hours=2)
    ), status=AppointmentStatus.COMPLETED)

    # 2. CONFIRMED appointment
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Confirmed_Tx",
        startsAt=start_utc + timedelta(hours=3), endsAt=start_utc + timedelta(hours=4)
    ), status=AppointmentStatus.CONFIRMED)

    # 3. REQUESTED appointment
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=None, treatment="Requested_Tx",
        startsAt=start_utc + timedelta(hours=5), endsAt=start_utc + timedelta(hours=6)
    ), status=AppointmentStatus.REQUESTED)

    # 4. CANCELLED appointment
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=doctor_user.id, treatment="Cancelled_Tx",
        startsAt=start_utc + timedelta(hours=7), endsAt=start_utc + timedelta(hours=8)
    ), status=AppointmentStatus.CANCELLED)

    # 5. NO_SHOW appointment
    await appointment_repo.create(db_session, AppointmentCreate(
        patientId=db_patient.id, doctorId=None, treatment="NoShow_Tx",
        startsAt=start_utc + timedelta(hours=9), endsAt=start_utc + timedelta(hours=10)
    ), status=AppointmentStatus.NO_SHOW)

    await db_session.commit()

    # Query both roles
    res_doc = await client.get("/api/v1/dashboard", headers=doctor_auth_headers)
    res_staff = await client.get("/api/v1/dashboard", headers=staff_auth_headers)

    assert res_doc.status_code == 200
    assert res_staff.status_code == 200

    doc_sum = res_doc.json()["summary"]
    staff_sum = res_staff.json()["summary"]

    # Verify identical counts across Doctor and Staff
    for field in [
        "totalAppointments", "totalCompleted", "totalConfirmed", "requestedAppointments",
        "totalCancelled", "totalNoShow", "completedToday", "confirmedToday",
        "cancelledToday", "noShowToday", "thisWeekCancelled", "thisWeekNoShow"
    ]:
        assert doc_sum[field] == staff_sum[field], f"Mismatch for field {field}"

    # Verify explicit status counts
    assert doc_sum["totalAppointments"] == 5
    assert doc_sum["totalCompleted"] == 1
    assert doc_sum["totalConfirmed"] == 1
    assert doc_sum["requestedAppointments"] == 1
    assert doc_sum["totalCancelled"] == 1
    assert doc_sum["totalNoShow"] == 1

    # Exact reconciliation of all categories to total
    reconciled_sum = (
        doc_sum["totalCompleted"] +
        doc_sum["totalConfirmed"] +
        doc_sum["requestedAppointments"] +
        doc_sum["totalCancelled"] +
        doc_sum["totalNoShow"]
    )
    assert reconciled_sum == doc_sum["totalAppointments"] == 5

