import secrets
import hashlib
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException, status
from typing import Tuple
from datetime import datetime, timezone
from app.models import User, Role, AuditResult
from app.repositories import user_repo, refresh_token_repo, audit_repo, family_account_repo, patient_repo
from app.schemas.auth import LoginRequest, TokenResponse, UnifiedLoginResponse
from app.schemas.user import UserResponse
from app.schemas.patient_account import PatientProfileSummary, FamilyAccountSummary
from app.utils.security import verify_password, get_password_hash, check_needs_rehash, create_access_token
from app.core.config import settings
from app.utils.logger import logger

async def authenticate_user(db: AsyncSession, login_req: LoginRequest) -> Tuple[UnifiedLoginResponse, str, str]:
    """
    Unified authentication: authoritatively determines role from database.
    Checks:
    1. Staff / Doctor accounts (User table) -> DOCTOR or STAFF role
    2. Patient accounts (FamilyAccount table) -> PATIENT role
    Rejects inactive accounts (403), invalid passwords (401), invalid accounts (401).
    Returns (UnifiedLoginResponse, raw_refresh_token, account_type) where account_type is 'DOCTOR', 'STAFF', or 'PATIENT'.
    """
    normalized_email = login_req.email.strip().lower()

    try:
        # 1. Check internal clinic accounts (User table: DOCTOR / STAFF)
        user = await user_repo.get_by_email(db, normalized_email)
        if user:
            if user.deletedAt is not None:
                await audit_repo.log_event(
                    db, "LOGIN", "User", AuditResult.FAILURE,
                    actor_id=user.id,
                    metadata_={"reason": "ACCOUNT_DEACTIVATED", "email": normalized_email}
                )
                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Account is deactivated. Please contact the administrator."
                )

            if user.role == Role.ADMIN:
                await audit_repo.log_event(
                    db, "LOGIN", "User", AuditResult.FAILURE,
                    actor_id=user.id,
                    metadata_={"reason": "ADMIN_LOGIN_UNSUPPORTED"}
                )
                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid credentials"
                )

            if not verify_password(login_req.password, user.passwordHash):
                await audit_repo.log_event(
                    db, "LOGIN", "User", AuditResult.FAILURE,
                    actor_id=user.id,
                    metadata_={"reason": "INVALID_PASSWORD"}
                )
                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid email or password."
                )

            if check_needs_rehash(user.passwordHash):
                user.passwordHash = get_password_hash(login_req.password)
                await db.flush()

            access_token = create_access_token({"sub": str(user.id), "role": user.role.value})
            raw_refresh_token = secrets.token_urlsafe(32)
            hashed_refresh_token = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
            await refresh_token_repo.create(db, user.id, hashed_refresh_token)

            await audit_repo.log_event(db, "LOGIN", "User", AuditResult.SUCCESS, actor_id=user.id)
            await db.commit()

            token_resp = UnifiedLoginResponse(
                access_token=access_token,
                token_type="bearer",
                role=user.role.value,
                redirect_url="/staff/dashboard",
                user=UserResponse.model_validate(user)
            )
            return token_resp, raw_refresh_token, user.role.value

        # 2. Check patient portal accounts (FamilyAccount table)
        account = await family_account_repo.get_by_email(db, normalized_email)
        if account:
            if not account.isActive:
                await audit_repo.log_event(
                    db, "PATIENT_LOGIN", "FamilyAccount", AuditResult.FAILURE,
                    resource_id=account.id,
                    metadata_={"email": normalized_email, "reason": "ACCOUNT_DEACTIVATED"}
                )
                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This account has been deactivated. Please contact the clinic."
                )

            if not verify_password(login_req.password, account.passwordHash):
                await audit_repo.log_event(
                    db, "PATIENT_LOGIN", "FamilyAccount", AuditResult.FAILURE,
                    resource_id=account.id,
                    metadata_={"email": normalized_email, "reason": "INVALID_PASSWORD"}
                )
                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid email or password."
                )

            if check_needs_rehash(account.passwordHash):
                account.passwordHash = get_password_hash(login_req.password)
                db.add(account)
                await db.flush()

            profiles = await patient_repo.get_by_family_id(db, account.familyId)
            if not profiles:
                await audit_repo.log_event(
                    db, "PATIENT_LOGIN", "FamilyAccount", AuditResult.FAILURE,
                    resource_id=account.id,
                    metadata_={"email": normalized_email, "reason": "NO_ACTIVE_PROFILES"}
                )
                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="No active patient records associated with this account."
                )

            raw_refresh_token = secrets.token_urlsafe(32)
            hashed_refresh = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
            await family_account_repo.create_refresh_token(db, account.id, hashed_refresh)

            if len(profiles) == 1:
                selected_patient = profiles[0]
                await family_account_repo.update_account(
                    db=db,
                    account=account,
                    last_selected_patient_id=selected_patient.id,
                    record_login=True
                )
                access_token = create_access_token({
                    "sub": str(account.id),
                    "familyId": str(account.familyId),
                    "patientId": str(selected_patient.id),
                    "type": "PATIENT_PORTAL"
                })
                await audit_repo.log_event(
                    db=db,
                    action="PATIENT_LOGIN",
                    resource_type="FamilyAccount",
                    result=AuditResult.SUCCESS,
                    actor_id=account.id,
                    resource_id=selected_patient.id
                )
                await db.commit()
                token_resp = UnifiedLoginResponse(
                    access_token=access_token,
                    token_type="bearer",
                    role="PATIENT",
                    redirect_url="/book",
                    mustChangePassword=account.mustChangePassword,
                    requiresProfileSelection=False,
                    selectedPatient=PatientProfileSummary.model_validate(selected_patient),
                    availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles],
                    account=FamilyAccountSummary.model_validate(account)
                )
                return token_resp, raw_refresh_token, "PATIENT"

            # Multiple profiles: display profile selection
            await family_account_repo.update_account(db, account, record_login=True)
            access_token = create_access_token({
                "sub": str(account.id),
                "familyId": str(account.familyId),
                "patientId": None,
                "type": "PATIENT_PORTAL"
            })
            await audit_repo.log_event(
                db=db,
                action="PATIENT_LOGIN",
                resource_type="FamilyAccount",
                result=AuditResult.SUCCESS,
                actor_id=account.id
            )
            await db.commit()
            token_resp = UnifiedLoginResponse(
                access_token=access_token,
                token_type="bearer",
                role="PATIENT",
                redirect_url="/book",
                mustChangePassword=account.mustChangePassword,
                requiresProfileSelection=True,
                selectedPatient=None,
                availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles],
                account=FamilyAccountSummary.model_validate(account)
            )
            return token_resp, raw_refresh_token, "PATIENT"

        # 3. Account not found in either table
        await audit_repo.log_event(
            db, "LOGIN", "User", AuditResult.FAILURE,
            metadata_={"email": normalized_email, "reason": "ACCOUNT_NOT_FOUND"}
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password."
        )

    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise e

async def refresh_session(db: AsyncSession, raw_refresh_token: str) -> Tuple[TokenResponse, str]:
    hashed_refresh_token = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
    
    try:
        token_record = await refresh_token_repo.get_by_hashed_token_for_update(db, hashed_refresh_token)
        
        if not token_record:
            await db.rollback()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
            
        if token_record.expiresAt < datetime.now(timezone.utc):
            await db.rollback()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired")
            
        if token_record.revokedAt:
            # Token reuse detected! Revoke the whole family.
            await refresh_token_repo.revoke_family(db, token_record.familyId)
            await db.commit()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
            
        # Valid token, proceed with rotation
        new_raw_refresh_token = secrets.token_urlsafe(32)
        new_hashed_refresh_token = hashlib.sha256(new_raw_refresh_token.encode()).hexdigest()
        
        await refresh_token_repo.create_replacement(db, token_record, new_hashed_refresh_token)
        
        user = await user_repo.get_by_id_for_update(db, token_record.userId)
        if not user or user.deletedAt is not None:
            await db.rollback()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
            
        access_token = create_access_token({"sub": str(user.id), "role": user.role.value})
        
        await audit_repo.log_event(db, "SESSION_REFRESHED", "User", AuditResult.SUCCESS, actor_id=user.id)
        await db.commit()
        
        token_resp = TokenResponse(
            access_token=access_token,
            user=UserResponse.model_validate(user)
        )
        return token_resp, new_raw_refresh_token
        
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise e

async def logout_user(db: AsyncSession, raw_refresh_token: str) -> None:
    if not raw_refresh_token:
        return
        
    hashed_refresh_token = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
    
    try:
        await refresh_token_repo.revoke_token(db, hashed_refresh_token)
        await audit_repo.log_event(db, "LOGOUT", "User", AuditResult.SUCCESS)
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise e

async def authenticate_google_user(db: AsyncSession, credential: str) -> Tuple[TokenResponse, str, str]:
    from app.utils.google_auth import verify_google_id_token_async

    try:
        id_info = await verify_google_id_token_async(credential, settings.GOOGLE_CLIENT_ID)
    except HTTPException as exc:
        if exc.status_code == status.HTTP_401_UNAUTHORIZED:
            await audit_repo.log_event(
                db, "LOGIN_GOOGLE", "User", AuditResult.FAILURE,
                metadata_={"reason": "INVALID_TOKEN", "detail": str(exc.detail)}
            )
            await db.commit()
        raise

    normalized_email = id_info["email"]

    # 1. Check Staff / Doctor allowlist
    staff_allowlist = (settings.SEED_STAFF_EMAIL or "").strip().lower()
    doctor_allowlist = (settings.SEED_DOCTOR_EMAIL or "").strip().lower()

    expected_role: Role | None = None
    if staff_allowlist and normalized_email == staff_allowlist:
        expected_role = Role.STAFF
    elif doctor_allowlist and normalized_email == doctor_allowlist:
        expected_role = Role.DOCTOR

    if expected_role is not None:
        user = await user_repo.get_by_email(db, normalized_email)
        if not user:
            logger.warning(f"Google login failed: allowlisted email {normalized_email} has no user record in database")
            await audit_repo.log_event(
                db, "LOGIN_GOOGLE", "User", AuditResult.FAILURE,
                metadata_={"reason": "USER_NOT_FOUND", "email": normalized_email}
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account record not found"
            )

        if user.deletedAt is not None:
            logger.warning(f"Google login failed: user {user.id} is deactivated")
            await audit_repo.log_event(
                db, "LOGIN_GOOGLE", "User", AuditResult.FAILURE,
                actor_id=user.id,
                metadata_={"reason": "ACCOUNT_DEACTIVATED", "email": normalized_email}
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is deactivated"
            )

        if user.role != expected_role:
            logger.warning(f"Google login role mismatch: user {user.id} has role {user.role}, expected {expected_role}")
            await audit_repo.log_event(
                db, "LOGIN_GOOGLE", "User", AuditResult.FAILURE,
                actor_id=user.id,
                metadata_={"reason": "ROLE_MISMATCH", "actual_role": user.role.value, "expected_role": expected_role.value}
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account role mismatch"
            )

        access_token = create_access_token({"sub": str(user.id), "role": user.role.value})
        raw_refresh_token = secrets.token_urlsafe(32)
        hashed_refresh_token = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
        await refresh_token_repo.create(db, user.id, hashed_refresh_token)

        await audit_repo.log_event(
            db, "LOGIN_GOOGLE", "User", AuditResult.SUCCESS,
            actor_id=user.id,
            metadata_={"role": user.role.value}
        )
        await db.commit()

        token_resp = TokenResponse(
            access_token=access_token,
            token_type="bearer",
            role=user.role.value,
            redirect_url="/staff/dashboard",
            user=UserResponse.model_validate(user)
        )
        return token_resp, raw_refresh_token, user.role.value

    # 2. Check Patient Portal (FamilyAccount)
    account = await family_account_repo.get_by_email(db, normalized_email)
    if account:
        if not account.isActive:
            await audit_repo.log_event(
                db=db,
                action="PATIENT_LOGIN_GOOGLE",
                resource_type="FamilyAccount",
                result=AuditResult.FAILURE,
                resource_id=account.id,
                metadata_={"email": normalized_email, "reason": "ACCOUNT_DEACTIVATED"}
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account has been deactivated. Please contact the clinic."
            )

        profiles = await patient_repo.get_by_family_id(db, account.familyId)
        if not profiles:
            await audit_repo.log_event(
                db=db,
                action="PATIENT_LOGIN_GOOGLE",
                resource_type="FamilyAccount",
                result=AuditResult.FAILURE,
                resource_id=account.id,
                metadata_={"email": normalized_email, "reason": "NO_ACTIVE_PROFILES"}
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No active patient records associated with this account."
            )

        raw_refresh_token = secrets.token_urlsafe(32)
        hashed_refresh = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
        await family_account_repo.create_refresh_token(db, account.id, hashed_refresh)

        if len(profiles) == 1:
            selected_patient = profiles[0]
            await family_account_repo.update_account(
                db=db,
                account=account,
                last_selected_patient_id=selected_patient.id,
                record_login=True
            )
            access_token = create_access_token({
                "sub": str(account.id),
                "familyId": str(account.familyId),
                "patientId": str(selected_patient.id),
                "type": "PATIENT_PORTAL"
            })
            await audit_repo.log_event(
                db=db,
                action="PATIENT_LOGIN_GOOGLE",
                resource_type="FamilyAccount",
                result=AuditResult.SUCCESS,
                actor_id=account.id,
                resource_id=selected_patient.id
            )
            await db.commit()
            token_resp = TokenResponse(
                access_token=access_token,
                token_type="bearer",
                role="PATIENT",
                redirect_url="/book",
                mustChangePassword=account.mustChangePassword,
                requiresProfileSelection=False,
                selectedPatient=PatientProfileSummary.model_validate(selected_patient),
                availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles],
                account=FamilyAccountSummary.model_validate(account)
            )
            return token_resp, raw_refresh_token, "PATIENT"

        # Multiple profiles: display profile selection
        await family_account_repo.update_account(db, account, record_login=True)
        access_token = create_access_token({
            "sub": str(account.id),
            "familyId": str(account.familyId),
            "patientId": None,
            "type": "PATIENT_PORTAL"
        })
        await audit_repo.log_event(
            db=db,
            action="PATIENT_LOGIN_GOOGLE",
            resource_type="FamilyAccount",
            result=AuditResult.SUCCESS,
            actor_id=account.id
        )
        await db.commit()
        token_resp = TokenResponse(
            access_token=access_token,
            token_type="bearer",
            role="PATIENT",
            redirect_url="/book",
            mustChangePassword=account.mustChangePassword,
            requiresProfileSelection=True,
            selectedPatient=None,
            availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles],
            account=FamilyAccountSummary.model_validate(account)
        )
        return token_resp, raw_refresh_token, "PATIENT"

    # 3. Not found in either system
    logger.warning(f"Google login rejected for unauthorized email: {normalized_email}")
    await audit_repo.log_event(
        db, "LOGIN_GOOGLE", "User", AuditResult.FAILURE,
        metadata_={"reason": "UNAUTHORIZED_EMAIL", "email": normalized_email}
    )
    await db.commit()
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Google account is not authorized. Please contact the clinic."
    )
