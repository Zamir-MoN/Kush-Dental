from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List, Optional
from uuid import UUID
from app.db.session import get_db
from app.schemas.patient import PatientCreate, PatientUpdate, PatientResponse, PatientSearchResponse, FamilyGroupResponse
from app.schemas.patient_account import (
    PatientAccountStatusResponse,
    ActivatePatientAccountRequest,
    ActivatePatientAccountResponse,
    PatientProfileSummary
)
from app.schemas.appointment import PatientLookupResponse
from app.models import Role, User, AuditResult
from app.repositories import patient_repo, audit_repo
from app.api.dependencies import require_roles, verify_csrf_token, require_manual_delete_enabled

router = APIRouter()

# STAFF: CREATE/READ/UPDATE demographics only. no clinical history. no DELETE.

@router.get("/search", response_model=PatientSearchResponse)
async def search_patients(
    q: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    """
    Search patients by phone or name.
    """
    patients, total = await patient_repo.search_patients(db, q, skip=skip, limit=limit)
    return PatientSearchResponse(
        total=total,
        skip=skip,
        limit=limit,
        data=patients
    )

@router.get("/check-phone")
async def check_phone_duplicate(
    phone: str = Query(..., min_length=3),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    """
    Precheck endpoint for duplicate phone lookup during patient registration.
    """
    from app.services import family_service
    return await family_service.check_phone_duplicate_status(db, phone)


@router.post("", response_model=PatientResponse, status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf_token)])
async def create_patient(
    patient_in: PatientCreate,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    from app.services import family_service
    try:
        patient, family, outcome = await family_service.convert_patient_with_family(
            db=db,
            name=patient_in.fullName,
            phone=patient_in.phone,
            email=patient_in.email,
            confirm_existing_family=patient_in.confirmExistingFamily,
            target_family_id=patient_in.targetFamilyId,
            current_user=current_user
        )
        await audit_repo.log_event(
            db=db,
            action="PATIENT_CREATED",
            resource_type="Patient",
            result=AuditResult.SUCCESS,
            actor_id=current_user.id,
            resource_id=patient.id,
            metadata_={"outcome": outcome, "familyId": str(family.id)}
        )
        await db.commit()
        return patient
    except HTTPException:
        await db.rollback()
        raise
    except Exception as e:
        await audit_repo.log_event(db, "PATIENT_CREATED", "Patient", AuditResult.FAILURE, actor_id=current_user.id)
        await db.rollback()
        raise e

@router.get("", response_model=List[PatientResponse])
async def list_patients(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    return await patient_repo.get_all(db, skip=skip, limit=limit)

@router.get("/{patient_id}", response_model=PatientResponse)
async def get_patient(
    patient_id: UUID,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient not found")
    return patient

@router.patch("/{patient_id}", response_model=PatientResponse, dependencies=[Depends(verify_csrf_token)])
async def update_patient(
    patient_id: UUID,
    patient_update: PatientUpdate,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient not found")
    
    new_phone = patient_update.phone if patient_update.phone is not None else patient.phone
    new_name = patient_update.fullName if patient_update.fullName is not None else patient.fullName
    existing = await patient_repo.get_by_phone_and_name(db, new_phone, new_name)
    if existing and existing.id != patient.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "PATIENT_ALREADY_EXISTS",
                "message": f"Another patient named '{existing.fullName}' with phone '{existing.phone}' already exists.",
                "existingPatient": {
                    "id": str(existing.id),
                    "displayId": existing.displayId,
                    "fullName": existing.fullName,
                    "phone": existing.phone,
                }
            }
        )

    try:
        patient = await patient_repo.update(db, patient, patient_update)
        await audit_repo.log_event(db, "PATIENT_UPDATED", "Patient", AuditResult.SUCCESS, actor_id=current_user.id, resource_id=patient.id)
        await db.commit()
        return patient
    except Exception as e:
        await audit_repo.log_event(db, "PATIENT_UPDATED", "Patient", AuditResult.FAILURE, actor_id=current_user.id, resource_id=patient.id)
        await db.rollback()
        raise e

@router.get("/{patient_id}/family", response_model=Optional[FamilyGroupResponse])
async def get_patient_family(
    patient_id: UUID,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient not found")
    if not patient.familyId:
        return None
    from app.repositories import family_repo
    return await family_repo.get_by_id(db, patient.familyId)

@router.delete("/{patient_id}", status_code=status.HTTP_200_OK, dependencies=[Depends(verify_csrf_token), Depends(require_manual_delete_enabled)])
async def delete_patient(
    patient_id: UUID,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN])),
    db: AsyncSession = Depends(get_db)
):
    from sqlalchemy import select, update
    from datetime import datetime, timezone
    from app.models import Appointment, AppointmentStatus, FamilyGroup

    patient = await patient_repo.get_by_id(db, patient_id)
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient not found")

    # Safety check: Cannot delete patient with active appointments
    active_apts_res = await db.execute(
        select(Appointment).where(
            Appointment.patientId == patient_id,
            Appointment.status.in_([AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED]),
            Appointment.deletedAt.is_(None)
        )
    )
    if active_apts_res.scalars().first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete patient with active appointments. Please cancel or delete the appointments first."
        )

    # Clean up family head relationship if patient is the head
    await db.execute(
        update(FamilyGroup)
        .where(FamilyGroup.headPatientId == patient_id)
        .values(headPatientId=None, updatedAt=datetime.now(timezone.utc))
    )

    try:
        await patient_repo.soft_delete(db, patient)
        await audit_repo.log_event(
            db, 
            "PATIENT_DELETED", 
            "Patient", 
            AuditResult.SUCCESS, 
            actor_id=current_user.id, 
            resource_id=patient.id
        )
        await db.commit()
        return {"detail": "Patient deleted successfully", "id": str(patient_id)}
    except Exception as e:
        await audit_repo.log_event(
            db, 
            "PATIENT_DELETED", 
            "Patient", 
            AuditResult.FAILURE, 
            actor_id=current_user.id, 
            resource_id=patient.id
        )
        await db.rollback()
        raise e


# --- Staff Account Management Endpoints for Patient Portal ---

@router.get("/{patient_id}/account", response_model=PatientAccountStatusResponse)
async def get_patient_account_status(
    patient_id: UUID,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    from app.services import patient_portal_service
    return await patient_portal_service.get_patient_account_status(db, patient_id)


@router.post("/{patient_id}/activate-account", response_model=ActivatePatientAccountResponse, dependencies=[Depends(verify_csrf_token)])
async def activate_patient_account(
    patient_id: UUID,
    act_req: Optional[ActivatePatientAccountRequest] = None,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    from app.services import patient_portal_service
    email_override = act_req.email if act_req else None
    account, is_new, message = await patient_portal_service.activate_patient_account(
        db=db,
        patient_id=patient_id,
        email_override=email_override,
        current_user=current_user
    )
    patient = await patient_repo.get_by_id(db, patient_id)
    await db.commit()
    return ActivatePatientAccountResponse(
        success=True,
        status="ACTIVE",
        email=account.email,
        familyId=account.familyId,
        isNewAccount=is_new,
        message=message,
        patient=PatientProfileSummary.model_validate(patient)
    )


@router.post("/{patient_id}/deactivate-account", dependencies=[Depends(verify_csrf_token)])
async def deactivate_patient_account(
    patient_id: UUID,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    from app.services import patient_portal_service
    await patient_portal_service.toggle_account_status(
        db=db,
        patient_id=patient_id,
        activate=False,
        current_user=current_user
    )
    return {"success": True, "status": "DEACTIVATED", "message": "Portal account deactivated."}


@router.post("/{patient_id}/reactivate-account", dependencies=[Depends(verify_csrf_token)])
async def reactivate_patient_account(
    patient_id: UUID,
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    from app.services import patient_portal_service
    await patient_portal_service.toggle_account_status(
        db=db,
        patient_id=patient_id,
        activate=True,
        current_user=current_user
    )
    return {"success": True, "status": "ACTIVE", "message": "Portal account reactivated."}



