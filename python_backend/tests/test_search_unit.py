import pytest
from uuid import uuid4
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock
from app.schemas.search import (
    PatientSearchResult,
    AppointmentSearchResult,
    LeadSearchResult,
    UnifiedSearchResponse
)
from app.repositories.search_repo import escape_like, search_all
from app.models import Patient, Appointment, Lead, AppointmentStatus, LeadStatus

def test_escape_like():
    assert escape_like("normal") == "normal"
    assert escape_like("100% discount") == "100\\% discount"
    assert escape_like("user_name") == "user\\_name"
    assert escape_like("back\\slash") == "back\\\\slash"
    assert escape_like("%_\\") == "\\%\\_\\\\"

@pytest.mark.asyncio
async def test_search_all_short_query_short_circuit():
    db = AsyncMock()
    # 0 chars
    res0 = await search_all(db, "")
    assert res0.total == 0
    assert res0.patients == []
    # 1 char
    res1 = await search_all(db, "a")
    assert res1.total == 0
    assert res1.appointments == []
    # whitespace only
    res_sp = await search_all(db, "   ")
    assert res_sp.total == 0
    assert res_sp.leads == []
    # Database execute should NEVER be called for short queries
    db.execute.assert_not_called()

@pytest.mark.asyncio
async def test_search_all_doctor_scoping_applied():
    db = AsyncMock()
    doc_id = uuid4()

    # Mock execute results
    mock_patient_res = MagicMock()
    mock_patient_res.scalars().all.return_value = []
    mock_apt_res = MagicMock()
    mock_apt_res.scalars().all.return_value = []
    mock_lead_res = MagicMock()
    mock_lead_res.scalars().all.return_value = []

    db.execute.side_effect = [mock_patient_res, mock_apt_res, mock_lead_res]

    res = await search_all(db, "Sharma", doctor_id=doc_id, limit=5)
    assert res.total == 0
    assert db.execute.call_count == 3

    # Inspect the appointment query (2nd call)
    apt_stmt = db.execute.call_args_list[1][0][0]
    compiled_stmt = str(apt_stmt)
    # Ensure doctorId parameter condition is in the WHERE clause
    assert '"Appointment"."doctorId" =' in compiled_stmt

@pytest.mark.asyncio
async def test_search_all_staff_scoping_no_doctor_filter():
    db = AsyncMock()

    mock_patient_res = MagicMock()
    mock_patient_res.scalars().all.return_value = []
    mock_apt_res = MagicMock()
    mock_apt_res.scalars().all.return_value = []
    mock_lead_res = MagicMock()
    mock_lead_res.scalars().all.return_value = []

    db.execute.side_effect = [mock_patient_res, mock_apt_res, mock_lead_res]

    res = await search_all(db, "Dental", doctor_id=None, limit=5)
    assert res.total == 0
    assert db.execute.call_count == 3

    # Inspect appointment query
    apt_stmt = db.execute.call_args_list[1][0][0]
    compiled_stmt = str(apt_stmt)
    assert '"Appointment"."doctorId" =' not in compiled_stmt

def test_minimal_fields_schema_serialization():
    pid = uuid4()
    p = PatientSearchResult(
        id=pid,
        displayId="KD1234",
        fullName="Anil Gupta",
        phone="+919876543210",
        email="anil@example.com"
    )
    p_dict = p.model_dump()
    assert set(p_dict.keys()) == {"id", "displayId", "fullName", "phone", "email"}
    assert "deletedAt" not in p_dict
    assert "notes" not in p_dict

    aid = uuid4()
    now = datetime.now(timezone.utc)
    a = AppointmentSearchResult(
        id=aid,
        treatment="Crown Fitting",
        startsAt=now,
        status="CONFIRMED",
        patientName="Anil Gupta",
        patientPhone="+919876543210",
        patientDisplayId="KD1234"
    )
    a_dict = a.model_dump()
    assert set(a_dict.keys()) == {"id", "treatment", "startsAt", "status", "patientName", "patientPhone", "patientDisplayId"}
    assert "doctorId" not in a_dict
    assert "notes" not in a_dict

    lid = uuid4()
    l = LeadSearchResult(
        id=lid,
        name="Sunita Rao",
        phone="+919876543211",
        email="sunita@example.com",
        status="NEW",
        desiredTreatment="Teeth Whitening"
    )
    l_dict = l.model_dump()
    assert set(l_dict.keys()) == {"id", "name", "phone", "email", "status", "desiredTreatment"}
    assert "notes" not in l_dict
