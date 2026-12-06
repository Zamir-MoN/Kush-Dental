import pytest
from httpx import AsyncClient
from datetime import datetime, timezone
from uuid import uuid4
from app.models import Role, Lead, LeadStatus, LeadQualification
from app.schemas.lead import LeadCreate
from app.repositories import lead_repo

@pytest.mark.asyncio
async def test_leads_list_unauthenticated(client: AsyncClient):
    """Unauthenticated request must return 401."""
    res = await client.get("/api/v1/leads")
    assert res.status_code == 401

@pytest.mark.asyncio
async def test_leads_list_doctor_and_staff_authorized(
    client: AsyncClient,
    staff_auth_headers: dict,
    doctor_auth_headers: dict
):
    """Both STAFF and DOCTOR roles have read access to leads list."""
    res_staff = await client.get("/api/v1/leads", headers=staff_auth_headers)
    assert res_staff.status_code == 200
    data_staff = res_staff.json()
    assert "total" in data_staff
    assert "data" in data_staff

    res_doc = await client.get("/api/v1/leads", headers=doctor_auth_headers)
    assert res_doc.status_code == 200
    data_doc = res_doc.json()
    assert "total" in data_doc
    assert "data" in data_doc

@pytest.mark.asyncio
async def test_leads_filtering_status_independent(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session
):
    """Status filter filters complete dataset and accurately returns total matching."""
    suffix = str(uuid4().hex)[:6]
    lead_new = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"LeadNew {suffix}",
            phone=f"91000{suffix[:5]}",
            desiredTreatment="Implants",
            notes="Testing status filter"
        )
    )
    lead_converted = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"LeadConv {suffix}",
            phone=f"92000{suffix[:5]}",
            desiredTreatment="Orthodontics",
            notes="Testing status filter"
        )
    )
    lead_converted.status = LeadStatus.CONVERTED
    await db_session.commit()

    # Query for CONVERTED
    res = await client.get(
        f"/api/v1/leads?status=CONVERTED&q={suffix}",
        headers=staff_auth_headers
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert len(data["data"]) == 1
    assert data["data"][0]["id"] == str(lead_converted.id)
    assert data["data"][0]["status"] == "CONVERTED"

    # Query for NEW
    res_new = await client.get(
        f"/api/v1/leads?status=NEW&q={suffix}",
        headers=staff_auth_headers
    )
    assert res_new.status_code == 200
    data_new = res_new.json()
    assert data_new["total"] == 1
    assert len(data_new["data"]) == 1
    assert data_new["data"][0]["id"] == str(lead_new.id)
    assert data_new["data"][0]["status"] == "NEW"

@pytest.mark.asyncio
async def test_leads_filtering_qualification_independent(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session
):
    """Lead qualification filter isolates matching qualification."""
    suffix = str(uuid4().hex)[:6]
    lead_pos = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"LeadPos {suffix}",
            phone=f"93000{suffix[:5]}"
        )
    )
    lead_pos.status = LeadStatus.CONTACTED
    lead_pos.leadQualification = LeadQualification.POSITIVE

    lead_neg = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"LeadNeg {suffix}",
            phone=f"94000{suffix[:5]}"
        )
    )
    lead_neg.status = LeadStatus.CONTACTED
    lead_neg.leadQualification = LeadQualification.NEGATIVE
    lead_neg.negativeReason = "Not interested"

    await db_session.commit()

    res_pos = await client.get(
        f"/api/v1/leads?leadQualification=POSITIVE&q={suffix}",
        headers=staff_auth_headers
    )
    assert res_pos.status_code == 200
    data = res_pos.json()
    assert data["total"] == 1
    assert data["data"][0]["id"] == str(lead_pos.id)
    assert data["data"][0]["leadQualification"] == "POSITIVE"

@pytest.mark.asyncio
async def test_leads_filtering_composite_filters(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session
):
    """Multiple filters compose (AND semantics)."""
    suffix = str(uuid4().hex)[:6]
    # Target lead: CONVERTED + POSITIVE
    target = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"Target {suffix}",
            phone=f"95000{suffix[:5]}"
        )
    )
    target.status = LeadStatus.CONVERTED
    target.leadQualification = LeadQualification.POSITIVE

    # Lead with CONVERTED but NEGATIVE
    other1 = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"Other1 {suffix}",
            phone=f"95100{suffix[:5]}"
        )
    )
    other1.status = LeadStatus.CONVERTED
    other1.leadQualification = LeadQualification.NEGATIVE
    other1.negativeReason = "Too far"

    # Lead with NEW and POSITIVE
    other2 = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"Other2 {suffix}",
            phone=f"95200{suffix[:5]}"
        )
    )
    other2.status = LeadStatus.NEW
    other2.leadQualification = LeadQualification.POSITIVE

    await db_session.commit()

    res = await client.get(
        f"/api/v1/leads?status=CONVERTED&leadQualification=POSITIVE&q={suffix}",
        headers=staff_auth_headers
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert len(data["data"]) == 1
    assert data["data"][0]["id"] == str(target.id)

@pytest.mark.asyncio
async def test_leads_cross_page_filtering_retrieval(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session
):
    """
    FIND-12 core scenario:
    Record is beyond page 1 in the unfiltered dataset (e.g. limit=5, placed at index 6),
    but when filtered by status or qualification, it is retrieved on page 1 with accurate total count.
    """
    suffix = str(uuid4().hex)[:6]
    # Create 6 NEW leads
    for i in range(6):
        l = await lead_repo.create(
            db_session,
            LeadCreate(
                name=f"LeadNew_{i}_{suffix}",
                phone=f"960{i:02d}{suffix[:5]}"
            )
        )
        l.status = LeadStatus.NEW
        l.leadQualification = LeadQualification.UNREVIEWED

    # Create 1 CONVERTED lead
    conv_lead = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"LeadConv_Special_{suffix}",
            phone=f"96999{suffix[:5]}"
        )
    )
    conv_lead.status = LeadStatus.CONVERTED
    conv_lead.leadQualification = LeadQualification.POSITIVE
    await db_session.commit()

    # Query without status filter with limit=5 -> returns 5 leads
    res_page1 = await client.get(
        f"/api/v1/leads?skip=0&limit=5&q={suffix}",
        headers=staff_auth_headers
    )
    assert res_page1.status_code == 200
    data_page1 = res_page1.json()
    assert data_page1["total"] == 7
    assert len(data_page1["data"]) == 5

    # Query with status=CONVERTED on page 1 (skip=0, limit=5)
    # MUST return the converted lead immediately on page 1, with total=1
    res_filtered = await client.get(
        f"/api/v1/leads?skip=0&limit=5&status=CONVERTED&q={suffix}",
        headers=staff_auth_headers
    )
    assert res_filtered.status_code == 200
    data_filtered = res_filtered.json()
    assert data_filtered["total"] == 1
    assert len(data_filtered["data"]) == 1
    assert data_filtered["data"][0]["id"] == str(conv_lead.id)

@pytest.mark.asyncio
async def test_leads_filtering_soft_deleted_excluded(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session
):
    """Soft-deleted leads (deletedAt is not null) are excluded from listing and count."""
    suffix = str(uuid4().hex)[:6]
    active_lead = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"ActiveLead {suffix}",
            phone=f"97000{suffix[:5]}"
        )
    )
    deleted_lead = await lead_repo.create(
        db_session,
        LeadCreate(
            name=f"DeletedLead {suffix}",
            phone=f"97001{suffix[:5]}"
        )
    )
    deleted_lead.deletedAt = datetime.now(timezone.utc)
    await db_session.commit()

    res = await client.get(
        f"/api/v1/leads?status=NEW&q={suffix}",
        headers=staff_auth_headers
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert len(data["data"]) == 1
    assert data["data"][0]["id"] == str(active_lead.id)
    assert all(item["id"] != str(deleted_lead.id) for item in data["data"])

@pytest.mark.asyncio
async def test_leads_filtering_invalid_enum_handling(
    client: AsyncClient,
    staff_auth_headers: dict
):
    """Invalid enum values return HTTP 422 validation error."""
    res_status = await client.get(
        "/api/v1/leads?status=NON_EXISTENT_STATUS",
        headers=staff_auth_headers
    )
    assert res_status.status_code == 422

    res_qual = await client.get(
        "/api/v1/leads?leadQualification=INVALID_QUAL",
        headers=staff_auth_headers
    )
    assert res_qual.status_code == 422
