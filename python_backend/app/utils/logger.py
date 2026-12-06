import logging
from logging.handlers import RotatingFileHandler
import json
import sys
import os
import re
import traceback
from datetime import datetime, timezone
from typing import Any, Dict

# Keys containing sensitive data that must be masked
SENSITIVE_KEYS = {
    "password",
    "passwd",
    "token",
    "access_token",
    "refresh_token",
    "id_token",
    "jwt",
    "secret",
    "api_key",
    "apikey",
    "x-api-key",
    "authorization",
    "cookie",
    "set-cookie",
    "csrf",
    "x-csrf-token",
    "x-kd-signature",
    "x-kd-api-key",
    "signing_secret",
    "signingsecret",
    "signingsecretenc",
    "deliverysigningsecret",
    "delivery_secret",
    "callback_api_key",
    "callbackapikey",
    "outbound_api_key",
    "outboundapikey",
    "client_api_key",
    "clientapikey",
    "apikeyenc",
    "upload_token",
    "uploadtoken",
    "imageprompt",
    "image_prompt",
    "imagepromptdetails",
    "image_prompt_details",
    "promptsnapshot",
    "prompt_snapshot",
    "aadhaar",
    "card_number",
    "cvv",
}

# Regex patterns for sensitive text sequences
BEARER_PATTERN = re.compile(r'(Bearer\s+)[A-Za-z0-9\-._~+/]+=*', re.IGNORECASE)
IGK_API_KEY_PATTERN = re.compile(r'\bigk_[A-Za-z0-9_.-]{8,}\b')
KDG_API_KEY_PATTERN = re.compile(r'\bkdg_[A-Za-z0-9_.-]{8,}\b')
KDI_API_KEY_PATTERN = re.compile(r'\bkdi_[A-Za-z0-9_.-]{8,}\b')
KDS_SECRET_PATTERN = re.compile(r'\bkds_[A-Za-z0-9_.-]{8,}\b')
UPLOAD_PATH_TOKEN_PATTERN = re.compile(r'(/integrations/image-studio/uploads/)[A-Za-z0-9_-]{12,}')
JWT_PATTERN = re.compile(r'ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+')
PASSWORD_KV_PATTERN = re.compile(
    r'("?(?:password|token|secret|api_key|x-api-key|x-kd-api-key|x-kd-signature|deliverySigningSecret|imagePrompt|image_prompt)"?\s*[:=]\s*"?[^"&,\s]+"?\b)',
    re.IGNORECASE,
)

def mask_sensitive_value(val: Any) -> Any:
    if isinstance(val, str):
        # Mask JWT patterns
        s = JWT_PATTERN.sub('[JWT_MASKED]', val)
        # Mask Bearer tokens
        s = BEARER_PATTERN.sub(r'\1[TOKEN_MASKED]', s)
        # Mask Image Generator Studio & Kush Dental integration credentials
        s = IGK_API_KEY_PATTERN.sub('[API_KEY_MASKED]', s)
        s = KDG_API_KEY_PATTERN.sub('[KD_OUTBOUND_KEY_MASKED]', s)
        s = KDI_API_KEY_PATTERN.sub('[KD_API_KEY_MASKED]', s)
        s = KDS_SECRET_PATTERN.sub('[KD_SIGNING_SECRET_MASKED]', s)
        # Mask single-use upload path tokens
        s = UPLOAD_PATH_TOKEN_PATTERN.sub(r'\1[UPLOAD_TOKEN_MASKED]', s)
        return s
    elif isinstance(val, dict):
        return mask_dict(val)
    elif isinstance(val, list):
        return [mask_sensitive_value(item) for item in val]
    return val

def mask_dict(d: Dict[str, Any]) -> Dict[str, Any]:
    cleaned = {}
    for k, v in d.items():
        lower_k = str(k).lower()
        if any(sensitive in lower_k for sensitive in SENSITIVE_KEYS):
            cleaned[k] = "[MASKED]"
        elif isinstance(v, dict):
            cleaned[k] = mask_dict(v)
        elif isinstance(v, list):
            cleaned[k] = [mask_sensitive_value(i) for i in v]
        elif isinstance(v, str):
            cleaned[k] = mask_sensitive_value(v)
        else:
            cleaned[k] = v
    return cleaned

class StructuredJsonFormatter(logging.Formatter):
    """
    Format logs as JSON with standard ISO-8601 UTC timestamps,
    severity levels (INFO, WARNING, ERROR, CRITICAL), correlation IDs,
    stack traces for exceptions, and automatic sensitive data scrubbing.
    """
    def format(self, record: logging.LogRecord) -> str:
        # Standard ISO-8601 UTC timestamp
        timestamp = datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat().replace("+00:00", "Z")

        # Base structured entry
        raw_msg = record.getMessage()
        masked_msg = mask_sensitive_value(raw_msg)
        masked_msg = PASSWORD_KV_PATTERN.sub('[CREDENTIAL_MASKED]', str(masked_msg))

        log_record: Dict[str, Any] = {
            "timestamp": timestamp,
            "level": record.levelname,
            "logger": record.name,
            "message": masked_msg,
        }

        # Correlation ID
        if hasattr(record, "correlationId"):
            log_record["correlationId"] = record.correlationId
        elif hasattr(record, "correlation_id"):
            log_record["correlationId"] = record.correlation_id

        # Additional metadata passed in extra
        for attr in ("path", "method", "statusCode", "durationMs", "service", "action", "detail"):
            if hasattr(record, attr):
                log_record[attr] = mask_sensitive_value(getattr(record, attr))

        # Exception & Stack Trace details
        if record.exc_info:
            exc_type, exc_value, exc_tb = record.exc_info
            if exc_type:
                log_record["exception"] = {
                    "type": exc_type.__name__,
                    "message": mask_sensitive_value(str(exc_value)),
                    "stacktrace": [line.rstrip() for line in traceback.format_exception(exc_type, exc_value, exc_tb)]
                }
        elif record.exc_text:
            log_record["exception"] = {
                "message": mask_sensitive_value(record.exc_text)
            }

        return json.dumps(log_record)

def setup_logger(name: str = "app") -> logging.Logger:
    logger = logging.getLogger(name)
    logger.setLevel(logging.INFO)

    # Prevent duplicate handlers if re-imported
    if logger.handlers:
        return logger

    formatter = StructuredJsonFormatter()

    # 1. Stdout Stream Handler
    stream_handler = logging.StreamHandler(sys.stdout)
    stream_handler.setFormatter(formatter)
    stream_handler.setLevel(logging.INFO)
    logger.addHandler(stream_handler)

    # 2. Determine Log Directory
    # Look for logs directory in project root or current working dir
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    log_dir = os.path.join(base_dir, "logs")
    try:
        os.makedirs(log_dir, exist_ok=True)
    except Exception:
        log_dir = "/tmp/kush_logs"
        os.makedirs(log_dir, exist_ok=True)

    # 3. Rotating File Handler - All Logs (app.log)
    try:
        app_log_path = os.path.join(log_dir, "app.log")
        app_file_handler = RotatingFileHandler(
            app_log_path,
            maxBytes=10 * 1024 * 1024,  # 10 MB
            backupCount=14,             # 14 days/revolutions
            encoding="utf-8"
        )
        app_file_handler.setFormatter(formatter)
        app_file_handler.setLevel(logging.INFO)
        logger.addHandler(app_file_handler)
    except Exception as e:
        sys.stderr.write(f"Warning: Unable to initialize app.log file handler: {e}\n")

    # 4. Rotating File Handler - Errors Only (error.log)
    try:
        error_log_path = os.path.join(log_dir, "error.log")
        error_file_handler = RotatingFileHandler(
            error_log_path,
            maxBytes=10 * 1024 * 1024,  # 10 MB
            backupCount=14,             # 14 days/revolutions
            encoding="utf-8"
        )
        error_file_handler.setFormatter(formatter)
        error_file_handler.setLevel(logging.ERROR)
        logger.addHandler(error_file_handler)
    except Exception as e:
        sys.stderr.write(f"Warning: Unable to initialize error.log file handler: {e}\n")

    return logger

logger = setup_logger("app")
