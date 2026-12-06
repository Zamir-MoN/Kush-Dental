import asyncio
import os
import shutil
import time
import json
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
from sqlalchemy import text, select, func
from sqlalchemy.ext.asyncio import AsyncSession
import httpx

from app.core.config import settings
from app.models import OutboxEvent, Blog, BlogStatus

logger = logging.getLogger("app.monitoring")

async def check_database_latency(db: AsyncSession) -> Dict[str, Any]:
    t0 = time.perf_counter()
    try:
        await asyncio.wait_for(db.execute(text("SELECT 1")), timeout=2.0)
        duration_ms = round((time.perf_counter() - t0) * 1000, 2)
        return {"status": "healthy", "latencyMs": duration_ms}
    except Exception as e:
        duration_ms = round((time.perf_counter() - t0) * 1000, 2)
        return {"status": "unhealthy", "latencyMs": duration_ms, "error": str(e)}

async def check_redis_latency() -> Dict[str, Any]:
    t0 = time.perf_counter()
    try:
        from app.api.rate_limiter import get_redis
        redis_client = get_redis()
        pong = await asyncio.wait_for(redis_client.ping(), timeout=2.0)
        duration_ms = round((time.perf_counter() - t0) * 1000, 2)
        if pong:
            return {"status": "healthy", "latencyMs": duration_ms}
        return {"status": "unhealthy", "latencyMs": duration_ms, "error": "Redis PING returned False"}
    except Exception as e:
        duration_ms = round((time.perf_counter() - t0) * 1000, 2)
        return {"status": "unhealthy", "latencyMs": duration_ms, "error": str(e)}

async def check_dispatcher_health() -> Dict[str, Any]:
    try:
        from app.api.rate_limiter import get_redis
        redis_client = get_redis()
        val = await asyncio.wait_for(redis_client.get("kush:health:dispatcher:heartbeat"), timeout=1.0)
        if val:
            return {"status": "healthy", "lastHeartbeat": val if isinstance(val, str) else val.decode("utf-8")}
        # In test mode or when testing without separate worker
        if settings.NODE_ENV == "test":
            return {"status": "healthy", "lastHeartbeat": "test-mode"}
        return {"status": "unhealthy", "error": "Dispatcher heartbeat missing or expired"}
    except Exception as e:
        if settings.NODE_ENV == "test":
            return {"status": "healthy", "lastHeartbeat": "test-mode"}
        return {"status": "unhealthy", "error": str(e)}

async def check_worker_health() -> Dict[str, Any]:
    try:
        from app.api.rate_limiter import get_redis
        redis_client = get_redis()
        val = await asyncio.wait_for(redis_client.get("kush:health:worker:heartbeat"), timeout=1.0)
        if val:
            return {"status": "healthy", "lastHeartbeat": val if isinstance(val, str) else val.decode("utf-8")}
        if settings.NODE_ENV == "test":
            return {"status": "healthy", "lastHeartbeat": "test-mode"}
        return {"status": "unhealthy", "error": "Celery worker heartbeat missing or expired"}
    except Exception as e:
        if settings.NODE_ENV == "test":
            return {"status": "healthy", "lastHeartbeat": "test-mode"}
        return {"status": "unhealthy", "error": str(e)}

async def check_frontend_health() -> Dict[str, Any]:
    t0 = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            res = await client.get("http://127.0.0.1:3000", follow_redirects=True)
            duration_ms = round((time.perf_counter() - t0) * 1000, 2)
            if res.status_code in (200, 304):
                return {"status": "healthy", "statusCode": res.status_code, "latencyMs": duration_ms}
            return {"status": "degraded", "statusCode": res.status_code, "latencyMs": duration_ms}
    except Exception as e:
        duration_ms = round((time.perf_counter() - t0) * 1000, 2)
        return {"status": "unhealthy", "latencyMs": duration_ms, "error": str(e)}

def get_system_resources() -> Dict[str, Any]:
    # 1. Disk usage
    try:
        total, used, free = shutil.disk_usage("/")
        total_gb = round(total / (1024 ** 3), 2)
        used_gb = round(used / (1024 ** 3), 2)
        free_gb = round(free / (1024 ** 3), 2)
        disk_pct = round((used / total) * 100, 1)
    except Exception:
        total_gb = used_gb = free_gb = disk_pct = 0.0

    # 2. Memory usage
    mem_total_mb = mem_free_mb = mem_pct = 0.0
    if os.path.exists("/proc/meminfo"):
        try:
            meminfo = {}
            with open("/proc/meminfo", "r") as f:
                for line in f:
                    parts = line.split(":")
                    if len(parts) == 2:
                        meminfo[parts[0].strip()] = parts[1].strip()
            total_kb = float(meminfo.get("MemTotal", "0 kB").split()[0])
            avail_kb = float(meminfo.get("MemAvailable", "0 kB").split()[0])
            mem_total_mb = round(total_kb / 1024, 1)
            mem_free_mb = round(avail_kb / 1024, 1)
            mem_pct = round(((total_kb - avail_kb) / total_kb) * 100, 1) if total_kb > 0 else 0.0
        except Exception:
            pass

    # 3. CPU Load average
    load_avg = [0.0, 0.0, 0.0]
    try:
        if hasattr(os, "getloadavg"):
            load_avg = [round(x, 2) for x in os.getloadavg()]
    except Exception:
        pass

    return {
        "disk": {
            "totalGb": total_gb,
            "usedGb": used_gb,
            "freeGb": free_gb,
            "percentUsed": disk_pct,
            "status": "warning" if disk_pct > 80 else ("critical" if disk_pct > 90 else "healthy")
        },
        "memory": {
            "totalMb": mem_total_mb,
            "freeMb": mem_free_mb,
            "percentUsed": mem_pct,
            "status": "warning" if mem_pct > 85 else ("critical" if mem_pct > 95 else "healthy")
        },
        "loadAverage": load_avg,
        "cpuCores": os.cpu_count() or 1
    }

def get_ssl_certificate_info() -> Dict[str, Any]:
    # 1. Try querying the active public SSL certificate via TLS handshake
    try:
        import ssl
        import socket
        context = ssl.create_default_context()
        with socket.create_connection(("kushdental.in", 443), timeout=3.0) as sock:
            with context.wrap_socket(sock, server_hostname="kushdental.in") as ssock:
                cert = ssock.getpeercert()
                not_after_str = cert.get("notAfter")
                if not_after_str:
                    expiry_dt = datetime.strptime(not_after_str, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
                    now_dt = datetime.now(timezone.utc)
                    days_left = (expiry_dt - now_dt).days
                    issuer_dict = dict(x[0] for x in cert.get("issuer", []))
                    issuer_name = issuer_dict.get("commonName") or issuer_dict.get("organizationName") or "Let's Encrypt"
                    status = "valid"
                    if days_left <= 0:
                        status = "expired"
                    elif days_left < 30:
                        status = "expiring_soon"

                    return {
                        "domain": "kushdental.in",
                        "issuer": issuer_name,
                        "expiresAt": expiry_dt.isoformat().replace("+00:00", "Z"),
                        "daysRemaining": max(0, days_left),
                        "status": status,
                        "verifiedVia": "TLS_HANDSHAKE"
                    }
    except Exception as e:
        logger.debug(f"TLS handshake SSL check failed (falling back to local PEM): {e}")

    # 2. Fallback to local origin certificate file
    cert_path = "/etc/ssl/certs/kushdental.in.pem"
    if not os.path.exists(cert_path):
        return {
            "domain": "kushdental.in",
            "status": "unknown",
            "message": "Certificate file not found at /etc/ssl/certs/kushdental.in.pem"
        }

    try:
        from cryptography import x509
        with open(cert_path, "rb") as f:
            cert = x509.load_pem_x509_certificate(f.read())
        
        # Determine expiry date
        expiry_dt = getattr(cert, "not_valid_after_utc", None)
        if not expiry_dt:
            expiry_dt = cert.not_valid_after.replace(tzinfo=timezone.utc)
            
        now_dt = datetime.now(timezone.utc)
        days_left = (expiry_dt - now_dt).days
        
        status = "valid"
        if days_left <= 0:
            status = "expired"
        elif days_left < 30:
            status = "expiring_soon"

        return {
            "domain": "kushdental.in",
            "issuer": cert.issuer.rfc4514_string(),
            "expiresAt": expiry_dt.isoformat().replace("+00:00", "Z"),
            "daysRemaining": max(0, days_left),
            "status": status,
            "verifiedVia": "LOCAL_PEM"
        }
    except Exception as e:
        return {
            "domain": "kushdental.in",
            "status": "error",
            "error": str(e)
        }

async def get_pm2_status() -> List[Dict[str, Any]]:
    pm2_bin = shutil.which("pm2")
    if not pm2_bin:
        return []
    try:
        proc = await asyncio.create_subprocess_exec(
            pm2_bin, "jlist",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE
        )
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=3.0)
        data = json.loads(stdout.decode())
        results = []
        for item in data:
            pm2_env = item.get("pm2_env", {})
            monit = item.get("monit", {})
            results.append({
                "id": item.get("pm_id"),
                "name": item.get("name"),
                "status": pm2_env.get("status"),
                "restarts": pm2_env.get("restart_time", 0),
                "uptimeSeconds": round((time.time() * 1000 - pm2_env.get("pm_uptime", time.time() * 1000)) / 1000) if pm2_env.get("pm_uptime") else 0,
                "memoryMb": round(monit.get("memory", 0) / (1024 * 1024), 1),
                "cpuPercent": monit.get("cpu", 0),
            })
        return results
    except Exception as e:
        logger.warning(f"Failed to query PM2 status: {e}")
        return []

def get_recent_error_logs(limit: int = 15) -> List[Dict[str, Any]]:
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    error_log = os.path.join(base_dir, "logs", "error.log")
    if not os.path.exists(error_log):
        return []
    
    entries = []
    try:
        with open(error_log, "r", encoding="utf-8") as f:
            lines = f.readlines()
        for line in reversed(lines):
            line = line.strip()
            if line:
                try:
                    entries.append(json.loads(line))
                    if len(entries) >= limit:
                        break
                except json.JSONDecodeError:
                    continue
        return entries
    except Exception as e:
        logger.warning(f"Failed to read error.log: {e}")
        return []

async def get_background_job_metrics(db: AsyncSession) -> Dict[str, Any]:
    try:
        # Outbox event status summary
        q_outbox = text("""
            SELECT status, count(*)
            FROM "OutboxEvent"
            GROUP BY status
        """)
        res = await db.execute(q_outbox)
        counts = {str(row[0]): row[1] for row in res.fetchall()}

        # Scheduled blog summary
        q_blog = select(func.count(Blog.id)).where(Blog.status == BlogStatus.SCHEDULED, Blog.deletedAt.is_(None))
        res_blog = await db.execute(q_blog)
        scheduled_count = res_blog.scalar() or 0

        return {
            "outbox": {
                "pending": counts.get("PENDING", 0),
                "dispatching": counts.get("DISPATCHING", 0),
                "dispatched": counts.get("DISPATCHED", 0),
                "completed": counts.get("COMPLETED", 0),
                "failed": counts.get("FAILED", 0),
            },
            "scheduledBlogs": {
                "scheduledCount": scheduled_count
            }
        }
    except Exception as e:
        return {"error": str(e)}

async def get_complete_monitoring_metrics(db: AsyncSession) -> Dict[str, Any]:
    """
    Consolidate all system health checks, resource gauges, process statuses,
    SSL telemetry, and recent errors for the Authenticated Monitoring Dashboard.
    """
    db_check, redis_check, disp_check, worker_check, fe_check = await asyncio.gather(
        check_database_latency(db),
        check_redis_latency(),
        check_dispatcher_health(),
        check_worker_health(),
        check_frontend_health(),
    )

    resources = get_system_resources()
    ssl_info = get_ssl_certificate_info()
    pm2_procs = await get_pm2_status()
    recent_errors = get_recent_error_logs(limit=15)
    job_metrics = await get_background_job_metrics(db)

    # Determine overall system health
    components = {
        "database": db_check,
        "redis": redis_check,
        "dispatcher": disp_check,
        "worker": worker_check,
        "frontend": fe_check
    }
    
    all_healthy = all(c.get("status") == "healthy" for c in components.values())
    any_unhealthy = any(c.get("status") == "unhealthy" for c in components.values())

    overall_status = "HEALTHY" if all_healthy else ("DEGRADED" if not any_unhealthy else "UNHEALTHY")

    return {
        "status": overall_status,
        "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "components": components,
        "resources": resources,
        "ssl": ssl_info,
        "processes": pm2_procs,
        "jobMetrics": job_metrics,
        "recentErrors": recent_errors,
        "environment": settings.NODE_ENV,
    }
