from datetime import datetime, timezone, timedelta
from app.models import Patient, LeadStatus
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from app.models import Lead, Contact, OutboxEvent, Priority, Source, ContactStatus, Appointment
import uuid

def get_unique_identifiers():
    raw_num = str(uuid.uuid4().int)[:8]
    phone = f"+9198{raw_num}"
    email = f"urgent_{uuid.uuid4().hex[:8]}@example.com"
    return phone, email

def get_urgent_headers(idempotency_key: str = None) -> dict:
    return {
        "Idempotency-Key": idempotency_key or str(uuid.uuid4()),
        "X-Forwarded-For": f"100.3.{(uuid.uuid4().int % 250) + 1}.{(uuid.uuid4().int % 250) + 1}"
    }

@pytest.mark.asyncio
async def test_urgent_visit_success(client: AsyncClient, db_session: AsyncSession):
    appts_before = (await db_session.execute(select(Appointment))).scalars().all()
    initial_appts_count = len(appts_before)

    unique_name = f"Urgent Patient {uuid.uuid4()}"
    phone, email = get_unique_identifiers()
    payload = {
        "name": unique_name,
        "phone": phone,
        "email": email,
        "problemDescription": "Severe tooth pain and swelling",
        "startedWhen": "Yesterday morning",
        "preferredContactMethod": "Phone call",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    
    headers = get_urgent_headers()
    response = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    
    assert response.status_code == 202
    assert response.json()["success"] is True
    
    # Check DB Lead
    leads = (await db_session.execute(select(Lead).where(Lead.name == unique_name))).scalars().all()
    print("LEADS SUCCESS:", [l.id for l in leads], [l.name for l in leads])
    assert len(leads) == 1
    lead = leads[0]
    assert lead.priority == Priority.URGENT
    assert lead.source == Source.URGENT_VISIT
    
    # Check DB Contact
    contacts = (await db_session.execute(select(Contact).where(Contact.leadId == lead.id))).scalars().all()
    assert len(contacts) == 1
    contact = contacts[0]
    assert contact.priority == Priority.URGENT
    assert contact.source == Source.URGENT_VISIT
    assert contact.status == ContactStatus.OPEN
    
    # Check NO Appointment
    appts_after = (await db_session.execute(select(Appointment))).scalars().all()
    assert len(appts_after) == initial_appts_count
    
    # Check Outbox Event
    outbox_events = (await db_session.execute(select(OutboxEvent).where(OutboxEvent.aggregateId == str(lead.id)))).scalars().all()
    assert len(outbox_events) == 1
    assert outbox_events[0].eventType == "urgent_visit_requested"

@pytest.mark.asyncio
async def test_urgent_visit_missing_captcha(client: AsyncClient, db_session: AsyncSession):
    payload = {
        "name": "Urgent Patient 2",
        "phone": "+1234567890",
        "email": "urgent@example.com",
        "problemDescription": "Severe tooth pain and swelling",
        "privacyConsent": True
    }
    headers = get_urgent_headers()
    
    response = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert response.status_code == 400
    assert "Human verification failed" in response.json()["detail"]
    
    leads = (await db_session.execute(select(Lead).where(Lead.name == "Urgent Patient 2"))).scalars().all()
    assert len(leads) == 0

@pytest.mark.asyncio
async def test_urgent_visit_honeypot(client: AsyncClient, db_session: AsyncSession):
    payload = {
        "name": "Bot Patient",
        "phone": "+1234567890",
        "email": "bot@example.com",
        "problemDescription": "Spam spam",
        "website_url": "http://spam.com",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    headers = get_urgent_headers()
    
    response = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert response.status_code == 202
    
    leads = (await db_session.execute(select(Lead).where(Lead.name == "Bot Patient"))).scalars().all()
    assert len(leads) == 0

@pytest.mark.asyncio
async def test_urgent_visit_idempotency(client: AsyncClient, db_session: AsyncSession):
    unique_name = f"Idempotent {uuid.uuid4()}"
    unique_phone = f"+123{uuid.uuid4().int % 1000000000:09d}"
    payload = {
        "name": unique_name,
        "phone": unique_phone,
        "email": f"idemp_{uuid.uuid4().hex[:6]}@example.com",
        "problemDescription": "Toothache",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    idem_key = str(uuid.uuid4())
    headers = get_urgent_headers(idempotency_key=idem_key)
    
    res1 = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert res1.status_code == 202
    
    res2 = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert res2.status_code == 202
    
    leads = (await db_session.execute(select(Lead).where(Lead.name == unique_name))).scalars().all()
    print("LEADS IDEMPOTENCY:", [l.id for l in leads], [l.name for l in leads])
    assert len(leads) == 1

@pytest.mark.asyncio
async def test_urgent_visit_missing_privacy_consent_rejected(client: AsyncClient):
    payload = {
        "name": "No Consent",
        "phone": "+1234567890",
        "email": "noconsent@example.com",
        "problemDescription": "Toothache",
        "captcha_token": "1x00000000000000000000AA"
    }
    headers = get_urgent_headers()
    res = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert res.status_code == 422

@pytest.mark.asyncio
async def test_urgent_visit_null_privacy_consent_rejected(client: AsyncClient):
    payload = {
        "name": "Null Consent",
        "phone": "+1234567890",
        "email": "nullconsent@example.com",
        "problemDescription": "Toothache",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": None
    }
    headers = get_urgent_headers()
    res = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert res.status_code == 422

@pytest.mark.asyncio
async def test_urgent_visit_false_privacy_consent_rejected(client: AsyncClient):
    payload = {
        "name": "False Consent",
        "phone": "+1234567890",
        "email": "falseconsent@example.com",
        "problemDescription": "Toothache",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": False
    }
    headers = get_urgent_headers()
    res = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert res.status_code == 422


def get_unique_identifiers():
    raw_num = str(uuid.uuid4().int)[:8]
    phone = f"+9198{raw_num}"
    email = f"urgent_{uuid.uuid4().hex[:8]}@example.com"
    return phone, email


@pytest.mark.asyncio
async def test_urgent_visit_links_to_existing_patient_exact_match(
    client: AsyncClient,
    db_session: AsyncSession,
    staff_auth_headers: dict
):
    phone, email = get_unique_identifiers()
    now = datetime.now(timezone.utc)
    patient_name = f"Existing Patient {uuid.uuid4().hex[:6]}"

    patient = Patient(
        fullName=patient_name,
        phone=phone,
        email=email,
        displayId=f"P-{uuid.uuid4().hex[:6]}",
        updatedAt=now
    )
    db_session.add(patient)
    await db_session.commit()

    urgent_payload = {
        "name": patient_name,
        "phone": phone,
        "email": email,
        "problemDescription": "Acute toothache matching existing record",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    res = await client.post("/api/v1/public/urgent-visits", json=urgent_payload, headers=get_urgent_headers())
    assert res.status_code == 202

    lead = (await db_session.execute(select(Lead).where(Lead.phone == phone))).scalar_one()
    assert lead.status == LeadStatus.CONVERTED

    contact = (await db_session.execute(select(Contact).where(Contact.leadId == lead.id))).scalar_one()
    assert contact.patientId == patient.id

    contacts_res = await client.get("/api/v1/contacts?source=URGENT_VISIT", headers=staff_auth_headers)
    assert contacts_res.status_code == 200
    items = contacts_res.json()["data"]
    matched = [c for c in items if c["id"] == str(contact.id)]
    assert len(matched) == 1
    item = matched[0]
    assert item["patient"] is not None
    assert item["patient"]["fullName"] == patient_name
    assert item["patient"]["phone"] == phone


@pytest.mark.asyncio
async def test_urgent_visit_does_not_link_to_different_name_same_phone(
    client: AsyncClient,
    db_session: AsyncSession,
    staff_auth_headers: dict
):
    phone, email = get_unique_identifiers()
    now = datetime.now(timezone.utc)

    primary_patient = Patient(
        fullName="Father Doe",
        phone=phone,
        email=email,
        displayId=f"P-{uuid.uuid4().hex[:6]}",
        updatedAt=now
    )
    db_session.add(primary_patient)
    await db_session.commit()

    child_name = f"Child Doe {uuid.uuid4().hex[:6]}"
    urgent_payload = {
        "name": child_name,
        "phone": phone,
        "email": email,
        "problemDescription": "Knocked out tooth during sports",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    res = await client.post("/api/v1/public/urgent-visits", json=urgent_payload, headers=get_urgent_headers())
    assert res.status_code == 202

    lead = (await db_session.execute(select(Lead).where(Lead.name == child_name))).scalar_one()
    assert lead.status == LeadStatus.NEW

    contact = (await db_session.execute(select(Contact).where(Contact.leadId == lead.id))).scalar_one()
    assert contact.patientId is None

    contacts_res = await client.get("/api/v1/contacts?source=URGENT_VISIT", headers=staff_auth_headers)
    assert contacts_res.status_code == 200
    items = contacts_res.json()["data"]
    matched = [c for c in items if c["id"] == str(contact.id)]
    assert len(matched) == 1
    item = matched[0]
    assert item["patient"] is None
    assert item["lead"] is not None
    assert item["lead"]["name"] == child_name
    assert item["lead"]["phone"] == phone


@pytest.mark.asyncio
async def test_urgent_visit_soft_deleted_patient_not_linked_or_joined(
    client: AsyncClient,
    db_session: AsyncSession,
    staff_auth_headers: dict
):
    phone, email = get_unique_identifiers()
    now = datetime.now(timezone.utc)
    patient_name = f"Deleted Patient {uuid.uuid4().hex[:6]}"

    deleted_patient = Patient(
        fullName=patient_name,
        phone=phone,
        email=email,
        displayId=f"P-{uuid.uuid4().hex[:6]}",
        deletedAt=now - timedelta(days=1),
        updatedAt=now
    )
    db_session.add(deleted_patient)
    await db_session.commit()

    urgent_payload = {
        "name": patient_name,
        "phone": phone,
        "email": email,
        "problemDescription": "Severe pain",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    res = await client.post("/api/v1/public/urgent-visits", json=urgent_payload, headers=get_urgent_headers())
    assert res.status_code == 202

    lead = (await db_session.execute(select(Lead).where(Lead.name == patient_name))).scalar_one()
    contact = (await db_session.execute(select(Contact).where(Contact.leadId == lead.id))).scalar_one()
    assert contact.patientId is None
    assert lead.status == LeadStatus.NEW

    contacts_res = await client.get("/api/v1/contacts?source=URGENT_VISIT", headers=staff_auth_headers)
    assert contacts_res.status_code == 200
    items = contacts_res.json()["data"]
    matched = [c for c in items if c["id"] == str(contact.id)]
    assert len(matched) == 1
    item = matched[0]
    assert item["patient"] is None
    assert item["lead"]["name"] == patient_name
