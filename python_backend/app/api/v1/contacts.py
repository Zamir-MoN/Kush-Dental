from fastapi import APIRouter, Depends, Query, Path
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional, List
from uuid import UUID
from app.db.session import get_db
from app.api.dependencies import require_roles, verify_csrf_token, require_manual_delete_enabled
from app.models import User, Role, ContactStatus, Priority
from app.schemas.contact import ContactListResponse, ContactResponse, ContactCreate, ContactUpdate
from app.services import contact_service

router = APIRouter()

@router.get("", response_model=ContactListResponse)
async def list_contacts(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    status: Optional[List[ContactStatus]] = Query(None),
    priority: Optional[Priority] = Query(None),
    priority_sort: bool = Query(False),
    q: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF]))
):
    contacts, total = await contact_service.get_contacts(
        db=db, 
        skip=skip, 
        limit=limit, 
        status=status, 
        priority=priority,
        priority_sort=priority_sort,
        q=q
    )
    return ContactListResponse(
        total=total,
        skip=skip,
        limit=limit,
        data=contacts
    )

@router.get("/{contact_id}", response_model=ContactResponse)
async def get_contact(
    contact_id: UUID = Path(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF]))
):
    return await contact_service.get_contact(db, contact_id)

@router.post("", response_model=ContactResponse)
async def create_contact(
    contact_in: ContactCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF]))
):
    try:
        contact = await contact_service.create_contact(db, contact_in, actor_id=current_user.id)
        await db.commit()
        return contact
    except Exception as e:
        await db.rollback()
        raise e

@router.patch("/{contact_id}", response_model=ContactResponse)
async def update_contact(
    contact_in: ContactUpdate,
    contact_id: UUID = Path(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF]))
):
    try:
        contact = await contact_service.update_contact(db, contact_id, contact_in, actor_id=current_user.id)
        await db.commit()
        return contact
    except Exception as e:
        await db.rollback()
        raise e

from app.schemas.contact import ContactUpdateStatus

@router.patch("/{contact_id}/status", response_model=ContactResponse)
async def update_contact_status(
    status_update: ContactUpdateStatus,
    contact_id: UUID = Path(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF]))
):
    try:
        contact = await contact_service.update_contact_status(db, contact_id, status_update, actor_id=current_user.id)
        await db.commit()
        return contact
    except Exception as e:
        await db.rollback()
        raise e

@router.delete("/{contact_id}", dependencies=[Depends(verify_csrf_token), Depends(require_manual_delete_enabled)])
async def delete_contact(
    contact_id: UUID = Path(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    try:
        await contact_service.delete_contact(db, contact_id, actor_id=current_user.id)
        await db.commit()
        return {"detail": "Contact deleted", "id": str(contact_id)}
    except Exception as e:
        await db.rollback()
        raise e
