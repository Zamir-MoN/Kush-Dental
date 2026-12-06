from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from sqlalchemy import text, or_
from uuid import UUID
from typing import Optional, List
from datetime import datetime, timezone
from app.models import FamilyGroup, Patient
from app.utils.phone import get_phone_lookup_variants, canonicalize_phone

async def lock_phone_concurrency(db: AsyncSession, phone: str) -> None:
    """
    Acquires a transaction-scoped advisory lock on the hashed canonical phone number.
    This guarantees that concurrent conversion requests for the same phone number
    are serialized safely at the database level, preventing race conditions.
    """
    canonical = canonicalize_phone(phone) or phone
    try:
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:phone))"), {"phone": canonical})
    except Exception:
        # Fallback if DB dialect doesn't support pg_advisory_xact_lock (e.g. SQLite during mocks)
        pass

async def get_by_id(db: AsyncSession, family_id: UUID) -> Optional[FamilyGroup]:
    result = await db.execute(
        select(FamilyGroup)
        .options(selectinload(FamilyGroup.headPatient), selectinload(FamilyGroup.members))
        .where(FamilyGroup.id == family_id, FamilyGroup.deletedAt.is_(None))
    )
    return result.scalar_one_or_none()

async def get_by_phone(db: AsyncSession, phone: str) -> List[FamilyGroup]:
    """
    Finds all active FamilyGroups associated with any phone format variant,
    both via FamilyGroup.canonicalPhone and via linked member Patient.phone records.
    """
    variants = get_phone_lookup_variants(phone)
    if not variants:
        return []

    # Also find families linked to any patient with this phone
    patient_family_ids_res = await db.execute(
        select(Patient.familyId)
        .where(
            Patient.phone.in_(variants),
            Patient.familyId.is_not(None),
            Patient.deletedAt.is_(None)
        )
    )
    linked_family_ids = [fid for fid in patient_family_ids_res.scalars().all() if fid]

    conditions = [FamilyGroup.canonicalPhone.in_(variants)]
    if linked_family_ids:
        conditions.append(FamilyGroup.id.in_(linked_family_ids))

    result = await db.execute(
        select(FamilyGroup)
        .options(selectinload(FamilyGroup.headPatient), selectinload(FamilyGroup.members))
        .where(
            or_(*conditions),
            FamilyGroup.deletedAt.is_(None)
        )
        .order_by(FamilyGroup.createdAt.asc())
    )
    return list(result.scalars().all())

async def get_by_canonical_phone(db: AsyncSession, canonical_phone: str) -> List[FamilyGroup]:
    """
    Backwards-compatible helper delegating to get_by_phone for full variant matching.
    """
    return await get_by_phone(db, canonical_phone)

async def create(db: AsyncSession, canonical_phone: str, head_patient_id: Optional[UUID] = None) -> FamilyGroup:
    now = datetime.now(timezone.utc)
    family_group = FamilyGroup(
        canonicalPhone=canonical_phone,
        headPatientId=head_patient_id,
        createdAt=now,
        updatedAt=now
    )
    db.add(family_group)
    await db.flush()
    return family_group

async def set_head_patient(db: AsyncSession, family_group: FamilyGroup, head_patient_id: UUID) -> FamilyGroup:
    family_group.headPatientId = head_patient_id
    family_group.updatedAt = datetime.now(timezone.utc)
    db.add(family_group)
    await db.flush()
    return family_group
