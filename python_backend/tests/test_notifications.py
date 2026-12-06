import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
import uuid
from datetime import datetime, timezone, timedelta
from app.models import Notification, NotificationType, Priority, Role, User
from app.services import notification_service

@pytest.mark.asyncio
async def test_appointment_request_creates_notification(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict,
    staff_user: User,
    staff_auth_headers: dict
):
    # 1. Submit a public appointment request
    unique_name = f"Patient {uuid.uuid4()}"
    starts_at = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    payload = {
        "name": unique_name,
        "phone": "+919876543210",
        "email": "booking@example.com",
        "desiredTreatment": "Dental Implants",
        "startsAt": starts_at,
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    headers = {"Idempotency-Key": str(uuid.uuid4())}
    resp = await client.post("/api/v1/public/appointments", json=payload, headers=headers)
    assert resp.status_code == 202

    # 2. Check that the notification was generated for staff_user (triage queue)
    staff_notif_resp = await client.get("/api/v1/notifications?tab=ALL", headers=staff_auth_headers)
    assert staff_notif_resp.status_code == 200
    staff_data = staff_notif_resp.json()
    assert staff_data["total"] >= 1
    
    matching_staff = [n for n in staff_data["data"] if unique_name in n["message"]]
    assert len(matching_staff) == 1
    notif = matching_staff[0]
    assert notif["type"] == "APPOINTMENT"
    assert notif["title"] == "New Appointment Request"
    assert notif["isRead"] is False

    # 3. Check that the unassigned public request is NOT sent to doctor_user
    doc_notif_resp = await client.get("/api/v1/notifications?tab=ALL", headers=doctor_auth_headers)
    assert doc_notif_resp.status_code == 200
    matching_doc = [n for n in doc_notif_resp.json()["data"] if unique_name in n["message"]]
    assert len(matching_doc) == 0

@pytest.mark.asyncio
async def test_urgent_visit_creates_urgent_notification(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict
):
    unique_name = f"Urgent {uuid.uuid4()}"
    raw_num = str(uuid.uuid4().int)[:8]
    payload = {
        "name": unique_name,
        "phone": f"+9198{raw_num}",
        "email": f"urgent_{uuid.uuid4().hex[:6]}@example.com",
        "problemDescription": "Acute tooth throbbing pain",
        "startedWhen": "1 hour ago",
        "preferredContactMethod": "Phone call",
        "captcha_token": "1x00000000000000000000AA",
        "privacyConsent": True
    }
    headers = {"Idempotency-Key": str(uuid.uuid4())}
    resp = await client.post("/api/v1/public/urgent-visits", json=payload, headers=headers)
    assert resp.status_code == 202

    # Query urgent notifications
    notif_resp = await client.get("/api/v1/notifications?tab=URGENT", headers=doctor_auth_headers)
    assert notif_resp.status_code == 200
    data = notif_resp.json()
    matching = [n for n in data["data"] if unique_name in n["message"]]
    assert len(matching) == 1
    notif = matching[0]
    assert notif["type"] == "URGENT"
    assert notif["priority"] == "URGENT"
    assert notif["link"] == "/staff/urgent-visits"

@pytest.mark.asyncio
async def test_duplicate_events_prevented_by_idempotency_key(
    db_session: AsyncSession,
    doctor_user: User
):
    event_key = f"test-event-{uuid.uuid4()}"
    
    # First notification creation
    notif1 = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.LEAD,
        title="Test Lead",
        message="Test message",
        event_key=event_key
    )
    await db_session.commit()
    assert notif1 is not None

    # Second notification creation with same event_key
    notif2 = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.LEAD,
        title="Test Lead",
        message="Test message",
        event_key=event_key
    )
    await db_session.commit()

    # Must return the existing record without creating a second record
    assert notif1.id == notif2.id

    # Verify database has exactly 1 record for this idempotencyKey
    res = await db_session.execute(
        select(Notification).where(Notification.idempotencyKey == f"{event_key}:{doctor_user.id}")
    )
    rows = res.scalars().all()
    assert len(rows) == 1

@pytest.mark.asyncio
async def test_read_status_persists_across_fetches(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict
):
    # Create an unread notification
    notif = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.APPOINTMENT,
        title="Test Appointment",
        message="Please review"
    )
    await db_session.commit()
    notif_id = str(notif.id)

    # Verify it is initially unread
    get_resp1 = await client.get("/api/v1/notifications?tab=UNREAD", headers=doctor_auth_headers)
    assert any(n["id"] == notif_id for n in get_resp1.json()["data"])

    # Mark as read
    patch_resp = await client.patch(f"/api/v1/notifications/{notif_id}/read", headers=doctor_auth_headers)
    assert patch_resp.status_code == 200
    assert patch_resp.json()["isRead"] is True
    assert patch_resp.json()["readAt"] is not None

    # Fresh fetch in UNREAD tab: must no longer appear
    get_resp2 = await client.get("/api/v1/notifications?tab=UNREAD", headers=doctor_auth_headers)
    assert not any(n["id"] == notif_id for n in get_resp2.json()["data"])

    # Fresh fetch in ALL tab: must be isRead == True
    get_resp3 = await client.get("/api/v1/notifications?tab=ALL", headers=doctor_auth_headers)
    target = next(n for n in get_resp3.json()["data"] if n["id"] == notif_id)
    assert target["isRead"] is True

@pytest.mark.asyncio
async def test_mark_all_as_read_scoped_to_current_user(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict,
    staff_user: User,
    staff_auth_headers: dict
):
    # Create notification for doctor
    doc_notif = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.LEAD,
        title="Doc Lead",
        message="For Doctor"
    )
    # Create notification for staff
    staff_notif = await notification_service.notify_user(
        db=db_session,
        user_id=staff_user.id,
        type=NotificationType.LEAD,
        title="Staff Lead",
        message="For Staff"
    )
    await db_session.commit()

    # Doctor marks all as read
    resp = await client.post("/api/v1/notifications/read-all", headers=doctor_auth_headers)
    assert resp.status_code == 200
    assert resp.json()["success"] is True

    # Doctor's unread count should be 0
    doc_unread = await client.get("/api/v1/notifications/unread-count", headers=doctor_auth_headers)
    assert doc_unread.json()["unreadCount"] == 0

    # Staff's notification MUST still be unread!
    staff_unread = await client.get("/api/v1/notifications/unread-count", headers=staff_auth_headers)
    assert staff_unread.json()["unreadCount"] >= 1

    staff_all = await client.get("/api/v1/notifications?tab=UNREAD", headers=staff_auth_headers)
    assert any(n["id"] == str(staff_notif.id) for n in staff_all.json()["data"])

@pytest.mark.asyncio
async def test_cross_user_isolation_blocks_unauthorized_access(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict,
    staff_user: User,
    staff_auth_headers: dict
):
    # Notification belonging to doctor
    doc_notif = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.APPOINTMENT,
        title="Private Doctor Notif",
        message="Doc only"
    )
    await db_session.commit()
    notif_id = str(doc_notif.id)

    # Staff attempts to mark Doctor's notification as read
    staff_read_attempt = await client.patch(
        f"/api/v1/notifications/{notif_id}/read",
        headers=staff_auth_headers
    )
    # Must fail with 404 (or 403) so staff cannot modify or learn about doctor's private records
    assert staff_read_attempt.status_code == 404

    # Staff attempts to dismiss Doctor's notification
    staff_dismiss_attempt = await client.patch(
        f"/api/v1/notifications/{notif_id}/dismiss",
        headers=staff_auth_headers
    )
    assert staff_dismiss_attempt.status_code == 404

@pytest.mark.asyncio
async def test_dismiss_removes_from_active_list(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict
):
    notif = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.SYSTEM,
        title="Maintenance Notice",
        message="System update"
    )
    await db_session.commit()
    notif_id = str(notif.id)

    # Dismiss notification
    dismiss_resp = await client.patch(
        f"/api/v1/notifications/{notif_id}/dismiss",
        headers=doctor_auth_headers
    )
    assert dismiss_resp.status_code == 200
    assert dismiss_resp.json()["isDismissed"] is True

    # Must no longer appear in list
    list_resp = await client.get("/api/v1/notifications?tab=ALL", headers=doctor_auth_headers)
    assert not any(n["id"] == notif_id for n in list_resp.json()["data"])

@pytest.mark.asyncio
async def test_global_counts_independent_of_tab_and_pagination(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict
):
    # Setup notifications for doctor:
    # 1 unread urgent notification
    notif1 = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.URGENT,
        title="Urgent 1",
        message="Urgent Unread",
        priority=Priority.URGENT
    )
    # 2 read urgent notifications
    notif2 = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.URGENT,
        title="Urgent 2",
        message="Urgent Read",
        priority=Priority.URGENT
    )
    notif3 = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.URGENT,
        title="Urgent 3",
        message="Urgent Read",
        priority=Priority.URGENT
    )
    # 2 normal read notifications
    notif4 = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.APPOINTMENT,
        title="Appt 1",
        message="Appt Read",
        priority=Priority.NORMAL
    )
    notif5 = await notification_service.notify_user(
        db=db_session,
        user_id=doctor_user.id,
        type=NotificationType.LEAD,
        title="Lead 1",
        message="Lead Read",
        priority=Priority.NORMAL
    )
    await db_session.commit()

    # Mark notif2, notif3, notif4, notif5 as read
    for n in [notif2, notif3, notif4, notif5]:
        await notification_service.mark_as_read(db=db_session, user=doctor_user, notification_id=n.id)
    await db_session.commit()

    # Query tab=ALL
    resp_all = await client.get("/api/v1/notifications?tab=ALL", headers=doctor_auth_headers)
    assert resp_all.status_code == 200
    data_all = resp_all.json()
    all_cnt = data_all["allCount"]
    unread_cnt = data_all["unreadCount"]
    urgent_cnt = data_all["urgentCount"]
    assert all_cnt >= 5
    assert unread_cnt >= 1
    assert urgent_cnt >= 3

    # Query tab=UNREAD: allCount and urgentCount MUST NOT collapse to unread count
    resp_unread = await client.get("/api/v1/notifications?tab=UNREAD", headers=doctor_auth_headers)
    assert resp_unread.status_code == 200
    data_unread = resp_unread.json()
    assert data_unread["allCount"] == all_cnt
    assert data_unread["unreadCount"] == unread_cnt
    assert data_unread["urgentCount"] == urgent_cnt
    assert data_unread["total"] == unread_cnt
    # All items in data must be unread
    assert all(n["isRead"] is False for n in data_unread["data"])

    # Query tab=URGENT: allCount and unreadCount MUST NOT change
    resp_urgent = await client.get("/api/v1/notifications?tab=URGENT", headers=doctor_auth_headers)
    assert resp_urgent.status_code == 200
    data_urgent = resp_urgent.json()
    assert data_urgent["allCount"] == all_cnt
    assert data_urgent["unreadCount"] == unread_cnt
    assert data_urgent["urgentCount"] == urgent_cnt
    assert data_urgent["total"] == urgent_cnt
    # All items in data must be urgent
    assert all(n["type"] == "URGENT" or n["priority"] == "URGENT" for n in data_urgent["data"])

    # Query with limit=1: global counters must remain total, not 1
    resp_paged = await client.get("/api/v1/notifications?tab=ALL&limit=1", headers=doctor_auth_headers)
    assert resp_paged.status_code == 200
    data_paged = resp_paged.json()
    assert data_paged["allCount"] == all_cnt
    assert data_paged["unreadCount"] == unread_cnt
    assert data_paged["urgentCount"] == urgent_cnt
    assert len(data_paged["data"]) == 1

@pytest.mark.asyncio
async def test_counts_endpoint_authorization_and_isolation(
    client: AsyncClient,
    db_session: AsyncSession,
    doctor_user: User,
    doctor_auth_headers: dict,
    staff_user: User,
    staff_auth_headers: dict
):
    # Unauthenticated request must be rejected
    unauth_resp = await client.get("/api/v1/notifications/counts")
    assert unauth_resp.status_code == 401

    # Authenticated doctor counts
    doc_resp = await client.get("/api/v1/notifications/counts", headers=doctor_auth_headers)
    assert doc_resp.status_code == 200
    doc_counts = doc_resp.json()
    assert "all" in doc_counts
    assert "unread" in doc_counts
    assert "urgent" in doc_counts
    assert doc_counts["all"] == doc_counts["allCount"]
    assert doc_counts["unread"] == doc_counts["unreadCount"]
    assert doc_counts["urgent"] == doc_counts["urgentCount"]

    # Authenticated staff counts
    staff_resp = await client.get("/api/v1/notifications/counts", headers=staff_auth_headers)
    assert staff_resp.status_code == 200
    staff_counts = staff_resp.json()
    assert isinstance(staff_counts["all"], int)
    assert isinstance(staff_counts["unread"], int)
    assert isinstance(staff_counts["urgent"], int)
