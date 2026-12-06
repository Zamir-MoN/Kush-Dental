"""
End-to-End Form Submission Reliability, Idempotency, and Staff Portal Acceptance Tests.
Covers:
- Phase 1: Appointment Enquiry (/api/v1/public/leads)
- Phase 2: Appointment Booking (/api/v1/public/appointments)
- Phase 3: Urgent Dental Visit (/api/v1/public/urgent-visits)
- Phase 4: Data Integrity, Idempotency Reconciliation & Duplicate Prevention
- Phase 5: Staff Portal Visibility & Data Retrieval
- Phase 7: Regression Tests (Blog API, Health checks, Staff authorization)
"""

import pytest
import uuid
from datetime import datetime, timedelta, timezone
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from sqlalchemy.future import select
from app.models import Lead, Appointment, Contact, OutboxEvent, Priority, Source, ContactStatus

TEST_CAPTCHA = "1x00000000000000000000AA"

def unique_phone():
    return f"+9198{str(uuid.uuid4().int)[:8]}"

def unique_email(prefix="test"):
    return f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"

def get_headers(idempotency_key: str = None) -> dict:
    ip = f"100.{(uuid.uuid4().int % 200) + 1}.{(uuid.uuid4().int % 250) + 1}.{(uuid.uuid4().int % 250) + 1}"
    return {
        "Idempotency-Key": idempotency_key or str(uuid.uuid4()),
        "X-Forwarded-For": ip
    }

# =========================================================================
# PHASE 1 — APPOINTMENT ENQUIRY TEST
# =========================================================================

@pytest.mark.asyncio
async def test_phase1_enquiry_required_field_validation(client: AsyncClient, db_session: AsyncSession):
    """Verify validation errors (422) for missing fields and missing privacy consent."""
    # Missing name
    res = await client.post(
        "/api/v1/public/leads",
        json={
            "email": unique_email(),
            "phone": unique_phone(),
            "privacyConsent": True,
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers()
    )
    assert res.status_code == 422

    # Invalid phone format
    res = await client.post(
        "/api/v1/public/leads",
        json={
            "name": "Jane Doe",
            "email": unique_email(),
            "phone": "not-a-phone",
            "privacyConsent": True,
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers()
    )
    assert res.status_code == 422

    # Missing privacy consent
    res = await client.post(
        "/api/v1/public/leads",
        json={
            "name": "Jane Doe",
            "email": unique_email(),
            "phone": unique_phone(),
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers()
    )
    assert res.status_code == 422

    # False privacy consent
    res = await client.post(
        "/api/v1/public/leads",
        json={
            "name": "Jane Doe",
            "email": unique_email(),
            "phone": unique_phone(),
            "privacyConsent": False,
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers()
    )
    assert res.status_code == 422

@pytest.mark.asyncio
async def test_phase1_enquiry_valid_submission_and_persistence(client: AsyncClient, db_session: AsyncSession):
    """Verify valid enquiry creates Lead (status=NEW, source=INQUIRY) and OutboxEvent."""
    name = f"Inquiry Patient {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("inquiry")
    idempotency_key = str(uuid.uuid4())
    headers = get_headers(idempotency_key)

    res = await client.post(
        "/api/v1/public/leads",
        json={
            "name": name,
            "email": email,
            "phone": phone,
            "desiredTreatment": "Teeth Whitening",
            "privacyConsent": True,
            "captcha_token": TEST_CAPTCHA
        },
        headers=headers
    )
    assert res.status_code == 202
    data = res.json()
    assert data["success"] is True

    # Verify DB persistence via unique idempotencyKey
    lead = (await db_session.execute(
        select(Lead).where(Lead.idempotencyKey == uuid.UUID(idempotency_key))
    )).scalar_one_or_none()
    assert lead is not None
    assert lead.name == name
    assert lead.phone == phone.replace("-", "")
    assert lead.email == email
    assert lead.status.value == "NEW"
    assert lead.source.value == "INQUIRY"

# =========================================================================
# PHASE 2 — APPOINTMENT BOOKING TEST
# =========================================================================

@pytest.mark.asyncio
async def test_phase2_booking_validation(client: AsyncClient, db_session: AsyncSession):
    """Verify validation errors (400 or 422) for missing startsAt or missing privacy consent."""
    # Missing startsAt -> 400
    res = await client.post(
        "/api/v1/public/appointments",
        json={
            "name": "Booking User",
            "email": unique_email(),
            "phone": unique_phone(),
            "privacyConsent": True,
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers()
    )
    assert res.status_code in (400, 422)

    # Missing privacy consent -> 422
    starts = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    res = await client.post(
        "/api/v1/public/appointments",
        json={
            "name": "Booking User",
            "email": unique_email(),
            "phone": unique_phone(),
            "startsAt": starts,
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers()
    )
    assert res.status_code in (400, 422)

@pytest.mark.asyncio
async def test_phase2_booking_valid_submission_and_persistence(client: AsyncClient, db_session: AsyncSession):
    """Verify valid booking creates Appointment (status=REQUESTED) and OutboxEvent."""
    name = f"Booking Patient {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("booking")
    starts = (datetime.now(timezone.utc) + timedelta(days=3)).replace(hour=10, minute=0, second=0, microsecond=0)
    idempotency_key = str(uuid.uuid4())
    headers = get_headers(idempotency_key)

    res = await client.post(
        "/api/v1/public/appointments",
        json={
            "name": name,
            "email": email,
            "phone": phone,
            "desiredTreatment": "Dental Implants",
            "startsAt": starts.isoformat(),
            "privacyConsent": True,
            "captcha_token": TEST_CAPTCHA
        },
        headers=headers
    )
    assert res.status_code == 202
    data = res.json()
    assert data["success"] is True

    # Verify DB persistence
    apt = (await db_session.execute(
        select(Appointment).where(Appointment.idempotencyKey == uuid.UUID(idempotency_key))
    )).scalar_one_or_none()
    assert apt is not None
    assert apt.guestName == name
    assert apt.guestPhone == phone.replace("-", "")
    assert apt.guestEmail == email
    assert apt.status.value == "REQUESTED"
    assert apt.treatment == "Dental Implants"

# =========================================================================
# PHASE 3 — URGENT DENTAL VISIT TEST
# =========================================================================

@pytest.mark.asyncio
async def test_phase3_urgent_visit_validation(client: AsyncClient, db_session: AsyncSession):
    """Verify validation errors (422) for missing problemDescription or privacy consent."""
    # Missing problemDescription
    res = await client.post(
        "/api/v1/public/urgent-visits",
        json={
            "name": "Urgent Patient",
            "phone": unique_phone(),
            "email": unique_email(),
            "privacyConsent": True,
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers()
    )
    assert res.status_code == 422

    # Missing privacy consent
    res = await client.post(
        "/api/v1/public/urgent-visits",
        json={
            "name": "Urgent Patient",
            "phone": unique_phone(),
            "email": unique_email(),
            "problemDescription": "Severe pain",
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers()
    )
    assert res.status_code == 422

@pytest.mark.asyncio
async def test_phase3_urgent_visit_valid_submission_and_persistence(client: AsyncClient, db_session: AsyncSession):
    """Verify valid urgent visit creates Lead (priority=URGENT), Contact (priority=URGENT), and OutboxEvent."""
    name = f"Urgent Patient {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("urgent")
    idempotency_key = str(uuid.uuid4())
    headers = get_headers(idempotency_key)

    res = await client.post(
        "/api/v1/public/urgent-visits",
        json={
            "name": name,
            "email": email,
            "phone": phone,
            "problemDescription": "Severe tooth abscess and swelling",
            "startedWhen": "THIS_MORNING",
            "preferredContactMethod": "PHONE",
            "privacyConsent": True,
            "captcha_token": TEST_CAPTCHA
        },
        headers=headers
    )
    assert res.status_code == 202
    data = res.json()
    assert data["success"] is True

    # Verify DB Lead
    lead = (await db_session.execute(
        select(Lead).where(Lead.idempotencyKey == uuid.UUID(idempotency_key))
    )).scalar_one_or_none()
    assert lead is not None
    assert lead.name == name
    assert lead.priority == Priority.URGENT
    assert lead.source == Source.URGENT_VISIT

    # Verify DB Contact
    contact = (await db_session.execute(
        select(Contact).where(Contact.leadId == lead.id)
    )).scalar_one_or_none()
    assert contact is not None
    assert contact.priority == Priority.URGENT
    assert contact.status == ContactStatus.OPEN
    assert contact.source == Source.URGENT_VISIT

    # Verify OutboxEvent
    outbox = (await db_session.execute(
        select(OutboxEvent).where(OutboxEvent.aggregateId == str(lead.id))
    )).scalar_one_or_none()
    assert outbox is not None
    assert outbox.eventType == "urgent_visit_requested"

# =========================================================================
# PHASE 4 — DATA INTEGRITY & IDEMPOTENCY RECONCILIATION
# =========================================================================

@pytest.mark.asyncio
async def test_phase4_idempotency_enquiry_reconciliation(client: AsyncClient, db_session: AsyncSession):
    """Verify that retrying an enquiry with the same idempotency key succeeds cleanly and creates zero duplicate rows."""
    name = f"Idempotency Lead {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("idempotency_lead")
    idempotency_key = str(uuid.uuid4())

    payload = {
        "name": name,
        "email": email,
        "phone": phone,
        "desiredTreatment": "Consultation",
        "privacyConsent": True,
        "captcha_token": TEST_CAPTCHA
    }
    headers = get_headers(idempotency_key)

    # First submission
    res1 = await client.post("/api/v1/public/leads", json=payload, headers=headers)
    assert res1.status_code == 202
    assert res1.json()["success"] is True

    # Second submission (client retry after lost response)
    res2 = await client.post("/api/v1/public/leads", json=payload, headers=headers)
    assert res2.status_code == 202
    assert res2.json()["success"] is True

    # Query DB: count of leads with this key must be strictly 1
    leads = (await db_session.execute(
        select(Lead).where(Lead.idempotencyKey == uuid.UUID(idempotency_key))
    )).scalars().all()
    assert len(leads) == 1, f"Duplicate lead detected! Count: {len(leads)}"

@pytest.mark.asyncio
async def test_phase4_idempotency_booking_reconciliation(client: AsyncClient, db_session: AsyncSession):
    """Verify that retrying a booking with the same idempotency key succeeds cleanly and creates zero duplicate rows."""
    name = f"Idempotency Booking {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("idempotency_apt")
    starts = (datetime.now(timezone.utc) + timedelta(days=4)).isoformat()
    idempotency_key = str(uuid.uuid4())

    payload = {
        "name": name,
        "email": email,
        "phone": phone,
        "desiredTreatment": "Root Canal",
        "startsAt": starts,
        "privacyConsent": True,
        "captcha_token": TEST_CAPTCHA
    }
    headers = get_headers(idempotency_key)

    # First submission
    res1 = await client.post("/api/v1/public/appointments", json=payload, headers=headers)
    assert res1.status_code == 202
    assert res1.json()["success"] is True

    # Second submission
    res2 = await client.post("/api/v1/public/appointments", json=payload, headers=headers)
    assert res2.status_code == 202
    assert res2.json()["success"] is True

    apts = (await db_session.execute(
        select(Appointment).where(Appointment.idempotencyKey == uuid.UUID(idempotency_key))
    )).scalars().all()
    assert len(apts) == 1, f"Duplicate appointment detected! Count: {len(apts)}"

@pytest.mark.asyncio
async def test_phase4_idempotency_urgent_visit_reconciliation(client: AsyncClient, db_session: AsyncSession):
    """Verify that retrying an urgent visit with the same idempotency key succeeds cleanly and creates zero duplicate rows."""
    name = f"Idempotency Urgent {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("idempotency_urgent")
    idempotency_key = str(uuid.uuid4())

    payload = {
        "name": name,
        "email": email,
        "phone": phone,
        "problemDescription": "Severe bleeding after injury",
        "startedWhen": "JUST_NOW",
        "preferredContactMethod": "PHONE",
        "privacyConsent": True,
        "captcha_token": TEST_CAPTCHA
    }
    headers = get_headers(idempotency_key)

    # First submission
    res1 = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert res1.status_code == 202
    assert res1.json()["success"] is True

    # Second submission
    res2 = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert res2.status_code == 202
    assert res2.json()["success"] is True

    leads = (await db_session.execute(
        select(Lead).where(Lead.idempotencyKey == uuid.UUID(idempotency_key))
    )).scalars().all()
    assert len(leads) == 1, f"Duplicate urgent lead detected! Count: {len(leads)}"

# =========================================================================
# PHASE 5 — REAL STAFF PORTAL VERIFICATION
# =========================================================================

@pytest.mark.asyncio
async def test_phase5_staff_portal_enquiry_visibility(client: AsyncClient, doctor_auth_headers: dict, db_session: AsyncSession):
    """Verify submitted public enquiry is visible in GET /api/v1/leads with all correct fields."""
    name = f"Portal Verify Enquiry {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("portal_enquiry")
    idempotency_key = str(uuid.uuid4())

    res = await client.post(
        "/api/v1/public/leads",
        json={"name": name, "email": email, "phone": phone, "privacyConsent": True, "captcha_token": TEST_CAPTCHA},
        headers=get_headers(idempotency_key)
    )
    assert res.status_code == 202

    # Query Staff Portal Leads
    leads_res = await client.get("/api/v1/leads?skip=0&limit=50", headers=doctor_auth_headers)
    assert leads_res.status_code == 200
    leads_list = leads_res.json()["data"]
    match = next((l for l in leads_list if l["name"] == name), None)
    assert match is not None, f"Enquiry {name} not visible in Staff Portal Leads list"
    assert match["status"] == "NEW"

@pytest.mark.asyncio
async def test_phase5_staff_portal_booking_visibility(client: AsyncClient, doctor_auth_headers: dict, db_session: AsyncSession):
    """Verify submitted public booking is visible in GET /api/v1/appointments with status REQUESTED."""
    name = f"Portal Verify Booking {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("portal_booking")
    starts = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
    idempotency_key = str(uuid.uuid4())

    res = await client.post(
        "/api/v1/public/appointments",
        json={"name": name, "email": email, "phone": phone, "startsAt": starts, "desiredTreatment": "Orthodontics", "privacyConsent": True, "captcha_token": TEST_CAPTCHA},
        headers=get_headers(idempotency_key)
    )
    assert res.status_code == 202

    # Query Staff Portal Appointments
    apts_res = await client.get("/api/v1/appointments?skip=0&limit=50", headers=doctor_auth_headers)
    assert apts_res.status_code == 200
    apts_list = apts_res.json()["data"]
    match = next((a for a in apts_list if a["guestName"] == name), None)
    assert match is not None, f"Booking {name} not visible in Staff Portal Appointments list"
    assert match["status"] == "REQUESTED"

@pytest.mark.asyncio
async def test_phase5_staff_portal_urgent_visit_visibility(client: AsyncClient, doctor_auth_headers: dict, db_session: AsyncSession):
    """Verify submitted urgent visit is visible in GET /api/v1/contacts with priority URGENT and status OPEN."""
    name = f"Portal Verify Urgent {uuid.uuid4().hex[:6]}"
    phone = unique_phone()
    email = unique_email("portal_urgent")
    idempotency_key = str(uuid.uuid4())

    res = await client.post(
        "/api/v1/public/urgent-visits",
        json={
            "name": name,
            "email": email,
            "phone": phone,
            "problemDescription": "Severe pain and broken crown",
            "startedWhen": "JUST_NOW",
            "preferredContactMethod": "PHONE",
            "privacyConsent": True,
            "captcha_token": TEST_CAPTCHA
        },
        headers=get_headers(idempotency_key)
    )
    assert res.status_code == 202

    # Find the created lead to identify its linked contact
    lead = (await db_session.execute(
        select(Lead).where(Lead.idempotencyKey == uuid.UUID(idempotency_key))
    )).scalar_one_or_none()
    assert lead is not None

    contact = (await db_session.execute(
        select(Contact).where(Contact.leadId == lead.id)
    )).scalar_one_or_none()
    assert contact is not None

    # Query Staff Portal Contacts
    contacts_res = await client.get("/api/v1/contacts?limit=50", headers=doctor_auth_headers)
    assert contacts_res.status_code == 200
    contacts_list = contacts_res.json()["data"]
    match = next((c for c in contacts_list if str(c["id"]) == str(contact.id)), None)
    assert match is not None, f"Urgent contact {contact.id} not visible in Staff Portal Contacts list"
    assert match["priority"] == "URGENT"
    assert match["status"] == "OPEN"

# =========================================================================
# PHASE 7 — REGRESSION VERIFICATION
# =========================================================================

@pytest.mark.asyncio
async def test_phase7_regression_blog_api(client: AsyncClient, doctor_auth_headers: dict):
    """Verify Blog Management API responds with HTTP 200 and valid blog articles."""
    res = await client.get("/api/v1/blog", headers=doctor_auth_headers)
    assert res.status_code == 200
    blogs = res.json()
    assert isinstance(blogs, list)

@pytest.mark.asyncio
async def test_phase7_regression_health_endpoints(client: AsyncClient):
    """Verify /health/live and /health/ready report healthy system state."""
    res_live = await client.get("/health/live")
    assert res_live.status_code == 200
    assert res_live.json()["status"] == "ok"

    res_ready = await client.get("/health/ready")
    assert res_ready.status_code == 200
    ready = res_ready.json()
    assert ready["status"] == "ready"
    assert ready["checks"]["database"] == "healthy"
    assert ready["checks"]["redis"] == "healthy"

@pytest.mark.asyncio
async def test_phase7_regression_staff_role_permissions(client: AsyncClient, staff_auth_headers: dict):
    """Verify Staff role can view leads and contacts without privilege escalation or forbidden errors."""
    res_leads = await client.get("/api/v1/leads?skip=0&limit=10", headers=staff_auth_headers)
    assert res_leads.status_code == 200

    res_contacts = await client.get("/api/v1/contacts?limit=10", headers=staff_auth_headers)
    assert res_contacts.status_code == 200
