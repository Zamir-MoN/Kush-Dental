import asyncio
import logging
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import settings
from app.db.session import get_db

logger = logging.getLogger("app.health")
router = APIRouter()

@router.api_route("/health/live", methods=["GET", "HEAD"])
async def check_live():
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")}

@router.api_route("/health/ready", methods=["GET", "HEAD"])
async def check_ready(response: Response, db: AsyncSession = Depends(get_db)):
    checks = {}
    is_healthy = True

    # 1. Database connectivity check
    try:
        await asyncio.wait_for(db.execute(text("SELECT 1")), timeout=2.0)
        checks["database"] = "healthy"
    except Exception as exc:
        logger.warning("Readiness probe database check failed: %s", exc)
        checks["database"] = "unhealthy"
        is_healthy = False

    # 2. Redis connectivity check
    try:
        from app.api.rate_limiter import get_redis
        redis_client = get_redis()
        pong = await asyncio.wait_for(redis_client.ping(), timeout=2.0)
        if pong:
            checks["redis"] = "healthy"
        else:
            checks["redis"] = "unhealthy"
            is_healthy = False
    except Exception as exc:
        logger.warning("Readiness probe Redis check failed: %s", exc)
        checks["redis"] = "unhealthy"
        if settings.NODE_ENV != "test":
            is_healthy = False

    # 3. Background Outbox Dispatcher & Blog Scheduler check
    try:
        from app.api.rate_limiter import get_redis
        redis_client = get_redis()
        disp_hb = await asyncio.wait_for(redis_client.get("kush:health:dispatcher:heartbeat"), timeout=1.0)
        if disp_hb:
            checks["dispatcher"] = "healthy"
        else:
            checks["dispatcher"] = "unhealthy" if settings.NODE_ENV != "test" else "healthy"
            if settings.NODE_ENV != "test":
                is_healthy = False
    except Exception as exc:
        logger.warning("Readiness probe dispatcher check failed: %s", exc)
        checks["dispatcher"] = "unhealthy" if settings.NODE_ENV != "test" else "healthy"
        if settings.NODE_ENV != "test":
            is_healthy = False

    # 4. Celery Background Worker check
    try:
        from app.api.rate_limiter import get_redis
        redis_client = get_redis()
        worker_hb = await asyncio.wait_for(redis_client.get("kush:health:worker:heartbeat"), timeout=1.0)
        if worker_hb:
            checks["worker"] = "healthy"
        else:
            checks["worker"] = "unhealthy" if settings.NODE_ENV != "test" else "healthy"
            if settings.NODE_ENV != "test":
                is_healthy = False
    except Exception as exc:
        logger.warning("Readiness probe worker check failed: %s", exc)
        checks["worker"] = "unhealthy" if settings.NODE_ENV != "test" else "healthy"
        if settings.NODE_ENV != "test":
            is_healthy = False

    res_body = {
        "status": "ready" if is_healthy else "degraded",
        "checks": checks,
        "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    if not is_healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        if settings.NODE_ENV != "test":
            try:
                from app.services.alert_service import send_alert
                for component, comp_status in checks.items():
                    if comp_status == "unhealthy":
                        asyncio.create_task(send_alert(
                            alert_type=f"{component.upper()}_HEALTH_CHECK_FAILURE",
                            severity="CRITICAL" if component in ("database", "redis") else "ERROR",
                            summary=f"Readiness probe detected {component} failure on production host.",
                            details={"component": component, "status": comp_status}
                        ))
            except Exception:
                pass
    else:
        if settings.NODE_ENV != "test":
            try:
                from app.services.alert_service import resolve_alert
                for component in checks.keys():
                    asyncio.create_task(resolve_alert(
                        alert_type=f"{component.upper()}_HEALTH_CHECK_FAILURE",
                        summary=f"{component.capitalize()} is healthy and responding normally to probes."
                    ))
            except Exception:
                pass

    return res_body
