import json
import hashlib
import uuid
import asyncio
import logging
from typing import Optional, Tuple, Any, Dict
from uuid import UUID
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.exc import IntegrityError

from app.models import BlogIdempotency, Blog

logger = logging.getLogger(__name__)


def compute_payload_fingerprint(payload: Any) -> str:
    """
    Compute a deterministic canonical SHA-256 hash of a request payload.
    """
    if payload is None:
        return hashlib.sha256(b"").hexdigest()

    if hasattr(payload, "model_dump"):
        data = payload.model_dump(exclude={"idempotencyKey", "clientUpdatedAt"}, exclude_unset=False)
    elif isinstance(payload, dict):
        data = {k: v for k, v in payload.items() if k not in ("idempotencyKey", "clientUpdatedAt")}
    else:
        data = str(payload)

    def serializer(obj):
        if isinstance(obj, (UUID, datetime)):
            return str(obj)
        raise TypeError(f"Object of type {type(obj)} is not JSON serializable")

    canonical_json = json.dumps(data, sort_keys=True, default=serializer)
    return hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()


async def check_or_create_idempotency(
    db: AsyncSession,
    user_id: UUID,
    endpoint: str,
    key: str,
    payload_hash: str
) -> Tuple[Optional[BlogIdempotency], Optional[Blog]]:
    """
    Check if an idempotency record exists for (user_id, endpoint, key).
    
    Returns:
    - (None, existing_blog): if already completed successfully.
    - (record, None): if this is a new request.
    
    Raises:
    - HTTPException(409): if the idempotency key was reused with a different payload hash.
    """
    res = await db.execute(
        select(BlogIdempotency).where(
            BlogIdempotency.userId == user_id,
            BlogIdempotency.endpoint == endpoint,
            BlogIdempotency.key == key
        )
    )
    record = res.scalar_one_or_none()

    if record:
        if record.payloadHash != payload_hash:
            logger.warning(
                f"Idempotency conflict for user {user_id}, endpoint {endpoint}, key {key}. "
                f"Stored hash: {record.payloadHash}, current hash: {payload_hash}"
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Idempotency key has already been used with a different request payload."
            )

        if record.status == "COMPLETED" and record.blogId:
            blog_res = await db.execute(
                select(Blog).where(Blog.id == record.blogId, Blog.deletedAt.is_(None))
            )
            blog = blog_res.scalar_one_or_none()
            if blog:
                await db.refresh(blog)
                logger.info(f"Idempotent hit for user {user_id}, key {key} -> Blog {blog.id}")
                return None, blog

        # If another request is currently PENDING, wait briefly for it to complete
        for _ in range(40):
            await asyncio.sleep(0.05)
            await db.rollback()
            # Fast check: Blog row created and committed directly
            blog_check = await db.execute(
                select(Blog).where(
                    Blog.authorId == user_id,
                    Blog.idempotencyKey == key,
                    Blog.deletedAt.is_(None)
                )
            )
            blog_direct = blog_check.scalar_one_or_none()
            if blog_direct:
                return None, blog_direct

            check_res = await db.execute(
                select(BlogIdempotency).where(
                    BlogIdempotency.userId == user_id,
                    BlogIdempotency.endpoint == endpoint,
                    BlogIdempotency.key == key
                )
            )
            updated_record = check_res.scalar_one_or_none()
            if updated_record and updated_record.status == "COMPLETED" and updated_record.blogId:
                blog_res = await db.execute(
                    select(Blog).where(Blog.id == updated_record.blogId, Blog.deletedAt.is_(None))
                )
                blog = blog_res.scalar_one_or_none()
                if blog:
                    return None, blog

        return record, None

    # Create new PENDING record
    new_record = BlogIdempotency(
        id=uuid.uuid4(),
        userId=user_id,
        endpoint=endpoint,
        key=key,
        payloadHash=payload_hash,
        status="PENDING",
        createdAt=datetime.now(timezone.utc),
        updatedAt=datetime.now(timezone.utc)
    )
    db.add(new_record)
    try:
        await db.flush()
        return new_record, None
    except IntegrityError:
        # Concurrent insert occurred, wait for the winner to finish
        for _ in range(40):
            await db.rollback()
            await asyncio.sleep(0.05)
            # Fast check: Blog row created and committed directly
            blog_check = await db.execute(
                select(Blog).where(
                    Blog.authorId == user_id,
                    Blog.idempotencyKey == key,
                    Blog.deletedAt.is_(None)
                )
            )
            blog_direct = blog_check.scalar_one_or_none()
            if blog_direct:
                return None, blog_direct

            res_retry = await db.execute(
                select(BlogIdempotency).where(
                    BlogIdempotency.userId == user_id,
                    BlogIdempotency.endpoint == endpoint,
                    BlogIdempotency.key == key
                )
            )
            existing = res_retry.scalar_one_or_none()
            if existing:
                if existing.payloadHash != payload_hash:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Idempotency key has already been used with a different request payload."
                    )
                if existing.status == "COMPLETED" and existing.blogId:
                    blog_res = await db.execute(
                        select(Blog).where(Blog.id == existing.blogId, Blog.deletedAt.is_(None))
                    )
                    blog = blog_res.scalar_one_or_none()
                    if blog:
                        return None, blog

        # Final check if blog exists
        await db.rollback()
        final_check = await db.execute(
            select(Blog).where(
                Blog.authorId == user_id,
                Blog.idempotencyKey == key,
                Blog.deletedAt.is_(None)
            )
        )
        final_blog = final_check.scalar_one_or_none()
        if final_blog:
            return None, final_blog

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Concurrent request for this idempotency key is taking longer than expected. Please retry."
        )


async def mark_idempotency_completed(
    db: AsyncSession,
    user_id: UUID,
    endpoint: str,
    key: str,
    blog_id: UUID,
    response_payload: Optional[Dict[str, Any]] = None
):
    """
    Mark the idempotency record as COMPLETED and associate the generated/saved Blog ID.
    """
    res = await db.execute(
        select(BlogIdempotency).where(
            BlogIdempotency.userId == user_id,
            BlogIdempotency.endpoint == endpoint,
            BlogIdempotency.key == key
        )
    )
    record = res.scalar_one_or_none()
    if record:
        record.status = "COMPLETED"
        record.blogId = blog_id
        if response_payload:
            record.responsePayload = response_payload
        record.updatedAt = datetime.now(timezone.utc)
        await db.commit()
