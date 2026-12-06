from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional, List, Tuple
from uuid import UUID
from datetime import datetime, timezone
from fastapi import HTTPException, status
from app.models import Lead, LeadStatus, LeadQualification, User, AuditResult
from app.repositories import lead_repo, audit_repo
from app.schemas.lead import LeadCreate, LeadUpdate

async def create_lead(db: AsyncSession, lead_data: LeadCreate) -> Lead:
    try:
        lead = await lead_repo.create(db, lead_data)
        from app.services import notification_service
        await notification_service.notify_new_lead(db, lead)
        await db.commit()
        return lead
    except Exception as e:
        await db.rollback()
        raise e

async def get_lead(db: AsyncSession, lead_id: UUID) -> Lead:
    lead = await lead_repo.get_by_id(db, lead_id)
    if not lead:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead not found")
    return lead

async def get_all_leads(
    db: AsyncSession, 
    skip: int = 0, 
    limit: int = 100,
    status: Optional[LeadStatus] = None,
    lead_qualification: Optional[LeadQualification] = None,
    q: Optional[str] = None
) -> Tuple[List[Lead], int]:
    return await lead_repo.get_all(
        db, 
        skip=skip, 
        limit=limit,
        status=status,
        lead_qualification=lead_qualification,
        q=q
    )

async def update_lead_status(db: AsyncSession, lead_id: UUID, new_status: LeadStatus, current_user: User) -> Lead:
    # Any staff or doctor can update status for now. RBAC is enforced at the route level.
    lead = await get_lead(db, lead_id)
    
    try:
        lead = await lead_repo.update(db, lead, LeadUpdate(status=new_status))
        await db.commit()
        return lead
    except Exception as e:
        await db.rollback()
        raise e

async def update_lead(db: AsyncSession, lead_id: UUID, lead_update: LeadUpdate, current_user: Optional[User] = None) -> Lead:
    lead = await get_lead(db, lead_id)
    
    try:
        old_qualification = lead.leadQualification
        
        lead = await lead_repo.update(db, lead, lead_update)
        
        if old_qualification != lead.leadQualification:
            event_name = f"LEAD_QUALIFIED_{lead.leadQualification.name}" if lead.leadQualification.name in ["POSITIVE", "NEGATIVE"] else "LEAD_QUALIFICATION_CHANGED"
            metadata = {
                "previous": old_qualification.name if old_qualification else None,
                "new": lead.leadQualification.name,
            }
            if lead.leadQualification.name == "NEGATIVE":
                metadata["negativeReason"] = lead.negativeReason
            
            actor_id = current_user.id if current_user else None
            await audit_repo.log_event(db, event_name, "Lead", AuditResult.SUCCESS, actor_id=actor_id, resource_id=lead.id, metadata_=metadata)
            
        await db.commit()
        return lead
    except Exception as e:
        await db.rollback()
        raise e

async def soft_delete_lead(db: AsyncSession, lead_id: UUID) -> Lead:
    lead = await get_lead(db, lead_id)
    
    try:
        lead = await lead_repo.soft_delete(db, lead)
        await db.commit()
        return lead
    except Exception as e:
        await db.rollback()
        raise e

from sqlalchemy.future import select
from app.repositories import patient_repo
from app.schemas.patient import PatientCreate
from sqlalchemy.exc import IntegrityError
from app.services import family_service

async def convert_lead(
    db: AsyncSession, 
    lead_id: UUID, 
    confirm_existing_family: bool = False,
    target_family_id: Optional[UUID] = None,
    current_user: Optional[User] = None
) -> Lead:
    try:
        # Lock Lead row for update
        result = await db.execute(select(Lead).where(Lead.id == lead_id, Lead.deletedAt.is_(None)).with_for_update())
        lead = result.scalar_one_or_none()
        if not lead:
            await db.rollback()
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead not found")

        if lead.status == LeadStatus.CONVERTED:
            await db.rollback()
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Lead is already converted")

        lead_id = lead.id

        # Use family-based registration workflow
        try:
            patient, family, outcome = await family_service.convert_patient_with_family(
                db,
                name=lead.name,
                phone=lead.phone,
                email=lead.email,
                confirm_existing_family=confirm_existing_family,
                target_family_id=target_family_id,
                current_user=current_user
            )

            # Mark Lead CONVERTED
            lead.status = LeadStatus.CONVERTED
            lead.updatedAt = datetime.now(timezone.utc)
            await db.flush()

            # Associate existing Contacts with the new Patient
            from sqlalchemy import update
            from app.models import Contact
            await db.execute(
                update(Contact)
                .where(Contact.leadId == lead_id, Contact.deletedAt.is_(None))
                .values(patientId=patient.id, updatedAt=datetime.now(timezone.utc))
            )
            await db.flush()

            actor_id = current_user.id if current_user else None
            await audit_repo.log_event(db, "LEAD_CONVERTED", "Lead", AuditResult.SUCCESS, actor_id=actor_id, resource_id=lead_id)
            await audit_repo.log_event(db, "PATIENT_CREATED", "Patient", AuditResult.SUCCESS, actor_id=actor_id, resource_id=patient.id)
            await db.commit()
            return lead
        except HTTPException:
            await db.rollback()
            raise
        except IntegrityError:
            await db.rollback()
            actor_id = current_user.id if current_user else None
            await audit_repo.log_event(db, "LEAD_CONVERTED", "Lead", AuditResult.FAILURE, actor_id=actor_id, resource_id=lead_id)
            await db.commit()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Failed to create patient due to database conflict")

    except HTTPException:
        raise
    except Exception as e:
        actor_id = current_user.id if current_user else None
        await audit_repo.log_event(db, "LEAD_CONVERTED", "Lead", AuditResult.FAILURE, actor_id=actor_id, resource_id=lead_id)
        await db.rollback()
        raise e

async def soft_delete_lead(db: AsyncSession, lead_id: UUID, actor_id: Optional[UUID] = None) -> Lead:
    lead = await lead_repo.get_by_id(db, lead_id)
    if not lead:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead not found")

    # Safely handle any linked Contact
    from app.models import Contact
    from sqlalchemy import select
    contacts_res = await db.execute(
        select(Contact).where(Contact.leadId == lead_id, Contact.deletedAt.is_(None))
    )
    linked_contacts = contacts_res.scalars().all()
    for contact in linked_contacts:
        if contact.patientId is None and contact.appointmentId is None:
            contact.deletedAt = datetime.now(timezone.utc)
            contact.updatedAt = datetime.now(timezone.utc)
            db.add(contact)
        else:
            contact.leadId = None
            contact.updatedAt = datetime.now(timezone.utc)
            db.add(contact)

    lead.deletedAt = datetime.now(timezone.utc)
    lead.updatedAt = datetime.now(timezone.utc)
    db.add(lead)
    await db.flush()

    await audit_repo.log_event(
        db=db,
        action="LEAD_DELETED",
        resource_type="Lead",
        result=AuditResult.SUCCESS,
        actor_id=actor_id,
        resource_id=lead.id
    )
    return lead

