import asyncio
import io
import os
import uuid
import re
from typing import Optional, Tuple, Dict, Any
from PIL import Image, ImageOps, ImageFile
from app.core.exceptions import DomainException

# Protect against truncated images causing crash
ImageFile.LOAD_TRUNCATED_IMAGES = False

# Maximum raw file size: 10 MB
MAX_IMAGE_FILE_SIZE = 10 * 1024 * 1024

# Maximum allowed pixel count to guard against decompression bombs (25 Megapixels)
MAX_IMAGE_PIXELS = 25_000_000
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

# Allowed raster input formats
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}

# Safe filename regex (only alphanumeric, underscores, hyphens, plus .webp extension)
SAFE_FILENAME_REGEX = re.compile(r"^[a-zA-Z0-9_\-]+\.webp$")


def validate_and_convert_to_webp(
    input_bytes: bytes,
    category: str = "general",
    max_dimension: Optional[int] = 2560,
    quality: int = 84,
    is_logo: bool = False
) -> Tuple[bytes, Dict[str, Any]]:
    """
    Validates decoded image content and safely converts it to WebP bytes.
    Enforces format validation, decompression bomb protection, EXIF orientation,
    dimension limits, transparency preservation, and metadata stripping.
    """
    # 1. Raw file size check
    if not input_bytes:
        raise DomainException(
            code="EMPTY_FILE",
            message="No image data provided",
            status_code=400
        )
    if len(input_bytes) > MAX_IMAGE_FILE_SIZE:
        raise DomainException(
            code="FILE_TOO_LARGE",
            message=f"Image size exceeds the maximum limit of {MAX_IMAGE_FILE_SIZE // (1024 * 1024)}MB",
            status_code=413
        )

    # 2. Open and inspect image
    try:
        buffer = io.BytesIO(input_bytes)
        img = Image.open(buffer)
    except Image.DecompressionBombError:
        raise DomainException(
            code="IMAGE_DECOMPRESSION_BOMB",
            message="Image exceeds maximum allowable pixel dimensions",
            status_code=400
        )
    except Exception as e:
        raise DomainException(
            code="INVALID_IMAGE",
            message="File is not a valid or recognizable raster image",
            status_code=400,
            details=str(e)
        )

    # 3. Format validation
    detected_format = (img.format or "").upper()
    if detected_format not in ALLOWED_FORMATS:
        raise DomainException(
            code="UNSUPPORTED_FORMAT",
            message=f"Image format '{detected_format or 'unknown'}' is unsupported. Only JPEG, PNG, and WebP are allowed.",
            status_code=400
        )

    # 4. Integrity and decompression check
    try:
        img.verify()
    except Exception as e:
        raise DomainException(
            code="CORRUPT_IMAGE",
            message="Image data is corrupted or malformed",
            status_code=400,
            details=str(e)
        )

    # Re-open after verify() since verify invalidates file pointer
    buffer.seek(0)
    try:
        img = Image.open(buffer)
        img.load()  # Force decode pixels
    except Image.DecompressionBombError:
        raise DomainException(
            code="IMAGE_DECOMPRESSION_BOMB",
            message="Image exceeds maximum allowable pixel dimensions",
            status_code=400
        )
    except Exception as e:
        raise DomainException(
            code="CORRUPT_IMAGE",
            message="Failed to decode image pixels",
            status_code=400,
            details=str(e)
        )

    orig_w, orig_h = img.size
    if (orig_w * orig_h) > MAX_IMAGE_PIXELS:
        raise DomainException(
            code="IMAGE_TOO_LARGE",
            message=f"Image total pixels ({orig_w * orig_h}) exceeds safety limit of {MAX_IMAGE_PIXELS}",
            status_code=400
        )

    # 5. Respect EXIF orientation
    try:
        transposed = ImageOps.exif_transpose(img)
        if transposed is not None:
            img = transposed
    except Exception:
        pass

    curr_w, curr_h = img.size

    # 6. Category-specific dimension constraints
    effective_max_dim = max_dimension
    if category in ("avatar", "profile") and (effective_max_dim is None or effective_max_dim > 512):
        effective_max_dim = 512

    if effective_max_dim and max(curr_w, curr_h) > effective_max_dim:
        scale = effective_max_dim / max(curr_w, curr_h)
        new_w = max(1, int(round(curr_w * scale)))
        new_h = max(1, int(round(curr_h * scale)))
        img = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
        curr_w, curr_h = img.size

    # 7. Alpha / Color Mode Handling
    has_alpha = ("A" in img.mode or "transparency" in img.info)
    if has_alpha:
        if img.mode != "RGBA":
            img = img.convert("RGBA")
    else:
        if img.mode != "RGB":
            img = img.convert("RGB")

    # 8. WebP Encoding
    out_buffer = io.BytesIO()
    is_lossless = is_logo or (category == "logo")

    save_kwargs = {
        "format": "WEBP",
        "method": 6,  # Highest compression effort
    }

    if is_lossless:
        save_kwargs["lossless"] = True
    else:
        save_kwargs["lossless"] = False
        save_kwargs["quality"] = max(50, min(100, quality))

    try:
        # Saving without passing exif/icc strips non-essential metadata
        img.save(out_buffer, **save_kwargs)
    except Exception as e:
        raise DomainException(
            code="CONVERSION_FAILED",
            message="Failed to encode image to WebP",
            status_code=500,
            details=str(e)
        )

    webp_bytes = out_buffer.getvalue()

    metadata = {
        "orig_format": detected_format,
        "orig_width": orig_w,
        "orig_height": orig_h,
        "width": curr_w,
        "height": curr_h,
        "orig_bytes": len(input_bytes),
        "webp_bytes": len(webp_bytes),
        "has_transparency": has_alpha,
        "is_lossless": is_lossless,
        "quality": quality if not is_lossless else 100,
        "mime_type": "image/webp"
    }

    return webp_bytes, metadata


def save_atomic_webp(
    webp_bytes: bytes,
    target_dir: str,
    prefix: str = "media"
) -> Tuple[str, str]:
    """
    Atomically writes WebP bytes to target_dir with a collision-free UUID filename.
    Returns (filename, absolute_path).
    """
    os.makedirs(target_dir, exist_ok=True)
    filename = f"{prefix}_{uuid.uuid4().hex[:16]}.webp"
    target_path = os.path.join(target_dir, filename)
    tmp_path = os.path.join(target_dir, f".{filename}.tmp.{uuid.uuid4().hex[:8]}")

    try:
        with open(tmp_path, "wb") as f:
            f.write(webp_bytes)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, target_path)
    except Exception as e:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass
        raise DomainException(
            code="STORAGE_WRITE_ERROR",
            message="Failed to store converted image",
            status_code=500,
            details=str(e)
        )

    return filename, target_path


async def validate_and_convert_to_webp_async(
    input_bytes: bytes,
    category: str = "general",
    max_dimension: Optional[int] = 2560,
    quality: int = 84,
    is_logo: bool = False,
) -> Tuple[bytes, Dict[str, Any]]:
    """Run CPU-intensive Pillow decode/resize/WebP encoding off the asyncio event loop."""
    return await asyncio.to_thread(
        validate_and_convert_to_webp,
        input_bytes=input_bytes,
        category=category,
        max_dimension=max_dimension,
        quality=quality,
        is_logo=is_logo,
    )


async def save_atomic_webp_async(
    webp_bytes: bytes,
    target_dir: str,
    prefix: str = "media",
) -> Tuple[str, str]:
    """Run atomic file write + fsync off the asyncio event loop."""
    return await asyncio.to_thread(
        save_atomic_webp,
        webp_bytes=webp_bytes,
        target_dir=target_dir,
        prefix=prefix,
    )
