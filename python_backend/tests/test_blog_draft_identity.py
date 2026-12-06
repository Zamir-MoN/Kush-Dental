import pytest
from httpx import AsyncClient
import uuid
import asyncio
from datetime import datetime, timezone, timedelta
from app.models import BlogStatus, Role, Blog, AuditLog, BlogIdempotency
from sqlalchemy import select

# ==============================================================================
# SECTION 1: MISSING IDEMPOTENCY KEY REJECTION
# ==============================================================================

@pytest.mark.asyncio
async def test_missing_idempotency_key_is_rejected_with_400(client: AsyncClient, doctor_auth_headers: dict):
    """
    SECTION 1 REQUIREMENT:
    If a creation request arrives without a valid stable idempotency key,
    reject it safely with 400 Bad Request rather than risking a duplicate insert.
    """
    res = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "Missing Idempotency Key", "content": "<p>Content</p>"},
        headers=doctor_auth_headers
    )
    assert res.status_code == 400
    assert "Idempotency-Key header or idempotencyKey body field is required" in res.json()["detail"]


# ==============================================================================
# SECTION 2: CRITICAL ISOLATED DATABASE TESTS (1-10)
# ==============================================================================

@pytest.mark.asyncio
async def test_1_first_creation_inserts_exactly_one_row(client: AsyncClient, doctor_auth_headers: dict, db_session):
    """
    CRITICAL TEST 1:
    First creation inserts exactly one row.
    """
    idem_key = f"key-create-1-{uuid.uuid4()}"
    res = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "First Creation Canonical Post", "content": "<p>Initial Body</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": idem_key}
    )
    assert res.status_code == 200
    data = res.json()
    blog_id = data["id"]
    assert blog_id is not None
    assert data["title"] == "First Creation Canonical Post"

    # Verify in DB: exactly one row in Blog table
    blog_uuid = uuid.UUID(blog_id)
    db_res = await db_session.execute(select(Blog).where(Blog.id == blog_uuid))
    blog_row = db_res.scalar_one_or_none()
    assert blog_row is not None
    assert blog_row.idempotencyKey == idem_key
    assert blog_row.status == BlogStatus.DRAFT

    # Verify exactly one row exists with this idempotency key
    key_res = await db_session.execute(select(Blog).where(Blog.idempotencyKey == idem_key))
    assert len(key_res.scalars().all()) == 1


@pytest.mark.asyncio
async def test_2_ten_simultaneous_requests_with_same_key_produce_one_row(client: AsyncClient, doctor_auth_headers: dict, db_session):
    """
    CRITICAL TEST 2:
    Ten simultaneous requests with the same key produce exactly one row.
    """
    shared_key = f"idem-concurrent-10-{uuid.uuid4()}"
    payload = {"title": "Concurrent 10-Click Draft", "content": "<p>Parallel Content</p>"}

    async def send_save():
        return await client.post(
            "/api/v1/blog/autosave",
            json=payload,
            headers={**doctor_auth_headers, "Idempotency-Key": shared_key}
        )

    # Launch 10 concurrent requests simultaneously
    responses = await asyncio.gather(*[send_save() for _ in range(10)])

    # All 10 requests must succeed with 200
    for r in responses:
        assert r.status_code == 200

    # All 10 responses must return the EXACT SAME Blog UUID
    returned_ids = [r.json()["id"] for r in responses]
    assert len(set(returned_ids)) == 1
    canonical_uuid = returned_ids[0]

    # Verify in DB: exactly ONE row exists with this idempotencyKey
    db_res = await db_session.execute(select(Blog).where(Blog.idempotencyKey == shared_key))
    rows = db_res.scalars().all()
    assert len(rows) == 1
    assert str(rows[0].id) == canonical_uuid


@pytest.mark.asyncio
async def test_3_ten_sequential_retries_with_that_key_return_same_uuid(client: AsyncClient, doctor_auth_headers: dict, db_session):
    """
    CRITICAL TEST 3:
    Ten sequential retries with that key return the same Blog UUID.
    """
    idem_key = f"key-seq-10-{uuid.uuid4()}"
    payload = {"title": "Sequential 10-Retry Draft", "content": "<p>Stable Retried Body</p>"}

    first_uuid = None
    for attempt in range(10):
        res = await client.post(
            "/api/v1/blog/autosave",
            json=payload,
            headers={**doctor_auth_headers, "Idempotency-Key": idem_key}
        )
        assert res.status_code == 200
        current_uuid = res.json()["id"]
        if first_uuid is None:
            first_uuid = current_uuid
        else:
            assert current_uuid == first_uuid, f"Retry {attempt} returned different UUID {current_uuid} vs {first_uuid}"

    # Verify only 1 row exists in database for this key
    db_res = await db_session.execute(select(Blog).where(Blog.idempotencyKey == idem_key))
    matching_rows = db_res.scalars().all()
    assert len(matching_rows) == 1
    assert str(matching_rows[0].id) == first_uuid


@pytest.mark.asyncio
async def test_4_simulated_timeout_after_commit_followed_by_retry_returns_original_record(client: AsyncClient, doctor_auth_headers: dict, db_session):
    """
    CRITICAL TEST 4:
    A simulated timeout after commit followed by retry returns the original record.
    """
    idem_key = f"key-timeout-{uuid.uuid4()}"
    payload = {"title": "Committed Before Client Timeout", "content": "<p>Committed Payload</p>"}

    # 1. Server commits and responds (simulating client network dropping response)
    res1 = await client.post(
        "/api/v1/blog/autosave",
        json=payload,
        headers={**doctor_auth_headers, "Idempotency-Key": idem_key}
    )
    assert res1.status_code == 200
    committed_uuid = res1.json()["id"]

    # 2. Client retries after timeout with the exact same Idempotency-Key and payload
    res_retry = await client.post(
        "/api/v1/blog/autosave",
        json=payload,
        headers={**doctor_auth_headers, "Idempotency-Key": idem_key}
    )
    assert res_retry.status_code == 200
    assert res_retry.json()["id"] == committed_uuid

    # Exactly one row exists in DB
    db_res = await db_session.execute(select(Blog).where(Blog.idempotencyKey == idem_key))
    assert len(db_res.scalars().all()) == 1


@pytest.mark.asyncio
async def test_5_reusing_same_key_with_different_payload_returns_409(client: AsyncClient, doctor_auth_headers: dict):
    """
    CRITICAL TEST 5:
    Reusing the same key with a different payload returns 409.
    """
    idem_key = f"key-conflict-409-{uuid.uuid4()}"

    res1 = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "Original Clean Payload", "content": "<p>Original Clean Content</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": idem_key}
    )
    assert res1.status_code == 200

    # Reusing the same key with different title/content
    res2 = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "Conflicting Different Payload", "content": "<p>Altered Body</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": idem_key}
    )
    assert res2.status_code == 409
    assert "different request payload" in res2.json()["detail"].lower()


@pytest.mark.asyncio
async def test_6_new_intentional_new_blog_with_new_key_creates_distinct_row(client: AsyncClient, doctor_auth_headers: dict, db_session):
    """
    CRITICAL TEST 6:
    A new intentional New Blog operation with a new key creates a distinct row.
    """
    key_alpha = f"key-new-alpha-{uuid.uuid4()}"
    key_beta = f"key-new-beta-{uuid.uuid4()}"

    res_alpha = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "Intentional Article Alpha", "content": "<p>Content Alpha</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": key_alpha}
    )
    res_beta = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "Intentional Article Beta", "content": "<p>Content Beta</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": key_beta}
    )
    assert res_alpha.status_code == 200
    assert res_beta.status_code == 200

    id_alpha = res_alpha.json()["id"]
    id_beta = res_beta.json()["id"]
    assert id_alpha != id_beta

    # Verify both distinct rows exist in DB
    db_alpha = await db_session.execute(select(Blog).where(Blog.id == uuid.UUID(id_alpha)))
    assert db_alpha.scalar_one_or_none() is not None
    db_beta = await db_session.execute(select(Blog).where(Blog.id == uuid.UUID(id_beta)))
    assert db_beta.scalar_one_or_none() is not None


@pytest.mark.asyncio
async def test_7_saving_existing_draft_id_always_updates_that_record(client: AsyncClient, doctor_auth_headers: dict, db_session):
    """
    CRITICAL TEST 7:
    Saving an existing draft ID always updates that record.
    """
    key = f"key-update-flow-{uuid.uuid4()}"
    res1 = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "Original Draft Title", "content": "<p>Draft Content 1</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": key}
    )
    draft_id = res1.json()["id"]

    # 1st update
    res2 = await client.post(
        "/api/v1/blog/autosave",
        json={"id": draft_id, "title": "Updated Draft Title", "content": "<p>Draft Content 2</p>"},
        headers=doctor_auth_headers
    )
    assert res2.status_code == 200
    assert res2.json()["id"] == draft_id
    assert res2.json()["title"] == "Updated Draft Title"

    # 2nd update
    res3 = await client.post(
        "/api/v1/blog/autosave",
        json={"id": draft_id, "metaTitle": "SEO Meta 3", "content": "<p>Draft Content 3</p>"},
        headers=doctor_auth_headers
    )
    assert res3.status_code == 200
    assert res3.json()["id"] == draft_id

    # Verify only 1 row exists with updated content
    db_res = await db_session.execute(select(Blog).where(Blog.id == uuid.UUID(draft_id)))
    final_blog = db_res.scalar_one_or_none()
    assert final_blog is not None
    assert final_blog.title == "Updated Draft Title"
    assert final_blog.metaTitle == "SEO Meta 3"
    assert "<p>Draft Content 3</p>" in final_blog.content


@pytest.mark.asyncio
async def test_8_missing_or_invalid_draft_id_never_silently_creates_replacement(client: AsyncClient, doctor_auth_headers: dict, db_session):
    """
    CRITICAL TEST 8:
    A missing or invalid draft ID never silently creates a replacement when an update was intended.
    """
    non_existent_uuid = str(uuid.uuid4())
    res = await client.post(
        "/api/v1/blog/autosave",
        json={"id": non_existent_uuid, "title": "Attempted Ghost Replacement", "content": "<p>Ghost</p>"},
        headers=doctor_auth_headers
    )
    assert res.status_code == 404
    assert "not found" in res.json()["detail"].lower()

    # Verify row was NOT created
    db_res = await db_session.execute(select(Blog).where(Blog.id == uuid.UUID(non_existent_uuid)))
    assert db_res.scalar_one_or_none() is None


@pytest.mark.asyncio
async def test_9_ai_generation_inside_existing_editor_preserves_same_id(client: AsyncClient, doctor_auth_headers: dict, monkeypatch, db_session):
    """
    CRITICAL TEST 9:
    AI regeneration inside an existing editor preserves the same ID.
    """
    from app.schemas.kushcontentgen import KushContentGenDraft
    async def mock_generate(req):
        return KushContentGenDraft(
            topic="Teeth Alignment",
            title="Regenerated Clinical Title via AI",
            body="## New Outline\nClinically reviewed content.",
            metaTitle="Regenerated Meta Title | Kush Dental",
            metaDescription="Regenerated description.",
            slug="regenerated-clinical-title-ai",
            keywords=["teeth", "alignment"],
            faq=[{"question": "How long does alignment take?", "answer": "Typically 6 to 18 months."}],
            readingTimeMinutes=5
        )

    import app.api.v1.blog as blog_module
    import app.services.kushcontentgen_service as kc_service
    monkeypatch.setattr(kc_service, "generate_blog_draft", mock_generate)
    monkeypatch.setattr(blog_module, "kushcontentgen_generate_draft", mock_generate)

    # 1. Existing draft in editor
    key = f"key-ai-editor-{uuid.uuid4()}"
    res1 = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "Draft Before In-Editor AI", "content": "<p>Initial User Text</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": key}
    )
    original_id = res1.json()["id"]

    # 2. Doctor triggers AI generation from inside this editor passing draftId
    res2 = await client.post(
        "/api/v1/blog/generate",
        json={"topic": "Teeth Alignment", "draftId": original_id},
        headers=doctor_auth_headers
    )
    assert res2.status_code == 200
    assert res2.json()["contentId"] == original_id

    # 3. Verify exactly one row in DB with preserved UUID and updated AI content
    db_res = await db_session.execute(select(Blog).where(Blog.id == uuid.UUID(original_id)))
    updated_blog = db_res.scalar_one_or_none()
    assert updated_blog is not None
    assert updated_blog.title == "Regenerated Clinical Title via AI"
    assert updated_blog.metaTitle == "Regenerated Meta Title | Kush Dental"


@pytest.mark.asyncio
async def test_10_latest_editor_content_survives_overlapping_saves(client: AsyncClient, doctor_auth_headers: dict, db_session):
    """
    CRITICAL TEST 10:
    Latest editor content survives overlapping saves.
    """
    key = f"key-overlap-{uuid.uuid4()}"
    res_init = await client.post(
        "/api/v1/blog/autosave",
        json={"title": "Base Overlap Document", "content": "<p>Base</p>"},
        headers={**doctor_auth_headers, "Idempotency-Key": key}
    )
    draft_id = res_init.json()["id"]

    now = datetime.now(timezone.utc)
    # Stale save (simulating delayed in-flight save from earlier keystrokes)
    stale_payload = {
        "id": draft_id,
        "title": "Stale Intermediate Title",
        "content": "<p>Stale Keystrokes</p>",
        "clientUpdatedAt": (now - timedelta(seconds=10)).isoformat()
    }
    # Fresh save (simulating latest user edit)
    fresh_payload = {
        "id": draft_id,
        "title": "Final Form Latest Content",
        "content": "<p>Latest Keystrokes That Must Survive</p>",
        "clientUpdatedAt": now.isoformat()
    }

    # Dispatch stale then fresh in rapid succession
    await client.post("/api/v1/blog/autosave", json=stale_payload, headers=doctor_auth_headers)
    await client.post("/api/v1/blog/autosave", json=fresh_payload, headers=doctor_auth_headers)

    # Verify latest content is preserved in database
    db_res = await db_session.execute(select(Blog).where(Blog.id == uuid.UUID(draft_id)))
    final_blog = db_res.scalar_one_or_none()
    assert final_blog is not None
    assert final_blog.title == "Final Form Latest Content"
    assert "<p>Latest Keystrokes That Must Survive</p>" in final_blog.content
