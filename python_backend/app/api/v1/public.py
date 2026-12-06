import logging
from typing import List, Tuple, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Header, Request, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from app.db.session import get_db
from app.models import Blog, BlogStatus, LeadStatus, FamilyAccount, Patient
from app.schemas.lead import PublicLeadCreate, PublicLeadResponse, LeadCreate
from app.schemas.blog import BlogResponse
from app.services import lead_service
from app.api.dependencies import get_current_user
from app.api.patient_dependencies import get_optional_patient_profile

logger = logging.getLogger(__name__)

router = APIRouter()

from app.api.rate_limiter import check_public_lead_rate_limit


async def _notify_after_persistence(
    db: AsyncSession,
    record_label: str,
    record_id: object,
    notify_coro_factory,
) -> None:
    """Commit staff/patient notifications in an isolated post-persistence transaction."""
    try:
        await notify_coro_factory()
        await db.commit()
    except Exception as notify_err:
        await db.rollback()
        logger.error(
            "Post-persistence notification failed for %s [id=%s]: %s",
            record_label,
            record_id,
            notify_err,
            exc_info=True,
        )

@router.post(
    "/leads",
    response_model=PublicLeadResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(check_public_lead_rate_limit)]
)
async def create_public_lead(
    request: Request,
    lead_data: PublicLeadCreate,
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
    db: AsyncSession = Depends(get_db)
):
    import uuid
    try:
        uuid_obj = uuid.UUID(idempotency_key)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid Idempotency-Key format. Must be a UUID.")
        
    if lead_data.website_url:
        # Honeypot triggered. Silently reject.
        return {"success": True, "message": "Booking request received."}
        
    try:
        from app.core.config import settings
        from app.utils.idempotency import get_payload_fingerprint
        from sqlalchemy.exc import IntegrityError
        from app.schemas.lead import LeadCreate
        from app.repositories import lead_repo
        from app.utils.phone import normalize_phone
        from app.services.captcha_service import verify_turnstile_token
        from app.api.rate_limiter import get_client_ip
        
        # Verify CAPTCHA token
        ip = get_client_ip(request)
        is_human = await verify_turnstile_token(lead_data.captcha_token, remote_ip=ip)
        if not is_human:
            raise HTTPException(status_code=400, detail="Human verification failed. Please try again.")
        from sqlalchemy import select
        from app.models import Lead, OutboxEvent, OutboxStatus, Source
        from datetime import datetime, timezone
        
        fingerprint = get_payload_fingerprint(lead_data)
        normalized_phone = normalize_phone(lead_data.phone)
        source_val = Source.INQUIRY
        
        logger.info(
            "Public lead submission attempt [idempotencyKey=%s, source=%s, ip=%s]",
            idempotency_key,
            source_val.value if hasattr(source_val, 'value') else source_val,
            ip,
        )

        created_lead = None
        try:
            # Atomic durable inbox insertion
            internal_lead = LeadCreate(
                name=lead_data.name,
                email=lead_data.email,
                phone=normalized_phone,
                desiredTreatment=lead_data.desiredTreatment,
                notes=None,
                idempotencyKey=uuid_obj,
                payloadFingerprint=fingerprint,
                source=source_val
            )
            created_lead = await lead_repo.create(db, internal_lead)
            await db.commit()
            lead_id = str(created_lead.id)
            logger.info("Public lead persisted successfully [lead_id=%s, idempotencyKey=%s]", lead_id, idempotency_key)
        except IntegrityError as e:
            await db.rollback()
            if 'idempotencykey' in str(e).lower() or getattr(e.orig, 'pgcode', None) == '23505':
                # Request was already durably recorded
                existing = await db.execute(select(Lead).where(Lead.idempotencyKey == uuid_obj))
                existing_lead = existing.scalar_one_or_none()
                if not existing_lead:
                    logger.error("Idempotency key collision but lead record missing [idempotencyKey=%s]", idempotency_key)
                    raise HTTPException(status_code=500, detail="Idempotency key collision but record missing")
                
                if existing_lead.payloadFingerprint != fingerprint:
                    logger.warning("Idempotency key reused with mismatched payload [idempotencyKey=%s]", idempotency_key)
                    raise HTTPException(status_code=409, detail="Idempotency key already used with a different payload.")
                
                lead_id = str(existing_lead.id)
                logger.info("Public lead reconciled via existing idempotency record [lead_id=%s, idempotencyKey=%s]", lead_id, idempotency_key)
            else:
                logger.error("Public lead database integrity error: %s", str(e))
                raise

        if created_lead is not None:
            from app.services import notification_service
            await _notify_after_persistence(
                db,
                "public lead",
                lead_id,
                lambda: notification_service.notify_new_lead(db, created_lead),
            )

        if settings.NODE_ENV == 'test':
            from app.services.public_booking_service import process_public_booking
            try:
                pass # Sync processing removed in this phase, outbox testing will handle it
            except HTTPException:
                raise
            except Exception as e:
                import logging
                logging.error(f"Background task failed in test mode: {e}")
        else:
            # Removed direct .delay() call - outbox dispatcher will handle this.
            pass
            
            
        return PublicLeadResponse(
            success=True,
            message="Your request has been received. Our team will contact you shortly."
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error enqueuing public lead: {e}")
        raise HTTPException(status_code=500, detail="Failed to submit request")

@router.post(
    "/appointments",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(check_public_lead_rate_limit)]
)
async def create_public_appointment(
    request: Request,
    lead_data: PublicLeadCreate,
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
    patient_ctx: Optional[Tuple[FamilyAccount, Patient]] = Depends(get_optional_patient_profile),
    db: AsyncSession = Depends(get_db)
):
    import uuid
    try:
        uuid_obj = uuid.UUID(idempotency_key)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid Idempotency-Key format. Must be a UUID.")
        
    if lead_data.website_url:
        return {"success": True, "message": "Booking request received."}
        
    try:
        from app.utils.idempotency import get_payload_fingerprint
        from sqlalchemy.exc import IntegrityError
        from app.utils.phone import normalize_phone
        from app.services.captcha_service import verify_turnstile_token
        from app.api.rate_limiter import get_client_ip
        from sqlalchemy import select
        from app.models import Appointment, AppointmentStatus
        from datetime import timedelta, datetime, timezone
        from app.repositories import patient_repo
        
        # Verify CAPTCHA token
        ip = get_client_ip(request)
        is_human = await verify_turnstile_token(lead_data.captcha_token, remote_ip=ip)
        if not is_human:
            raise HTTPException(status_code=400, detail="Human verification failed. Please try again.")
        
        normalized_phone = normalize_phone(lead_data.phone)
        
        if not lead_data.startsAt:
            raise HTTPException(status_code=400, detail="startsAt is required for an appointment booking")
            
        patient_id = patient_ctx[1].id if patient_ctx else None
        if not patient_id:
            # Try to resolve existing patient by phone and name
            matched_patient = await patient_repo.get_by_phone_and_name(db, normalized_phone, lead_data.name)
            if not matched_patient:
                phone_patients = await patient_repo.get_all_by_phone(db, normalized_phone)
                if len(phone_patients) == 1:
                    matched_patient = phone_patients[0]
            if matched_patient:
                patient_id = matched_patient.id

        logger.info(
            "Public appointment submission attempt [idempotencyKey=%s, ip=%s, treatment=%s]",
            idempotency_key,
            ip,
            lead_data.desiredTreatment or "Consultation",
        )

        created_apt = None
        try:
            apt = Appointment(
                patientId=patient_id,
                treatment=lead_data.desiredTreatment or "Consultation",
                startsAt=lead_data.startsAt,
                endsAt=lead_data.startsAt + timedelta(hours=1),
                status=AppointmentStatus.REQUESTED,
                guestName=lead_data.name,
                guestPhone=normalized_phone,
                guestEmail=lead_data.email,
                idempotencyKey=uuid_obj,
                updatedAt=datetime.now(timezone.utc)
            )
            db.add(apt)
            await db.commit()
            created_apt = apt
            logger.info("Public appointment persisted successfully [appointment_id=%s, idempotencyKey=%s]", apt.id, idempotency_key)
        except IntegrityError as e:
            await db.rollback()
            if 'idempotencykey' in str(e).lower() or getattr(e.orig, 'pgcode', None) == '23505':
                existing_apt_res = await db.execute(select(Appointment).where(Appointment.idempotencyKey == uuid_obj))
                existing_apt = existing_apt_res.scalar_one_or_none()
                if existing_apt:
                    logger.info("Public appointment reconciled via existing idempotency record [appointment_id=%s, idempotencyKey=%s]", existing_apt.id, idempotency_key)
                else:
                    logger.warning("Public appointment duplicate idempotency collision [idempotencyKey=%s]", idempotency_key)
            else:
                logger.error("Public appointment database integrity error: %s", str(e))
                raise

        if created_apt is not None:
            from app.services import notification_service

            async def _notify_appointment():
                await notification_service.notify_appointment_requested(db, created_apt)
                if created_apt.patientId:
                    await notification_service.notify_patient_appointment_request(db, created_apt)

            await _notify_after_persistence(
                db,
                "public appointment",
                created_apt.id,
                _notify_appointment,
            )
                
        return {"success": True, "message": "Booking request received. Our team will contact you shortly."}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating public appointment: {e}")
        raise HTTPException(status_code=500, detail="Failed to submit appointment request")

@router.get("/blog", response_model=List[BlogResponse])
async def list_public_blogs(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db)
):
    """List published blogs for the public website (excluding retired/redirected slugs)."""
    from app.services.sitemap_service import REDIRECTED_BLOG_SLUGS
    result = await db.execute(
        select(Blog)
        .where(
            Blog.deletedAt.is_(None), 
            Blog.status == BlogStatus.PUBLISHED,
            Blog.slug.not_in(REDIRECTED_BLOG_SLUGS)
        )
        .order_by(Blog.publishedAt.desc().nullslast())
        .offset(skip)
        .limit(limit)
    )
    return result.scalars().all()

@router.get("/blog/{slug}", response_model=BlogResponse)
async def get_public_blog(
    slug: str,
    db: AsyncSession = Depends(get_db)
):
    """Get a specific published blog by slug (rejecting retired/redirected slugs)."""
    from app.services.sitemap_service import REDIRECTED_BLOG_SLUGS
    clean_slug = slug.strip().lower()
    if clean_slug in REDIRECTED_BLOG_SLUGS:
        raise HTTPException(status_code=404, detail="Blog post not found")

    result = await db.execute(
        select(Blog)
        .where(Blog.slug == slug, Blog.deletedAt.is_(None), Blog.status == BlogStatus.PUBLISHED)
    )
    blog = result.scalar_one_or_none()
    if not blog:
        raise HTTPException(status_code=404, detail="Blog post not found")
    return blog

@router.api_route("/sitemap.xml", methods=["GET", "HEAD"], response_class=Response)
async def get_public_sitemap(
    db: AsyncSession = Depends(get_db)
):
    """Dynamic XML sitemap including verified static canonical routes and published blog articles."""
    try:
        from app.services.sitemap_service import generate_dynamic_sitemap, sync_static_sitemap_fallback
        xml_content = await generate_dynamic_sitemap(db)
        try:
            sync_static_sitemap_fallback(xml_content)
        except Exception as sync_err:
            logger.debug(f"Background static sitemap fallback sync skipped: {sync_err}")
        return Response(
            content=xml_content,
            media_type="application/xml; charset=utf-8",
            headers={"Cache-Control": "public, max-age=300, stale-while-revalidate=3600"}
        )
    except Exception as e:
        logger.error(f"Failed to generate dynamic sitemap: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to generate dynamic sitemap"
        )


from app.schemas.lead import PublicUrgentVisitCreate

@router.post(
    "/urgent-visits",
    response_model=PublicLeadResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(check_public_lead_rate_limit)]
)
async def create_urgent_visit(
    request: Request,
    urgent_data: PublicUrgentVisitCreate,
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
    db: AsyncSession = Depends(get_db)
):
    import uuid
    try:
        uuid_obj = uuid.UUID(idempotency_key)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid Idempotency-Key format. Must be a UUID.")
        
    if urgent_data.website_url:
        # Honeypot triggered. Silently reject.
        return {"success": True, "message": "Your urgent visit request has been received. Our team will contact you as soon as possible."}
        
    try:
        from app.utils.idempotency import get_payload_fingerprint
        from sqlalchemy.exc import IntegrityError
        from app.utils.phone import normalize_phone
        from app.services.captcha_service import verify_turnstile_token
        from app.api.rate_limiter import get_client_ip
        from app.models import Lead, Contact, ContactStatus, Priority, Source, OutboxEvent, OutboxStatus
        from datetime import datetime, timezone
        from sqlalchemy import select
        
        # Verify CAPTCHA token
        ip = get_client_ip(request)
        is_human = await verify_turnstile_token(urgent_data.captcha_token, remote_ip=ip)
        if not is_human:
            raise HTTPException(status_code=400, detail="Human verification failed. Please try again.")
            
        fingerprint = get_payload_fingerprint(urgent_data)
        normalized_phone = normalize_phone(urgent_data.phone)

        logger.info("Public urgent visit submission attempt [idempotencyKey=%s, ip=%s]", idempotency_key, ip)

        # Check existing idempotency key before performing new duplicate validation
        existing_idem = await db.execute(select(Lead).where(Lead.idempotencyKey == uuid_obj))
        existing_lead = existing_idem.scalar_one_or_none()
        if existing_lead:
            if existing_lead.payloadFingerprint != fingerprint:
                logger.warning("Urgent visit idempotency key reused with mismatched payload [idempotencyKey=%s]", idempotency_key)
                raise HTTPException(status_code=409, detail="Idempotency key already used with a different payload.")
            logger.info("Public urgent visit reconciled via existing idempotency record [lead_id=%s, idempotencyKey=%s]", existing_lead.id, idempotency_key)
            return PublicLeadResponse(
                success=True,
                message="Your urgent visit request has been received. Our team will contact you as soon as possible."
            )

        # Validate that no active Urgent Visit request already exists with matching phone or email
        from app.services.urgent_visit_service import validate_no_active_urgent_visit
        await validate_no_active_urgent_visit(db, phone=urgent_data.phone, email=urgent_data.email)
        
        # Check if an existing patient matches phone and name (Rule C exact match)
        from app.repositories import patient_repo
        existing_patient = await patient_repo.get_by_phone_and_name(db, urgent_data.phone, urgent_data.name)
        patient_id = existing_patient.id if existing_patient else None
        lead_status = LeadStatus.CONVERTED if existing_patient else LeadStatus.NEW

        try:
            # Atomic transaction for Lead, Contact, and OutboxEvent
            lead = Lead(
                name=urgent_data.name,
                email=urgent_data.email,
                phone=normalized_phone,
                desiredTreatment=None,
                notes=f"Problem: {urgent_data.problemDescription}\nStarted: {urgent_data.startedWhen}\nPreferred Contact: {urgent_data.preferredContactMethod}",
                status=lead_status,
                priority=Priority.URGENT,
                source=Source.URGENT_VISIT,
                idempotencyKey=uuid_obj,
                payloadFingerprint=fingerprint,
                updatedAt=datetime.now(timezone.utc)
            )
            db.add(lead)
            await db.flush() # get lead.id
            
            contact = Contact(
                patientId=patient_id,
                leadId=lead.id,
                status=ContactStatus.OPEN,
                priority=Priority.URGENT,
                source=Source.URGENT_VISIT,
                notes=f"Problem: {urgent_data.problemDescription}",
                updatedAt=datetime.now(timezone.utc)
            )
            db.add(contact)
            
            outbox_event = OutboxEvent(
                eventType='urgent_visit_requested',
                aggregateId=str(lead.id),
                idempotencyKey=uuid_obj,
                payload=urgent_data.model_dump(mode='json'),
                status=OutboxStatus.PENDING,
                updatedAt=datetime.now(timezone.utc)
            )
            db.add(outbox_event)
            
            # Audit log
            from app.models import AuditLog, AuditResult
            audit_log = AuditLog(
                action="URGENT_VISIT_CREATED",
                resourceType="Lead",
                resourceId=lead.id,
                result=AuditResult.SUCCESS,
                metadata_={"phone_hash": hash(normalized_phone)} # Or safe metadata
            )
            db.add(audit_log)

            await db.commit()
            persisted_urgent = (lead, contact)
            logger.info("Public urgent visit persisted successfully [lead_id=%s, contact_id=%s, idempotencyKey=%s]", lead.id, contact.id, idempotency_key)
            
        except IntegrityError as e:
            await db.rollback()
            persisted_urgent = None
            if 'idempotencykey' in str(e).lower() or getattr(e.orig, 'pgcode', None) == '23505':
                existing = await db.execute(select(Lead).where(Lead.idempotencyKey == uuid_obj))
                existing_lead = existing.scalar_one_or_none()
                if not existing_lead:
                    logger.error("Idempotency key collision but urgent lead record missing [idempotencyKey=%s]", idempotency_key)
                    raise HTTPException(status_code=500, detail="Idempotency key collision but record missing")
                
                if existing_lead.payloadFingerprint != fingerprint:
                    logger.warning("Urgent visit idempotency key reused with mismatched payload [idempotencyKey=%s]", idempotency_key)
                    raise HTTPException(status_code=409, detail="Idempotency key already used with a different payload.")
                logger.info("Public urgent visit reconciled via existing idempotency record [lead_id=%s, idempotencyKey=%s]", existing_lead.id, idempotency_key)
            else:
                logger.error("Public urgent visit database integrity error: %s", str(e))
                raise

        if persisted_urgent is not None:
            saved_lead, saved_contact = persisted_urgent
            from app.services import notification_service
            await _notify_after_persistence(
                db,
                "urgent visit",
                saved_lead.id,
                lambda: notification_service.notify_urgent_visit(
                    db=db,
                    lead=saved_lead,
                    contact=saved_contact,
                    problem_description=urgent_data.problemDescription,
                ),
            )
                
        return PublicLeadResponse(
            success=True,
            message="Your urgent visit request has been received. Our team will contact you as soon as possible."
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Unexpected error processing urgent visit request: %s", str(e), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An unexpected error occurred while processing your urgent visit request. Please try again later or contact our clinic directly."
        )

