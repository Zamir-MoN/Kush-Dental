import secrets
import hashlib
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException, status
from typing import Tuple, List, Optional
from uuid import UUID
from datetime import datetime, timezone

from app.models import FamilyAccount, Patient, FamilyGroup, AuditResult, User
from app.repositories import family_account_repo, patient_repo, family_repo, audit_repo
from app.schemas.patient_account import (
    PatientAccountLoginRequest,
    PatientPortalTokenResponse,
    PatientProfileSummary,
    FamilyAccountSummary,
    PatientAccountStatusResponse,
    PatientPortalMeResponse
)
from app.utils.security import verify_password, get_password_hash, check_needs_rehash, create_access_token
from app.utils.phone import canonicalize_phone

async def get_patient_account_status(db: AsyncSession, patient_id: UUID) -> PatientAccountStatusResponse:
    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient not found")

    clean_email = patient.email.strip().lower() if patient.email else None
    
    if not patient.familyId:
        canonical_phone = canonicalize_phone(patient.phone)
        if not canonical_phone:
            return PatientAccountStatusResponse(
                status="ATTENTION_REQUIRED",
                email=clean_email,
                phone=patient.phone,
                isHead=patient.isFamilyHead,
                message="Patient has an invalid phone number. Update phone demographics before activating portal access."
            )
        existing_families = await family_repo.get_by_canonical_phone(db, canonical_phone)
        unlinked_patients = await patient_repo.get_unlinked_by_phone(db, patient.phone)
        if len(existing_families) > 1 or (len(existing_families) == 0 and len(unlinked_patients) > 1):
            return PatientAccountStatusResponse(
                status="ATTENTION_REQUIRED",
                email=clean_email,
                phone=patient.phone,
                isHead=patient.isFamilyHead,
                message="Multiple family groups or unlinked historical records share this phone number. Front desk review required."
            )
        if not clean_email:
            return PatientAccountStatusResponse(
                status="ATTENTION_REQUIRED",
                email=None,
                phone=patient.phone,
                isHead=patient.isFamilyHead,
                message="Patient has no email address. Please update demographics to add an email address before activation."
            )
        return PatientAccountStatusResponse(
            status="NOT_ACTIVATED",
            email=clean_email,
            phone=patient.phone,
            isHead=patient.isFamilyHead,
            message="Patient is eligible for portal activation."
        )

    # Patient has familyId -> check FamilyAccount
    account = await family_account_repo.get_by_family_id(db, patient.familyId)
    if not account:
        if not clean_email:
            return PatientAccountStatusResponse(
                status="ATTENTION_REQUIRED",
                email=None,
                phone=patient.phone,
                familyId=patient.familyId,
                isHead=patient.isFamilyHead,
                message="Patient has no email address. Please update demographics to add an email address before activation."
            )
        return PatientAccountStatusResponse(
            status="NOT_ACTIVATED",
            email=clean_email,
            phone=patient.phone,
            familyId=patient.familyId,
            isHead=patient.isFamilyHead,
            message="Patient is eligible for portal activation."
        )

    if not account.isActive:
        return PatientAccountStatusResponse(
            status="DEACTIVATED",
            email=account.email,
            phone=account.phone,
            familyId=account.familyId,
            isHead=patient.isFamilyHead,
            mustChangePassword=account.mustChangePassword,
            createdAt=account.createdAt,
            message="Family portal account is currently deactivated."
        )

    return PatientAccountStatusResponse(
        status="ACTIVE",
        email=account.email,
        phone=account.phone,
        familyId=account.familyId,
        isHead=patient.isFamilyHead,
        mustChangePassword=account.mustChangePassword,
        createdAt=account.createdAt,
        message="Patient portal account is active."
    )


async def activate_patient_account(
    db: AsyncSession,
    patient_id: UUID,
    email_override: Optional[str] = None,
    current_user: Optional[User] = None
) -> Tuple[FamilyAccount, bool, str]:
    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient not found")

    target_email = (email_override or patient.email or "").strip().lower()
    if not target_email or "@" not in target_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Patient email is required for portal activation. Please update patient demographics."
        )

    canonical_phone = canonicalize_phone(patient.phone)
    if not canonical_phone:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Patient phone number is invalid. Valid phone is required for account activation."
        )

    # Initial password convention: remove Indian +91 prefix
    if canonical_phone.startswith("+91") and len(canonical_phone) == 13:
        initial_password = canonical_phone[3:]
    else:
        initial_password = canonical_phone.lstrip("+")

    if len(initial_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Phone number cannot produce a valid initial password (minimum 6 digits required)."
        )

    # Reconcile FamilyGroup
    family_id: UUID
    if patient.familyId:
        family_id = patient.familyId
    else:
        await family_repo.lock_phone_concurrency(db, canonical_phone)
        existing_families = await family_repo.get_by_canonical_phone(db, canonical_phone)
        unlinked_patients = await patient_repo.get_unlinked_by_phone(db, patient.phone)

        if len(existing_families) > 1 or (len(existing_families) == 0 and len(unlinked_patients) > 1):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "AMBIGUOUS_FAMILY_GROUP",
                    "message": "Multiple historical records or family groups share this phone number. Please resolve family association before activating portal access."
                }
            )

        if len(existing_families) == 1:
            target_family = existing_families[0]
            patient.familyId = target_family.id
            db.add(patient)
            await db.flush()
            family_id = target_family.id
        else:
            # Create new family group with this patient as head
            new_family = await family_repo.create(db, canonical_phone=canonical_phone, head_patient_id=patient.id)
            patient.familyId = new_family.id
            patient.isFamilyHead = True
            db.add(patient)
            await db.flush()
            family_id = new_family.id

    # Check existing account for this family
    existing_family_acc = await family_account_repo.get_by_family_id_for_update(db, family_id)
    if existing_family_acc:
        if not existing_family_acc.isActive:
            existing_family_acc.isActive = True
            db.add(existing_family_acc)
            await db.flush()
        if not patient.email:
            patient.email = existing_family_acc.email
            db.add(patient)
            await db.flush()
        return existing_family_acc, False, f"Patient is associated with existing active family account ({existing_family_acc.email})."

    # Check if target email belongs to another family account
    existing_email_acc = await family_account_repo.get_by_email(db, target_email)
    if existing_email_acc and existing_email_acc.familyId != family_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "EMAIL_ALREADY_IN_USE",
                "message": f"Email address '{target_email}' is already associated with another family account. Please provide a unique email address."
            }
        )

    # Create new FamilyAccount
    password_hash = get_password_hash(initial_password)
    account = await family_account_repo.create(
        db=db,
        family_id=family_id,
        email=target_email,
        phone=canonical_phone,
        password_hash=password_hash,
        must_change_password=True,
        is_active=True,
        last_selected_patient_id=patient.id
    )

    if patient.email != target_email:
        patient.email = target_email
        db.add(patient)
        await db.flush()

    actor_id = current_user.id if current_user else None
    await audit_repo.log_event(
        db=db,
        action="PATIENT_PORTAL_ACTIVATED",
        resource_type="FamilyAccount",
        result=AuditResult.SUCCESS,
        actor_id=actor_id,
        resource_id=account.id,
        metadata_={"patientId": str(patient.id), "familyId": str(family_id)}
    )

    return account, True, f"Portal account activated successfully. Login ID: {target_email}."


async def toggle_account_status(
    db: AsyncSession,
    patient_id: UUID,
    activate: bool,
    current_user: Optional[User] = None
) -> FamilyAccount:
    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient or not patient.familyId:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient or family group not found")

    account = await family_account_repo.get_by_family_id_for_update(db, patient.familyId)
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No portal account found for this family")

    account.isActive = activate
    account.updatedAt = datetime.now(timezone.utc)
    db.add(account)
    
    action = "PATIENT_PORTAL_ACTIVATED" if activate else "PATIENT_PORTAL_DEACTIVATED"
    await audit_repo.log_event(
        db=db,
        action=action,
        resource_type="FamilyAccount",
        result=AuditResult.SUCCESS,
        actor_id=current_user.id if current_user else None,
        resource_id=account.id,
        metadata_={"familyId": str(patient.familyId)}
    )
    await db.commit()
    return account


async def authenticate_patient(
    db: AsyncSession,
    login_req: PatientAccountLoginRequest
) -> Tuple[PatientPortalTokenResponse, str]:
    normalized_email = login_req.email.strip().lower()
    account = await family_account_repo.get_by_email(db, normalized_email)

    if not account:
        await audit_repo.log_event(
            db=db,
            action="PATIENT_LOGIN",
            resource_type="FamilyAccount",
            result=AuditResult.FAILURE,
            metadata_={"email": normalized_email, "reason": "ACCOUNT_NOT_FOUND"}
        )
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    if not account.isActive:
        await audit_repo.log_event(
            db=db,
            action="PATIENT_LOGIN",
            resource_type="FamilyAccount",
            result=AuditResult.FAILURE,
            resource_id=account.id,
            metadata_={"email": normalized_email, "reason": "ACCOUNT_DEACTIVATED"}
        )
        await db.commit()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been deactivated. Please contact the clinic.")

    if not verify_password(login_req.password, account.passwordHash):
        await audit_repo.log_event(
            db=db,
            action="PATIENT_LOGIN",
            resource_type="FamilyAccount",
            result=AuditResult.FAILURE,
            resource_id=account.id,
            metadata_={"email": normalized_email, "reason": "INVALID_PASSWORD"}
        )
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    if check_needs_rehash(account.passwordHash):
        account.passwordHash = get_password_hash(login_req.password)
        db.add(account)
        await db.flush()

    # Load all active patient profiles belonging to this family
    profiles = await patient_repo.get_by_family_id(db, account.familyId)
    if not profiles:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No active patient records associated with this account.")

    raw_refresh_token = secrets.token_urlsafe(32)
    hashed_refresh = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
    await family_account_repo.create_refresh_token(db, account.id, hashed_refresh)

    # Single-profile account: auto-select profile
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
        return PatientPortalTokenResponse(
            access_token=access_token,
            mustChangePassword=account.mustChangePassword,
            requiresProfileSelection=False,
            selectedPatient=PatientProfileSummary.model_validate(selected_patient),
            availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles]
        ), raw_refresh_token

    # Multiple profiles: display profile selection screen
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
    return PatientPortalTokenResponse(
        access_token=access_token,
        mustChangePassword=account.mustChangePassword,
        requiresProfileSelection=True,
        selectedPatient=None,
        availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles]
    ), raw_refresh_token


async def authenticate_patient_google(
    db: AsyncSession,
    credential: str
) -> Tuple[PatientPortalTokenResponse, str]:
    from app.utils.google_auth import verify_google_id_token_async
    from app.core.config import settings

    id_info = await verify_google_id_token_async(credential, settings.GOOGLE_CLIENT_ID)
    normalized_email = id_info["email"]

    # Server-side lookup against existing activated FamilyAccount
    account = await family_account_repo.get_by_email(db, normalized_email)

    if not account:
        await audit_repo.log_event(
            db=db,
            action="PATIENT_LOGIN_GOOGLE",
            resource_type="FamilyAccount",
            result=AuditResult.FAILURE,
            metadata_={"email": normalized_email, "reason": "ACCOUNT_NOT_FOUND"}
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This Google account is not associated with an activated patient portal account. Please contact reception."
        )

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

    # Load all active patient profiles belonging to this family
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

    # Single-profile account: auto-select profile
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
        return PatientPortalTokenResponse(
            access_token=access_token,
            mustChangePassword=account.mustChangePassword,
            requiresProfileSelection=False,
            selectedPatient=PatientProfileSummary.model_validate(selected_patient),
            availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles]
        ), raw_refresh_token

    # Multiple profiles: display profile selection screen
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
    return PatientPortalTokenResponse(
        access_token=access_token,
        mustChangePassword=account.mustChangePassword,
        requiresProfileSelection=True,
        selectedPatient=None,
        availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles]
    ), raw_refresh_token



async def select_patient_profile(
    db: AsyncSession,
    account_id: UUID,
    patient_id: UUID
) -> Tuple[PatientPortalTokenResponse, Patient]:
    account = await family_account_repo.get_by_id(db, account_id)
    if not account or not account.isActive:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session or account deactivated.")

    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient or patient.familyId != account.familyId:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized: selected patient does not belong to your family account.")

    # Update account lastSelectedPatientId
    await family_account_repo.update_account(db, account, last_selected_patient_id=patient.id)

    access_token = create_access_token({
        "sub": str(account.id),
        "familyId": str(account.familyId),
        "patientId": str(patient.id),
        "type": "PATIENT_PORTAL"
    })

    profiles = await patient_repo.get_by_family_id(db, account.familyId)
    await audit_repo.log_event(
        db=db,
        action="PROFILE_SELECTED",
        resource_type="Patient",
        result=AuditResult.SUCCESS,
        actor_id=account.id,
        resource_id=patient.id,
        metadata_={"familyId": str(account.familyId)}
    )
    await db.commit()

    return PatientPortalTokenResponse(
        access_token=access_token,
        mustChangePassword=account.mustChangePassword,
        requiresProfileSelection=False,
        selectedPatient=PatientProfileSummary.model_validate(patient),
        availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles]
    ), patient


async def refresh_patient_session(
    db: AsyncSession,
    raw_refresh_token: str
) -> Tuple[PatientPortalTokenResponse, str]:
    hashed_token = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
    token_record = await family_account_repo.get_refresh_token_for_update(db, hashed_token)

    if not token_record:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token.")

    if token_record.expiresAt < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired.")

    if token_record.revokedAt:
        # Token reuse detected -> revoke lineage
        await family_account_repo.revoke_lineage_family(db, token_record.familyId)
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token reuse detected. Session terminated.")

    # Valid token: rotate
    new_raw_token = secrets.token_urlsafe(32)
    new_hashed = hashlib.sha256(new_raw_token.encode()).hexdigest()
    await family_account_repo.create_replacement_refresh_token(db, token_record, new_hashed)

    account = await family_account_repo.get_by_id(db, token_record.familyAccountId)
    if not account or not account.isActive:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found or deactivated.")

    profiles = await patient_repo.get_by_family_id(db, account.familyId)
    if not profiles:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No active profiles found.")

    selected: Optional[Patient] = None
    if account.lastSelectedPatientId:
        for p in profiles:
            if p.id == account.lastSelectedPatientId:
                selected = p
                break

    if not selected and len(profiles) == 1:
        selected = profiles[0]

    requires_selection = selected is None and len(profiles) > 1

    access_token = create_access_token({
        "sub": str(account.id),
        "familyId": str(account.familyId),
        "patientId": str(selected.id) if selected else None,
        "type": "PATIENT_PORTAL"
    })

    await db.commit()

    return PatientPortalTokenResponse(
        access_token=access_token,
        mustChangePassword=account.mustChangePassword,
        requiresProfileSelection=requires_selection,
        selectedPatient=PatientProfileSummary.model_validate(selected) if selected else None,
        availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles]
    ), new_raw_token


async def change_patient_password(
    db: AsyncSession,
    account_id: UUID,
    current_password: str,
    new_password: str
) -> None:
    account = await family_account_repo.get_by_id_for_update(db, account_id)
    if not account or not account.isActive:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found or inactive.")

    if not verify_password(current_password, account.passwordHash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")

    if len(new_password) < 8:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="New password must be at least 8 characters.")

    account.passwordHash = get_password_hash(new_password)
    account.mustChangePassword = False
    account.updatedAt = datetime.now(timezone.utc)
    db.add(account)

    await audit_repo.log_event(
        db=db,
        action="PATIENT_PASSWORD_CHANGED",
        resource_type="FamilyAccount",
        result=AuditResult.SUCCESS,
        actor_id=account.id
    )
    await db.commit()


async def logout_patient(db: AsyncSession, raw_refresh_token: Optional[str]) -> None:
    if raw_refresh_token:
        hashed_token = hashlib.sha256(raw_refresh_token.encode()).hexdigest()
        await family_account_repo.revoke_refresh_token(db, hashed_token)
        await db.commit()
