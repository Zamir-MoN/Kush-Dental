import io
import os
import tempfile
import threading
from PIL import Image
import pytest

from app.services.image_service import (
    validate_and_convert_to_webp,
    save_atomic_webp,
    MAX_IMAGE_FILE_SIZE,
    MAX_IMAGE_PIXELS
)
from app.core.exceptions import DomainException


def create_test_image(format="JPEG", size=(100, 100), color="blue", mode="RGB"):
    buf = io.BytesIO()
    img = Image.new(mode, size, color=color)
    img.save(buf, format=format)
    return buf.getvalue()


class TestImageServiceConverter:
    def test_valid_jpeg_produces_valid_webp(self):
        """1. A valid JPEG upload produces a valid WebP output."""
        jpeg_bytes = create_test_image("JPEG", (300, 200), "red")
        webp_bytes, meta = validate_and_convert_to_webp(jpeg_bytes, category="blog")

        assert meta["mime_type"] == "image/webp"
        assert meta["orig_format"] == "JPEG"
        assert meta["width"] == 300
        assert meta["height"] == 200
        assert len(webp_bytes) > 0

        # Verify decoded content is true WebP
        with Image.open(io.BytesIO(webp_bytes)) as decoded:
            assert decoded.format == "WEBP"
            assert decoded.size == (300, 200)

    def test_png_with_transparency_retains_alpha(self):
        """2. A valid PNG with transparency retains its transparent pixels."""
        buf = io.BytesIO()
        img = Image.new("RGBA", (120, 120), (255, 0, 0, 0))  # fully transparent red
        img.putpixel((50, 50), (0, 255, 0, 128))  # semi-transparent green
        img.save(buf, format="PNG")
        png_bytes = buf.getvalue()

        webp_bytes, meta = validate_and_convert_to_webp(png_bytes, category="gallery")

        assert meta["has_transparency"] is True
        with Image.open(io.BytesIO(webp_bytes)) as decoded:
            assert decoded.format == "WEBP"
            assert decoded.mode == "RGBA"
            # Verify alpha channel survived
            alpha = decoded.getchannel("A")
            assert alpha.getpixel((0, 0)) == 0  # Fully transparent
            assert abs(alpha.getpixel((50, 50)) - 128) < 10  # Semi-transparent

    def test_photograph_dimension_downscaling(self):
        """3. Photograph output stays within acceptable quality and dimensions."""
        huge_bytes = create_test_image("JPEG", (4000, 3000), "green")
        webp_bytes, meta = validate_and_convert_to_webp(huge_bytes, category="blog", max_dimension=2560)

        assert meta["orig_width"] == 4000
        assert meta["width"] == 2560
        assert meta["height"] == 1920
        with Image.open(io.BytesIO(webp_bytes)) as decoded:
            assert decoded.size == (2560, 1920)

    def test_avatar_dimension_constraint(self):
        """Avatar/profile uploads automatically constrain to 512px max."""
        avatar_bytes = create_test_image("JPEG", (1200, 1200), "purple")
        webp_bytes, meta = validate_and_convert_to_webp(avatar_bytes, category="avatar")

        assert meta["width"] == 512
        assert meta["height"] == 512
        with Image.open(io.BytesIO(webp_bytes)) as decoded:
            assert decoded.size == (512, 512)

    def test_corrupt_image_rejected_cleanly(self):
        """4. A corrupt image is rejected cleanly."""
        corrupt_bytes = b"RIFF\x00\x00\x00\x00WEBPVP8 " + os.urandom(200)
        with pytest.raises(DomainException) as exc_info:
            validate_and_convert_to_webp(corrupt_bytes, category="blog")
        assert exc_info.value.code in ("INVALID_IMAGE", "CORRUPT_IMAGE")
        assert exc_info.value.status_code == 400

    def test_spoofed_mime_type_or_extension_rejected(self):
        """5. A spoofed MIME type or misleading filename does not bypass format validation."""
        fake_image = b"%PDF-1.5 fake pdf content masquerading as image"
        with pytest.raises(DomainException) as exc_info:
            validate_and_convert_to_webp(fake_image, category="blog")
        assert exc_info.value.code in ("INVALID_IMAGE", "UNSUPPORTED_FORMAT")
        assert exc_info.value.status_code == 400

    def test_oversized_payload_rejected(self):
        """6. Oversized uploads are rejected safely."""
        oversized = b"0" * (MAX_IMAGE_FILE_SIZE + 1024)
        with pytest.raises(DomainException) as exc_info:
            validate_and_convert_to_webp(oversized, category="blog")
        assert exc_info.value.code == "FILE_TOO_LARGE"
        assert exc_info.value.status_code == 413

    def test_decompression_bomb_rejected(self):
        """Decompression-bomb inputs are rejected safely."""
        # A 10000x10000 image has 100 megapixels, exceeding MAX_IMAGE_PIXELS (25M)
        huge = Image.new("RGB", (10000, 10000), color="white")
        buf = io.BytesIO()
        huge.save(buf, format="JPEG")
        raw = buf.getvalue()

        with pytest.raises(DomainException) as exc_info:
            validate_and_convert_to_webp(raw, category="blog")
        assert exc_info.value.code in ("IMAGE_DECOMPRESSION_BOMB", "IMAGE_TOO_LARGE")

    def test_unsupported_formats_rejected(self):
        """7. SVGs, PDFs, text files, and unsupported formats are rejected."""
        svg_content = b"<svg xmlns='http://www.w3.org/2000/svg'><circle r='50'/></svg>"
        with pytest.raises(DomainException) as exc_info:
            validate_and_convert_to_webp(svg_content, category="blog")
        assert exc_info.value.code in ("INVALID_IMAGE", "UNSUPPORTED_FORMAT")

    def test_atomic_persistence_and_agreement(self):
        """8 & 9. Output extension, actual content, reference agree, atomic writes."""
        jpeg_bytes = create_test_image("JPEG", (150, 150), "yellow")
        webp_bytes, meta = validate_and_convert_to_webp(jpeg_bytes, category="blog")

        with tempfile.TemporaryDirectory() as td:
            filename, file_path = save_atomic_webp(webp_bytes, td, prefix="test")

            assert filename.endswith(".webp")
            assert os.path.exists(file_path)
            assert os.path.getsize(file_path) == len(webp_bytes)

            # Confirm file decodes as WebP
            with Image.open(file_path) as saved:
                assert saved.format == "WEBP"
                assert saved.size == (150, 150)

    def test_concurrent_atomic_uploads_no_overwrite(self):
        """10. Concurrent uploads do not overwrite each other's output."""
        jpeg_bytes = create_test_image("JPEG", (80, 80), "blue")
        webp_bytes, _ = validate_and_convert_to_webp(jpeg_bytes, category="blog")

        results = []
        errors = []

        with tempfile.TemporaryDirectory() as td:
            def upload_worker():
                try:
                    fn, fp = save_atomic_webp(webp_bytes, td, prefix="concurrent")
                    results.append(fn)
                except Exception as e:
                    errors.append(e)

            threads = [threading.Thread(target=upload_worker) for _ in range(20)]
            for t in threads:
                t.start()
            for t in threads:
                t.join()

            assert len(errors) == 0
            assert len(results) == 20
            # Every generated filename must be distinct
            assert len(set(results)) == 20
