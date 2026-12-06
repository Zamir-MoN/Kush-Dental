from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import get_db
from app.models import Role, User
from app.api.dependencies import require_roles
from app.schemas.search import UnifiedSearchResponse
from app.repositories import search_repo

router = APIRouter()

@router.get("", response_model=UnifiedSearchResponse)
async def unified_search(
    q: str = Query("", description="Search query matching patients, appointments, and leads"),
    limit: int = Query(5, ge=1, le=20, description="Max results per category"),
    current_user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF])),
    db: AsyncSession = Depends(get_db)
):
    """
    Unified global search for Kush Dental Staff Portal (FIND-01).
    - Requires authenticated DOCTOR or STAFF role.
    - DOCTOR role is strictly scoped to their own appointments.
    - Sanitizes and parameterizes query to prevent SQL wildcard/LIKE injection.
    - Returns minimal privacy-preserving fields.
    """
    # Strict role-based scoping: doctor only sees their own appointments
    doctor_id = current_user.id if current_user.role == Role.DOCTOR else None

    return await search_repo.search_all(
        db=db,
        query=q,
        doctor_id=doctor_id,
        limit=limit
    )
