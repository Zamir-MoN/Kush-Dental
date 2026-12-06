import asyncio
import os
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, status
from fastapi.responses import FileResponse
from typing import Optional

from app.core.config import settings
from app.models import User, Role
from app.api.dependencies import require_roles
from app.services.image_service import (
    validate_and_convert_to_webp,
    save_atomic_webp,
    SAFE_FILENAME_REGEX,
    MAX_IMAGE_FILE_SIZE
)
from app.core.exceptions import DomainException

router = APIRouter()


async def read_bounded_file(file: UploadFile, max_bytes: int = MAX_IMAGE_FILE_SIZE) -> bytes:
    """Read upload stream safely with strict bounded memory check."""
    content = bytearray()
    chunk_size = 64 * 1024  # 64 KB chunks
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        content.extend(chunk)
        if len(content) > max_bytes:
            raise DomainException(
                code="FILE_TOO_LARGE",
                message=f"Upload exceeds maximum allowable size of {max_bytes // (1024 * 1024)}MB",
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
            )
    return bytes(content)


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_media_image(
    file: UploadFile = File(...),
    category: str = Form("blog"),
    user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    """
    Authorized endpoint to upload and automatically convert raster images to WebP.
    Supported categories: blog, gallery, clinic, services, general.
    """
    # Sanitize category
    clean_category = "".join(c for c in category.lower() if c.isalnum() or c in ("-", "_")) or "media"

    # Stage 1E-S2: Staff members do not have access to blog management media uploads
    if clean_category == "blog" and (
        user.role == Role.STAFF
        or getattr(user.role, "value", None) == "STAFF"
        or str(user.role).upper() == "STAFF"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff members do not have access to blog media uploads.",
        )
    
    # Read bounded file content
    raw_bytes = await read_bounded_file(file)

    # Validate and convert to WebP off the event loop
    webp_bytes, metadata = await asyncio.to_thread(
        validate_and_convert_to_webp,
        input_bytes=raw_bytes,
        category=clean_category,
        max_dimension=2560,
        quality=84,
        is_logo=(clean_category == "logo")
    )

    # Persist atomically in media directory off the event loop
    filename, file_path = await asyncio.to_thread(
        save_atomic_webp,
        webp_bytes=webp_bytes,
        target_dir=settings.MEDIA_UPLOAD_DIR,
        prefix=clean_category
    )

    return {
        "success": True,
        "url": f"/api/v1/media/{filename}",
        "filename": filename,
        "category": clean_category,
        "width": metadata["width"],
        "height": metadata["height"],
        "sizeBytes": metadata["webp_bytes"],
        "origBytes": metadata["orig_bytes"],
        "mimeType": "image/webp"
    }


@router.post("/profile-picture", status_code=status.HTTP_201_CREATED)
async def upload_profile_picture(
    file: UploadFile = File(...),
    user: User = Depends(require_roles([Role.DOCTOR, Role.STAFF, Role.ADMIN]))
):
    """
    Authorized endpoint to upload a doctor/staff profile picture or avatar.
    Converts to WebP with avatar dimension constraints (max 512x512).
    """
    raw_bytes = await read_bounded_file(file)

    webp_bytes, metadata = await asyncio.to_thread(
        validate_and_convert_to_webp,
        input_bytes=raw_bytes,
        category="avatar",
        max_dimension=512,
        quality=85,
        is_logo=False
    )

    filename, file_path = await asyncio.to_thread(
        save_atomic_webp,
        webp_bytes=webp_bytes,
        target_dir=settings.MEDIA_UPLOAD_DIR,
        prefix="avatar"
    )

    return {
        "success": True,
        "url": f"/api/v1/media/{filename}",
        "filename": filename,
        "category": "avatar",
        "width": metadata["width"],
        "height": metadata["height"],
        "sizeBytes": metadata["webp_bytes"],
        "origBytes": metadata["orig_bytes"],
        "mimeType": "image/webp"
    }


@router.get("/{filename}")
async def serve_media_file(filename: str):
    """
    Publicly serve converted WebP media assets with immutable caching.
    Guarded against path traversal and spoofed extensions.
    """
    if not SAFE_FILENAME_REGEX.match(filename):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid media filename format"
        )

    upload_dir_abs = os.path.abspath(settings.MEDIA_UPLOAD_DIR)
    file_path = os.path.abspath(os.path.join(upload_dir_abs, filename))

    # Ensure path is strictly inside upload_dir
    try:
        common = os.path.commonpath([upload_dir_abs, file_path])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Media file not found"
        )

    if common != upload_dir_abs or not os.path.isfile(file_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Media file not found"
        )

    return FileResponse(
        path=file_path,
        media_type="image/webp",
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff"
        }
    )
