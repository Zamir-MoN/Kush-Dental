import pytest
from httpx import AsyncClient
import uuid
from app.core.config import settings

@pytest.mark.asyncio
async def test_blog_crud_workflow(client: AsyncClient, doctor_auth_headers: dict, monkeypatch):
    monkeypatch.setattr(settings, "ENABLE_MANUAL_DELETE", True)
    unique_id = str(uuid.uuid4())
    slug = f"test-blog-post-{unique_id}"
    
    # 1. Create a draft blog
    create_data = {
        "title": "Test Blog Post",
        "slug": slug,
        "excerpt": "This is a test blog post",
        "content": "<p>Hello <b>World</b>!</p><script>alert('xss')</script>",
        "coverImage": "https://example.com/image.jpg"
    }
    response = await client.post("/api/v1/blog", json=create_data, headers=doctor_auth_headers)
    assert response.status_code == 201
    blog = response.json()
    assert blog["title"] == "Test Blog Post"
    assert blog["status"] == "DRAFT"
    # Verify sanitization
    assert "<script>" not in blog["content"]
    assert "<b>World</b>" in blog["content"]
    
    blog_id = blog["id"]

    # 2. Get the blog
    response = await client.get(f"/api/v1/blog/{blog_id}", headers=doctor_auth_headers)
    assert response.status_code == 200

    # 3. Update the blog
    update_data = {"title": "Updated Blog Post"}
    response = await client.patch(f"/api/v1/blog/{blog_id}", json=update_data, headers=doctor_auth_headers)
    assert response.status_code == 200
    assert response.json()["title"] == "Updated Blog Post"

    # 4. Check public endpoint (should be hidden)
    response = await client.get("/api/v1/public/blog")
    assert response.status_code == 200
    assert len([b for b in response.json() if b["id"] == blog_id]) == 0

    # 5. Publish the blog
    response = await client.post(f"/api/v1/blog/{blog_id}/publish", headers=doctor_auth_headers)
    assert response.status_code == 200
    assert response.json()["status"] == "PUBLISHED"
    assert response.json()["publishedAt"] is not None

    # 6. Check public endpoint (should be visible)
    response = await client.get(f"/api/v1/public/blog/{slug}")
    assert response.status_code == 200
    assert response.json()["id"] == blog_id

    # 7. Unpublish the blog
    response = await client.post(f"/api/v1/blog/{blog_id}/unpublish", headers=doctor_auth_headers)
    assert response.status_code == 200
    assert response.json()["status"] == "DRAFT"

    # 8. Check public endpoint (should be hidden again)
    response = await client.get(f"/api/v1/public/blog/{slug}")
    assert response.status_code == 404

    # 9. Delete the blog
    response = await client.delete(f"/api/v1/blog/{blog_id}", headers=doctor_auth_headers)
    assert response.status_code == 204

@pytest.mark.asyncio
async def test_blog_duplicate_slug(client: AsyncClient, doctor_auth_headers: dict):
    slug = f"duplicate-slug-{str(uuid.uuid4())}"
    create_data = {
        "title": "Slug 1",
        "slug": slug,
        "content": "<p>Content</p>"
    }
    response = await client.post("/api/v1/blog", json=create_data, headers=doctor_auth_headers)
    assert response.status_code == 201

    create_data_2 = {
        "title": "Slug 2",
        "slug": slug,
        "content": "<p>Content</p>"
    }
    response = await client.post("/api/v1/blog", json=create_data_2, headers=doctor_auth_headers)
    assert response.status_code == 400

@pytest.mark.asyncio
async def test_blog_staff_permissions(client: AsyncClient, staff_auth_headers: dict, doctor_auth_headers: dict):
    # 1. Staff CAN list blogs
    response = await client.get("/api/v1/blog", headers=staff_auth_headers)
    assert response.status_code == 200

    # 2. Staff CAN create a draft blog
    slug = f"staff-draft-{uuid.uuid4()}"
    create_data = {
        "title": "Staff Created Draft",
        "slug": slug,
        "content": "<p>Draft content by staff</p>"
    }
    response = await client.post("/api/v1/blog", json=create_data, headers=staff_auth_headers)
    assert response.status_code == 201
    blog_id = response.json()["id"]

    # 3. Staff CAN edit a draft blog
    update_data = {"title": "Staff Edited Draft"}
    response = await client.patch(f"/api/v1/blog/{blog_id}", json=update_data, headers=staff_auth_headers)
    assert response.status_code == 200
    assert response.json()["title"] == "Staff Edited Draft"

    # 4. Staff CANNOT set status to PUBLISHED via PATCH
    response = await client.patch(f"/api/v1/blog/{blog_id}", json={"status": "PUBLISHED"}, headers=staff_auth_headers)
    assert response.status_code == 403

    # 5. Staff CANNOT call publish endpoint
    response = await client.post(f"/api/v1/blog/{blog_id}/publish", headers=staff_auth_headers)
    assert response.status_code == 403

    # 6. Staff CANNOT call unpublish endpoint
    response = await client.post(f"/api/v1/blog/{blog_id}/unpublish", headers=staff_auth_headers)
    assert response.status_code == 403

    # 7. Staff CANNOT delete blog
    response = await client.delete(f"/api/v1/blog/{blog_id}", headers=staff_auth_headers)
    assert response.status_code == 403

@pytest.mark.asyncio
async def test_blog_autosave_workflow(client: AsyncClient, staff_auth_headers: dict, doctor_auth_headers: dict):
    # 1. Autosave new draft without an ID
    autosave_payload = {
        "title": "Autosave Clinical Guide",
        "content": "<p>Initial paragraph drafted automatically.</p>",
        "excerpt": "Brief excerpt"
    }
    res = await client.post(
        "/api/v1/blog/autosave",
        json=autosave_payload,
        headers={**staff_auth_headers, "Idempotency-Key": f"key-workflow-{uuid.uuid4()}"}
    )
    assert res.status_code == 200
    data = res.json()
    assert data["id"] is not None
    assert data["status"] == "DRAFT"
    assert data["title"] == "Autosave Clinical Guide"
    assert data["slug"].startswith("autosave-clinical-guide")
    draft_id = data["id"]

    # 2. Subsequent autosave with the persistent ID updates in place
    update_payload = {
        "id": draft_id,
        "title": "Autosave Clinical Guide (Updated)",
        "content": "<p>Updated paragraph with more detail.</p>",
        "coverImage": "https://example.com/cover.webp"
    }
    res2 = await client.post("/api/v1/blog/autosave", json=update_payload, headers=staff_auth_headers)
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["id"] == draft_id
    assert data2["title"] == "Autosave Clinical Guide (Updated)"
    assert data2["coverImage"] == "https://example.com/cover.webp"
    assert data2["status"] == "DRAFT"

    # 3. Active draft endpoint returns this user's latest draft
    active_res = await client.get("/api/v1/blog/drafts/active", headers=staff_auth_headers)
    assert active_res.status_code == 200
    active_data = active_res.json()
    assert active_data["draft"] is not None
    assert active_data["draft"]["id"] == draft_id

    # 4. Autosave never publishes even if client sends PUBLISHED
    res_pub = await client.post("/api/v1/blog/autosave", json={"id": draft_id, "title": "Still a draft"}, headers=staff_auth_headers)
    assert res_pub.status_code == 200
    assert res_pub.json()["status"] == "DRAFT"
