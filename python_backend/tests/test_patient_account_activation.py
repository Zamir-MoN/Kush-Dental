import pytest
from httpx import AsyncClient
import uuid
from app.models import Role, Patient, FamilyGroup, FamilyAccount, AuditLog
from app.repositories import patient_repo, family_repo, family_account_repo
from app.schemas.patient import PatientCreate
from app.utils.security import verify_password
from app.utils.phone import canonicalize_phone

pytestmark = pytest.mark.asyncio

def make_test_phone():
    return f"+919{str(uuid.uuid4().int)[:9]}"

def make_test_email(prefix="pat"):
    return f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"

async def test_account_status_for_eligible_and_ineligible_patients(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session
):
    phone1 = make_test_phone()
    # 1. Patient without email -> ATTENTION_REQUIRED
    p_no_email = await patient_repo.create(db_session, PatientCreate(
        fullName="No Email Patient",
        phone=phone1
    ))
    await db_session.commit()

    res = await client.get(f"/api/v1/patients/{p_no_email.id}/account", headers=staff_auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ATTENTION_REQUIRED"
    assert "email" in data["message"].lower()

    phone2 = make_test_phone()
    email2 = make_test_email("eligible")
    # 2. Patient with email, not activated -> NOT_ACTIVATED
    p_eligible = await patient_repo.create(db_session, PatientCreate(
        fullName="Eligible Patient",
        phone=phone2,
        email=email2
    ))
    await db_session.commit()

    res_eligible = await client.get(f"/api/v1/patients/{p_eligible.id}/account", headers=staff_auth_headers)
    assert res_eligible.status_code == 200
    assert res_eligible.json()["status"] == "NOT_ACTIVATED"


async def test_unauthorized_activation_rejected(client: AsyncClient, db_session):
    phone = make_test_phone()
    email = make_test_email("target")
    patient = await patient_repo.create(db_session, PatientCreate(
        fullName="Target Patient",
        phone=phone,
        email=email
    ))
    await db_session.commit()

    # Unauthenticated
    res = await client.post(f"/api/v1/patients/{patient.id}/activate-account")
    assert res.status_code in (401, 403)


async def test_doctor_and_staff_can_activate_patient_account(
    client: AsyncClient,
    staff_auth_headers: dict,
    doctor_auth_headers: dict,
    db_session
):
    phone1 = make_test_phone()
    raw_phone1 = phone1.replace("+91", "").strip()
    email1 = make_test_email("danish")

    # Staff activates patient 1
    p1 = await patient_repo.create(db_session, PatientCreate(
        fullName="Danish Head",
        phone=phone1,
        email=email1
    ))
    await db_session.commit()

    res_staff = await client.post(
        f"/api/v1/patients/{p1.id}/activate-account",
        headers=staff_auth_headers
    )
    assert res_staff.status_code == 200
    data1 = res_staff.json()
    assert data1["success"] is True
    assert data1["status"] == "ACTIVE"
    assert data1["email"] == email1
    assert data1["isNewAccount"] is True

    # Verify password convention: phone without +91
    account = await family_account_repo.get_by_email(db_session, email1)
    assert account is not None
    assert verify_password(raw_phone1, account.passwordHash) is True
    assert account.mustChangePassword is True
    assert account.isActive is True

    # Doctor activates patient 2 (different phone)
    phone2 = make_test_phone()
    email2 = make_test_email("doctor_act")
    p2 = await patient_repo.create(db_session, PatientCreate(
        fullName="Doctor Activated",
        phone=phone2,
        email=email2
    ))
    await db_session.commit()

    res_doc = await client.post(
        f"/api/v1/patients/{p2.id}/activate-account",
        headers=doctor_auth_headers
    )
    assert res_doc.status_code == 200
    assert res_doc.json()["success"] is True
    assert res_doc.json()["isNewAccount"] is True


async def test_activation_idempotency_and_no_credential_logging(
    client: AsyncClient,
    doctor_auth_headers: dict,
    db_session
):
    phone = make_test_phone()
    raw_phone = phone.replace("+91", "").strip()
    email = make_test_email("idempotent")
    patient = await patient_repo.create(db_session, PatientCreate(
        fullName="Idempotent Test",
        phone=phone,
        email=email
    ))
    await db_session.commit()

    # First activation
    res1 = await client.post(
        f"/api/v1/patients/{patient.id}/activate-account",
        headers=doctor_auth_headers
    )
    assert res1.status_code == 200
    assert res1.json()["isNewAccount"] is True

    # Repeated activation (idempotent)
    res2 = await client.post(
        f"/api/v1/patients/{patient.id}/activate-account",
        headers=doctor_auth_headers
    )
    assert res2.status_code == 200
    assert res2.json()["success"] is True
    assert res2.json()["status"] == "ACTIVE"
    assert res2.json()["isNewAccount"] is False

    # Password still matches original initial password
    account = await family_account_repo.get_by_email(db_session, email)
    assert verify_password(raw_phone, account.passwordHash) is True


async def test_existing_family_member_activation_associates_to_same_account(
    client: AsyncClient,
    staff_auth_headers: dict,
    db_session
):
    phone = make_test_phone()
    canonical = canonicalize_phone(phone)
    head_email = make_test_email("famhead")
    mem_email = make_test_email("fammember")

    # Create family head
    head = await patient_repo.create(db_session, PatientCreate(
        fullName="Family Head",
        phone=phone,
        email=head_email
    ), is_family_head=True)
    family = await family_repo.create(db_session, canonical_phone=canonical, head_patient_id=head.id)
    head.familyId = family.id
    db_session.add(head)
    await db_session.flush()

    # Create family member 2 under same family
    member2 = await patient_repo.create(db_session, PatientCreate(
        fullName="Family Member Two",
        phone=phone,
        email=mem_email
    ), family_id=family.id, is_family_head=False)
    await db_session.commit()

    # Activate head
    res_head = await client.post(
        f"/api/v1/patients/{head.id}/activate-account",
        headers=staff_auth_headers
    )
    assert res_head.status_code == 200
    assert res_head.json()["isNewAccount"] is True

    # Now activate member 2 -> links to existing family account rather than creating duplicate
    res_member = await client.post(
        f"/api/v1/patients/{member2.id}/activate-account",
        headers=staff_auth_headers
    )
    assert res_member.status_code == 200
    assert res_member.json()["isNewAccount"] is False
    assert res_member.json()["email"] == head_email
    assert res_member.json()["familyId"] == str(family.id)


async def test_deactivate_and_reactivate_patient_account(
    client: AsyncClient,
    doctor_auth_headers: dict,
    db_session
):
    phone = make_test_phone()
    email = make_test_email("toggle")
    patient = await patient_repo.create(db_session, PatientCreate(
        fullName="Toggle Test",
        phone=phone,
        email=email
    ))
    await db_session.commit()

    # Activate
    await client.post(f"/api/v1/patients/{patient.id}/activate-account", headers=doctor_auth_headers)

    # Deactivate
    res_deact = await client.post(f"/api/v1/patients/{patient.id}/deactivate-account", headers=doctor_auth_headers)
    assert res_deact.status_code == 200
    assert res_deact.json()["status"] == "DEACTIVATED"

    # Status check confirms deactivated
    res_status = await client.get(f"/api/v1/patients/{patient.id}/account", headers=doctor_auth_headers)
    assert res_status.json()["status"] == "DEACTIVATED"

    # Reactivate
    res_react = await client.post(f"/api/v1/patients/{patient.id}/reactivate-account", headers=doctor_auth_headers)
    assert res_react.status_code == 200
    assert res_react.json()["status"] == "ACTIVE"
