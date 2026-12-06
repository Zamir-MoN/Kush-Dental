import pytest
from httpx import AsyncClient
import uuid
from datetime import datetime, timezone, timedelta
from app.models import NotificationType, Priority, AppointmentStatus
from app.repositories import patient_repo, family_repo, notification_repo, appointment_repo
from app.schemas.patient import PatientCreate
from app.schemas.appointment import AppointmentCreate, AppointmentUpdateStatus
from app.services import appointment_service

from app.utils.phone import canonicalize_phone

pytestmark = pytest.mark.asyncio

def make_test_phone():
    return f"+919{str(uuid.uuid4().int)[:9]}"

def make_test_email(prefix="pat"):
    return f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"

async def test_strict_notification_isolation_between_profiles(
    client: AsyncClient,
    staff_auth_headers: dict,
    doctor_user,
    db_session
):
    phone = make_test_phone()
    canon_phone = canonicalize_phone(phone)
    email_danish = make_test_email("danish")
    email_mem2 = make_test_email("mem2")
    email_mem3 = make_test_email("mem3")

    # Create Danish (Head), Member 2, and Member 3
    danish = await patient_repo.create(db_session, PatientCreate(
        fullName="Danish Head",
        phone=phone,
        email=email_danish
    ), is_family_head=True)
    fam = await family_repo.create(db_session, canonical_phone=canon_phone, head_patient_id=danish.id)
    danish.familyId = fam.id
    db_session.add(danish)

    member2 = await patient_repo.create(db_session, PatientCreate(
        fullName="Family Member Two",
        phone=phone,
        email=email_mem2
    ), family_id=fam.id, is_family_head=False)

    member3 = await patient_repo.create(db_session, PatientCreate(
        fullName="Family Member Three",
        phone=phone,
        email=email_mem3
    ), family_id=fam.id, is_family_head=False)
    await db_session.commit()

    # Activate family account
    await client.post(f"/api/v1/patients/{danish.id}/activate-account", headers=staff_auth_headers)

    # Create notifications:
    # 1 for Danish
    notif_danish = await notification_repo.create_patient_notification(
        db=db_session,
        patient_id=danish.id,
        type=NotificationType.APPOINTMENT,
        title="Danish Appointment Confirmed",
        message="Danish your appointment is confirmed.",
        idempotency_key=f"test-danish-{uuid.uuid4()}"
    )

    # 1 for Member 2
    notif_mem2 = await notification_repo.create_patient_notification(
        db=db_session,
        patient_id=member2.id,
        type=NotificationType.APPOINTMENT,
        title="Member 2 Cleaning Ready",
        message="Member 2 your teeth cleaning appointment is ready.",
        idempotency_key=f"test-mem2-{uuid.uuid4()}"
    )
    await db_session.commit()

    # Login to family account
    res_login = await client.post("/api/v1/patient-portal/auth/login", json={
        "email": email_danish,
        "password": canon_phone[-10:]
    })
    token = res_login.json()["access_token"]
    csrf_token = res_login.cookies.get("csrf_token")
    headers = {
        "Authorization": f"Bearer {token}",
        "x-csrf-token": csrf_token,
        "Cookie": f"csrf_token={csrf_token}"
    }

    # 1. Select Member 2 profile
    res_sel2 = await client.post("/api/v1/patient-portal/auth/select-profile", json={
        "patientId": str(member2.id)
    }, headers=headers)
    token_mem2 = res_sel2.json()["access_token"]
    headers_mem2 = {
        "Authorization": f"Bearer {token_mem2}",
        "x-csrf-token": csrf_token,
        "Cookie": f"csrf_token={csrf_token}"
    }

    # Member 2 fetches notifications: must see Member 2's notification ONLY!
    res_notif2 = await client.get("/api/v1/patient-portal/notifications", headers=headers_mem2)
    assert res_notif2.status_code == 200
    data2 = res_notif2.json()
    assert data2["total"] == 1
    assert data2["unreadCount"] == 1
    assert data2["data"][0]["id"] == str(notif_mem2.id)
    assert data2["data"][0]["title"] == "Member 2 Cleaning Ready"
    # Verify Danish's notification is NOT visible to Member 2
    assert all(n["id"] != str(notif_danish.id) for n in data2["data"])

    # Member 2 tries to mark Danish's notification as read -> 404 access denied
    res_hack = await client.patch(
        f"/api/v1/patient-portal/notifications/{notif_danish.id}/read",
        headers=headers_mem2
    )
    assert res_hack.status_code == 404

    # Member 2 marks own notification as read
    res_read = await client.patch(
        f"/api/v1/patient-portal/notifications/{notif_mem2.id}/read",
        headers=headers_mem2
    )
    assert res_read.status_code == 200
    assert res_read.json()["isRead"] is True

    # Member 2 unread count is now 0
    res_count2 = await client.get("/api/v1/patient-portal/notifications", headers=headers_mem2)
    assert res_count2.json()["unreadCount"] == 0

    # 2. Switch profile to Danish
    res_switch = await client.post("/api/v1/patient-portal/auth/select-profile", json={
        "patientId": str(danish.id)
    }, headers=headers_mem2)
    token_danish = res_switch.json()["access_token"]
    headers_danish = {
        "Authorization": f"Bearer {token_danish}",
        "x-csrf-token": csrf_token,
        "Cookie": f"csrf_token={csrf_token}"
    }

    # Danish fetches notifications: Danish sees Danish's notification ONLY, unread count is 1!
    res_notif_danish = await client.get("/api/v1/patient-portal/notifications", headers=headers_danish)
    assert res_notif_danish.status_code == 200
    data_danish = res_notif_danish.json()
    assert data_danish["total"] == 1
    assert data_danish["unreadCount"] == 1
    assert data_danish["data"][0]["id"] == str(notif_danish.id)
    assert data_danish["data"][0]["title"] == "Danish Appointment Confirmed"
    # Member 2's notification is NOT visible to Danish
    assert all(n["id"] != str(notif_mem2.id) for n in data_danish["data"])


async def test_appointment_lifecycle_generates_isolated_patient_notifications(
    doctor_user,
    db_session
):
    # Create patient
    p = await patient_repo.create(db_session, PatientCreate(
        fullName="Notification Flow Patient",
        phone=make_test_phone(),
        email=make_test_email("flow")
    ))
    await db_session.commit()

    now = datetime.now(timezone.utc)
    apt_in = AppointmentCreate(
        patientId=p.id,
        doctorId=doctor_user.id,
        treatment="Dental Implants",
        startsAt=now + timedelta(days=2),
        endsAt=now + timedelta(days=2, hours=1)
    )

    # 1. Create appointment -> triggers patient request notification
    apt = await appointment_service.create_appointment(db_session, apt_in, actor_id=doctor_user.id)
    await db_session.commit()

    notifs, total, unread = await notification_repo.get_patient_notifications(db_session, p.id)
    assert total >= 1
    assert any("request received" in n.title.lower() for n in notifs)

    # 2. Confirm appointment -> triggers patient confirmed notification
    await appointment_service.update_appointment_status(
        db_session,
        apt.id,
        AppointmentUpdateStatus(status=AppointmentStatus.CONFIRMED),
        actor_id=doctor_user.id
    )
    await db_session.commit()

    notifs, total, unread = await notification_repo.get_patient_notifications(db_session, p.id)
    assert any("confirmed" in n.title.lower() for n in notifs)

    # 3. Cancel appointment -> triggers patient cancelled notification with reason
    await appointment_service.update_appointment_status(
        db_session,
        apt.id,
        AppointmentUpdateStatus(status=AppointmentStatus.CANCELLED, cancellationReason="Patient emergency"),
        actor_id=doctor_user.id
    )
    await db_session.commit()

    notifs, total, unread = await notification_repo.get_patient_notifications(db_session, p.id)
    cancel_notif = next(n for n in notifs if "cancelled" in n.title.lower())
    assert "Patient emergency" in cancel_notif.message
