from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException, status
from typing import Optional, Tuple, List, Dict, Any
from uuid import UUID
from datetime import datetime, timezone

from app.models import Patient, FamilyGroup, User
from app.repositories import family_repo, patient_repo
from app.schemas.patient import PatientCreate
from app.utils.phone import canonicalize_phone, normalize_name, names_match, get_phone_lookup_variants

async def check_phone_duplicate_status(db: AsyncSession, phone: str) -> Dict[str, Any]:
    """
    Early precheck helper to inspect whether a phone number matches existing
    patients or family groups without modifying any state.
    """
    canonical_phone = canonicalize_phone(phone)
    if not canonical_phone:
        return {"hasExisting": False, "canonicalPhone": "", "families": [], "patients": []}
        
    existing_families = await family_repo.get_by_phone(db, phone)
    existing_patients = await patient_repo.get_all_by_phone(db, phone)
    
    candidates = []
    for fam in existing_families:
        head = fam.headPatient
        if not head and fam.headPatientId:
            head = await patient_repo.get_by_id(db, fam.headPatientId)
        candidates.append({
            "familyId": str(fam.id),
            "familyHead": {
                "id": str(head.id) if head else "",
                "fullName": head.fullName if head else "Family Group",
                "phone": head.phone if head else fam.canonicalPhone,
                "displayId": head.displayId or "" if head else ""
            },
            "members": [
                {
                    "id": str(m.id),
                    "fullName": m.fullName,
                    "phone": m.phone,
                    "displayId": m.displayId or "",
                    "isFamilyHead": m.isFamilyHead
                }
                for m in fam.members if not m.deletedAt
            ]
        })
        
    patients_summary = [
        {
            "id": str(p.id),
            "fullName": p.fullName,
            "phone": p.phone,
            "displayId": p.displayId or "",
            "familyId": str(p.familyId) if p.familyId else None,
            "isFamilyHead": p.isFamilyHead
        }
        for p in existing_patients
    ]
    
    return {
        "hasExisting": len(existing_families) > 0 or len(existing_patients) > 0,
        "canonicalPhone": canonical_phone,
        "families": candidates,
        "patients": patients_summary
    }

async def convert_patient_with_family(
    db: AsyncSession,
    name: str,
    phone: str,
    email: Optional[str] = None,
    confirm_existing_family: bool = False,
    target_family_id: Optional[UUID] = None,
    current_user: Optional[User] = None
) -> Tuple[Patient, FamilyGroup, str]:
    """
    Core family-based registration workflow enforcing Rules A, B, C, D:
    - Rule A: New phone -> creates Patient, creates FamilyGroup, sets as Family Head.
    - Rule B: Same phone + different name -> returns confirmation challenge (409 EXISTING_FAMILY_FOUND).
      When confirmed (confirm_existing_family=True), creates separate Patient, links to existing FamilyGroup,
      preserving original Family Head.
    - Rule C: Same phone + same name -> duplicate detected, prevents creation (409 PATIENT_ALREADY_EXISTS).
    - Rule D: Normalizes equivalent phone formats consistently with concurrency locking.
    """
    clean_name = name.strip()
    canonical_phone = canonicalize_phone(phone)
    if not canonical_phone:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Valid phone number is required")
        
    # Serialize concurrent registrations on this phone number
    await family_repo.lock_phone_concurrency(db, canonical_phone)

    # 1. Check for exact duplicate patient (Rule C)
    existing_patient = await patient_repo.get_by_phone_and_name(db, phone, clean_name)
    if existing_patient:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "PATIENT_ALREADY_EXISTS",
                "message": f"A patient named '{existing_patient.fullName}' with phone '{existing_patient.phone}' already exists.",
                "existingPatient": {
                    "id": str(existing_patient.id),
                    "fullName": existing_patient.fullName,
                    "phone": existing_patient.phone,
                    "displayId": existing_patient.displayId or ""
                },
                "sharedPhone": phone
            }
        )

    # 2. Check for existing family groups and unlinked historical patients
    existing_families = await family_repo.get_by_phone(db, phone)
    unlinked_patients = await patient_repo.get_unlinked_by_phone(db, phone)

    # 3. Rule B — Existing family or unlinked legacy patients found
    if existing_families:
        # Build candidate family list
        candidates = []
        for fam in existing_families:
            head = fam.headPatient
            if not head and fam.headPatientId:
                head = await patient_repo.get_by_id(db, fam.headPatientId)
            candidates.append({
                "familyId": str(fam.id),
                "familyHead": {
                    "id": str(head.id) if head else "",
                    "fullName": head.fullName if head else "Family Group",
                    "phone": head.phone if head else fam.canonicalPhone,
                    "displayId": head.displayId or "" if head else ""
                },
                "members": [
                    {
                        "id": str(m.id),
                        "fullName": m.fullName,
                        "phone": m.phone,
                        "displayId": m.displayId or "",
                        "isFamilyHead": m.isFamilyHead
                    }
                    for m in fam.members if not m.deletedAt
                ]
            })

        # If staff has not yet confirmed adding to existing family, challenge with confirmation modal
        if not confirm_existing_family:
            first_candidate = candidates[0]
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "EXISTING_FAMILY_FOUND",
                    "message": f"Phone number {phone} is already associated with an existing family.",
                    "familyId": first_candidate["familyId"],
                    "familyHead": first_candidate["familyHead"],
                    "candidates": candidates,
                    "newPatient": {
                        "fullName": clean_name,
                        "phone": phone
                    },
                    "sharedPhone": phone
                }
            )

        # Staff confirmed! Determine target family
        target_family = None
        if target_family_id:
            target_family = next((f for f in existing_families if f.id == target_family_id), None)
            if not target_family:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Provided family ID does not match any active family for this phone number."
                )
        elif len(existing_families) == 1:
            target_family = existing_families[0]
        else:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Multiple families found. Please specify which family to link to."
            )

        # Create separate patient linked to existing family, preserving original Family Head
        patient_data = PatientCreate(fullName=clean_name, phone=phone, email=email)
        new_patient = await patient_repo.create(
            db, 
            patient_in=patient_data, 
            family_id=target_family.id, 
            is_family_head=False
        )
        return new_patient, target_family, "ADDED_TO_EXISTING_FAMILY"

    elif unlinked_patients:
        # Case where legacy patients exist without an assigned FamilyGroup
        if len(unlinked_patients) == 1:
            legacy_patient = unlinked_patients[0]
            if not confirm_existing_family:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "code": "EXISTING_FAMILY_FOUND",
                        "message": f"Phone number {phone} is already associated with an existing patient.",
                        "familyId": None,
                        "familyHead": {
                            "id": str(legacy_patient.id),
                            "fullName": legacy_patient.fullName,
                            "phone": legacy_patient.phone,
                            "displayId": legacy_patient.displayId or ""
                        },
                        "candidates": [{
                            "familyId": "legacy",
                            "familyHead": {
                                "id": str(legacy_patient.id),
                                "fullName": legacy_patient.fullName,
                                "phone": legacy_patient.phone,
                                "displayId": legacy_patient.displayId or ""
                            },
                            "members": []
                        }],
                        "newPatient": {
                            "fullName": clean_name,
                            "phone": phone
                        },
                        "sharedPhone": phone
                    }
                )

            # Confirmed: establish legacy patient as head of new family group
            target_family = await family_repo.create(db, canonical_phone=canonical_phone, head_patient_id=legacy_patient.id)
            legacy_patient.familyId = target_family.id
            legacy_patient.isFamilyHead = True
            legacy_patient.updatedAt = datetime.now(timezone.utc)
            db.add(legacy_patient)
            await db.flush()

            patient_data = PatientCreate(fullName=clean_name, phone=phone, email=email)
            new_patient = await patient_repo.create(
                db, 
                patient_in=patient_data, 
                family_id=target_family.id, 
                is_family_head=False
            )
            return new_patient, target_family, "ADDED_TO_EXISTING_FAMILY"
        else:
            # Multiple legacy patients without family
            candidates = [
                {
                    "familyId": str(p.id),
                    "familyHead": {
                        "id": str(p.id),
                        "fullName": p.fullName,
                        "phone": p.phone,
                        "displayId": p.displayId or ""
                    },
                    "members": []
                }
                for p in unlinked_patients
            ]
            if not confirm_existing_family:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "code": "EXISTING_FAMILY_FOUND",
                        "message": f"Multiple historical patients share phone number {phone}. Select which patient to link with.",
                        "familyId": candidates[0]["familyId"],
                        "familyHead": candidates[0]["familyHead"],
                        "candidates": candidates,
                        "newPatient": {
                            "fullName": clean_name,
                            "phone": phone
                        },
                        "sharedPhone": phone
                    }
                )

            # Selected legacy patient becomes head
            chosen_patient = None
            if target_family_id:
                chosen_patient = next((p for p in unlinked_patients if p.id == target_family_id), None)
            if not chosen_patient:
                chosen_patient = unlinked_patients[0]

            target_family = await family_repo.create(db, canonical_phone=canonical_phone, head_patient_id=chosen_patient.id)
            chosen_patient.familyId = target_family.id
            chosen_patient.isFamilyHead = True
            chosen_patient.updatedAt = datetime.now(timezone.utc)
            db.add(chosen_patient)
            await db.flush()

            patient_data = PatientCreate(fullName=clean_name, phone=phone, email=email)
            new_patient = await patient_repo.create(
                db, 
                patient_in=patient_data, 
                family_id=target_family.id, 
                is_family_head=False
            )
            return new_patient, target_family, "ADDED_TO_EXISTING_FAMILY"

    # 4. Rule A — Brand new phone number: create new Patient and new FamilyGroup, set as Family Head
    patient_data = PatientCreate(fullName=clean_name, phone=phone, email=email)
    new_patient = await patient_repo.create(
        db, 
        patient_in=patient_data, 
        family_id=None, 
        is_family_head=True
    )
    new_family = await family_repo.create(db, canonical_phone=canonical_phone, head_patient_id=new_patient.id)
    new_patient.familyId = new_family.id
    db.add(new_patient)
    await db.flush()

    return new_patient, new_family, "NEW_FAMILY_CREATED"
