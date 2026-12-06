from pydantic import BaseModel, ConfigDict
from uuid import UUID
from datetime import datetime
from typing import Optional, List
from app.models import NotificationType, Priority

class NotificationResponse(BaseModel):
    id: UUID
    recipientId: UUID
    type: NotificationType
    priority: Priority
    title: str
    message: str
    link: Optional[str] = None
    isRead: bool
    readAt: Optional[datetime] = None
    isDismissed: bool
    dismissedAt: Optional[datetime] = None
    createdAt: datetime
    entityType: Optional[str] = None
    entityId: Optional[UUID] = None

    model_config = ConfigDict(from_attributes=True)

class NotificationCountsResponse(BaseModel):
    all: int
    unread: int
    urgent: int
    allCount: int
    unreadCount: int
    urgentCount: int

class NotificationListResponse(BaseModel):
    total: int
    unreadCount: int
    allCount: int = 0
    urgentCount: int = 0
    skip: int
    limit: int
    data: List[NotificationResponse]

class UnreadCountResponse(BaseModel):
    unreadCount: int

class NotificationBulkReadResponse(BaseModel):
    success: bool
    count: int
