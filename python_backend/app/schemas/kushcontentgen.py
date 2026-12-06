import logging
from pydantic import BaseModel, Field, ConfigDict, field_validator, model_validator
from typing import Optional, List, Dict, Any
from app.schemas.blog import (
    MAX_IMAGE_PROMPT_LENGTH,
    validate_image_prompt_value,
    validate_image_prompt_details_value,
)

logger = logging.getLogger(__name__)

class FAQItem(BaseModel):
    model_config = ConfigDict(extra="ignore")
    question: str
    answer: str

KushContentGenFAQItem = FAQItem

class KushContentGenDraft(BaseModel):
    model_config = ConfigDict(extra="ignore")
    topic: str
    title: str = Field(..., min_length=1, max_length=255)
    body: str = Field(..., min_length=10)
    excerpt: Optional[str] = Field(None, max_length=1000)
    metaTitle: Optional[str] = Field(None, max_length=255)
    metaDescription: Optional[str] = Field(None, max_length=1000)
    keywords: Optional[List[str]] = Field(default_factory=list)
    faq: Optional[List[FAQItem]] = Field(default_factory=list)
    readingTimeMinutes: Optional[int] = Field(4, ge=1)
    slug: Optional[str] = None
    status: Optional[str] = "draft"
    imagePrompt: Optional[str] = Field(None, max_length=MAX_IMAGE_PROMPT_LENGTH)
    imagePromptDetails: Optional[Dict[str, Any]] = None
    modelUsed: Optional[str] = None
    durationMs: Optional[int] = None
    generatedAt: Optional[str] = None

    @field_validator("imagePrompt", mode="before")
    @classmethod
    def normalize_image_prompt(cls, v):
        if v is None:
            return None
        try:
            return validate_image_prompt_value(v)
        except ValueError:
            # Optional upstream image prompt must never abort valid blog generation and
            # must never be silently truncated or logged in raw form.
            reason = "non_string" if not isinstance(v, str) else "exceeds_max_length"
            length = len(v) if isinstance(v, str) else "n/a"
            logger.warning(
                "Degrading invalid optional upstream imagePrompt to None (reason=%s, type=%s, length=%s).",
                reason,
                type(v).__name__,
                length,
            )
            return None

    @field_validator("imagePromptDetails", mode="before")
    @classmethod
    def normalize_image_prompt_details(cls, v):
        if v is None:
            return None
        try:
            return validate_image_prompt_details_value(v)
        except ValueError:
            # Missing or malformed optional prompt metadata must never break blog generation
            logger.warning(
                "Degrading invalid optional upstream imagePromptDetails to None (type=%s).",
                type(v).__name__,
            )
            return None

    @model_validator(mode="after")
    def clear_orphaned_prompt_details(self):
        # Never retain orphaned prompt details when imagePrompt is absent or degraded to None
        if self.imagePrompt is None:
            self.imagePromptDetails = None
        return self

class KushContentGenResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    success: bool
    message: Optional[str] = None
    draft: KushContentGenDraft
    blog: Optional[KushContentGenDraft] = None

class KushContentGenGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    topic: str = Field(..., min_length=1, max_length=500)
    businessName: Optional[str] = "Kush Dental"
    businessIndustry: Optional[str] = "Modern Dentistry & Oral Healthcare"
    tone: Optional[str] = "Professional"
    language: Optional[str] = "English"
    length: Optional[str] = "Medium (800-1200w)"
