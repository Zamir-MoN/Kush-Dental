import re
import uuid
import logging
import unicodedata
from datetime import datetime, timezone
from typing import Optional, List, Union, Any, Dict
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.exc import IntegrityError

from app.models import Blog, BlogStatus, AuditResult
from app.schemas.blog import (
    RESERVED_BLOG_SLUGS,
    validate_image_prompt_value,
    validate_image_prompt_details_value,
)
from app.utils.sanitization import sanitize_html
from app.repositories.audit_repo import log_event

logger = logging.getLogger(__name__)


def slugify(text: str) -> str:
    """Normalize text into an SEO-friendly URL slug."""
    if not text:
        return ""
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode('utf-8')
    text = text.lower().strip()
    text = re.sub(r'&', ' and ', text)
    text = re.sub(r'[^a-z0-9\s-]', '', text)
    text = re.sub(r'[\s_]+', '-', text)
    text = re.sub(r'-+', '-', text).strip('-')
    if text in RESERVED_BLOG_SLUGS:
        text = f"{text}-article"
    return text


async def get_unique_slug(
    db: AsyncSession,
    base_text: str,
    current_blog_id: Optional[UUID] = None,
    offset: int = 0
) -> str:
    """
    Generate a unique, collision-free slug in PostgreSQL.
    Suffixes with incremental numbers if collisions exist or offset is requested.
    """
    base_slug = slugify(base_text)
    if not base_slug:
        base_slug = f"draft-{uuid.uuid4().hex[:8]}"

    counter = 1 + offset
    slug = base_slug if counter == 1 else f"{base_slug}-{counter}"

    while True:
        query = select(Blog.id).where(Blog.slug == slug)
        if current_blog_id:
            query = query.where(Blog.id != current_blog_id)
        existing = await db.execute(query)
        if not existing.scalar_one_or_none():
            return slug
        counter += 1
        slug = f"{base_slug}-{counter}"


async def create_canonical_blog_draft(
    db: AsyncSession,
    author_id: UUID,
    title: str,
    content: str,
    excerpt: Optional[str] = None,
    cover_image: Optional[str] = None,
    tags: Optional[List[str]] = None,
    category: Optional[str] = "Patient Education",
    slug: Optional[str] = None,
    meta_title: Optional[str] = None,
    meta_description: Optional[str] = None,
    faq: Optional[List[Union[Dict[str, Any], Any]]] = None,
    reading_time_minutes: Optional[int] = None,
    image_prompt: Optional[str] = None,
    image_prompt_details: Optional[Dict[str, Any]] = None,
    source: str = "kushcontentgen",
    idempotency_key: Optional[str] = None
) -> Blog:
    """
    Canonical Blog Draft Persistence Service for Kush Dental.
    
    Guarantees:
    - Complete field mapping: title, body, metaTitle, metaDescription, slug, keywords/tags, and structured FAQ.
    - Clinical Safety Mode: Status is always strictly DRAFT.
    - publishedAt is strictly NULL (never auto-published).
    - scheduledAt and scheduledBy are strictly NULL.
    - coverImage is strictly NULL for AI generation (human WebP upload pipeline only).
    - Content is HTML-sanitized with bleach, preserving approved formatting.
    - Safe concurrency retry on slug collision (handles race conditions gracefully).
    - Atomic database transaction with complete rollback on failure.
    - Immutable audit trail recording in AuditLog.
    """
    clean_title = (title or meta_title or "").strip() or "Untitled Draft"
    clean_excerpt = (excerpt or meta_description or "").strip()[:1000] if (excerpt or meta_description) else None

    # Append structured FAQ if provided and not already embedded in body
    formatted_content = content or ""
    if faq and len(faq) > 0:
        has_faq_header = (
            "## Frequently Asked Questions" in formatted_content or
            "### Frequently Asked Questions" in formatted_content or
            "## FAQ" in formatted_content
        )
        if not has_faq_header:
            faq_md = "\n\n## Frequently Asked Questions\n"
            for item in faq:
                q = item.get("question") if isinstance(item, dict) else getattr(item, "question", "")
                a = item.get("answer") if isinstance(item, dict) else getattr(item, "answer", "")
                if q and a:
                    faq_md += f"\n### {q}\n{a}\n"
            formatted_content += faq_md

    sanitized_content = sanitize_html(formatted_content)

    # Strictly enforce Zero AI Image Policy
    final_cover_image = None if source == "kushcontentgen" else cover_image

    # Normalize optional persisted AI image prompt without inventing placeholders
    clean_image_prompt = None
    clean_image_prompt_details = None
    if image_prompt is not None:
        try:
            clean_image_prompt = validate_image_prompt_value(image_prompt)
        except ValueError as prompt_err:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(prompt_err))
    if clean_image_prompt is not None and image_prompt_details is not None:
        try:
            clean_image_prompt_details = validate_image_prompt_details_value(image_prompt_details)
        except ValueError:
            clean_image_prompt_details = None

    # Idempotency preflight check: return existing draft if already created with this key
    if idempotency_key:
        existing_res = await db.execute(
            select(Blog).where(
                Blog.authorId == author_id,
                Blog.idempotencyKey == idempotency_key,
                Blog.deletedAt.is_(None)
            )
        )
        existing_draft = existing_res.scalar_one_or_none()
        if existing_draft:
            logger.info(f"Idempotent draft request matched existing Blog {existing_draft.id}")
            return existing_draft

    base_slug_text = slug.strip() if slug and slug.strip() else clean_title
    max_retries = 5

    for attempt in range(max_retries):
        final_slug = await get_unique_slug(db, base_slug_text, offset=attempt)
        now_utc = datetime.now(timezone.utc)
        clean_meta_title = meta_title.strip() if meta_title and meta_title.strip() else None

        new_blog = Blog(
            id=uuid.uuid4(),
            title=clean_title,
            metaTitle=clean_meta_title,
            slug=final_slug,
            excerpt=clean_excerpt,
            content=sanitized_content,
            coverImage=final_cover_image,
            imagePrompt=clean_image_prompt,
            imagePromptDetails=clean_image_prompt_details,
            imagePromptUpdatedAt=now_utc if clean_image_prompt is not None else None,
            category=category or "Patient Education",
            tags=tags or [],
            authorId=author_id,
            idempotencyKey=idempotency_key,
            status=BlogStatus.DRAFT,
            publishedAt=None,
            scheduledAt=None,
            scheduledBy=None,
            publicationAttempts=0,
            lastPublicationError=None,
            createdAt=now_utc,
            updatedAt=now_utc,
        )

        try:
            db.add(new_blog)

            # Audit event participates in the exact same transaction before commit
            await log_event(
                db,
                "BLOG_CREATED",
                "Blog",
                AuditResult.SUCCESS,
                author_id,
                new_blog.id,
                metadata_={
                    "source": source,
                    "title": new_blog.title,
                    "meta_title": new_blog.metaTitle,
                    "slug": new_blog.slug,
                    "tags_count": len(new_blog.tags or []),
                    "has_excerpt": bool(new_blog.excerpt),
                    "has_image_prompt": bool(new_blog.imagePrompt),
                    "has_image_prompt_details": bool(new_blog.imagePromptDetails)
                }
            )

            await db.commit()
            await db.refresh(new_blog)
            return new_blog
        except IntegrityError as e:
            await db.rollback()
            err_str = str(e).lower()
            if "idempotencykey" in err_str and idempotency_key:
                logger.info("Concurrent idempotency conflict resolved, loading existing draft")
                res = await db.execute(
                    select(Blog).where(
                        Blog.authorId == author_id,
                        Blog.idempotencyKey == idempotency_key,
                        Blog.deletedAt.is_(None)
                    )
                )
                existing = res.scalar_one_or_none()
                if existing:
                    return existing
            if ("slug" in err_str or "unique" in err_str or "duplicate" in err_str) and attempt < max_retries - 1:
                logger.warning(f"Concurrent slug collision on '{final_slug}', retrying attempt {attempt + 2}/{max_retries}...")
                continue
            logger.warning(f"Integrity error persisting canonical blog draft: {e}")
            try:
                await log_event(db, "BLOG_CREATED", "Blog", AuditResult.FAILURE, author_id, None, metadata_={"error": "integrity_error"})
            except Exception:
                pass
            if "slug" in err_str:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Slug already exists or conflicts.")
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Database integrity error while persisting draft.")
        except Exception as e:
            await db.rollback()
            logger.error(f"Error persisting canonical blog draft: {e}")
            try:
                await log_event(db, "BLOG_CREATED", "Blog", AuditResult.FAILURE, author_id, None, metadata_={"error": str(e)})
            except Exception:
                pass
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to persist canonical blog draft.")
