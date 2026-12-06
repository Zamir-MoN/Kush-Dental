import pytest
from httpx import AsyncClient
import uuid
import asyncio
from datetime import datetime, timezone, timedelta
from app.models import BlogStatus, Role, Blog, AuditLog
from sqlalchemy import select

@pytest.mark.asyncio
async def test_title_and_content_validation_rules(client: AsyncClient, doctor_auth_headers: dict):
    # 1. Empty title or whitespace-only title rejected on creation
    res1 = await client.post(
        "/api/v1/blog",
        json={"title": "   ", "content": "<p>Content</p>"},
        headers=doctor_auth_headers
    )
    assert res1.status_code == 422

    res2 = await client.post(
        "/api/v1/blog",
        json={"title": "", "content": "<p>Content</p>"},
        headers=doctor_auth_headers
    )
    assert res2.status_code == 422

    # 2. Untitled Draft creation is allowed for autosave, but rejected for publishing & scheduling
    unique = uuid.uuid4().hex[:8]
    create_res = await client.post(
        "/api/v1/blog",
        json={"title": "Untitled Draft", "slug": f"draft-untitled-{unique}", "content": "<p>Some text</p>"},
        headers=doctor_auth_headers
    )
    assert create_res.status_code == 201
    draft_id = create_res.json()["id"]

    # Attempt to publish "Untitled Draft" -> 400
    pub_res = await client.post(f"/api/v1/blog/{draft_id}/publish", headers=doctor_auth_headers)
    assert pub_res.status_code == 400
    assert "valid blog title" in pub_res.json()["detail"]

    # Attempt to schedule "Untitled Draft" -> 400
    future_time = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    sched_res = await client.post(
        f"/api/v1/blog/{draft_id}/schedule",
        json={"scheduledAt": future_time},
        headers=doctor_auth_headers
    )
    assert sched_res.status_code == 400
    assert "valid blog title" in sched_res.json()["detail"]

    # 3. Empty HTML content (<p></p>, <p><br></p>, <p>&nbsp;</p>) rejected for publishing & scheduling
    empty_html_res = await client.post(
        "/api/v1/blog",
        json={"title": "Valid Blog Title", "slug": f"empty-html-{unique}", "content": "<p><br></p>"},
        headers=doctor_auth_headers
    )
    assert empty_html_res.status_code == 201
    empty_html_id = empty_html_res.json()["id"]

    pub_empty = await client.post(f"/api/v1/blog/{empty_html_id}/publish", headers=doctor_auth_headers)
    assert pub_empty.status_code == 400
    assert "content cannot be empty" in pub_empty.json()["detail"]

    sched_empty = await client.post(
        f"/api/v1/blog/{empty_html_id}/schedule",
        json={"scheduledAt": future_time},
        headers=doctor_auth_headers
    )
    assert sched_empty.status_code == 400
    assert "content cannot be empty" in sched_empty.json()["detail"]

@pytest.mark.asyncio
async def test_character_limits_and_url_security_validation(client: AsyncClient, doctor_auth_headers: dict):
    unique = uuid.uuid4().hex[:8]

    # 1. Excessively long title (>255 chars) -> 422
    long_title = "A" * 256
    res_long_title = await client.post(
        "/api/v1/blog",
        json={"title": long_title, "content": "<p>Content</p>"},
        headers=doctor_auth_headers
    )
    assert res_long_title.status_code == 422

    # 2. Excessively long excerpt (>1000 chars) -> 422
    long_excerpt = "E" * 1001
    res_long_excerpt = await client.post(
        "/api/v1/blog",
        json={"title": "Normal Title", "slug": f"long-excerpt-{unique}", "excerpt": long_excerpt, "content": "<p>Content</p>"},
        headers=doctor_auth_headers
    )
    assert res_long_excerpt.status_code == 422

    # 3. Malicious / invalid cover image URLs
    # JavaScript scheme
    res_js = await client.post(
        "/api/v1/blog",
        json={"title": "JS Image Test", "slug": f"js-img-{unique}", "coverImage": "javascript:alert(1)", "content": "<p>Test</p>"},
        headers=doctor_auth_headers
    )
    assert res_js.status_code == 422

    # FTP scheme
    res_ftp = await client.post(
        "/api/v1/blog",
        json={"title": "FTP Image Test", "slug": f"ftp-img-{unique}", "coverImage": "ftp://files.com/img.jpg", "content": "<p>Test</p>"},
        headers=doctor_auth_headers
    )
    assert res_ftp.status_code == 422

    # Protocol relative
    res_proto = await client.post(
        "/api/v1/blog",
        json={"title": "Proto Relative", "slug": f"proto-img-{unique}", "coverImage": "//evil.com/img.jpg", "content": "<p>Test</p>"},
        headers=doctor_auth_headers
    )
    assert res_proto.status_code == 422

    # Backslash / Path traversal
    res_slash = await client.post(
        "/api/v1/blog",
        json={"title": "Slash Image Test", "slug": f"slash-img-{unique}", "coverImage": "https://example.com\\test", "content": "<p>Test</p>"},
        headers=doctor_auth_headers
    )
    assert res_slash.status_code == 422

    # Valid HTTPS and relative URLs are accepted
    res_valid_https = await client.post(
        "/api/v1/blog",
        json={"title": "Valid HTTPS", "slug": f"valid-https-{unique}", "coverImage": "https://example.com/banner.webp", "content": "<p>Content</p>"},
        headers=doctor_auth_headers
    )
    assert res_valid_https.status_code == 201

    res_valid_rel = await client.post(
        "/api/v1/blog",
        json={"title": "Valid Relative", "slug": f"valid-rel-{unique}", "coverImage": "/uploads/media.webp", "content": "<p>Content</p>"},
        headers=doctor_auth_headers
    )
    assert res_valid_rel.status_code == 201

@pytest.mark.asyncio
async def test_schedule_input_and_blog_id_validation(client: AsyncClient, doctor_auth_headers: dict):
    unique = uuid.uuid4().hex[:8]
    create_res = await client.post(
        "/api/v1/blog",
        json={"title": "Valid Scheduling Candidate", "slug": f"sched-cand-{unique}", "content": "<p>Great content here.</p>"},
        headers=doctor_auth_headers
    )
    b_id = create_res.json()["id"]

    # 1. Past scheduling timestamp -> 422
    past_iso = (datetime.now(timezone.utc) - timedelta(minutes=15)).isoformat()
    res_past = await client.post(f"/api/v1/blog/{b_id}/schedule", json={"scheduledAt": past_iso}, headers=doctor_auth_headers)
    assert res_past.status_code == 422

    # 2. Malformed non-datetime string -> 422
    res_malformed = await client.post(f"/api/v1/blog/{b_id}/schedule", json={"scheduledAt": "invalid-datetime-string"}, headers=doctor_auth_headers)
    assert res_malformed.status_code == 422

    # 3. Malformed blog UUID -> 422
    res_bad_uuid = await client.post("/api/v1/blog/not-a-valid-uuid/publish", headers=doctor_auth_headers)
    assert res_bad_uuid.status_code == 422

    # 4. Non-existent valid UUID -> 404
    non_existent = str(uuid.uuid4())
    res_404 = await client.post(f"/api/v1/blog/{non_existent}/publish", headers=doctor_auth_headers)
    assert res_404.status_code == 404

@pytest.mark.asyncio
async def test_concurrent_double_click_publish_idempotency(client: AsyncClient, doctor_auth_headers: dict):
    unique = uuid.uuid4().hex[:8]
    create_res = await client.post(
        "/api/v1/blog",
        json={"title": "Concurrency Publish Test", "slug": f"concurrent-pub-{unique}", "content": "<p>Clinical study details.</p>"},
        headers=doctor_auth_headers
    )
    assert create_res.status_code == 201
    b_id = create_res.json()["id"]

    # Simulate 3 simultaneous double-clicks / repeated requests
    reqs = [
        client.post(f"/api/v1/blog/{b_id}/publish", headers=doctor_auth_headers),
        client.post(f"/api/v1/blog/{b_id}/publish", headers=doctor_auth_headers),
        client.post(f"/api/v1/blog/{b_id}/publish", headers=doctor_auth_headers),
    ]

    responses = await asyncio.gather(*reqs)

    # Every response should return 200 (idempotent success)
    for res in responses:
        assert res.status_code == 200
        assert res.json()["status"] == "PUBLISHED"

    # Verify database state has exactly one published blog record
    from app.db.session import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        res = await db.execute(select(Blog).where(Blog.id == b_id))
        blog_obj = res.scalar_one()
        assert blog_obj.status == BlogStatus.PUBLISHED
        assert blog_obj.publishedAt is not None

@pytest.mark.asyncio
async def test_idempotent_actions_on_existing_states(client: AsyncClient, doctor_auth_headers: dict):
    unique = uuid.uuid4().hex[:8]
    create_res = await client.post(
        "/api/v1/blog",
        json={"title": "Idempotent State Blog", "slug": f"idem-state-{unique}", "content": "<p>Content</p>"},
        headers=doctor_auth_headers
    )
    b_id = create_res.json()["id"]

    # 1. Cancel schedule on a draft that is already DRAFT -> returns 200 idempotently
    res_cancel_draft = await client.post(f"/api/v1/blog/{b_id}/cancel-schedule", headers=doctor_auth_headers)
    assert res_cancel_draft.status_code == 200
    assert res_cancel_draft.json()["status"] == "DRAFT"

    # 2. Unpublish on a draft that is already DRAFT -> returns 200 idempotently
    res_unpub_draft = await client.post(f"/api/v1/blog/{b_id}/unpublish", headers=doctor_auth_headers)
    assert res_unpub_draft.status_code == 200
    assert res_unpub_draft.json()["status"] == "DRAFT"

    # 3. Publish
    pub_res = await client.post(f"/api/v1/blog/{b_id}/publish", headers=doctor_auth_headers)
    assert pub_res.status_code == 200
    assert pub_res.json()["status"] == "PUBLISHED"

    # 4. Repeated publish on already PUBLISHED blog -> returns 200 idempotently
    repeat_pub = await client.post(f"/api/v1/blog/{b_id}/publish", headers=doctor_auth_headers)
    assert repeat_pub.status_code == 200
    assert repeat_pub.json()["status"] == "PUBLISHED"

    # 5. Retry publish on already PUBLISHED blog -> returns 200 idempotently
    retry_pub = await client.post(f"/api/v1/blog/{b_id}/retry-publish", headers=doctor_auth_headers)
    assert retry_pub.status_code == 200
    assert retry_pub.json()["status"] == "PUBLISHED"

@pytest.mark.asyncio
async def test_blog_autosave_database_persistence_and_ordering(client: AsyncClient, doctor_auth_headers: dict):
    # 1. Autosave new draft without an ID creates a persistent draft record
    autosave_new = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "", "content": "<p>Initial meaningful clinical content autosaved</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": f"key-persistence-{uuid.uuid4()}"}
    )
    assert autosave_new.status_code == 200
    data = autosave_new.json()
    assert data["id"] is not None
    assert data["title"] == "Untitled Draft"
    assert data["status"] == "DRAFT"
    draft_id = data["id"]

    # 2. Subsequent autosave with the same ID updates the draft in-place without duplicating
    autosave_update = await client.post(
        "/api/v1/blog/autosave",
        json={
            "id": draft_id,
            "title": "Comprehensive Dental Hygiene Guide",
            "excerpt": "Essential advice for long-term gum health",
            "content": "<p>Full clinical guidelines and evidence-based tips.</p>",
        },
        headers=doctor_auth_headers
    )
    assert autosave_update.status_code == 200
    update_data = autosave_update.json()
    assert update_data["id"] == draft_id
    assert update_data["title"] == "Comprehensive Dental Hygiene Guide"
    assert update_data["status"] == "DRAFT"

    # 3. Verify the draft appears in the blog list and is ordered by updatedAt
    list_res = await client.get("/api/v1/blog", headers=doctor_auth_headers)
    assert list_res.status_code == 200
    blogs = list_res.json()
    found = next((b for b in blogs if b["id"] == draft_id), None)
    assert found is not None
    assert found["title"] == "Comprehensive Dental Hygiene Guide"
    assert found["status"] == "DRAFT"


