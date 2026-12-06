from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
import jwt
import secrets
from uuid import UUID
from app.core.config import settings
from app.db.session import get_db
from app.models import User, Role
from app.repositories import user_repo
from app.utils.security import decode_access_token
from app.utils.logger import logger

security = HTTPBearer(auto_error=False)

async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db)
) -> User:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    token = credentials.credentials
    try:
        payload = decode_access_token(token)
        if not isinstance(payload, dict):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
            
        token_type = payload.get("type")
        if token_type in ("PATIENT_PORTAL", "patient"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type: patient tokens are not permitted on staff endpoints"
            )
            
        user_id_str = payload.get("sub")
        if not user_id_str:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
        user_id = UUID(str(user_id_str))
    except (ValueError, TypeError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    
    user = await user_repo.get_by_id(db, user_id)
    if user is None or user.deletedAt is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
        
    return user

def require_roles(allowed_roles: list[Role]):
    async def role_checker(current_user: User = Depends(get_current_user)):
        if current_user.role not in allowed_roles:
            logger.warning("Failed authorization attempt", extra={"actor_id": str(current_user.id), "required_roles": [r.value for r in allowed_roles]})
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enough permissions")
        return current_user
    return role_checker

async def verify_csrf_token(request: Request):
    if request.method in ["GET", "HEAD", "OPTIONS"]:
        return
        
    csrf_cookie = request.cookies.get("csrf_token")
    csrf_header = request.headers.get("x-csrf-token")
    
    if not csrf_cookie or not csrf_header:
        logger.warning("CSRF token missing", extra={"path": request.url.path})
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF token missing")
        
    if not secrets.compare_digest(csrf_cookie, csrf_header):
        logger.warning("CSRF token mismatch", extra={"path": request.url.path})
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF token mismatch")
        
    # Origin validation as defense-in-depth
    allowed_origins = [o.strip() for o in settings.CORS_ORIGIN.split(",") if o.strip()]
    origin = request.headers.get("origin")
    referer = request.headers.get("referer")
    
    if origin:
        if origin not in allowed_origins:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid Origin")
    elif referer:
        if not any(referer.startswith(o) for o in allowed_origins):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid Referer")

async def verify_body_size(request: Request):
    if hasattr(request, "_body"):
        return
    # Check Content-Length first
    cl = request.headers.get('content-length')
    if cl and int(cl) > settings.MAX_REQUEST_BODY_SIZE:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Payload Too Large")
    
    # Check actual body size while streaming to prevent Content-Length spoofing
    body_bytes = b""
    async for chunk in request.stream():
        body_bytes += chunk
        if len(body_bytes) > settings.MAX_REQUEST_BODY_SIZE:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Payload Too Large")
    # Store for FastAPI to use
    request._body = body_bytes

def require_manual_delete_enabled():
    if not settings.ENABLE_MANUAL_DELETE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Manual deletion is disabled in this environment."
        )

