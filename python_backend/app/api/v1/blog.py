from fastapi import APIRouter, Depends, HTTPException, status, Query, Header
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from typing import List, Optional, Union
import uuid
import re
import unicodedata
from datetime import datetime, timezone
import logging

from app.db.session import get_db
from app.models import Blog, BlogStatus, Role, AuditResult, User
from app.schemas.blog import (
    BlogCreate,
    BlogUpdate,
    BlogResponse,
    StaffBlogResponse,
    BlogAutosaveRequest,
    BlogScheduleRequest,
    ActiveDraftResponse,
    RESERVED_BLOG_SLUGS,
    validate_image_prompt_value,
    validate_image_prompt_details_value,
)
from app.schemas.blog_generation import BlogGenerationRequest, BlogGenerationResponse
from app.schemas.cover_image_generation import (
    BlogCoverImageStatusResponse,
    CoverImageCancelRequest,
    CoverImageGenerateOptionsRequest,
    CoverImageGenerationRequestResponse,
)
from app.api.dependencies import require_roles, verify_csrf_token
from app.utils.sanitization import sanitize_html, is_html_content_empty
from app.repositories.audit_repo import log_event
from app.services.canonical_blog_service import (
    create_canonical_blog_draft,
    get_unique_slug,
    slugify,
)
from app.services.kushcontentgen_service import (
    generate_blog_draft as kushcontentgen_generate_draft,
    convert_draft_to_blog_response,
)
from app.services.blog_idempotency_service import (
    compute_payload_fingerprint,
    check_or_create_idempotency,
    mark_idempotency_completed,
)
from app.services.image_studio_service import (
    assert_user_can_edit_blog,
    cancel_cover_image_generation,
    get_blog_cover_image_status,
    initiate_cover_image_generation,
    mark_blog_deleted_and_revoke_cover_image_jobs,
    push_cancel_to_studio,
    resolve_studio_client_config,
)

logger = logging.getLogger(__name__)

router = APIRouter()

ALLOWED_BLOG_UPDATE_FIELDS = frozenset({
    "title",
    "metaTitle",
    "slug",
    "excerpt",
    "content",
    "coverImage",
    "coverImageUpdatedAt",
    "category",
    "tags",
    "status",
    "publishedAt",
    "updatedAt",
})


def _normalize_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _is_stale_cover_image_write(blog: Blog, client_cover_updated_at: Optional[datetime]) -> bool:
    server_ts = _normalize_utc(getattr(blog, "coverImageUpdatedAt", None))
    client_ts = _normalize_utc(client_cover_updated_at)
    if server_ts is None or client_ts is None:
        return False
    return server_ts > client_ts


def _is_staff_user(user: User) -> bool:
    return (
        user.role == Role.STAFF
        or getattr(user.role, 'value', None) == 'STAFF'
        or str(user.role).upper() == 'STAFF'
    )


def _to_staff_blog_response(
    blog: Blog,
    *,
    is_staff: bool,
    user_id: uuid.UUID,
) -> StaffBlogResponse:
    """
    Serialize a Blog ORM record for authenticated staff/doctor endpoints.
    Uses immutable primitive caller snapshots (is_staff, user_id) rather than a
    session-bound User ORM instance so post-rollback serialization never triggers
    implicit async lazy-loading (MissingGreenlet) on an expired ORM object.
    Strictly enforces D2 prompt privacy: raw imagePrompt & imagePromptDetails are
    never serialized; only safe metadata (hasImagePrompt, imagePromptUpdatedAt,
    coverImageUpdatedAt) is exposed, and hidden for STAFF viewing another author's blog.
    """
    dto = StaffBlogResponse.model_validate(blog, from_attributes=True)
    if is_staff and dto.authorId != user_id:
        return dto.model_copy(update={
            "hasImagePrompt": False,
            "imagePromptUpdatedAt": None,
        })
    return dto

@router.post("/generate", response_model=BlogGenerationResponse, status_code=status.HTTP_200_OK)
async def generate_blog_draft(
    request: BlogGenerationRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
    idempotency_key_header: Optional[str] = Header(None, alias="Idempotency-Key")
):
    """
    Generate a blog post draft using KushContentGen microservice and persist it
    strictly as an unapproved, unpublished DRAFT in PostgreSQL via CanonicalBlogService.
    - If request.draftId is provided, updates the existing draft using its original UUID.
    - If request.draftId is omitted, creates a new canonical draft enforcing idempotency.
    DOCTOR or ADMIN only.
    """
    user_id = user.id
    is_staff = _is_staff_user(user)

    # Case A: Regeneration inside an existing draft
    if request.draftId:
        try:
            draft_uuid = uuid.UUID(str(request.draftId))
        except (ValueError, TypeError):
            raise HTTPException(status_code=400, detail="Invalid draft UUID format")

        result = await db.execute(
            select(Blog).where(Blog.id == draft_uuid, Blog.deletedAt.is_(None))
        )
        blog = result.scalar_one_or_none()
        if not blog:
            raise HTTPException(status_code=404, detail="Blog draft not found")

        await assert_user_can_edit_blog(db, user, blog)

        # Call standalone KushContentGen microservice
        draft = await kushcontentgen_generate_draft(request)

        # Update existing record
        if draft.title:
            blog.title = draft.title
        if draft.metaTitle:
            blog.metaTitle = draft.metaTitle
        if draft.excerpt or draft.metaDescription:
            blog.excerpt = (draft.excerpt or draft.metaDescription)[:1000]

        formatted_content = draft.body or ""
        if draft.faq and len(draft.faq) > 0:
            has_faq_header = (
                "## Frequently Asked Questions" in formatted_content or
                "### Frequently Asked Questions" in formatted_content or
                "## FAQ" in formatted_content
            )
            if not has_faq_header:
                faq_md = "\n\n## Frequently Asked Questions\n"
                for item in draft.faq:
                    q = item.get("question") if isinstance(item, dict) else getattr(item, "question", "")
                    a = item.get("answer") if isinstance(item, dict) else getattr(item, "answer", "")
                    if q and a:
                        faq_md += f"\n### {q}\n{a}\n"
                formatted_content += faq_md

        blog.content = sanitize_html(formatted_content)
        if draft.keywords:
            blog.tags = draft.keywords

        now_utc = datetime.now(timezone.utc)
        incoming_prompt = None
        if draft.imagePrompt is not None:
            try:
                incoming_prompt = validate_image_prompt_value(draft.imagePrompt)
            except ValueError:
                incoming_prompt = None

        incoming_details = None
        if incoming_prompt is not None and draft.imagePromptDetails is not None:
            try:
                incoming_details = validate_image_prompt_details_value(draft.imagePromptDetails)
            except ValueError:
                incoming_details = None

        # Only update saved prompt when a new non-empty prompt is returned; never overwrite with null/empty
        if incoming_prompt is not None:
            if incoming_prompt != blog.imagePrompt:
                blog.imagePrompt = incoming_prompt
                blog.imagePromptDetails = incoming_details
            elif incoming_details is not None:
                blog.imagePromptDetails = incoming_details
            blog.imagePromptUpdatedAt = now_utc

        blog.updatedAt = now_utc

        await db.commit()
        await db.refresh(blog)
        await log_event(
            db,
            "BLOG_UPDATED",
            "Blog",
            AuditResult.SUCCESS,
            user_id,
            blog.id,
            metadata_={
                "action": "ai_regenerate",
                "has_image_prompt": bool(blog.imagePrompt),
                "has_image_prompt_details": bool(blog.imagePromptDetails),
            },
        )

        return convert_draft_to_blog_response(
            draft,
            persisted_blog_id=str(blog.id),
            canonical_content=blog.content,
            has_image_prompt=bool(blog.imagePrompt and blog.imagePrompt.strip()),
            image_prompt_updated_at=blog.imagePromptUpdatedAt if blog.imagePrompt else None,
        )

    # Case B: Initial Draft Creation via AI
    key = idempotency_key_header or request.idempotencyKey
    if not key or not str(key).strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Idempotency-Key header is required for initial blog draft generation"
        )
    key = str(key).strip()

    payload_hash = compute_payload_fingerprint(request)
    idem_record, existing_blog = await check_or_create_idempotency(
        db, user_id, "generate", key, payload_hash
    )
    if existing_blog:
        existing_has_prompt = bool(existing_blog.imagePrompt and existing_blog.imagePrompt.strip())
        existing_prompt_ts = existing_blog.imagePromptUpdatedAt if existing_has_prompt else None
        return BlogGenerationResponse(
            success=True,
            contentId=str(existing_blog.id),
            hasImagePrompt=existing_has_prompt,
            imagePromptUpdatedAt=existing_prompt_ts,
            content={
                "title": existing_blog.title,
                "body": existing_blog.content,
                "metaTitle": existing_blog.metaTitle,
                "metaDescription": existing_blog.excerpt,
                "slug": existing_blog.slug,
                "keywords": existing_blog.tags or [],
                "hasImagePrompt": existing_has_prompt,
                "imagePromptUpdatedAt": existing_prompt_ts,
            }
        )

    # Call standalone KushContentGen microservice via internal adapter
    draft = await kushcontentgen_generate_draft(request)

    canonical_blog = await create_canonical_blog_draft(
        db=db,
        author_id=user_id,
        title=draft.title or request.topic,
        content=draft.body or "",
        excerpt=draft.excerpt or draft.metaDescription,
        tags=draft.keywords,
        slug=draft.slug,
        meta_title=draft.metaTitle,
        meta_description=draft.metaDescription,
        faq=draft.faq,
        reading_time_minutes=draft.readingTimeMinutes,
        image_prompt=draft.imagePrompt,
        image_prompt_details=draft.imagePromptDetails,
        source="kushcontentgen",
        idempotency_key=key
    )

    await mark_idempotency_completed(db, user_id, "generate", key, canonical_blog.id)

    return convert_draft_to_blog_response(
        draft,
        persisted_blog_id=str(canonical_blog.id),
        canonical_content=canonical_blog.content,
        has_image_prompt=bool(canonical_blog.imagePrompt and canonical_blog.imagePrompt.strip()),
        image_prompt_updated_at=canonical_blog.imagePromptUpdatedAt if canonical_blog.imagePrompt else None,
    )

@router.get("/drafts/active", response_model=ActiveDraftResponse)
async def get_active_draft(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Retrieve the current user's most recent active unpublished draft for automatic recovery. DOCTOR or ADMIN only."""
    user_id = user.id
    is_staff = _is_staff_user(user)
    result = await db.execute(
        select(Blog)
        .where(
            Blog.authorId == user_id,
            Blog.status == BlogStatus.DRAFT,
            Blog.deletedAt.is_(None)
        )
        .order_by(Blog.updatedAt.desc())
        .limit(1)
    )
    blog = result.scalar_one_or_none()
    return {
        "draft": _to_staff_blog_response(blog, is_staff=is_staff, user_id=user_id) if blog else None
    }

@router.post("/autosave", response_model=StaffBlogResponse, status_code=status.HTTP_200_OK)
async def autosave_blog(
    draft_in: BlogAutosaveRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
    idempotency_key_header: Optional[str] = Header(None, alias="Idempotency-Key")
):
    """
    Autosave a blog draft.
    - If ID is provided, updates existing draft (idempotent, concurrency-safe).
    - If ID is null, creates a new draft record with persistent ID and unique slug,
      strictly requiring a valid Idempotency-Key to prevent duplicate creation races.
    - Autosave strictly preserves status as DRAFT (never publishes).
    - Stage 1E-0 Prompt Mutation Policy:
      * Primary image prompt persistence occurs server-side in POST /api/v1/blog/generate.
      * Authorized callers (draft owner, DOCTOR, or ADMIN) may associate/update imagePrompt
        and imagePromptDetails ONLY on an existing canonical Blog.id via /autosave to support
        the create-first fallback flow when an upstream AI response lacks a contentId.
      * Initial creation via /autosave (id omitted), POST /api/v1/blog, and PATCH /api/v1/blog/{id}
        never persist or mutate imagePrompt fields.
    """
    user_id = user.id
    is_staff = _is_staff_user(user)

    if draft_in.id:
        result = await db.execute(select(Blog).where(Blog.id == draft_in.id, Blog.deletedAt.is_(None)))
        blog = result.scalar_one_or_none()
        if not blog:
            raise HTTPException(status_code=404, detail="Blog draft not found")

        await assert_user_can_edit_blog(db, user, blog)

        now_utc = datetime.now(timezone.utc)

        if draft_in.title is not None and draft_in.title.strip():
            blog.title = draft_in.title.strip()

        if draft_in.metaTitle is not None:
            blog.metaTitle = draft_in.metaTitle.strip() if draft_in.metaTitle.strip() else None

        if draft_in.slug is not None and draft_in.slug.strip() and draft_in.slug != blog.slug:
            existing = await db.execute(select(Blog).where(Blog.slug == draft_in.slug, Blog.id != blog.id))
            if not existing.scalar_one_or_none():
                blog.slug = draft_in.slug

        if draft_in.excerpt is not None:
            blog.excerpt = draft_in.excerpt

        if draft_in.content is not None:
            blog.content = sanitize_html(draft_in.content)

        # Protect freshly delivered cover images against stale autosave overwrites
        if not _is_stale_cover_image_write(blog, draft_in.clientCoverImageUpdatedAt):
            if draft_in.clearCoverImage:
                if blog.coverImage is not None:
                    blog.coverImage = None
                    blog.coverImageUpdatedAt = now_utc
            elif draft_in.coverImage is not None and draft_in.coverImage != blog.coverImage:
                blog.coverImage = draft_in.coverImage
                blog.coverImageUpdatedAt = now_utc

        if draft_in.category is not None:
            blog.category = draft_in.category

        if draft_in.tags is not None:
            blog.tags = draft_in.tags

        # Stage 1E D2: Browser autosave NEVER mutates or erases backend-stored
        # imagePrompt / imagePromptDetails / imagePromptUpdatedAt.

        # Autosave strictly ensures status is DRAFT unless already SCHEDULED
        if blog.status != BlogStatus.SCHEDULED:
            blog.status = BlogStatus.DRAFT
        blog.updatedAt = now_utc

        await db.commit()
        await db.refresh(blog)
        await log_event(
            db,
            "BLOG_AUTOSAVED",
            "Blog",
            AuditResult.SUCCESS,
            user_id,
            blog.id,
        )
        return _to_staff_blog_response(blog, is_staff=is_staff, user_id=user_id)

    # New draft creation path: strictly require a valid stable idempotency key
    key = (idempotency_key_header or draft_in.idempotencyKey or "").strip()
    if not key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Idempotency-Key header or idempotencyKey body field is required for new draft creation"
        )

    payload_hash = compute_payload_fingerprint(draft_in)
    idem_record, existing_blog = await check_or_create_idempotency(
        db, user_id, "autosave", key, payload_hash
    )
    if existing_blog:
        return _to_staff_blog_response(existing_blog, is_staff=is_staff, user_id=user_id)

    title = (draft_in.title or "").strip() or "Untitled Draft"
    final_slug = draft_in.slug or await get_unique_slug(db, title)
    sanitized_content = sanitize_html(draft_in.content or "")
    meta_title = draft_in.metaTitle.strip() if draft_in.metaTitle and draft_in.metaTitle.strip() else None

    now_utc = datetime.now(timezone.utc)
    new_blog = Blog(
        id=uuid.uuid4(),
        title=title,
        metaTitle=meta_title,
        slug=final_slug,
        excerpt=draft_in.excerpt,
        content=sanitized_content,
        coverImage=draft_in.coverImage,
        coverImageUpdatedAt=now_utc if draft_in.coverImage else None,
        imagePrompt=None,
        imagePromptDetails=None,
        imagePromptUpdatedAt=None,
        category=draft_in.category,
        tags=draft_in.tags,
        authorId=user_id,
        idempotencyKey=key,
        status=BlogStatus.DRAFT,
        createdAt=now_utc,
        updatedAt=now_utc,
    )
    try:
        db.add(new_blog)
        await log_event(
            db,
            "BLOG_CREATED",
            "Blog",
            AuditResult.SUCCESS,
            user_id,
            new_blog.id,
            metadata_={"source": "autosave_initial", "idempotency_key": key}
        )
        await db.commit()
        await db.refresh(new_blog)
        await mark_idempotency_completed(db, user_id, "autosave", key, new_blog.id)
        return _to_staff_blog_response(new_blog, is_staff=is_staff, user_id=user_id)
    except IntegrityError as e:
        await db.rollback()
        err_str = str(e).lower()
        if "idempotencykey" in err_str:
            res = await db.execute(
                select(Blog).where(
                    Blog.authorId == user_id,
                    Blog.idempotencyKey == key,
                    Blog.deletedAt.is_(None)
                )
            )
            existing = res.scalar_one_or_none()
            if existing:
                return _to_staff_blog_response(existing, is_staff=is_staff, user_id=user_id)
        raise HTTPException(status_code=400, detail="Database integrity error during draft creation")

@router.get("", response_model=List[StaffBlogResponse])
async def list_blogs(
    status: Optional[BlogStatus] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """List all blogs (Draft, Scheduled, Published, Failed). DOCTOR or ADMIN only."""
    user_id = user.id
    is_staff = _is_staff_user(user)
    query = select(Blog).where(Blog.deletedAt.is_(None))
    if status is not None:
        query = query.where(Blog.status == status)
    result = await db.execute(
        query.order_by(Blog.updatedAt.desc(), Blog.createdAt.desc()).offset(skip).limit(limit)
    )
    blogs = result.scalars().all()
    return [_to_staff_blog_response(b, is_staff=is_staff, user_id=user_id) for b in blogs]

@router.get("/{id}", response_model=StaffBlogResponse)
async def get_blog(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Get a specific blog by ID. DOCTOR or ADMIN only."""
    user_id = user.id
    is_staff = _is_staff_user(user)
    result = await db.execute(select(Blog).where(Blog.id == id, Blog.deletedAt.is_(None)))
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")
    return _to_staff_blog_response(blog, is_staff=is_staff, user_id=user_id)

@router.post("", response_model=StaffBlogResponse, status_code=status.HTTP_201_CREATED)
async def create_blog(
    blog_in: BlogCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
    idempotency_key_header: Optional[str] = Header(None, alias="Idempotency-Key")
):
    """Create a new blog post as DRAFT via CanonicalBlogService with optional idempotency. DOCTOR or ADMIN only."""
    user_id = user.id
    is_staff = _is_staff_user(user)
    if blog_in.slug and blog_in.slug.strip():
        existing_slug = await db.execute(
            select(Blog).where(Blog.slug == blog_in.slug.strip(), Blog.deletedAt.is_(None))
        )
        if existing_slug.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Slug already exists")

    key = idempotency_key_header or blog_in.idempotencyKey
    if key and str(key).strip():
        key = str(key).strip()
        payload_hash = compute_payload_fingerprint(blog_in)
        idem_record, existing_blog = await check_or_create_idempotency(
            db, user_id, "create", key, payload_hash
        )
        if existing_blog:
            return _to_staff_blog_response(existing_blog, is_staff=is_staff, user_id=user_id)

    canonical_blog = await create_canonical_blog_draft(
        db=db,
        author_id=user_id,
        title=blog_in.title or "Untitled Draft",
        content=blog_in.content or "",
        excerpt=blog_in.excerpt,
        cover_image=blog_in.coverImage,
        category=blog_in.category,
        tags=blog_in.tags,
        slug=blog_in.slug,
        meta_title=blog_in.metaTitle,
        source="manual_editor",
        idempotency_key=key
    )

    if key:
        await mark_idempotency_completed(db, user_id, "create", key, canonical_blog.id)

    return _to_staff_blog_response(canonical_blog, is_staff=is_staff, user_id=user_id)

@router.patch("/{id}", response_model=StaffBlogResponse)
async def update_blog(
    id: uuid.UUID,
    blog_in: BlogUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Update a blog post. DOCTOR or ADMIN only."""
    user_id = user.id
    is_staff = _is_staff_user(user)
    result = await db.execute(select(Blog).where(Blog.id == id, Blog.deletedAt.is_(None)))
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")

    old_slug = blog.slug
    if blog_in.slug and blog_in.slug != blog.slug:
        existing = await db.execute(select(Blog).where(Blog.slug == blog_in.slug))
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Slug already exists")

    update_data = blog_in.model_dump(exclude_unset=True)
    client_cover_updated_at = update_data.pop("clientCoverImageUpdatedAt", None)
    clear_cover_image = bool(update_data.pop("clearCoverImage", False))

    # Enforce D3 per-blog edit authorization
    await assert_user_can_edit_blog(db, user, blog)
    requested_status = update_data.get('status')
    if is_staff and requested_status in (BlogStatus.PUBLISHED, 'PUBLISHED', BlogStatus.SCHEDULED, 'SCHEDULED'):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff members are not authorized to publish or schedule blog posts. Only doctors can publish or schedule."
        )

    now_utc = datetime.now(timezone.utc)

    if requested_status in (BlogStatus.PUBLISHED, 'PUBLISHED') and not blog.publishedAt:
        update_data['publishedAt'] = now_utc

    if 'content' in update_data:
        update_data['content'] = sanitize_html(update_data['content'])

    # Protect freshly delivered AI cover images from stale editor PATCH overwrites
    if _is_stale_cover_image_write(blog, client_cover_updated_at):
        update_data.pop('coverImage', None)
    else:
        if clear_cover_image:
            update_data['coverImage'] = None
            if blog.coverImage is not None:
                update_data['coverImageUpdatedAt'] = now_utc
        elif 'coverImage' in update_data and update_data['coverImage'] != blog.coverImage:
            update_data['coverImageUpdatedAt'] = now_utc

    update_data['updatedAt'] = now_utc

    # Strict allowlist prevents mass assignment and guarantees private image prompt fields are never erased via PATCH
    for key, value in update_data.items():
        if key in ALLOWED_BLOG_UPDATE_FIELDS:
            setattr(blog, key, value)

    try:
        await db.commit()
        await db.refresh(blog)
        await log_event(db, "BLOG_UPDATED", "Blog", AuditResult.SUCCESS, user_id, id)
        try:
            from app.services.prerender_sync_service import sync_blog_lifecycle_seo
            await sync_blog_lifecycle_seo(db, blog, action="update", old_slug=old_slug)
        except Exception as sync_err:
            logger.debug(f"Blog update SEO sync skipped: {sync_err}")
        return _to_staff_blog_response(blog, is_staff=is_staff, user_id=user_id)
    except IntegrityError as e:
        await db.rollback()
        logger.warning(f"Integrity error updating blog: {e}")
        await log_event(db, "BLOG_UPDATED", "Blog", AuditResult.FAILURE, user_id, id)
        if "slug" in str(e).lower():
            raise HTTPException(status_code=400, detail="Slug already exists")
        raise HTTPException(status_code=400, detail="Database integrity error")
    except Exception as e:
        await db.rollback()
        logger.error(f"Error updating blog: {e}")
        await log_event(db, "BLOG_UPDATED", "Blog", AuditResult.FAILURE, user_id, id)
        raise HTTPException(status_code=500, detail="Failed to update blog post")

@router.post("/{id}/publish", response_model=StaffBlogResponse)
async def publish_blog(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Publish a blog post immediately. DOCTOR or ADMIN only."""
    user_id = user.id
    result = await db.execute(select(Blog).where(Blog.id == id, Blog.deletedAt.is_(None)).with_for_update())
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")

    if blog.status == BlogStatus.PUBLISHED:
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)

    # Validation: Ensure blog has required fields before immediate publication
    if not blog.title or not blog.title.strip() or blog.title.strip() == "Untitled Draft":
        raise HTTPException(status_code=400, detail="Please provide a valid blog title before publishing.")
    if is_html_content_empty(blog.content):
        raise HTTPException(status_code=400, detail="Blog content cannot be empty.")

    from app.services.sitemap_service import REDIRECTED_BLOG_SLUGS
    if blog.slug and blog.slug.strip().lower() in REDIRECTED_BLOG_SLUGS:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot publish blog post: slug '{blog.slug}' has been retired and permanently redirected to a clinical service."
        )
    if not blog.slug or not blog.slug.strip():
        raise HTTPException(status_code=400, detail="Blog must have a valid slug before publishing.")

    from app.services.sitemap_service import REDIRECTED_BLOG_SLUGS
    if blog.slug.strip().lower() in REDIRECTED_BLOG_SLUGS:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot publish blog post: slug '{blog.slug}' has been retired and permanently redirected to a clinical service."
        )

    now_utc = datetime.now(timezone.utc)
    blog.status = BlogStatus.PUBLISHED
    blog.publishedAt = now_utc
    blog.scheduledAt = None
    blog.lastPublicationError = None
    blog.updatedAt = now_utc

    try:
        await db.commit()
        await db.refresh(blog)
        await log_event(db, "BLOG_PUBLISHED", "Blog", AuditResult.SUCCESS, user_id, id, metadata_={"trigger": "manual"})
        await db.commit()
        try:
            from app.services.prerender_sync_service import sync_blog_lifecycle_seo
            await sync_blog_lifecycle_seo(db, blog, action="publish")
        except Exception as sync_err:
            logger.debug(f"Blog publish SEO sync skipped: {sync_err}")
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)
    except Exception as e:
        await db.rollback()
        logger.error(f"Error publishing blog: {e}")
        await log_event(db, "BLOG_PUBLISHED", "Blog", AuditResult.FAILURE, user_id, id)
        await db.commit()
        raise HTTPException(status_code=500, detail="Failed to publish blog post")

@router.post("/{id}/schedule", response_model=StaffBlogResponse)
async def schedule_blog(
    id: uuid.UUID,
    schedule_in: BlogScheduleRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Schedule a blog post for automatic future publication. DOCTOR or ADMIN only."""
    user_id = user.id
    result = await db.execute(select(Blog).where(Blog.id == id, Blog.deletedAt.is_(None)).with_for_update())
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")
        
    if blog.status == BlogStatus.PUBLISHED:
        raise HTTPException(status_code=400, detail="Cannot schedule an already published blog post. Unpublish it first.")

    target_dt = schedule_in.scheduledAt
    if target_dt.tzinfo is None:
        target_dt = target_dt.replace(tzinfo=timezone.utc)
    else:
        target_dt = target_dt.astimezone(timezone.utc)

    if target_dt <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Scheduled publication time must be in the future.")

    # Idempotent: If already scheduled for the exact same target time, return without modification
    if blog.status == BlogStatus.SCHEDULED and blog.scheduledAt == target_dt:
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)

    # Validation: Ensure blog has required fields before scheduling
    if not blog.title or not blog.title.strip() or blog.title.strip() == "Untitled Draft":
        raise HTTPException(status_code=400, detail="Please provide a valid blog title before scheduling.")
    if is_html_content_empty(blog.content):
        raise HTTPException(status_code=400, detail="Blog content cannot be empty.")

    from app.services.sitemap_service import REDIRECTED_BLOG_SLUGS
    if blog.slug and blog.slug.strip().lower() in REDIRECTED_BLOG_SLUGS:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot publish blog post: slug '{blog.slug}' has been retired and permanently redirected to a clinical service."
        )
    if not blog.slug or not blog.slug.strip():
        raise HTTPException(status_code=400, detail="Blog must have a valid slug before scheduling.")

    from app.services.sitemap_service import REDIRECTED_BLOG_SLUGS
    if blog.slug.strip().lower() in REDIRECTED_BLOG_SLUGS:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot schedule blog post: slug '{blog.slug}' has been retired and permanently redirected to a clinical service."
        )

    blog.status = BlogStatus.SCHEDULED
    blog.scheduledAt = target_dt
    blog.scheduledBy = user_id
    blog.publicationAttempts = 0
    blog.lastPublicationError = None
    blog.updatedAt = datetime.now(timezone.utc)

    try:
        await db.commit()
        await db.refresh(blog)
        await log_event(
            db,
            "BLOG_SCHEDULED",
            "Blog",
            AuditResult.SUCCESS,
            user_id,
            id,
            metadata_={"scheduledAt": target_dt.isoformat()}
        )
        await db.commit()
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)
    except Exception as e:
        await db.rollback()
        logger.error(f"Error scheduling blog: {e}")
        await log_event(db, "BLOG_SCHEDULED", "Blog", AuditResult.FAILURE, user_id, id)
        await db.commit()
        raise HTTPException(status_code=500, detail="Failed to schedule blog post")

@router.post("/{id}/cancel-schedule", response_model=StaffBlogResponse)
async def cancel_schedule_blog(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Cancel a scheduled blog post and revert to DRAFT. DOCTOR or ADMIN only."""
    user_id = user.id
    result = await db.execute(select(Blog).where(Blog.id == id, Blog.deletedAt.is_(None)).with_for_update())
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")
        
    if blog.status == BlogStatus.DRAFT:
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)

    if blog.status not in (BlogStatus.SCHEDULED, BlogStatus.FAILED):
        raise HTTPException(status_code=400, detail="Only scheduled or failed blogs can have their schedule cancelled.")

    blog.status = BlogStatus.DRAFT
    blog.scheduledAt = None
    blog.updatedAt = datetime.now(timezone.utc)

    try:
        await db.commit()
        await db.refresh(blog)
        await log_event(
            db,
            "BLOG_SCHEDULE_CANCELLED",
            "Blog",
            AuditResult.SUCCESS,
            user_id,
            id
        )
        await db.commit()
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)
    except Exception as e:
        await db.rollback()
        logger.error(f"Error cancelling schedule: {e}")
        await log_event(db, "BLOG_SCHEDULE_CANCELLED", "Blog", AuditResult.FAILURE, user_id, id)
        await db.commit()
        raise HTTPException(status_code=500, detail="Failed to cancel schedule")

@router.post("/{id}/retry-publish", response_model=StaffBlogResponse)
async def retry_publish_blog(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Retry publishing a failed or scheduled blog immediately. DOCTOR or ADMIN only."""
    user_id = user.id
    result = await db.execute(select(Blog).where(Blog.id == id, Blog.deletedAt.is_(None)).with_for_update())
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")

    if blog.status == BlogStatus.PUBLISHED:
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)

    if blog.status not in (BlogStatus.FAILED, BlogStatus.SCHEDULED):
        raise HTTPException(status_code=400, detail="Only failed or scheduled blogs can be retried.")

    if not blog.title or not blog.title.strip() or blog.title.strip() == "Untitled Draft":
        raise HTTPException(status_code=400, detail="Please provide a valid blog title before publishing.")
    if is_html_content_empty(blog.content):
        raise HTTPException(status_code=400, detail="Blog content cannot be empty.")

    from app.services.sitemap_service import REDIRECTED_BLOG_SLUGS
    if blog.slug and blog.slug.strip().lower() in REDIRECTED_BLOG_SLUGS:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot publish blog post: slug '{blog.slug}' has been retired and permanently redirected to a clinical service."
        )

    now_utc = datetime.now(timezone.utc)
    blog.publicationAttempts = 0
    blog.lastPublicationError = None
    blog.status = BlogStatus.PUBLISHED
    blog.publishedAt = now_utc
    blog.scheduledAt = None
    blog.updatedAt = now_utc

    try:
        await db.commit()
    except Exception as e:
        error_msg = str(e)
        logger.error(f"Error retrying blog publish: {error_msg}")
        rollback_succeeded = False
        try:
            await db.rollback()
            rollback_succeeded = True
        except Exception as rollback_err:
            logger.error(f"Rollback failed after retry publish error for blog {id}: {rollback_err}")

        if rollback_succeeded:
            try:
                await db.execute(
                    update(Blog)
                    .where(Blog.id == id, Blog.deletedAt.is_(None))
                    .values(
                        status=BlogStatus.FAILED,
                        lastPublicationError=error_msg[:1000],
                        updatedAt=now_utc,
                    )
                )
                await db.commit()
            except Exception as record_err:
                try:
                    await db.rollback()
                except Exception as record_rollback_err:
                    logger.error(
                        f"Rollback failed during retry publish failure recovery for blog {id}: {record_rollback_err}"
                    )
                logger.error(f"Failed to record retry publish failure for blog {id}: {record_err}")
        raise HTTPException(status_code=500, detail="Failed to publish blog post")

    # Snapshot immutable response DTO immediately after publication commit (while
    # expire_on_commit=False guarantees loaded attributes) before secondary refresh/audit/SEO.
    # Session.refresh() expires ORM attributes before querying; preserving this DTO ensures
    # a refresh failure cannot trigger MissingGreenlet or falsely fail a committed publish.
    response_dto = StaffBlogResponse.model_validate(blog, from_attributes=True)

    try:
        await db.refresh(blog)
        response_dto = StaffBlogResponse.model_validate(blog, from_attributes=True)
    except Exception as refresh_err:
        try:
            await db.rollback()
        except Exception as refresh_rollback_err:
            logger.warning(
                f"Rollback after skipped post-publish refresh failed for blog {id}: {refresh_rollback_err}"
            )
        logger.warning(f"Post-publish refresh skipped for blog {id}: {refresh_err}")

    try:
        await log_event(db, "BLOG_PUBLISHED", "Blog", AuditResult.SUCCESS, user_id, id, metadata_={"trigger": "retry"})
        await db.commit()
    except Exception as audit_err:
        try:
            await db.rollback()
        except Exception as audit_rollback_err:
            logger.warning(
                f"Rollback after failed retry publish audit failed for blog {id}: {audit_rollback_err}"
            )
        logger.warning(f"Failed to record retry publish audit event for blog {id}: {audit_err}")

    try:
        from app.services.prerender_sync_service import sync_blog_lifecycle_seo
        await sync_blog_lifecycle_seo(db, response_dto, action="publish")
    except Exception as sync_err:
        logger.debug(f"Blog retry SEO sync skipped: {sync_err}")

    return response_dto

@router.post("/{id}/unpublish", response_model=StaffBlogResponse)
async def unpublish_blog(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Unpublish a blog post (set to DRAFT)."""
    user_id = user.id
    result = await db.execute(select(Blog).where(Blog.id == id, Blog.deletedAt.is_(None)).with_for_update())
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")

    if blog.status == BlogStatus.DRAFT:
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)

    blog.status = BlogStatus.DRAFT
    blog.updatedAt = datetime.now(timezone.utc)
    # We do not clear publishedAt to preserve the history of when it was originally published, 
    # but the status DRAFT will hide it from the public API.

    try:
        await db.commit()
        await db.refresh(blog)
        await log_event(db, "BLOG_UNPUBLISHED", "Blog", AuditResult.SUCCESS, user_id, id)
        try:
            from app.services.prerender_sync_service import sync_blog_lifecycle_seo
            await sync_blog_lifecycle_seo(db, blog, action="unpublish")
        except Exception as sync_err:
            logger.debug(f"Blog unpublish SEO sync skipped: {sync_err}")
        return _to_staff_blog_response(blog, is_staff=False, user_id=user_id)
    except Exception as e:
        await db.rollback()
        logger.error(f"Error unpublishing blog: {e}")
        await log_event(db, "BLOG_UNPUBLISHED", "Blog", AuditResult.FAILURE, user_id, id)
        raise HTTPException(status_code=500, detail="Failed to unpublish blog post")

@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(verify_csrf_token)])
async def delete_blog(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN]))
):
    """Soft delete a blog post and revoke any active cover-image generation jobs/tickets."""
    user_id = user.id
    result = await db.execute(
        select(Blog).where(Blog.id == id, Blog.deletedAt.is_(None)).with_for_update()
    )
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")

    await assert_user_can_edit_blog(db, user, blog)

    now_utc = datetime.now(timezone.utc)
    blog.deletedAt = now_utc
    studio_ids_to_cancel = await mark_blog_deleted_and_revoke_cover_image_jobs(
        db,
        blog_id=blog.id,
        now_utc=now_utc,
    )

    try:
        await db.commit()
        try:
            await log_event(db, "BLOG_DELETED", "Blog", AuditResult.SUCCESS, user_id, id)
            await db.commit()
        except Exception as audit_err:
            logger.warning(f"Failed to record delete audit event: {audit_err}")
        try:
            from app.services.prerender_sync_service import sync_blog_lifecycle_seo
            await sync_blog_lifecycle_seo(db, blog, action="delete")
        except Exception as sync_err:
            logger.debug(f"Blog delete SEO sync skipped: {sync_err}")
        if studio_ids_to_cancel:
            try:
                resolved_studio = await resolve_studio_client_config(db, strict_base_url=False)
                if resolved_studio.get("baseUrl") and not resolved_studio.get("baseUrlError") and resolved_studio.get("apiKey"):
                    for studio_req_id in studio_ids_to_cancel:
                        await push_cancel_to_studio(
                            studio_req_id,
                            reason="Blog post deleted",
                            studio_base_url=resolved_studio["baseUrl"],
                            studio_api_key=resolved_studio["apiKey"],
                        )
            except Exception as cancel_err:
                logger.warning("Best-effort Studio cancel skipped on blog delete (%s)", type(cancel_err).__name__)
    except Exception as e:
        await db.rollback()
        logger.error(f"Error deleting blog: {e}")
        try:
            await log_event(db, "BLOG_DELETED", "Blog", AuditResult.FAILURE, user_id, id)
            await db.commit()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail="Failed to delete blog post")


# ---------------------------------------------------------------------------
# Stage 1E (D1, D2, D3) — Blog-Scoped AI Cover Image Generation Routes
# ---------------------------------------------------------------------------

@router.post(
    "/{id}/cover-image/generate",
    response_model=CoverImageGenerationRequestResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_token)],
)
async def generate_blog_cover_image(
    id: uuid.UUID,
    options: Optional[CoverImageGenerateOptionsRequest] = None,
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Push the exact backend-stored imagePrompt for this exact Blog ID directly
    to Image Generator Studio via its authenticated POST API (D1, D2, D3).
    """
    return await initiate_cover_image_generation(
        db,
        blog_id=id,
        user=user,
        style_override=options.style if options else None,
        aspect_ratio_override=options.aspectRatio if options else None,
        idempotency_key=idempotency_key,
    )


@router.get(
    "/{id}/cover-image/status",
    response_model=BlogCoverImageStatusResponse,
    status_code=status.HTTP_200_OK,
)
async def get_cover_image_generation_status(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Return safe cover-image prompt readiness & generation status for this Blog ID.
    Never exposes raw imagePrompt or imagePromptDetails (D2). DOCTOR or ADMIN only.
    """
    return await get_blog_cover_image_status(
        db,
        blog_id=id,
        user=user,
    )


@router.post(
    "/{id}/cover-image/requests/{request_id}/cancel",
    response_model=CoverImageGenerationRequestResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_csrf_token)],
)
async def cancel_blog_cover_image_request(
    id: uuid.UUID,
    request_id: uuid.UUID,
    body: Optional[CoverImageCancelRequest] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_roles([Role.DOCTOR, Role.ADMIN])),
):
    """
    Cancel an active cover-image generation request bound to this exact Blog ID,
    revoke its upload tickets, and notify Image Generator Studio.
    """
    return await cancel_cover_image_generation(
        db,
        blog_id=id,
        request_id=request_id,
        user=user,
        reason=body.reason if body else None,
    )
