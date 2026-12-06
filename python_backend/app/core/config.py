from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Literal, Optional
import os

class Settings(BaseSettings):
    NODE_ENV: Literal['development', 'production', 'test'] = 'development'
    PORT: int = 8010
    CORS_ORIGIN: str = 'http://localhost:3000'
    LOG_LEVEL: Literal['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] = 'info'
    CLINIC_TIMEZONE: str = 'Asia/Kolkata'
    PAGINATION_DEFAULT_LIMIT: int = 20
    DATABASE_URL: str
    TEST_DATABASE_URL: str = ''
    JWT_SECRET: str
    JWT_ALGORITHM: str = 'HS256'
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    TRUSTED_PROXIES: list[str] = ['127.0.0.1']
    MAX_REQUEST_BODY_SIZE: int = 15728640 # 15 MB to accommodate 10 MB image uploads + multipart envelope overhead
    MEDIA_UPLOAD_DIR: str = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "uploads")
    @property
    def COOKIE_SECURE(self) -> bool:
        return self.NODE_ENV == 'production'
    ENABLE_HSTS: bool = False
    
    # KushContentGen Microservice Configuration
    KUSH_CONTENTGEN_URL: str = "http://127.0.0.1:4000/api/blogs/generate"
    KUSH_CONTENTGEN_SECRET: Optional[str] = None
    KUSH_CONTENTGEN_TIMEOUT_SECONDS: int = 60

    # Image Generator Studio Integration (Stage 1E — Push + GET/PUT Delivery)
    # Temporary server-side Base URL fallback used only when the dashboard override
    # in ImageStudioClientConfig.studioBaseUrl is empty/unset.
    IMAGE_GENERATOR_STUDIO_BASE_URL: Optional[str] = None
    IMAGE_GENERATOR_STUDIO_ALLOWED_HOSTS: list[str] = []
    # Outbound auth uses Kush Dental-owned kdg_live_* keys (ImageStudioOutboundCredential).
    # Legacy Studio-issued igk_live_* fallback is disabled by default and enabled ONLY during
    # a controlled cutover window via IMAGE_STUDIO_ALLOW_LEGACY_STUDIO_KEY=true.
    IMAGE_STUDIO_BASE_URL: Optional[str] = None
    IMAGE_STUDIO_API_KEY: Optional[str] = None
    IMAGE_STUDIO_ALLOW_LEGACY_STUDIO_KEY: bool = False
    # Kush Dental-issued credentials (Studio -> Kush Dental GET/PUT/POST)
    # Primary storage is DB-backed ImageStudioCallbackCredential; env vars provide optional bootstrap/fallback.
    IMAGE_STUDIO_CALLBACK_API_KEY: Optional[str] = None
    IMAGE_STUDIO_DELIVERY_SECRET: Optional[str] = None
    IMAGE_STUDIO_CREDENTIAL_ENCRYPTION_KEY: Optional[str] = None
    IMAGE_STUDIO_CALLBACK_BASE_URL: Optional[str] = None
    IMAGE_STUDIO_TIMEOUT_SECONDS: int = 20
    IMAGE_STUDIO_UPLOAD_TICKET_TTL_SECONDS: int = 120
    IMAGE_STUDIO_HMAC_MAX_SKEW_SECONDS: int = 300
    IMAGE_STUDIO_MAX_UPLOAD_BYTES: int = 10485760  # 10 MB upload cap agreed with Image Studio delivery optimizer
    IMAGE_STUDIO_SUBMISSION_STALE_SECONDS: int = 120
    IMAGE_STUDIO_RECONCILE_COOLDOWN_SECONDS: int = 60
    IMAGE_STUDIO_ACTIVE_REQUEST_MAX_AGE_SECONDS: int = 345600  # 96 hours max active lifetime (72h approval + margin)
    IMAGE_STUDIO_NONCE_RETENTION_BUFFER_SECONDS: int = 60
    IMAGE_STUDIO_SUPERSEDED_MEDIA_RETENTION_HOURS: int = 168  # 7 days retention for superseded AI cover WebPs
    IMAGE_STUDIO_HOUSEKEEPING_INTERVAL_SECONDS: int = 300
    
    # Celery & Queue settings
    CELERY_BROKER_URL: str = 'redis://localhost:6379/0'
    CELERY_RESULT_BACKEND: str = 'redis://localhost:6379/0'
    CELERY_TASK_RATE_LIMIT: str = '30/m'
    
    # Public Rate Limits
    PUBLIC_LEAD_RATE_LIMIT: str = '5/minute'
    
    # Security / CAPTCHA
    TURNSTILE_SECRET_KEY: str = "1x0000000000000000000000000000000AA"
    TURNSTILE_ALLOWED_HOSTNAMES: Optional[list[str]] = None
    
    # Initial User Seed Credentials
    SEED_STAFF_EMAIL: str = "staff@kushdental.com"
    SEED_STAFF_PASSWORD: str = "staff"
    SEED_DOCTOR_EMAIL: str = "doctor@kushdental.com"
    SEED_DOCTOR_PASSWORD: str = "doctor"
    # Google OAuth / Identity Services
    GOOGLE_CLIENT_ID: Optional[str] = None

    # Temporary Manual Delete Controls (Feature Flag)
    ENABLE_MANUAL_DELETE: bool = True
    
    model_config = SettingsConfigDict(
        env_file=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), '.env'),
        env_file_encoding='utf-8',
        extra='ignore'
    )

settings = Settings()
