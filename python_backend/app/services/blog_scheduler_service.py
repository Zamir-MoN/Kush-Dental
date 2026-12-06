import logging
from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import AsyncSessionLocal
from app.models import Blog, BlogStatus, AuditResult
from app.repositories.audit_repo import log_event
from app.utils.sanitization import is_html_content_empty

logger = logging.getLogger(__name__)

MAX_PUBLICATION_ATTEMPTS = 3

async def publish_due_scheduled_blogs(db: Optional[AsyncSession] = None) -> List[UUID]:
    """
    Atomically find and publish blogs whose scheduled publication time has arrived.
    Uses PostgreSQL 'FOR UPDATE SKIP LOCKED' to ensure safety across concurrent workers.
    Idempotent and resilient to transient errors.
    """
    if db is not None:
        return await _execute_publishing_batch(db)
    
    async with AsyncSessionLocal() as session:
        return await _execute_publishing_batch(session)

async def _execute_publishing_batch(db: AsyncSession) -> List[UUID]:
    now_utc = datetime.now(timezone.utc)
    
    # 1. Atomically claim due scheduled posts using row-level locking
    claim_query = text("""
        SELECT id FROM "Blog"
        WHERE status = CAST('SCHEDULED' AS "BlogStatus")
          AND "scheduledAt" IS NOT NULL
          AND "scheduledAt" <= :now
          AND "deletedAt" IS NULL
        ORDER BY "scheduledAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 20
    """)
    
    result = await db.execute(claim_query, {"now": now_utc})
    blog_ids = [row[0] for row in result.fetchall()]
    
    if not blog_ids:
        return []

    published_ids: List[UUID] = []

    for blog_id in blog_ids:
        # Load blog in current transaction
        blog_res = await db.execute(select(Blog).where(Blog.id == blog_id))
        blog = blog_res.scalar_one_or_none()
        if not blog or blog.status != BlogStatus.SCHEDULED:
            continue
            
        attempts = (blog.publicationAttempts or 0) + 1
        blog.publicationAttempts = attempts
        actor_id = blog.scheduledBy or blog.authorId
        scheduled_at_iso = blog.scheduledAt.isoformat() if blog.scheduledAt else None
        blog_title = blog.title
        
        try:
            # Validate required fields
            if not blog.title or not blog.title.strip() or blog.title.strip() == "Untitled Draft":
                raise ValueError("Blog is missing a valid title for publication.")
            if is_html_content_empty(blog.content):
                raise ValueError("Blog content is empty.")
            if not blog.slug or not blog.slug.strip():
                raise ValueError("Blog is missing a valid slug for publication.")

            # Update status to PUBLISHED
            blog.status = BlogStatus.PUBLISHED
            blog.publishedAt = now_utc
            blog.lastPublicationError = None
            blog.updatedAt = now_utc
            
            await db.commit()
            published_ids.append(blog_id)
            logger.info(f"Successfully published scheduled blog {blog_id} ('{blog_title}')")
            
            # Post-commit audit and prerender/sitemap sync
            try:
                await log_event(
                    db,
                    action="BLOG_PUBLISHED",
                    resource_type="Blog",
                    result=AuditResult.SUCCESS,
                    actor_id=actor_id,
                    resource_id=blog_id,
                    metadata_={"trigger": "scheduler", "scheduledAt": scheduled_at_iso}
                )
                await db.commit()
            except Exception as audit_err:
                logger.warning(f"Failed to record audit log for scheduled blog {blog_id}: {audit_err}")

            try:
                from app.services.prerender_sync_service import sync_blog_lifecycle_seo
                await sync_blog_lifecycle_seo(db, blog, action="publish")
            except Exception as seo_err:
                logger.warning(f"SEO sync skipped for scheduled blog {blog_id}: {seo_err}")

        except Exception as e:
            await db.rollback()
            error_msg = str(e)
            logger.error(f"Failed to publish scheduled blog {blog_id}: {error_msg}")
            
            # Record failure state
            try:
                fail_status = BlogStatus.FAILED if attempts >= MAX_PUBLICATION_ATTEMPTS else BlogStatus.SCHEDULED
                await db.execute(
                    text("""
                        UPDATE "Blog"
                        SET "publicationAttempts" = :attempts,
                            "lastPublicationError" = :error,
                            status = CAST(:status AS "BlogStatus"),
                            "updatedAt" = :now
                        WHERE id = :id
                    """),
                    {
                        "attempts": attempts,
                        "error": error_msg[:1000],
                        "status": fail_status.value,
                        "now": now_utc,
                        "id": blog_id
                    }
                )
                await log_event(
                    db,
                    action="BLOG_PUBLICATION_FAILED",
                    resource_type="Blog",
                    result=AuditResult.FAILURE,
                    actor_id=actor_id,
                    resource_id=blog_id,
                    metadata_={"error": error_msg, "attempts": attempts, "newStatus": fail_status.value}
                )
                await db.commit()

                if fail_status == BlogStatus.FAILED:
                    try:
                        from app.services.alert_service import send_alert
                        await send_alert(
                            alert_type="SCHEDULED_PUBLICATION_FAILED",
                            severity="ERROR",
                            summary=f"Scheduled publication failed for blog '{blog_title}' ({blog_id}) after {attempts} attempts: {error_msg[:200]}",
                            details={"blogId": str(blog_id), "title": blog_title, "error": error_msg, "attempts": attempts}
                        )
                    except Exception as alert_err:
                        logger.warning(f"Failed to dispatch alert for failed blog {blog_id}: {alert_err}")
            except Exception as record_err:
                await db.rollback()
                logger.error(f"Failed to record publication failure for blog {blog_id}: {record_err}")
                
    return published_ids
