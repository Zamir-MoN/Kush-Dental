import pytest
from httpx import AsyncClient
import uuid
import asyncio
from datetime import datetime, timezone, timedelta
from app.models import BlogStatus, Role, Blog
from app.services.blog_scheduler_service import publish_due_scheduled_blogs, MAX_PUBLICATION_ATTEMPTS
from sqlalchemy import select

@pytest.mark.asyncio
async def test_scheduled_and_manual_publishing_workflow(client: AsyncClient, doctor_auth_headers: dict, staff_auth_headers: dict):
    # 1. Doctor creates a draft
    unique_id = str(uuid.uuid4())
    slug = f"scheduled-test-{unique_id}"
    create_payload = {
        "title": "Scheduled Test Blog",
        "slug": slug,
        "excerpt": "Excerpt for scheduled blog",
        "content": "<p>Content of scheduled blog post.</p>",
        "coverImage": "https://example.com/cover.webp"
    }
    create_res = await client.post("/api/v1/blog", json=create_payload, headers=doctor_auth_headers)
    assert create_res.status_code == 201
    blog = create_res.json()
    blog_id = blog["id"]
    assert blog["status"] == "DRAFT"

    # 2. Staff attempts to schedule -> 403 Forbidden
    future_time = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    staff_sched_res = await client.post(
        f"/api/v1/blog/{blog_id}/schedule",
        json={"scheduledAt": future_time},
        headers=staff_auth_headers
    )
    assert staff_sched_res.status_code == 403

    # 3. Schedule with a past time -> 422 or 400
    past_time = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    past_sched_res = await client.post(
        f"/api/v1/blog/{blog_id}/schedule",
        json={"scheduledAt": past_time},
        headers=doctor_auth_headers
    )
    assert past_sched_res.status_code in (400, 422)

    # 4. Doctor schedules for a future time
    sched_res = await client.post(
        f"/api/v1/blog/{blog_id}/schedule",
        json={"scheduledAt": future_time},
        headers=doctor_auth_headers
    )
    assert sched_res.status_code == 200
    sched_data = sched_res.json()
    assert sched_data["status"] == "SCHEDULED"
    assert sched_data["scheduledAt"] is not None

    # 5. Verify scheduled post is NOT accessible via public endpoints
    pub_list_res = await client.get("/api/v1/public/blog")
    assert pub_list_res.status_code == 200
    assert not any(b["id"] == blog_id for b in pub_list_res.json())

    pub_detail_res = await client.get(f"/api/v1/public/blog/{slug}")
    assert pub_detail_res.status_code == 404

    # 6. Verify editing a scheduled post preserves its schedule
    patch_res = await client.patch(
        f"/api/v1/blog/{blog_id}",
        json={"title": "Scheduled Test Blog - Edited Content"},
        headers=doctor_auth_headers
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["title"] == "Scheduled Test Blog - Edited Content"
    assert patch_res.json()["status"] == "SCHEDULED"

    # 7. Reschedule to a new future time
    new_future_time = (datetime.now(timezone.utc) + timedelta(hours=4)).isoformat()
    resched_res = await client.post(
        f"/api/v1/blog/{blog_id}/schedule",
        json={"scheduledAt": new_future_time},
        headers=doctor_auth_headers
    )
    assert resched_res.status_code == 200
    assert resched_res.json()["status"] == "SCHEDULED"

    # 8. Cancel schedule
    cancel_res = await client.post(
        f"/api/v1/blog/{blog_id}/cancel-schedule",
        headers=doctor_auth_headers
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "DRAFT"
    assert cancel_res.json()["scheduledAt"] is None

    # 9. Reschedule with past simulated due time to test automatic publication by scheduler
    due_time = (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat()
    await client.post(
        f"/api/v1/blog/{blog_id}/schedule",
        json={"scheduledAt": due_time},
        headers=doctor_auth_headers
    )

    # Manually advance scheduledAt in DB to simulate arrival of the scheduled time
    from app.db.session import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        b_res = await db.execute(select(Blog).where(Blog.id == blog_id))
        b_obj = b_res.scalar_one()
        b_obj.scheduledAt = datetime.now(timezone.utc) - timedelta(seconds=10)
        await db.commit()

    # Scheduler runs independently (as background worker)
    published_ids = await publish_due_scheduled_blogs()
    assert uuid.UUID(blog_id) in published_ids

    # 10. Verify blog is now PUBLISHED and visible to the public
    pub_detail_after = await client.get(f"/api/v1/public/blog/{slug}")
    assert pub_detail_after.status_code == 200
    assert pub_detail_after.json()["id"] == blog_id
    assert pub_detail_after.json()["status"] == "PUBLISHED"

    # 11. Test manual Publish Now on a new draft
    manual_slug = f"manual-test-{uuid.uuid4()}"
    manual_create = await client.post(
        "/api/v1/blog",
        json={
            "title": "Manual Publish Blog",
            "slug": manual_slug,
            "content": "<p>Immediate content</p>"
        },
        headers=doctor_auth_headers
    )
    manual_id = manual_create.json()["id"]

    manual_pub_res = await client.post(f"/api/v1/blog/{manual_id}/publish", headers=doctor_auth_headers)
    assert manual_pub_res.status_code == 200
    assert manual_pub_res.json()["status"] == "PUBLISHED"

    # Verify visible immediately on public endpoint
    pub_manual_check = await client.get(f"/api/v1/public/blog/{manual_slug}")
    assert pub_manual_check.status_code == 200

@pytest.mark.asyncio
async def test_scheduled_publication_validation_and_failure_recovery(client: AsyncClient, doctor_auth_headers: dict):
    # 1. Draft with empty title or Untitled Draft cannot be scheduled
    empty_slug = f"empty-val-{uuid.uuid4()}"
    create_res = await client.post(
        "/api/v1/blog",
        json={"title": "Untitled Draft", "slug": empty_slug, "content": "<p>Some content</p>"},
        headers=doctor_auth_headers
    )
    b_id = create_res.json()["id"]

    future_time = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    sched_res = await client.post(f"/api/v1/blog/{b_id}/schedule", json={"scheduledAt": future_time}, headers=doctor_auth_headers)
    assert sched_res.status_code == 400
    assert "valid blog title" in sched_res.json()["detail"]

    # 2. Cannot publish draft with empty content
    empty_content_slug = f"empty-cnt-{uuid.uuid4()}"
    create_cnt = await client.post(
        "/api/v1/blog",
        json={"title": "Valid Title", "slug": empty_content_slug, "content": "   "},
        headers=doctor_auth_headers
    )
    cnt_id = create_cnt.json()["id"]
    pub_res = await client.post(f"/api/v1/blog/{cnt_id}/publish", headers=doctor_auth_headers)
    assert pub_res.status_code == 400
    assert "content cannot be empty" in pub_res.json()["detail"]

    # 3. Simulate failure retry logic and transition to FAILED status
    fail_slug = f"fail-sim-{uuid.uuid4()}"
    create_fail = await client.post(
        "/api/v1/blog",
        json={"title": "Fail Candidate", "slug": fail_slug, "content": "<p>Will simulate failure</p>"},
        headers=doctor_auth_headers
    )
    fail_id = create_fail.json()["id"]

    # Schedule it
    await client.post(
        f"/api/v1/blog/{fail_id}/schedule",
        json={"scheduledAt": future_time},
        headers=doctor_auth_headers
    )

    from app.db.session import AsyncSessionLocal
    # Invalidate title to Untitled Draft directly in DB to trigger validation failure in scheduler
    async with AsyncSessionLocal() as db:
        b_res = await db.execute(select(Blog).where(Blog.id == fail_id))
        b_obj = b_res.scalar_one()
        b_obj.title = "Untitled Draft"
        b_obj.scheduledAt = datetime.now(timezone.utc) - timedelta(seconds=1)
        b_obj.publicationAttempts = 2 # Already had 2 attempts, this will be attempt 3 -> FAILED
        await db.commit()

    # Run scheduler
    await publish_due_scheduled_blogs()

    # Verify blog status transitioned to FAILED and recorded lastPublicationError
    async with AsyncSessionLocal() as db:
        b_res = await db.execute(select(Blog).where(Blog.id == fail_id))
        b_obj = b_res.scalar_one()
        assert b_obj.status == BlogStatus.FAILED
        assert b_obj.publicationAttempts >= 3
        assert b_obj.lastPublicationError is not None

    # 4. Retry publishing endpoint on FAILED blog
    # Fix title first
    async with AsyncSessionLocal() as db:
        b_res = await db.execute(select(Blog).where(Blog.id == fail_id))
        b_obj = b_res.scalar_one()
        b_obj.title = "Recovered Blog Title"
        await db.commit()

    retry_res = await client.post(f"/api/v1/blog/{fail_id}/retry-publish", headers=doctor_auth_headers)
    assert retry_res.status_code == 200
    assert retry_res.json()["status"] == "PUBLISHED"
    assert retry_res.json()["publicationAttempts"] == 0
    assert retry_res.json()["lastPublicationError"] is None

@pytest.mark.asyncio
async def test_concurrent_scheduler_execution_safety(doctor_auth_headers: dict, client: AsyncClient):
    # Create and schedule a blog
    c_slug = f"concur-blog-{uuid.uuid4()}"
    create_res = await client.post(
        "/api/v1/blog",
        json={"title": "Concurrent Safety Blog", "slug": c_slug, "content": "<p>Safe under concurrency</p>"},
        headers=doctor_auth_headers
    )
    blog_id = create_res.json()["id"]

    due_time = (datetime.now(timezone.utc) + timedelta(minutes=1)).isoformat()
    await client.post(f"/api/v1/blog/{blog_id}/schedule", json={"scheduledAt": due_time}, headers=doctor_auth_headers)

    from app.db.session import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        b_res = await db.execute(select(Blog).where(Blog.id == blog_id))
        b_obj = b_res.scalar_one()
        b_obj.scheduledAt = datetime.now(timezone.utc) - timedelta(seconds=5)
        await db.commit()

    # Run 3 concurrent scheduler runs simultaneously
    results = await asyncio.gather(
        publish_due_scheduled_blogs(),
        publish_due_scheduled_blogs(),
        publish_due_scheduled_blogs()
    )

    # Flatten results
    all_published = [bid for sub in results for bid in sub]
    # The blog must be published EXACTLY ONCE
    matching = [bid for bid in all_published if str(bid) == blog_id]
    assert len(matching) == 1
