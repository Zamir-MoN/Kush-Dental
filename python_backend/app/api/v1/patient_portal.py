import secrets
from fastapi import APIRouter, Depends, Response, Request, status, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List, Optional
from uuid import UUID

from app.db.session import get_db
from app.models import FamilyAccount, Patient, Appointment, Notification
from app.schemas.patient_account import (
    PatientAccountLoginRequest,
    PatientGoogleLoginRequest,
    PatientPortalTokenResponse,
    SelectProfileRequest,
    ChangePasswordRequest,
    PatientPortalMeResponse,
    PatientProfileSummary,
    FamilyAccountSummary
)
from app.schemas.appointment import AppointmentResponse
from app.schemas.notification import NotificationResponse
from app.services import patient_portal_service
from app.repositories import notification_repo
from app.api.patient_dependencies import get_current_patient_account, get_current_patient_profile
from app.api.dependencies import verify_csrf_token
from app.api.rate_limiter import check_login_rate_limit, record_login_failure, record_login_success
from app.core.config import settings

router = APIRouter()

@router.post("/auth/login", response_model=PatientPortalTokenResponse, dependencies=[Depends(check_login_rate_limit)])
async def patient_login(
    request: Request,
    login_req: PatientAccountLoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    try:
        token_resp, raw_refresh_token = await patient_portal_service.authenticate_patient(db, login_req)
        await record_login_success(request)
    except HTTPException as e:
        await record_login_failure(request)
        raise e

    # Set HttpOnly refresh token cookie
    response.set_cookie(
        key="patient_refresh_token",
        value=raw_refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path="/api/v1/patient-portal"
    )

    # Set non-HttpOnly patient session marker cookie
    response.set_cookie(
        key="patient_session",
        value="1",
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path="/"
    )

    # Set CSRF Token Cookie
    csrf_token = secrets.token_urlsafe(32)
    response.set_cookie(
        key="csrf_token",
        value=csrf_token,
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path="/"
    )

    return token_resp


@router.post("/auth/google", response_model=PatientPortalTokenResponse, dependencies=[Depends(check_login_rate_limit)])
async def patient_google_login(
    request: Request,
    google_req: PatientGoogleLoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    try:
        token_resp, raw_refresh_token = await patient_portal_service.authenticate_patient_google(db, google_req.credential)
        await record_login_success(request)
    except HTTPException as e:
        await record_login_failure(request)
        raise e

    # Set HttpOnly refresh token cookie
    response.set_cookie(
        key="patient_refresh_token",
        value=raw_refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path="/api/v1/patient-portal"
    )

    # Set non-HttpOnly patient session marker cookie
    response.set_cookie(
        key="patient_session",
        value="1",
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path="/"
    )

    # Set CSRF Token Cookie
    csrf_token = secrets.token_urlsafe(32)
    response.set_cookie(
        key="csrf_token",
        value=csrf_token,
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path="/"
    )

    return token_resp


@router.post("/auth/select-profile", response_model=PatientPortalTokenResponse, dependencies=[Depends(verify_csrf_token)])
@router.post("/auth/switch-profile", response_model=PatientPortalTokenResponse, dependencies=[Depends(verify_csrf_token)])
async def select_or_switch_profile(
    profile_req: SelectProfileRequest,
    account_ctx = Depends(get_current_patient_account),
    db: AsyncSession = Depends(get_db)
):
    account, _ = account_ctx
    token_resp, _ = await patient_portal_service.select_patient_profile(
        db=db,
        account_id=account.id,
        patient_id=profile_req.patientId
    )
    return token_resp


@router.post("/auth/refresh", response_model=PatientPortalTokenResponse, dependencies=[Depends(verify_csrf_token)])
async def refresh_patient_token(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    raw_token = request.cookies.get("patient_refresh_token")
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing patient refresh token cookie."
        )

    token_resp, new_raw_token = await patient_portal_service.refresh_patient_session(db, raw_token)

    response.set_cookie(
        key="patient_refresh_token",
        value=new_raw_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path="/api/v1/patient-portal"
    )
    response.set_cookie(
        key="patient_session",
        value="1",
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        path="/"
    )
    return token_resp


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def patient_logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    raw_token = request.cookies.get("patient_refresh_token")
    if raw_token:
        await patient_portal_service.logout_patient(db, raw_token)

    response.delete_cookie(
        key="patient_refresh_token",
        path="/api/v1/patient-portal",
        secure=settings.COOKIE_SECURE,
        httponly=True,
        samesite="lax"
    )
    response.delete_cookie(
        key="patient_session",
        path="/"
    )
    if not request.cookies.get("refresh_token"):
        response.delete_cookie(
            key="csrf_token",
            path="/",
            secure=settings.COOKIE_SECURE,
            httponly=False,
            samesite="lax"
        )
    return None


@router.get("/me", response_model=PatientPortalMeResponse)
async def get_patient_me(
    account_ctx = Depends(get_current_patient_account),
    db: AsyncSession = Depends(get_db)
):
    account, active_patient_id = account_ctx
    from app.repositories import patient_repo

    profiles = await patient_repo.get_by_family_id(db, account.familyId)
    selected_summary = None
    if active_patient_id:
        for p in profiles:
            if p.id == active_patient_id:
                selected_summary = PatientProfileSummary.model_validate(p)
                break

    return PatientPortalMeResponse(
        account=FamilyAccountSummary.model_validate(account),
        selectedPatient=selected_summary,
        availableProfiles=[PatientProfileSummary.model_validate(p) for p in profiles]
    )


@router.post("/auth/change-password", dependencies=[Depends(verify_csrf_token)])
async def change_password(
    pwd_req: ChangePasswordRequest,
    account_ctx = Depends(get_current_patient_account),
    db: AsyncSession = Depends(get_db)
):
    account, _ = account_ctx
    await patient_portal_service.change_patient_password(
        db=db,
        account_id=account.id,
        current_password=pwd_req.currentPassword,
        new_password=pwd_req.newPassword
    )
    return {"success": True, "message": "Password changed successfully."}


@router.get("/appointments")
async def get_patient_appointments(
    profile_ctx = Depends(get_current_patient_profile),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_db)
):
    _, patient = profile_ctx
    query = (
        select(Appointment)
        .where(
            Appointment.patientId == patient.id,
            Appointment.deletedAt.is_(None)
        )
        .order_by(Appointment.startsAt.desc())
        .offset(skip)
        .limit(limit)
    )
    result = await db.execute(query)
    appointments = result.scalars().all()
    
    # Return sanitized patient-facing appointment details
    return [
        {
            "id": str(apt.id),
            "treatment": apt.treatment,
            "startsAt": apt.startsAt.isoformat(),
            "endsAt": apt.endsAt.isoformat(),
            "status": apt.status.value,
            "cancellationReason": apt.cancellationReason if apt.status.value == "CANCELLED" else None,
            "patientName": patient.fullName
        }
        for apt in appointments
    ]


@router.get("/notifications")
async def get_patient_notifications(
    profile_ctx = Depends(get_current_patient_profile),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_db)
):
    _, patient = profile_ctx
    items, total, unread_count = await notification_repo.get_patient_notifications(
        db=db,
        patient_id=patient.id,
        skip=skip,
        limit=limit
    )
    serialized = [
        {
            "id": str(n.id),
            "type": n.type.value,
            "priority": n.priority.value,
            "title": n.title,
            "message": n.message,
            "link": n.link,
            "isRead": n.isRead,
            "read": n.isRead,
            "readAt": n.readAt.isoformat() if n.readAt else None,
            "appointmentId": str(n.entityId) if n.entityType == "Appointment" and n.entityId else None,
            "entityType": n.entityType,
            "entityId": str(n.entityId) if n.entityId else None,
            "createdAt": n.createdAt.isoformat()
        }
        for n in items
    ]
    return {
        "data": serialized,
        "notifications": serialized,
        "total": total,
        "unreadCount": unread_count,
        "patientId": str(patient.id)
    }


@router.patch("/notifications/{notification_id}/read", dependencies=[Depends(verify_csrf_token)])
async def mark_notification_read(
    notification_id: UUID,
    profile_ctx = Depends(get_current_patient_profile),
    db: AsyncSession = Depends(get_db)
):
    _, patient = profile_ctx
    notif = await notification_repo.mark_patient_notification_read(
        db=db,
        notification_id=notification_id,
        patient_id=patient.id
    )
    if not notif:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found or access denied."
        )
    await db.commit()
    return {
        "id": str(notif.id),
        "isRead": notif.isRead,
        "readAt": notif.readAt.isoformat() if notif.readAt else None
    }


@router.post("/notifications/mark-all-read", dependencies=[Depends(verify_csrf_token)])
async def mark_all_notifications_read(
    profile_ctx = Depends(get_current_patient_profile),
    db: AsyncSession = Depends(get_db)
):
    _, patient = profile_ctx
    updated_count = await notification_repo.mark_all_patient_notifications_read(
        db=db,
        patient_id=patient.id
    )
    await db.commit()
    return {"success": True, "updatedCount": updated_count}
