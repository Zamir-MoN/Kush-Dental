from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update, func
from typing import Optional, List
from uuid import UUID
from datetime import datetime, timezone, timedelta

from app.models import FamilyAccount, FamilyAccountRefreshToken

async def get_by_id(db: AsyncSession, account_id: UUID) -> Optional[FamilyAccount]:
    query = select(FamilyAccount).where(FamilyAccount.id == account_id, FamilyAccount.deletedAt.is_(None))
    result = await db.execute(query)
    return result.scalars().first()

async def get_by_id_for_update(db: AsyncSession, account_id: UUID) -> Optional[FamilyAccount]:
    query = select(FamilyAccount).where(FamilyAccount.id == account_id, FamilyAccount.deletedAt.is_(None)).with_for_update()
    result = await db.execute(query)
    return result.scalars().first()

async def get_by_email(db: AsyncSession, email: str) -> Optional[FamilyAccount]:
    normalized_email = email.strip().lower()
    query = select(FamilyAccount).where(
        func.lower(FamilyAccount.email) == normalized_email,
        FamilyAccount.deletedAt.is_(None)
    )
    result = await db.execute(query)
    return result.scalars().first()

async def get_by_email_for_update(db: AsyncSession, email: str) -> Optional[FamilyAccount]:
    normalized_email = email.strip().lower()
    query = select(FamilyAccount).where(
        func.lower(FamilyAccount.email) == normalized_email,
        FamilyAccount.deletedAt.is_(None)
    ).with_for_update()
    result = await db.execute(query)
    return result.scalars().first()

async def get_by_family_id(db: AsyncSession, family_id: UUID) -> Optional[FamilyAccount]:
    query = select(FamilyAccount).where(
        FamilyAccount.familyId == family_id,
        FamilyAccount.deletedAt.is_(None)
    )
    result = await db.execute(query)
    return result.scalars().first()

async def get_by_family_id_for_update(db: AsyncSession, family_id: UUID) -> Optional[FamilyAccount]:
    query = select(FamilyAccount).where(
        FamilyAccount.familyId == family_id,
        FamilyAccount.deletedAt.is_(None)
    ).with_for_update()
    result = await db.execute(query)
    return result.scalars().first()

async def create(
    db: AsyncSession,
    family_id: UUID,
    email: str,
    password_hash: str,
    phone: Optional[str] = None,
    must_change_password: bool = True,
    is_active: bool = True,
    last_selected_patient_id: Optional[UUID] = None
) -> FamilyAccount:
    account = FamilyAccount(
        familyId=family_id,
        email=email.strip().lower(),
        phone=phone,
        passwordHash=password_hash,
        mustChangePassword=must_change_password,
        isActive=is_active,
        lastSelectedPatientId=last_selected_patient_id,
        updatedAt=datetime.now(timezone.utc)
    )
    db.add(account)
    await db.flush()
    return account

async def update_account(
    db: AsyncSession,
    account: FamilyAccount,
    password_hash: Optional[str] = None,
    must_change_password: Optional[bool] = None,
    is_active: Optional[bool] = None,
    last_selected_patient_id: Optional[UUID] = None,
    record_login: bool = False
) -> FamilyAccount:
    now = datetime.now(timezone.utc)
    account.updatedAt = now
    if password_hash is not None:
        account.passwordHash = password_hash
    if must_change_password is not None:
        account.mustChangePassword = must_change_password
    if is_active is not None:
        account.isActive = is_active
    if last_selected_patient_id is not None:
        account.lastSelectedPatientId = last_selected_patient_id
    if record_login:
        account.lastLoginAt = now
    db.add(account)
    await db.flush()
    return account

# --- Refresh Token Operations ---

async def create_refresh_token(
    db: AsyncSession,
    family_account_id: UUID,
    hashed_token: str,
    lineage_family_id: Optional[UUID] = None,
    expires_in_days: int = 7
) -> FamilyAccountRefreshToken:
    expires_at = datetime.now(timezone.utc) + timedelta(days=expires_in_days)
    token = FamilyAccountRefreshToken(
        familyAccountId=family_account_id,
        hashedToken=hashed_token,
        expiresAt=expires_at,
        familyId=lineage_family_id if lineage_family_id else None # default will generate UUID
    )
    db.add(token)
    await db.flush()
    return token

async def get_refresh_token_for_update(db: AsyncSession, hashed_token: str) -> Optional[FamilyAccountRefreshToken]:
    query = select(FamilyAccountRefreshToken).where(FamilyAccountRefreshToken.hashedToken == hashed_token).with_for_update()
    result = await db.execute(query)
    return result.scalars().first()

async def create_replacement_refresh_token(
    db: AsyncSession,
    old_token: FamilyAccountRefreshToken,
    new_hashed_token: str,
    expires_in_days: int = 7
) -> FamilyAccountRefreshToken:
    now = datetime.now(timezone.utc)
    new_token = FamilyAccountRefreshToken(
        familyAccountId=old_token.familyAccountId,
        hashedToken=new_hashed_token,
        familyId=old_token.familyId,
        expiresAt=now + timedelta(days=expires_in_days)
    )
    db.add(new_token)
    await db.flush()

    old_token.revokedAt = now
    old_token.replacedBy = new_token.id
    db.add(old_token)
    await db.flush()

    return new_token

async def revoke_lineage_family(db: AsyncSession, lineage_family_id: UUID) -> None:
    now = datetime.now(timezone.utc)
    await db.execute(
        update(FamilyAccountRefreshToken)
        .where(FamilyAccountRefreshToken.familyId == lineage_family_id)
        .where(FamilyAccountRefreshToken.revokedAt.is_(None))
        .values(revokedAt=now)
    )
    await db.flush()

async def revoke_refresh_token(db: AsyncSession, hashed_token: str) -> None:
    now = datetime.now(timezone.utc)
    await db.execute(
        update(FamilyAccountRefreshToken)
        .where(FamilyAccountRefreshToken.hashedToken == hashed_token)
        .where(FamilyAccountRefreshToken.revokedAt.is_(None))
        .values(revokedAt=now)
    )
    await db.flush()
