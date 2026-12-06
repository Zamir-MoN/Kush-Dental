import json
import re
from pydantic import BaseModel, Field, field_validator, model_validator, ConfigDict
from typing import Optional, List, Dict, Any
from uuid import UUID
from datetime import datetime
from app.models import BlogStatus

MAX_IMAGE_PROMPT_LENGTH = 4000
MAX_IMAGE_PROMPT_DETAILS_BYTES = 16384

RESERVED_BLOG_SLUGS = {
    "new",
    "edit",
    "create",
    "delete",
    "admin",
    "staff",
    "login",
    "public",
    "api",
    "health",
    "sitemap",
    "rss",
    "feed",
    "archive",
    "category",
    "categories",
    "tag",
    "tags",
    "author",
    "authors",
    "draft",
    "preview",
}

SLUG_REGEX = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')

def validate_url_scheme(v: Optional[str]) -> Optional[str]:
    if v is not None:
        if not isinstance(v, str):
            raise ValueError("URL must be a string")
        v_stripped = v.strip()
        if not v_stripped:
            return None
        if len(v_stripped) > 2048:
            raise ValueError("URL exceeds maximum length of 2048 characters")
        lower_v = v_stripped.lower()
        if '\\' in lower_v or lower_v.startswith('//'):
            raise ValueError("Protocol-relative, backslash, and network share URLs are not allowed.")
        if not (lower_v.startswith('http://') or lower_v.startswith('https://') or lower_v.startswith('/')):
            raise ValueError("URL must start with http://, https://, or /")
        return v_stripped
    return v

def validate_title_value(v: Optional[str]) -> Optional[str]:
    if v is not None:
        if not isinstance(v, str):
            raise ValueError("Title must be a string")
        v_clean = v.strip()
        if not v_clean:
            raise ValueError("Title cannot be empty or whitespace-only")
        if len(v_clean) > 255:
            raise ValueError("Title exceeds maximum length of 255 characters")
        return v_clean
    return v

def validate_meta_title_value(v: Optional[str]) -> Optional[str]:
    if v is not None:
        if not isinstance(v, str):
            raise ValueError("Meta title must be a string")
        v_clean = v.strip()
        if not v_clean:
            return None
        if len(v_clean) > 255:
            raise ValueError("Meta title exceeds maximum length of 255 characters")
        return v_clean
    return None

def validate_excerpt_value(v: Optional[str]) -> Optional[str]:
    if v is not None:
        if not isinstance(v, str):
            raise ValueError("Excerpt must be a string")
        v_clean = v.strip()
        if len(v_clean) > 1000:
            raise ValueError("Excerpt exceeds maximum length of 1000 characters")
        return v_clean if v_clean else None
    return v

def validate_slug_value(v: Optional[str]) -> Optional[str]:
    if v is None:
        return v
    if not isinstance(v, str):
        raise ValueError("Slug must be a string")
    v_clean = v.strip().lower()
    if not v_clean:
        raise ValueError("Slug cannot be empty")
    if len(v_clean) > 255:
        raise ValueError("Slug exceeds maximum length of 255 characters")
    if not SLUG_REGEX.match(v_clean):
        raise ValueError("Slug must consist only of lowercase alphanumeric characters separated by single hyphens (e.g. 'my-dental-guide').")
    if v_clean in RESERVED_BLOG_SLUGS:
        raise ValueError(f"'{v_clean}' is a reserved route keyword and cannot be used as a blog slug.")
    return v_clean

def validate_image_prompt_value(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    if not isinstance(v, str):
        raise ValueError("Image prompt must be a string")
    v_clean = v.strip()
    if not v_clean:
        return None
    if len(v_clean) > MAX_IMAGE_PROMPT_LENGTH:
        raise ValueError(f"Image prompt exceeds maximum length of {MAX_IMAGE_PROMPT_LENGTH} characters")
    return v_clean

def validate_image_prompt_details_value(v: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if v is None:
        return None
    if not isinstance(v, dict):
        raise ValueError("imagePromptDetails must be a JSON object")
    if len(v) == 0:
        return None
    try:
        serialized = json.dumps(v, ensure_ascii=False)
    except (TypeError, ValueError):
        raise ValueError("imagePromptDetails must be JSON-serializable")
    if len(serialized.encode("utf-8")) > MAX_IMAGE_PROMPT_DETAILS_BYTES:
        raise ValueError(
            f"imagePromptDetails exceeds maximum serialized size of {MAX_IMAGE_PROMPT_DETAILS_BYTES} bytes"
        )
    return v

class BlogBase(BaseModel):
    title: str = Field(default="Untitled Draft", min_length=1, max_length=255)
    metaTitle: Optional[str] = Field(default=None, max_length=255)
    slug: Optional[str] = Field(default=None, max_length=255)
    excerpt: Optional[str] = Field(default=None, max_length=1000)
    content: str = Field(default="")
    coverImage: Optional[str] = Field(default=None, max_length=2048)
    category: Optional[str] = None
    tags: Optional[List[str]] = None

    @field_validator('title', mode='before')
    @classmethod
    def validate_title(cls, v):
        return validate_title_value(v)

    @field_validator('metaTitle', mode='before')
    @classmethod
    def validate_meta_title(cls, v):
        return validate_meta_title_value(v)

    @field_validator('excerpt', mode='before')
    @classmethod
    def validate_excerpt(cls, v):
        return validate_excerpt_value(v)

    @field_validator('slug', mode='before')
    @classmethod
    def validate_slug(cls, v):
        return validate_slug_value(v)

    @field_validator('coverImage', mode='before')
    @classmethod
    def validate_cover_image(cls, v):
        return validate_url_scheme(v)

class BlogCreate(BlogBase):
    model_config = ConfigDict(extra="ignore")
    slug: Optional[str] = Field(default=None, max_length=255)
    idempotencyKey: Optional[str] = Field(default=None, max_length=255)

class BlogAutosaveRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: Optional[UUID] = None
    title: Optional[str] = Field(default=None, max_length=255)
    metaTitle: Optional[str] = Field(default=None, max_length=255)
    slug: Optional[str] = Field(default=None, max_length=255)
    excerpt: Optional[str] = Field(default=None, max_length=1000)
    content: Optional[str] = None
    coverImage: Optional[str] = Field(default=None, max_length=2048)
    clearCoverImage: Optional[bool] = Field(default=False)
    clientCoverImageUpdatedAt: Optional[datetime] = None
    category: Optional[str] = None
    tags: Optional[List[str]] = None
    clientUpdatedAt: Optional[datetime] = None
    idempotencyKey: Optional[str] = Field(default=None, max_length=255)

    @field_validator('title', mode='before')
    @classmethod
    def validate_title(cls, v):
        if v is None:
            return "Untitled Draft"
        if not isinstance(v, str):
            raise ValueError("Title must be a string")
        v_clean = v.strip()
        if not v_clean:
            return "Untitled Draft"
        if len(v_clean) > 255:
            raise ValueError("Title exceeds maximum length of 255 characters")
        return v_clean

    @field_validator('metaTitle', mode='before')
    @classmethod
    def validate_meta_title(cls, v):
        return validate_meta_title_value(v)

    @field_validator('excerpt', mode='before')
    @classmethod
    def validate_excerpt(cls, v):
        return validate_excerpt_value(v)

    @field_validator('slug', mode='before')
    @classmethod
    def validate_slug(cls, v):
        return validate_slug_value(v)

    @field_validator('coverImage', mode='before')
    @classmethod
    def validate_cover_image(cls, v):
        return validate_url_scheme(v)

class BlogUpdate(BaseModel):
    model_config = ConfigDict(extra="ignore")
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    metaTitle: Optional[str] = Field(default=None, max_length=255)
    slug: Optional[str] = Field(default=None, min_length=1, max_length=255)
    excerpt: Optional[str] = Field(default=None, max_length=1000)
    content: Optional[str] = None
    coverImage: Optional[str] = Field(default=None, max_length=2048)
    clearCoverImage: Optional[bool] = Field(default=False)
    clientCoverImageUpdatedAt: Optional[datetime] = None
    category: Optional[str] = None
    tags: Optional[List[str]] = None
    status: Optional[BlogStatus] = None

    @field_validator('title', mode='before')
    @classmethod
    def validate_title(cls, v):
        return validate_title_value(v)

    @field_validator('metaTitle', mode='before')
    @classmethod
    def validate_meta_title(cls, v):
        return validate_meta_title_value(v)

    @field_validator('excerpt', mode='before')
    @classmethod
    def validate_excerpt(cls, v):
        return validate_excerpt_value(v)

    @field_validator('slug', mode='before')
    @classmethod
    def validate_slug(cls, v):
        return validate_slug_value(v)

    @field_validator('coverImage', mode='before')
    @classmethod
    def validate_cover_image(cls, v):
        return validate_url_scheme(v)

class BlogScheduleRequest(BaseModel):
    scheduledAt: datetime

    @field_validator('scheduledAt')
    @classmethod
    def validate_future_time(cls, v: datetime) -> datetime:
        from datetime import timezone
        now = datetime.now(timezone.utc)
        target = v if v.tzinfo else v.replace(tzinfo=timezone.utc)
        if target <= now:
            raise ValueError("Scheduled publication time must be in the future.")
        return target

class BlogResponse(BlogBase):
    id: UUID
    authorId: UUID
    status: BlogStatus
    publishedAt: Optional[datetime] = None
    scheduledAt: Optional[datetime] = None
    scheduledBy: Optional[UUID] = None
    publicationAttempts: int = 0
    lastPublicationError: Optional[str] = None
    createdAt: datetime
    updatedAt: datetime

    @field_validator('coverImage', mode='before')
    @classmethod
    def validate_cover_image(cls, v):
        return v

    @field_validator('title', mode='before')
    @classmethod
    def validate_title(cls, v):
        return v or "Untitled Draft"

    @field_validator('metaTitle', mode='before')
    @classmethod
    def validate_meta_title(cls, v):
        return v

    @field_validator('excerpt', mode='before')
    @classmethod
    def validate_excerpt(cls, v):
        return v

    @field_validator('slug', mode='before')
    @classmethod
    def validate_slug(cls, v):
        return v

    class Config:
        from_attributes = True

class StaffBlogResponse(BlogResponse):
    """
    Authenticated staff/doctor blog response exposing ONLY safe prompt readiness
    metadata (hasImagePrompt, imagePromptUpdatedAt, coverImageUpdatedAt).
    Raw imagePrompt and imagePromptDetails are strictly backend-only and NEVER
    serialized to any client response (D2 Strict Prompt Privacy).
    """
    hasImagePrompt: bool = False
    imagePromptUpdatedAt: Optional[datetime] = None
    coverImageUpdatedAt: Optional[datetime] = None

    @model_validator(mode="before")
    @classmethod
    def _derive_safe_prompt_metadata(cls, data: Any) -> Any:
        if isinstance(data, dict):
            cleaned = dict(data)
            if "hasImagePrompt" not in cleaned:
                raw_prompt = cleaned.get("imagePrompt")
                cleaned["hasImagePrompt"] = bool(isinstance(raw_prompt, str) and raw_prompt.strip())
            cleaned.pop("imagePrompt", None)
            cleaned.pop("imagePromptDetails", None)
            return cleaned

        # ORM Blog instance or arbitrary object
        raw_prompt = getattr(data, "imagePrompt", None)
        has_prompt = bool(isinstance(raw_prompt, str) and raw_prompt.strip())
        return {
            "id": getattr(data, "id"),
            "title": getattr(data, "title"),
            "metaTitle": getattr(data, "metaTitle", None),
            "slug": getattr(data, "slug", None),
            "excerpt": getattr(data, "excerpt", None),
            "content": getattr(data, "content", ""),
            "coverImage": getattr(data, "coverImage", None),
            "category": getattr(data, "category", None),
            "tags": getattr(data, "tags", None),
            "authorId": getattr(data, "authorId"),
            "status": getattr(data, "status"),
            "publishedAt": getattr(data, "publishedAt", None),
            "scheduledAt": getattr(data, "scheduledAt", None),
            "scheduledBy": getattr(data, "scheduledBy", None),
            "publicationAttempts": getattr(data, "publicationAttempts", 0) or 0,
            "lastPublicationError": getattr(data, "lastPublicationError", None),
            "createdAt": getattr(data, "createdAt"),
            "updatedAt": getattr(data, "updatedAt"),
            "hasImagePrompt": has_prompt,
            "imagePromptUpdatedAt": getattr(data, "imagePromptUpdatedAt", None) if has_prompt else None,
            "coverImageUpdatedAt": getattr(data, "coverImageUpdatedAt", None),
        }

class ActiveDraftResponse(BaseModel):
    draft: Optional[StaffBlogResponse] = None
