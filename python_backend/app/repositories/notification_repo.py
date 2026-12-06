from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func, update, or_, case
from sqlalchemy.exc import IntegrityError
from uuid import UUID
from typing import Optional, List, Tuple
from datetime import datetime, timezone
import uuid
from app.models import Notification, NotificationType, Priority

async def create(
    db: AsyncSession,
    recipient_id: UUID,
    type: NotificationType,
    title: str,
    message: str,
    priority: Priority = Priority.NORMAL,
    link: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[UUID] = None
) -> Notification:
    if idempotency_key:
        existing = await db.execute(
            select(Notification).where(Notification.idempotencyKey == idempotency_key)
        )
        found = existing.scalar_one_or_none()
        if found:
            return found

    now = datetime.now(timezone.utc)
    notification = Notification(
        id=uuid.uuid4(),
        recipientId=recipient_id,
        type=type,
        priority=priority,
        title=title,
        message=message,
        link=link,
        idempotencyKey=idempotency_key,
        entityType=entity_type,
        entityId=entity_id,
        isRead=False,
        isDismissed=False,
        createdAt=now,
        updatedAt=now
    )
    db.add(notification)
    try:
        await db.flush()
        return notification
    except IntegrityError:
        if idempotency_key:
            # Another concurrent transaction inserted the same idempotency key
            existing = await db.execute(
                select(Notification).where(Notification.idempotencyKey == idempotency_key)
            )
            found = existing.scalar_one_or_none()
            if found:
                return found
        raise

async def get_by_id(
    db: AsyncSession,
    notification_id: UUID,
    recipient_id: Optional[UUID] = None
) -> Optional[Notification]:
    query = select(Notification).where(
        Notification.id == notification_id,
        Notification.deletedAt.is_(None)
    )
    if recipient_id:
        query = query.where(Notification.recipientId == recipient_id)
    result = await db.execute(query)
    return result.scalar_one_or_none()

async def get_unread_count(db: AsyncSession, recipient_id: UUID) -> int:
    query = select(func.count(Notification.id)).where(
        Notification.recipientId == recipient_id,
        Notification.isRead.is_(False),
        Notification.isDismissed.is_(False),
        Notification.deletedAt.is_(None)
    )
    result = await db.execute(query)
    return result.scalar() or 0

async def get_notification_counts(
    db: AsyncSession,
    recipient_id: UUID
) -> Tuple[int, int, int]:
    unread_cond = Notification.isRead.is_(False)
    urgent_cond = or_(
        Notification.priority == Priority.URGENT,
        Notification.type == NotificationType.URGENT
    )
    counts_query = select(
        func.count(Notification.id).label("all_count"),
        func.count(case((unread_cond, Notification.id))).label("unread_count"),
        func.count(case((urgent_cond, Notification.id))).label("urgent_count")
    ).where(
        Notification.recipientId == recipient_id,
        Notification.isDismissed.is_(False),
        Notification.deletedAt.is_(None)
    )
    counts_row = (await db.execute(counts_query)).one()
    all_count = counts_row.all_count or 0
    unread_count = counts_row.unread_count or 0
    urgent_count = counts_row.urgent_count or 0
    return all_count, unread_count, urgent_count

async def get_user_notifications(
    db: AsyncSession,
    recipient_id: UUID,
    tab: str = 'ALL',
    skip: int = 0,
    limit: int = 50
) -> Tuple[List[Notification], int, int, int, int]:
    all_count, unread_count, urgent_count = await get_notification_counts(db, recipient_id)

    tab_upper = tab.upper()
    base_query = select(Notification).where(
        Notification.recipientId == recipient_id,
        Notification.isDismissed.is_(False),
        Notification.deletedAt.is_(None)
    )

    filtered_query = base_query
    if tab_upper == 'UNREAD':
        filtered_query = filtered_query.where(Notification.isRead.is_(False))
        total = unread_count
    elif tab_upper == 'URGENT':
        filtered_query = filtered_query.where(
            or_(
                Notification.priority == Priority.URGENT,
                Notification.type == NotificationType.URGENT
            )
        )
        total = urgent_count
    else:
        total = all_count

    # Order and paginate
    paged_query = filtered_query.order_by(
        Notification.createdAt.desc(),
        Notification.id.desc()
    ).offset(skip).limit(limit)

    result = await db.execute(paged_query)
    return list(result.scalars().all()), total, unread_count, all_count, urgent_count

async def mark_as_read(
    db: AsyncSession,
    notification_id: UUID,
    recipient_id: UUID
) -> Optional[Notification]:
    notification = await get_by_id(db, notification_id, recipient_id=recipient_id)
    if not notification:
        return None

    if not notification.isRead:
        now = datetime.now(timezone.utc)
        notification.isRead = True
        notification.readAt = now
        notification.updatedAt = now
        await db.flush()

    return notification

async def mark_all_as_read(db: AsyncSession, recipient_id: UUID) -> int:
    now = datetime.now(timezone.utc)
    stmt = (
        update(Notification)
        .where(
            Notification.recipientId == recipient_id,
            Notification.isRead.is_(False),
            Notification.isDismissed.is_(False),
            Notification.deletedAt.is_(None)
        )
        .values(
            isRead=True,
            readAt=now,
            updatedAt=now
        )
    )
    result = await db.execute(stmt)
    await db.flush()
    return result.rowcount

async def dismiss(
    db: AsyncSession,
    notification_id: UUID,
    recipient_id: UUID
) -> Optional[Notification]:
    notification = await get_by_id(db, notification_id, recipient_id=recipient_id)
    if not notification:
        return None

    now = datetime.now(timezone.utc)
    notification.isDismissed = True
    notification.dismissedAt = now
    notification.updatedAt = now
    await db.flush()
    return notification


# --- Patient Profile Notification Repository Functions ---

async def create_patient_notification(
    db: AsyncSession,
    patient_id: UUID,
    type: NotificationType,
    title: str,
    message: str,
    priority: Priority = Priority.NORMAL,
    link: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[UUID] = None
) -> Notification:
    if idempotency_key:
        query = select(Notification).where(
            Notification.idempotencyKey == idempotency_key,
            Notification.deletedAt.is_(None)
        )
        existing = (await db.execute(query)).scalar_one_or_none()
        if existing:
            return existing

    notification = Notification(
        recipientId=None,
        patientId=patient_id,
        type=type,
        priority=priority,
        title=title,
        message=message,
        link=link,
        idempotencyKey=idempotency_key,
        entityType=entity_type,
        entityId=entity_id,
        updatedAt=datetime.now(timezone.utc)
    )
    db.add(notification)
    try:
        await db.flush()
        return notification
    except IntegrityError:
        if idempotency_key:
            query = select(Notification).where(Notification.idempotencyKey == idempotency_key)
            existing = (await db.execute(query)).scalar_one_or_none()
            if existing:
                return existing
        raise

async def get_patient_notification(
    db: AsyncSession,
    notification_id: UUID,
    patient_id: UUID
) -> Optional[Notification]:
    query = select(Notification).where(
        Notification.id == notification_id,
        Notification.patientId == patient_id,
        Notification.deletedAt.is_(None)
    )
    result = await db.execute(query)
    return result.scalar_one_or_none()

async def get_patient_unread_count(db: AsyncSession, patient_id: UUID) -> int:
    query = select(func.count(Notification.id)).where(
        Notification.patientId == patient_id,
        Notification.isRead.is_(False),
        Notification.isDismissed.is_(False),
        Notification.deletedAt.is_(None)
    )
    result = await db.execute(query)
    return result.scalar() or 0

async def get_patient_notifications(
    db: AsyncSession,
    patient_id: UUID,
    skip: int = 0,
    limit: int = 50
) -> Tuple[List[Notification], int, int]:
    unread_cond = Notification.isRead.is_(False)
    counts_query = select(
        func.count(Notification.id).label("total_count"),
        func.count(case((unread_cond, Notification.id))).label("unread_count")
    ).where(
        Notification.patientId == patient_id,
        Notification.isDismissed.is_(False),
        Notification.deletedAt.is_(None)
    )
    counts_row = (await db.execute(counts_query)).one()
    total_count = counts_row.total_count or 0
    unread_count = counts_row.unread_count or 0

    query = (
        select(Notification)
        .where(
            Notification.patientId == patient_id,
            Notification.isDismissed.is_(False),
            Notification.deletedAt.is_(None)
        )
        .order_by(Notification.createdAt.desc())
        .offset(skip)
        .limit(limit)
    )
    result = await db.execute(query)
    return list(result.scalars().all()), total_count, unread_count

async def mark_patient_notification_read(
    db: AsyncSession,
    notification_id: UUID,
    patient_id: UUID
) -> Optional[Notification]:
    notification = await get_patient_notification(db, notification_id, patient_id)
    if not notification:
        return None
    if not notification.isRead:
        now = datetime.now(timezone.utc)
        notification.isRead = True
        notification.readAt = now
        notification.updatedAt = now
        db.add(notification)
        await db.flush()
    return notification

async def mark_all_patient_notifications_read(
    db: AsyncSession,
    patient_id: UUID
) -> int:
    now = datetime.now(timezone.utc)
    stmt = (
        update(Notification)
        .where(
            Notification.patientId == patient_id,
            Notification.isRead.is_(False),
            Notification.isDismissed.is_(False),
            Notification.deletedAt.is_(None)
        )
        .values(
            isRead=True,
            readAt=now,
            updatedAt=now
        )
    )
    result = await db.execute(stmt)
    await db.flush()
    return result.rowcount

