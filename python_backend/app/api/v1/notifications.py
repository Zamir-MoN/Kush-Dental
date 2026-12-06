from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.ext.asyncio import AsyncSession
from uuid import UUID
from app.db.session import get_db
from app.api.dependencies import require_roles
from app.models import User, Role
from app.schemas.notification import (
    NotificationResponse,
    NotificationListResponse,
    NotificationCountsResponse,
    UnreadCountResponse,
    NotificationBulkReadResponse
)
from app.services import notification_service

router = APIRouter()

@router.get("", response_model=NotificationListResponse)
async def list_notifications(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    tab: str = Query("ALL", pattern="^(ALL|UNREAD|URGENT)$"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    items, total, unread_count, all_count, urgent_count = await notification_service.get_user_notifications(
        db=db,
        user=current_user,
        tab=tab,
        skip=skip,
        limit=limit
    )
    return NotificationListResponse(
        total=total,
        unreadCount=unread_count,
        allCount=all_count,
        urgentCount=urgent_count,
        skip=skip,
        limit=limit,
        data=items
    )

@router.get("/counts", response_model=NotificationCountsResponse)
async def get_notification_counts(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    all_count, unread_count, urgent_count = await notification_service.get_notification_counts(
        db=db, user=current_user
    )
    return NotificationCountsResponse(
        all=all_count,
        unread=unread_count,
        urgent=urgent_count,
        allCount=all_count,
        unreadCount=unread_count,
        urgentCount=urgent_count
    )

@router.get("/unread-count", response_model=UnreadCountResponse)
async def get_unread_count(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    count = await notification_service.get_unread_count(db=db, user=current_user)
    return UnreadCountResponse(unreadCount=count)

@router.patch("/{notification_id}/read", response_model=NotificationResponse)
async def mark_notification_read(
    notification_id: UUID = Path(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    try:
        notif = await notification_service.mark_as_read(
            db=db,
            user=current_user,
            notification_id=notification_id
        )
        await db.commit()
        return notif
    except Exception as e:
        await db.rollback()
        raise e

@router.post("/read-all", response_model=NotificationBulkReadResponse)
async def mark_all_notifications_read(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    try:
        count = await notification_service.mark_all_as_read(db=db, user=current_user)
        await db.commit()
        return NotificationBulkReadResponse(success=True, count=count)
    except Exception as e:
        await db.rollback()
        raise e

@router.patch("/{notification_id}/dismiss", response_model=NotificationResponse)
async def dismiss_notification(
    notification_id: UUID = Path(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    try:
        notif = await notification_service.dismiss_notification(
            db=db,
            user=current_user,
            notification_id=notification_id
        )
        await db.commit()
        return notif
    except Exception as e:
        await db.rollback()
        raise e
