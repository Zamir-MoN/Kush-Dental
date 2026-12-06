from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func, case
from typing import Optional, List, Tuple
from uuid import UUID
from datetime import datetime, timezone

from app.models import Contact, ContactStatus, Patient, Lead, Appointment, Priority
from app.schemas.contact import ContactCreate, ContactUpdate

async def get_by_id(db: AsyncSession, contact_id: UUID) -> Optional[Tuple[Contact, Optional[Patient], Optional[Lead], Optional[Appointment]]]:
    query = select(Contact, Patient, Lead, Appointment)\
        .outerjoin(Patient, (Contact.patientId == Patient.id) & (Patient.deletedAt.is_(None)))\
        .outerjoin(Lead, (Contact.leadId == Lead.id) & (Lead.deletedAt.is_(None)))\
        .outerjoin(Appointment, (Contact.appointmentId == Appointment.id) & (Appointment.deletedAt.is_(None)))\
        .where(Contact.id == contact_id, Contact.deletedAt.is_(None))
    result = await db.execute(query)
    row = result.first()
    if row:
        return row.Contact, row.Patient, row.Lead, row.Appointment
    return None

async def get_by_id_for_update(db: AsyncSession, contact_id: UUID) -> Optional[Contact]:
    query = select(Contact).where(Contact.id == contact_id, Contact.deletedAt.is_(None)).with_for_update()
    result = await db.execute(query)
    return result.scalar_one_or_none()

async def get_contacts(
    db: AsyncSession, 
    skip: int = 0, 
    limit: int = 100, 
    status: Optional[List[ContactStatus]] = None,
    priority: Optional[Priority] = None,
    priority_sort: bool = False,
    q: Optional[str] = None
) -> Tuple[List[Tuple[Contact, Optional[Patient], Optional[Lead], Optional[Appointment]]], int]:
    base_query = select(Contact, Patient, Lead, Appointment)\
        .outerjoin(Patient, (Contact.patientId == Patient.id) & (Patient.deletedAt.is_(None)))\
        .outerjoin(Lead, (Contact.leadId == Lead.id) & (Lead.deletedAt.is_(None)))\
        .outerjoin(Appointment, (Contact.appointmentId == Appointment.id) & (Appointment.deletedAt.is_(None)))\
        .where(Contact.deletedAt.is_(None))
    
    count_base = select(Contact).where(Contact.deletedAt.is_(None))
    
    if status:
        if isinstance(status, list) and len(status) > 0:
            base_query = base_query.where(Contact.status.in_(status))
            count_base = count_base.where(Contact.status.in_(status))
        else:
            base_query = base_query.where(Contact.status == status)
            count_base = count_base.where(Contact.status == status)

    if priority:
        base_query = base_query.where(Contact.priority == priority)
        count_base = count_base.where(Contact.priority == priority)

    if q:
        search_term = f"%{q}%"
        search_cond = (
            ((Patient.fullName.ilike(search_term) | Patient.phone.ilike(search_term)) & Patient.deletedAt.is_(None)) |
            ((Lead.name.ilike(search_term) | Lead.phone.ilike(search_term)) & Lead.deletedAt.is_(None))
        )
        base_query = base_query.where(search_cond)
        
        # for count, need to join manually if searching
        count_base = count_base.outerjoin(Patient, (Contact.patientId == Patient.id) & (Patient.deletedAt.is_(None)))\
                               .outerjoin(Lead, (Contact.leadId == Lead.id) & (Lead.deletedAt.is_(None)))\
                               .where(search_cond)

    count_query = select(func.count()).select_from(count_base.subquery())
    total = (await db.execute(count_query)).scalar() or 0

    if priority_sort:
        query = base_query.order_by(
            case(
                (Contact.priority == Priority.URGENT, 1),
                (Contact.priority == Priority.HIGH, 2),
                else_=3
            ).asc(),
            Contact.createdAt.desc()
        )
    else:
        query = base_query.order_by(
            Contact.nextFollowUpAt.asc().nulls_last(),
            Contact.createdAt.desc()
        )
        
    query = query.offset(skip).limit(limit)

    results = await db.execute(query)
    rows = results.all()
    contacts = [(row.Contact, row.Patient, row.Lead, row.Appointment) for row in rows]
    
    return contacts, total

from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException

async def create(db: AsyncSession, contact_in: ContactCreate) -> Contact:
    contact = Contact(**contact_in.model_dump())
    contact.updatedAt = datetime.now(timezone.utc)
    db.add(contact)
    try:
        async with db.begin_nested():
            await db.flush()
    except IntegrityError as e:
        if 'Contact_leadId_key' in str(e):
            raise HTTPException(status_code=409, detail="A contact for this lead already exists.") from e
        raise e
    return contact

async def update(db: AsyncSession, db_contact: Contact, contact_in: ContactUpdate) -> Contact:
    update_data = contact_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(db_contact, field, value)
    
    db_contact.updatedAt = datetime.now(timezone.utc)
    db.add(db_contact)
    await db.flush()
    return db_contact
