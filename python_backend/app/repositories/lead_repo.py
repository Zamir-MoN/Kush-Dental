from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, or_
from typing import Optional, List, Tuple
from uuid import UUID
from datetime import datetime, timezone
from app.models import Lead, LeadStatus, LeadQualification
from app.schemas.lead import LeadCreate, LeadUpdate

async def get_by_id(db: AsyncSession, lead_id: UUID) -> Optional[Lead]:
    result = await db.execute(select(Lead).where(Lead.id == lead_id, Lead.deletedAt.is_(None)))
    return result.scalars().first()

async def get_all(
    db: AsyncSession, 
    skip: int = 0, 
    limit: int = 100,
    status: Optional[LeadStatus] = None,
    lead_qualification: Optional[LeadQualification] = None,
    q: Optional[str] = None
) -> Tuple[List[Lead], int]:
    base_conditions = [Lead.deletedAt.is_(None)]

    if status is not None:
        base_conditions.append(Lead.status == status)

    if lead_qualification is not None:
        base_conditions.append(Lead.leadQualification == lead_qualification)

    if q and q.strip():
        search_pattern = f"%{q.strip()}%"
        base_conditions.append(
            or_(
                Lead.name.ilike(search_pattern),
                Lead.phone.ilike(search_pattern),
                Lead.email.ilike(search_pattern)
            )
        )

    count_query = select(func.count()).select_from(Lead).where(*base_conditions)
    total = (await db.execute(count_query)).scalar() or 0

    query = (
        select(Lead)
        .where(*base_conditions)
        .order_by(Lead.createdAt.desc())
        .offset(skip)
        .limit(limit)
    )
    result = await db.execute(query)
    leads = list(result.scalars().all())
    return leads, total

async def create(db: AsyncSession, lead: LeadCreate) -> Lead:
    db_lead = Lead(
        name=lead.name,
        phone=lead.phone,
        email=lead.email,
        status=LeadStatus.NEW,
        desiredTreatment=lead.desiredTreatment,
        notes=lead.notes,
        idempotencyKey=lead.idempotencyKey,
        payloadFingerprint=lead.payloadFingerprint,
        source=lead.source,
        priority=lead.priority,
        createdAt=datetime.now(timezone.utc),
        updatedAt=datetime.now(timezone.utc)
    )
    db.add(db_lead)
    await db.flush()
    return db_lead

async def update(db: AsyncSession, db_lead: Lead, updates: LeadUpdate) -> Lead:
    update_data = updates.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_lead, key, value)
    db_lead.updatedAt = datetime.now(timezone.utc)
    await db.flush()
    return db_lead

async def soft_delete(db: AsyncSession, db_lead: Lead) -> Lead:
    db_lead.deletedAt = datetime.now(timezone.utc)
    db_lead.updatedAt = datetime.now(timezone.utc)
    await db.flush()
    return db_lead
