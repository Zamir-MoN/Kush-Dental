import pytest
import json
import logging
from unittest.mock import patch, AsyncMock
from httpx import AsyncClient, ASGITransport
from datetime import datetime, timezone

from app.main import app
from app.utils.logger import StructuredJsonFormatter, mask_sensitive_value
from app.services.alert_service import send_alert, resolve_alert, get_recent_alerts, _INCIDENT_STATE
from app.services.system_monitoring_service import (
    get_system_resources,
    get_ssl_certificate_info,
    get_recent_error_logs,
    get_complete_monitoring_metrics,
)

def test_structured_json_formatter():
    formatter = StructuredJsonFormatter()
    record = logging.LogRecord(
        name="test_logger",
        level=logging.ERROR,
        pathname="test.py",
        lineno=10,
        msg="Error processing order for user password: password12345",
        args=(),
        exc_info=None,
    )
    record.correlationId = "corr-test-999"
    record.statusCode = 500

    output = formatter.format(record)
    parsed = json.loads(output)

    assert parsed["level"] == "ERROR"
    assert parsed["logger"] == "test_logger"
    assert parsed["correlationId"] == "corr-test-999"
    assert parsed["statusCode"] == 500
    assert "password12345" not in parsed["message"]
    assert "[CREDENTIAL_MASKED]" in parsed["message"]
    assert "timestamp" in parsed
    # Timestamp must end with Z
    assert parsed["timestamp"].endswith("Z")

def test_mask_sensitive_value_nested_structures():
    raw_dict = {
        "user": "dr_amit",
        "password": "SuperSecretPassword123!",
        "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy",
        "nested": {
            "api_key": "kush_live_abcdef123456",
            "patient_name": "Aarav Sharma",
            "phone": "+91 98765 43210"
        }
    }
    masked = mask_sensitive_value(raw_dict)
    assert masked["password"] == "[MASKED]"
    assert masked["access_token"] == "[MASKED]"
    assert masked["nested"]["api_key"] == "[MASKED]"
    assert masked["user"] == "dr_amit"

@pytest.mark.asyncio
async def test_health_live_endpoint():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.get("/health/live")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ok"
        assert "timestamp" in data

@pytest.mark.asyncio
async def test_health_ready_endpoint():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.get("/health/ready")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ready"
        assert "checks" in data
        assert "database" in data["checks"]
        assert "redis" in data["checks"]
        assert "dispatcher" in data["checks"]
        assert "worker" in data["checks"]

@pytest.mark.asyncio
async def test_alert_service_deduplication():
    _INCIDENT_STATE.clear()

    # First alert should trigger
    alert1 = await send_alert(
        alert_type="TEST_INCIDENT",
        severity="WARNING",
        summary="First incident trigger",
        details={"attempt": 1},
        dedup_window_seconds=300
    )
    assert alert1.get("event") == "ALERT_TRIGGERED"
    assert alert1.get("alertType") == "TEST_INCIDENT"

    # Second alert within deduplication window should be suppressed
    alert2 = await send_alert(
        alert_type="TEST_INCIDENT",
        severity="WARNING",
        summary="Duplicate incident trigger",
        details={"attempt": 2},
        dedup_window_seconds=300
    )
    assert alert2.get("status") == "suppressed"
    assert "threshold 300s" in alert2.get("suppressedReason")

    # Recovery alert
    recovery = await resolve_alert(
        alert_type="TEST_INCIDENT",
        summary="Incident recovered successfully",
        details={"restored": True}
    )
    assert recovery is not None
    assert recovery.get("event") == "ALERT_RESOLVED"
    assert recovery.get("severity") == "RECOVERED"

    # Subsequent recovery returns None because state is already resolved
    recovery_again = await resolve_alert(
        alert_type="TEST_INCIDENT",
        summary="Second recovery attempt"
    )
    assert recovery_again is None

def test_system_resources_telemetry():
    resources = get_system_resources()
    assert "disk" in resources
    assert "memory" in resources
    assert "loadAverage" in resources
    assert "cpuCores" in resources
    assert resources["disk"]["status"] in ("healthy", "warning", "critical")
    assert resources["cpuCores"] >= 1

def test_ssl_certificate_info():
    info = get_ssl_certificate_info()
    assert "domain" in info
    assert "status" in info
    assert info["domain"] == "kushdental.in"

@pytest.mark.asyncio
async def test_dashboard_system_status_rbac():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Unauthenticated request must be denied
        resp = await client.get("/api/v1/dashboard/system-status")
        assert resp.status_code == 401
