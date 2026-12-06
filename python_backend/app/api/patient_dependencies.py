from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from uuid import UUID
from typing import Tuple, Optional

from app.db.session import get_db
from app.models import FamilyAccount, Patient
from app.repositories import family_account_repo, patient_repo
from app.utils.security import decode_access_token

security = HTTPBearer(auto_error=False)

async def get_current_patient_account(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db)
) -> Tuple[FamilyAccount, Optional[UUID]]:
    """
    Validates patient portal JWT access token.
    Enforces strict role separation: rejects staff/doctor tokens.
    """
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required for patient portal."
        )

    token = credentials.credentials
    try:
        payload = decode_access_token(token)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(e))

    token_type = payload.get("type")
    if token_type != "PATIENT_PORTAL":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type: patient portal token required."
        )

    sub = payload.get("sub")
    if not sub:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token claims.")

    try:
        account_id = UUID(sub)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed account identifier.")

    account = await family_account_repo.get_by_id(db, account_id)
    if not account or not account.isActive:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found or deactivated.")

    patient_id_str = payload.get("patientId")
    patient_id: Optional[UUID] = None
    if patient_id_str:
        try:
            patient_id = UUID(patient_id_str)
        except ValueError:
            patient_id = None

    return account, patient_id


async def get_current_patient_profile(
    account_context: Tuple[FamilyAccount, Optional[UUID]] = Depends(get_current_patient_account),
    db: AsyncSession = Depends(get_db)
) -> Tuple[FamilyAccount, Patient]:
    """
    Requires an active selected patient profile.
    Guarantees server-side verification: the patient profile must belong
    to the authenticated family account and must not be soft-deleted.
    """
    account, patient_id = account_context

    if not patient_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Profile selection required. Please select a patient profile first."
        )

    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient or patient.familyId != account.familyId:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized: active profile does not belong to your family account."
        )

    return account, patient


async def get_optional_patient_profile(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db)
) -> Optional[Tuple[FamilyAccount, Patient]]:
    """
    Attempts to extract and validate the active patient profile from bearer credentials if present.
    Returns None if unauthenticated, missing credentials, invalid token, or profile does not belong
    to the family account. Never raises 401/403 (used for optional auth endpoints).
    """
    if not credentials or not credentials.credentials:
        return None
    try:
        token = credentials.credentials
        payload = decode_access_token(token)
        if payload.get("type") != "PATIENT_PORTAL":
            return None
        sub = payload.get("sub")
        if not sub:
            return None
        account_id = UUID(sub)
        account = await family_account_repo.get_by_id(db, account_id)
        if not account or not account.isActive:
            return None
        patient_id_str = payload.get("patientId")
        if not patient_id_str:
            return None
        patient_id = UUID(patient_id_str)
        patient = await patient_repo.get_by_id(db, patient_id)
        if not patient or patient.familyId != account.familyId:
            return None
        return account, patient
    except Exception:
        return None

