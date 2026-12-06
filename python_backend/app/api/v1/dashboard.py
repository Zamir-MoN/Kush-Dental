from fastapi import APIRouter, Depends, Query, HTTPException, status as fastapi_status
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional
from uuid import UUID

from app.db.session import get_db
from app.schemas.dashboard import DashboardResponse, DashboardWeeklyChart
from app.services import dashboard_service
from app.models import Role, User
from app.api.dependencies import require_roles

router = APIRouter()

def resolve_effective_doctor_id(current_user: User, doctor_id: Optional[UUID]) -> Optional[UUID]:
    if doctor_id is None:
        return None
    if current_user.role == Role.DOCTOR:
        if doctor_id != current_user.id:
            raise HTTPException(
                status_code=fastapi_status.HTTP_403_FORBIDDEN,
                detail="Access denied to other doctors' dashboard data"
            )
        return current_user.id
    # STAFF can view clinic-wide (None) or scope to requested doctor
    return doctor_id

@router.get("", response_model=DashboardResponse)
async def get_dashboard(
    timeframe: str = Query('this_week', pattern='^(this_week|last_week|next_week)$'),
    doctorId: Optional[UUID] = Query(None),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    effective_doctor_id = resolve_effective_doctor_id(current_user, doctorId)
    return await dashboard_service.get_dashboard_data(
        db, 
        current_user, 
        timeframe=timeframe, 
        effective_doctor_id=effective_doctor_id
    )

@router.get("/weekly", response_model=DashboardWeeklyChart)
async def get_weekly_chart(
    timeframe: str = Query('this_week', pattern='^(this_week|last_week|next_week)$'),
    doctorId: Optional[UUID] = Query(None),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    effective_doctor_id = resolve_effective_doctor_id(current_user, doctorId)
    return await dashboard_service.get_weekly_chart_data(
        db,
        timeframe=timeframe,
        doctor_id=effective_doctor_id
    )

@router.get("/system-status")
async def get_system_status(
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
    db: AsyncSession = Depends(get_db)
):
    """
    Authenticated monitoring telemetry endpoint for Doctors and Administrators.
    Returns real-time component health, PM2 process states, disk/memory usage,
    SSL certificate validity, and recent application errors.
    """
    from app.services.system_monitoring_service import get_complete_monitoring_metrics
    return await get_complete_monitoring_metrics(db)

@router.get("/alerts")
async def get_alerts_history(
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
    limit: int = Query(20, ge=1, le=100)
):
    """Retrieve recent alerts from persistent log storage."""
    from app.services.alert_service import get_recent_alerts
    return {"alerts": get_recent_alerts(limit=limit)}

@router.post("/alerts/test")
async def trigger_test_alert(
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Trigger a diagnostic test alert to verify notification delivery pipeline."""
    from app.services.alert_service import send_alert
    result = await send_alert(
        alert_type="SYSTEM_DIAGNOSTIC_TEST",
        severity="INFO",
        summary="Kush Dental system monitoring diagnostic test alert.",
        details={"triggeredBy": str(current_user.email), "role": str(current_user.role)}
    )
    return {"status": "dispatched", "payload": result}
