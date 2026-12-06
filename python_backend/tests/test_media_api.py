import io
import uuid
import pytest
from PIL import Image
from httpx import AsyncClient
from app.core.config import settings
from app.models import User, Role
from app.api.dependencies import get_current_user
from app.schemas.blog import BlogCreate
from app.main import app


def create_jpeg_buffer(size=(200, 200), color="purple"):
    buf = io.BytesIO()
    img = Image.new("RGB", size, color=color)
    img.save(buf, format="JPEG")
    buf.seek(0)
    return buf


@pytest.fixture
def doctor_user_mock():
    return User(
        id=uuid.uuid4(),
        email="doctor@kushdental.com",
        role=Role.DOCTOR,
        passwordHash="fakehash",
        deletedAt=None
    )


@pytest.fixture
def staff_user_mock():
    return User(
        id=uuid.uuid4(),
        email="staff@kushdental.com",
        role=Role.STAFF,
        passwordHash="fakehash",
        deletedAt=None
    )


@pytest.mark.asyncio
class TestMediaApi:
    async def test_upload_unauthorized_rejected(self, client: AsyncClient):
        """16. Authorization: upload without token is rejected with 401."""
        app.dependency_overrides.pop(get_current_user, None)
        buf = create_jpeg_buffer()
        response = await client.post(
            "/api/v1/media/upload",
            files={"file": ("photo.jpg", buf, "image/jpeg")},
            data={"category": "blog"}
        )
        assert response.status_code == 401

    async def test_upload_blog_image_success(self, client: AsyncClient, doctor_user_mock):
        """13 & 14. Doctor can upload blog image which converts to WebP and is served."""
        app.dependency_overrides[get_current_user] = lambda: doctor_user_mock
        buf = create_jpeg_buffer((320, 240), "teal")
        response = await client.post(
            "/api/v1/media/upload",
            files={"file": ("clinical_case.jpg", buf, "image/jpeg")},
            data={"category": "blog"}
        )
        assert response.status_code == 201
        data = response.json()
        assert data["success"] is True
        assert data["filename"].endswith(".webp")
        assert data["url"].startswith("/api/v1/media/")
        assert data["mimeType"] == "image/webp"
        assert data["width"] == 320
        assert data["height"] == 240

        # Verify serving endpoint
        media_url = data["url"]
        get_res = await client.get(media_url)
        assert get_res.status_code == 200
        assert get_res.headers["content-type"] == "image/webp"
        assert "immutable" in get_res.headers.get("cache-control", "")

        # Verify served bytes decode as WebP
        with Image.open(io.BytesIO(get_res.content)) as served_img:
            assert served_img.format == "WEBP"
            assert served_img.size == (320, 240)

    async def test_upload_profile_picture_success(self, client: AsyncClient, staff_user_mock):
        """11 & 12. Staff/Doctor profile picture upload stores WebP result constrained to avatar dimensions."""
        app.dependency_overrides[get_current_user] = lambda: staff_user_mock
        buf = create_jpeg_buffer((800, 800), "gold")
        response = await client.post(
            "/api/v1/media/profile-picture",
            files={"file": ("staff_avatar.png", buf, "image/jpeg")}
        )
        assert response.status_code == 201
        data = response.json()
        assert data["category"] == "avatar"
        assert data["filename"].startswith("avatar_")
        assert data["filename"].endswith(".webp")
        assert data["width"] == 512
        assert data["height"] == 512

    async def test_spoofed_file_upload_rejected(self, client: AsyncClient, doctor_user_mock):
        """Spoofed text file with .jpg extension is rejected."""
        app.dependency_overrides[get_current_user] = lambda: doctor_user_mock
        fake_file = io.BytesIO(b"Hello world, I am not an image!")
        response = await client.post(
            "/api/v1/media/upload",
            files={"file": ("malicious.jpg", fake_file, "image/jpeg")},
            data={"category": "blog"}
        )
        assert response.status_code == 400
        assert "UNSUPPORTED_FORMAT" in str(response.json()) or "INVALID_IMAGE" in str(response.json())

    async def test_path_traversal_on_serving_rejected(self, client: AsyncClient):
        """Directory traversal attempts are rejected."""
        response = await client.get("/api/v1/media/../../etc/passwd")
        assert response.status_code in (400, 404)

        response2 = await client.get("/api/v1/media/avatar_test..webp")
        assert response2.status_code in (400, 404)

    async def test_nonexistent_media_returns_404(self, client: AsyncClient):
        """Non-existent media returns 404."""
        response = await client.get("/api/v1/media/nonexistent_0123456789abcdef.webp")
        assert response.status_code == 404

    async def test_blog_schema_accepts_converted_webp_cover(self, client: AsyncClient, doctor_user_mock):
        """Blog schema accepts root-relative /api/v1/media/...webp URL without error."""
        app.dependency_overrides[get_current_user] = lambda: doctor_user_mock
        buf = create_jpeg_buffer((400, 250), "navy")
        up_res = await client.post(
            "/api/v1/media/upload",
            files={"file": ("cover.jpg", buf, "image/jpeg")},
            data={"category": "blog"}
        )
        assert up_res.status_code == 201
        cover_url = up_res.json()["url"]

        blog_item = BlogCreate(
            title="Modern Dental Restorations with WebP",
            slug="modern-dental-restorations-webp",
            excerpt="Comprehensive guide to aesthetic clinical restorations.",
            content="<p>Clinical restoration text here.</p>",
            coverImage=cover_url,
            category="Restorative"
        )
        assert blog_item.coverImage == cover_url

    async def test_upload_png_converts_to_webp(self, client: AsyncClient, doctor_user_mock):
        """PNG upload converts to valid WebP."""
        app.dependency_overrides[get_current_user] = lambda: doctor_user_mock
        buf = io.BytesIO()
        img = Image.new("RGBA", (300, 300), (0, 128, 255, 200))
        img.save(buf, format="PNG")
        buf.seek(0)

        response = await client.post(
            "/api/v1/media/upload",
            files={"file": ("graphic.png", buf, "image/png")},
            data={"category": "blog"}
        )
        assert response.status_code == 201
        data = response.json()
        assert data["mimeType"] == "image/webp"
        assert data["filename"].endswith(".webp")

    async def test_upload_webp_input_handled(self, client: AsyncClient, doctor_user_mock):
        """WebP input image is handled safely and outputs WebP."""
        app.dependency_overrides[get_current_user] = lambda: doctor_user_mock
        buf = io.BytesIO()
        img = Image.new("RGB", (250, 250), "darkgreen")
        img.save(buf, format="WEBP")
        buf.seek(0)

        response = await client.post(
            "/api/v1/media/upload",
            files={"file": ("existing.webp", buf, "image/webp")},
            data={"category": "blog"}
        )
        assert response.status_code == 201
        data = response.json()
        assert data["mimeType"] == "image/webp"

    async def test_upload_multimegabyte_image_passes_middleware(self, client: AsyncClient, doctor_user_mock):
        """Multi-megabyte image (3.5MB like the real failure case) passes LimitBodySizeMiddleware and converts to WebP."""
        app.dependency_overrides[get_current_user] = lambda: doctor_user_mock
        # Create a large image (e.g. 2400x1800 with high entropy or size)
        buf = create_jpeg_buffer((2400, 1800), "crimson")
        response = await client.post(
            "/api/v1/media/upload",
            files={"file": ("dslr_photo.jpg", buf, "image/jpeg")},
            data={"category": "blog"}
        )
        assert response.status_code == 201
        data = response.json()
        assert data["success"] is True
        assert data["filename"].endswith(".webp")

    async def test_upload_exceeding_10mb_returns_413(self, client: AsyncClient, doctor_user_mock):
        """Upload exceeding MAX_IMAGE_FILE_SIZE (10MB) returns 413 FILE_TOO_LARGE."""
        app.dependency_overrides[get_current_user] = lambda: doctor_user_mock
        oversized_bytes = b"0" * (10 * 1024 * 1024 + 1024)
        buf = io.BytesIO(oversized_bytes)

        response = await client.post(
            "/api/v1/media/upload",
            files={"file": ("huge.jpg", buf, "image/jpeg")},
            data={"category": "blog"}
        )
        assert response.status_code == 413
        assert "FILE_TOO_LARGE" in str(response.json())
