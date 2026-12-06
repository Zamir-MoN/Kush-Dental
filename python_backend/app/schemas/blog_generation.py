from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List, Union, Any, Dict
from datetime import datetime

class BlogGenerationRequest(BaseModel):
    """
    Neutral blog draft generation request contract for Kush Dental.
    Completely independent schema design.
    """
    model_config = ConfigDict(extra="ignore")

    topic: str = Field(..., min_length=1, max_length=500, description="Core topic or headline")
    contentType: Optional[str] = Field(None, max_length=100)
    platform: Optional[str] = Field(None, max_length=100)
    tone: Optional[str] = Field("Professional", max_length=100)
    customTone: Optional[str] = Field(None, max_length=500)
    length: Optional[Union[int, str]] = None
    language: Optional[str] = Field("English", max_length=50)
    keywords: Optional[List[str]] = None
    audience: Optional[str] = Field(None, max_length=100)
    location: Optional[str] = Field(None, max_length=100)
    customInstructions: Optional[str] = Field(None, max_length=1000)
    businessProfile: Optional[str] = Field(None, max_length=200)
    seo: Optional[Any] = None

    # Image policy compatibility (strictly zero AI images generated)
    includeImage: Optional[bool] = Field(False)
    imageStyle: Optional[str] = None
    imageAspectRatio: Optional[str] = None
    imageModel: Optional[str] = None

    # Draft identity and idempotency support
    draftId: Optional[Union[str, Any]] = Field(None, description="Existing blog UUID to update rather than creating a new draft")
    idempotencyKey: Optional[str] = Field(None, description="Client idempotency key for initial draft creation")


class BlogGenerationFAQItem(BaseModel):
    model_config = ConfigDict(extra="ignore")
    question: str
    answer: str


class BlogGenerationContent(BaseModel):
    """
    Neutral structured draft content contract expected by Kush Dental editor.
    """
    model_config = ConfigDict(extra="ignore")

    title: Optional[str] = None
    body: Optional[str] = None
    metaTitle: Optional[str] = None
    metaDescription: Optional[str] = None
    slug: Optional[str] = None
    keywords: Optional[List[str]] = Field(default_factory=list)
    faq: Optional[List[Dict[str, str]]] = Field(default_factory=list)
    hashtags: Optional[List[str]] = None
    cta: Optional[str] = None
    wordCount: Optional[int] = None
    readingTimeMinutes: Optional[int] = 4
    hasImagePrompt: bool = False
    imagePromptUpdatedAt: Optional[datetime] = None


class BlogGenerationResponse(BaseModel):
    """
    Neutral blog draft generation response contract for Kush Dental.
    Exposes ONLY safe prompt-readiness metadata (hasImagePrompt, imagePromptUpdatedAt).
    Raw imagePrompt and imagePromptDetails remain strictly backend-only (D2).
    """
    model_config = ConfigDict(extra="ignore")

    success: bool = True
    requestId: Optional[str] = None
    contentId: Optional[str] = None
    content: Optional[BlogGenerationContent] = None
    hasImagePrompt: bool = False
    imagePromptUpdatedAt: Optional[datetime] = None
    image: Optional[Any] = None  # Always None under strict zero AI image policy
    usage: Optional[Any] = None
