from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func
from uuid import UUID
from typing import Optional, List, Tuple
from datetime import datetime, timezone
import random
import string
from app.models import Patient
from app.schemas.patient import PatientCreate, PatientUpdate
from app.utils.phone import normalize_phone, canonicalize_phone, get_phone_lookup_variants, normalize_name, names_match

async def get_by_id(db: AsyncSession, patient_id: UUID) -> Optional[Patient]:
    result = await db.execute(select(Patient).where(Patient.id == patient_id, Patient.deletedAt.is_(None)))
    return result.scalar_one_or_none()

async def get_by_phone_and_name(db: AsyncSession, phone: str, name: str) -> Optional[Patient]:
    """
    Finds an existing patient with an equivalent normalized phone number
    and matching normalized patient name (Rule C duplicate prevention).
    """
    variants = get_phone_lookup_variants(phone)
    if not variants:
        return None
        
    result = await db.execute(
        select(Patient)
        .where(
            Patient.phone.in_(variants),
            Patient.deletedAt.is_(None)
        )
    )
    patients = result.scalars().all()
    for p in patients:
        if names_match(p.fullName, name):
            return p
    return None

async def get_all_by_phone(db: AsyncSession, phone: str) -> List[Patient]:
    """
    Returns all existing patients associated with any format variant of the given phone number.
    """
    variants = get_phone_lookup_variants(phone)
    if not variants:
        return []
    result = await db.execute(
        select(Patient)
        .where(Patient.phone.in_(variants), Patient.deletedAt.is_(None))
        .order_by(Patient.createdAt.asc())
    )
    return list(result.scalars().all())

async def get_unlinked_by_phone(db: AsyncSession, phone: str) -> List[Patient]:
    """
    Returns all historical patients matching the phone number who do not yet belong to a family.
    Used to detect ambiguous legacy families or migrate the initial head.
    """
    variants = get_phone_lookup_variants(phone)
    if not variants:
        return []
    result = await db.execute(
        select(Patient)
        .where(
            Patient.phone.in_(variants),
            Patient.familyId.is_(None),
            Patient.deletedAt.is_(None)
        )
        .order_by(Patient.createdAt.asc())
    )
    return list(result.scalars().all())

async def get_by_family_id(db: AsyncSession, family_id: UUID) -> List[Patient]:
    """
    Returns all active patient members belonging to the specified family group.
    """
    result = await db.execute(
        select(Patient)
        .where(Patient.familyId == family_id, Patient.deletedAt.is_(None))
        .order_by(Patient.isFamilyHead.desc(), Patient.createdAt.asc())
    )
    return list(result.scalars().all())

async def get_all(db: AsyncSession, skip: int = 0, limit: int = 100) -> List[Patient]:
    result = await db.execute(
        select(Patient)
        .where(Patient.deletedAt.is_(None))
        .order_by(Patient.createdAt.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(result.scalars().all())

async def search_patients(db: AsyncSession, query: str, skip: int = 0, limit: int = 50) -> Tuple[List[Patient], int]:
    normalized_query = normalize_phone(query)
    
    # If the query contains digits after normalization, treat it as a phone search
    if normalized_query and any(char.isdigit() for char in query):
        from sqlalchemy import or_
        if normalized_query.startswith('+'):
            conditions = [Patient.phone.like(f"{normalized_query}%"), Patient.deletedAt.is_(None)]
        elif normalized_query.startswith('91') and len(normalized_query) > 2:
            conditions = [
                or_(
                    Patient.phone.like(f"{normalized_query}%"),
                    Patient.phone.like(f"+{normalized_query}%")
                ),
                Patient.deletedAt.is_(None)
            ]
        else:
            conditions = [
                or_(
                    Patient.phone.like(f"{normalized_query}%"),
                    Patient.phone.like(f"+91{normalized_query}%")
                ),
                Patient.deletedAt.is_(None)
            ]
    else:
        # Otherwise, treat as name search (case-insensitive partial match)
        conditions = [Patient.fullName.ilike(f"%{query}%"), Patient.deletedAt.is_(None)]
        
    count_query = select(func.count()).select_from(Patient).where(*conditions)
    total = await db.scalar(count_query)
    
    data_query = (
        select(Patient)
        .where(*conditions)
        .order_by(Patient.createdAt.desc(), Patient.id)
        .offset(skip)
        .limit(limit)
    )
    result = await db.execute(data_query)
    patients = list(result.scalars().all())
    
    return patients, total

async def generate_display_id(db: AsyncSession) -> str:
    while True:
        display_id = ''.join(random.choices(string.digits, k=6))
        existing = await db.execute(select(Patient).where(Patient.displayId == display_id))
        if not existing.scalar_one_or_none():
            return display_id

async def create(
    db: AsyncSession, 
    patient_in: PatientCreate,
    family_id: Optional[UUID] = None,
    is_family_head: bool = False
) -> Patient:
    display_id = await generate_display_id(db)
    db_obj = Patient(
        fullName=patient_in.fullName.strip(),
        phone=canonicalize_phone(patient_in.phone) or patient_in.phone.strip(),
        email=patient_in.email.strip() if patient_in.email else None,
        familyId=family_id,
        isFamilyHead=is_family_head,
        displayId=display_id,
        updatedAt=datetime.now(timezone.utc)
    )
    db.add(db_obj)
    await db.flush()
    return db_obj

async def update(db: AsyncSession, db_obj: Patient, patient_in: PatientUpdate) -> Patient:
    from app.models import FamilyGroup
    update_data = patient_in.model_dump(exclude_unset=True)
    phone_changed = False
    new_phone_val = None
    for field, value in update_data.items():
        if field == "phone" and value:
            value = canonicalize_phone(value)
            phone_changed = True
            new_phone_val = value
        setattr(db_obj, field, value)
    db_obj.updatedAt = datetime.now(timezone.utc)
    db.add(db_obj)
    if phone_changed and new_phone_val and db_obj.isFamilyHead and db_obj.familyId:
        family = await db.get(FamilyGroup, db_obj.familyId)
        if family and not family.deletedAt:
            family.canonicalPhone = new_phone_val
            family.updatedAt = datetime.now(timezone.utc)
            db.add(family)
    await db.flush()
    return db_obj

async def soft_delete(db: AsyncSession, db_obj: Patient) -> Patient:
    db_obj.deletedAt = datetime.now(timezone.utc)
    db.add(db_obj)
    await db.flush()
    return db_obj
