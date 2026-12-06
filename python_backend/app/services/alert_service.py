import os
import json
import logging
import asyncio
from datetime import datetime, timezone
from typing import Optional, Dict, Any
import httpx
from app.core.config import settings

logger = logging.getLogger("app.alerts")

# In-memory incident tracking for deduplication & recovery
# Key: alert_type -> {"status": "ACTIVE" | "RESOLVED", "last_notified_at": datetime, "count": int}
_INCIDENT_STATE: Dict[str, Dict[str, Any]] = {}

def get_alerts_log_path() -> str:
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    log_dir = os.path.join(base_dir, "logs")
    os.makedirs(log_dir, exist_ok=True)
    return os.path.join(log_dir, "alerts.log")

async def dispatch_alert_notification(payload: Dict[str, Any]):
    """
    Deliver the alert payload to configured notification channels:
    1. Persistent alerts.log audit file
    2. Optional external Webhook (Slack / Discord / Custom endpoint)
    """
    # 1. Audit Log to file
    try:
        log_file = get_alerts_log_path()
        with open(log_file, "a", encoding="utf-8") as f:
            f.write(json.dumps(payload) + "\n")
    except Exception as e:
        logger.error(f"Failed to append to alerts.log: {e}")

    # 2. Webhook delivery
    webhook_url = getattr(settings, "ALERT_WEBHOOK_URL", None) or os.getenv("ALERT_WEBHOOK_URL")
    if webhook_url:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                # Check if it's a Slack webhook format
                is_slack = "hooks.slack.com" in webhook_url
                is_discord = "discord.com/api/webhooks" in webhook_url

                if is_slack:
                    color = "#E01E5A" if payload.get("severity") in ("CRITICAL", "ERROR") else "#2EB886"
                    slack_body = {
                        "attachments": [
                            {
                                "color": color,
                                "title": f"[{payload.get('severity', 'INFO')}] {payload.get('alertType')}",
                                "text": payload.get("summary"),
                                "fields": [
                                    {"title": k, "value": str(v), "short": True}
                                    for k, v in payload.get("details", {}).items()
                                ],
                                "ts": int(datetime.now(timezone.utc).timestamp()),
                            }
                        ]
                    }
                    await client.post(webhook_url, json=slack_body)
                elif is_discord:
                    color = 0xFF0000 if payload.get("severity") in ("CRITICAL", "ERROR") else 0x00FF00
                    discord_body = {
                        "content": f"**[{payload.get('severity', 'INFO')}] {payload.get('alertType')}**\n{payload.get('summary')}",
                        "embeds": [
                            {
                                "title": payload.get("alertType"),
                                "description": json.dumps(payload.get("details", {}), indent=2),
                                "color": color,
                            }
                        ]
                    }
                    await client.post(webhook_url, json=discord_body)
                else:
                    await client.post(webhook_url, json=payload)
        except Exception as e:
            logger.error(f"Failed to post alert to webhook ({webhook_url}): {e}")

async def send_alert(
    alert_type: str,
    severity: str,
    summary: str,
    details: Optional[Dict[str, Any]] = None,
    dedup_window_seconds: int = 900
) -> Dict[str, Any]:
    """
    Trigger an alert with intelligent deduplication and incident state tracking.
    """
    now = datetime.now(timezone.utc)
    details = details or {}

    state = _INCIDENT_STATE.get(alert_type)
    if state and state.get("status") == "ACTIVE":
        last_time = state.get("last_notified_at", now)
        elapsed = (now - last_time).total_seconds()
        state["count"] = state.get("count", 1) + 1
        if elapsed < dedup_window_seconds:
            # Suppress duplicate alert within window
            return {
                "status": "suppressed",
                "alertType": alert_type,
                "count": state["count"],
                "suppressedReason": f"Sent {int(elapsed)}s ago (threshold {dedup_window_seconds}s)"
            }

    _INCIDENT_STATE[alert_type] = {
        "status": "ACTIVE",
        "last_notified_at": now,
        "count": _INCIDENT_STATE.get(alert_type, {}).get("count", 0) + 1,
    }

    payload = {
        "event": "ALERT_TRIGGERED",
        "alertType": alert_type,
        "severity": severity.upper(),
        "summary": summary,
        "timestamp": now.isoformat().replace("+00:00", "Z"),
        "service": "kush-dental-production",
        "host": "3.109.122.74",
        "details": details,
    }

    await dispatch_alert_notification(payload)
    return payload

async def resolve_alert(
    alert_type: str,
    summary: str,
    details: Optional[Dict[str, Any]] = None
) -> Optional[Dict[str, Any]]:
    """
    Send a recovery notification when a previously alerted component returns to healthy.
    """
    state = _INCIDENT_STATE.get(alert_type)
    if not state or state.get("status") != "ACTIVE":
        return None  # No active incident to resolve

    now = datetime.now(timezone.utc)
    _INCIDENT_STATE[alert_type] = {
        "status": "RESOLVED",
        "last_notified_at": now,
        "count": 0,
    }

    payload = {
        "event": "ALERT_RESOLVED",
        "alertType": alert_type,
        "severity": "RECOVERED",
        "summary": f"RECOVERY: {summary}",
        "timestamp": now.isoformat().replace("+00:00", "Z"),
        "service": "kush-dental-production",
        "host": "3.109.122.74",
        "details": details or {},
    }

    await dispatch_alert_notification(payload)
    return payload

def get_recent_alerts(limit: int = 20) -> list:
    """Retrieve recent alerts from persistent log storage."""
    log_file = get_alerts_log_path()
    if not os.path.exists(log_file):
        return []
    alerts = []
    try:
        with open(log_file, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    try:
                        alerts.append(json.loads(line))
                    except json.JSONDecodeError:
                        pass
        return alerts[-limit:][::-1]
    except Exception:
        return []
