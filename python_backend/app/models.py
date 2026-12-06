import enum
import uuid
from sqlalchemy import (
    Column, Text, ForeignKey, Enum, CheckConstraint, text, Index, String, Boolean
)
from sqlalchemy.orm import declarative_base
from sqlalchemy.dialects.postgresql import UUID, JSONB, TIMESTAMP, ExcludeConstraint, ARRAY
from sqlalchemy.orm import relationship
from sqlalchemy.types import Integer

Base = declarative_base()

class Role(enum.Enum):
    ADMIN = 'ADMIN'
    DOCTOR = 'DOCTOR'
    STAFF = 'STAFF'

class AppointmentCategory(enum.Enum):
    GENERAL = 'GENERAL'
    FOLLOW_UP = 'FOLLOW_UP'
    URGENT_VISIT = 'URGENT_VISIT'

class AppointmentStatus(enum.Enum):
    REQUESTED = 'REQUESTED'
    CONFIRMED = 'CONFIRMED'
    CANCELLED = 'CANCELLED'
    COMPLETED = 'COMPLETED'
    NO_SHOW = 'NO_SHOW'

class AuditResult(enum.Enum):
    SUCCESS = 'SUCCESS'
    FAILURE = 'FAILURE'

class LeadStatus(enum.Enum):
    NEW = 'NEW'
    CONTACTED = 'CONTACTED'
    CONVERTED = 'CONVERTED'
    DISMISSED = 'DISMISSED'

class LeadQualification(enum.Enum):
    UNREVIEWED = 'UNREVIEWED'
    POSITIVE = 'POSITIVE'
    NEGATIVE = 'NEGATIVE'

class BlogStatus(enum.Enum):
    DRAFT = 'DRAFT'
    SCHEDULED = 'SCHEDULED'
    PUBLISHED = 'PUBLISHED'
    FAILED = 'FAILED'

class OutboxStatus(enum.Enum):
    PENDING = 'PENDING'
    DISPATCHING = 'DISPATCHING'
    DISPATCHED = 'DISPATCHED'
    COMPLETED = 'COMPLETED'
    FAILED = 'FAILED'

class Priority(enum.Enum):
    NORMAL = 'NORMAL'
    HIGH = 'HIGH'
    URGENT = 'URGENT'

class Source(enum.Enum):
    INQUIRY = 'INQUIRY'
    BOOKING = 'BOOKING'
    URGENT_VISIT = 'URGENT_VISIT'

class NotificationType(enum.Enum):
    APPOINTMENT = 'APPOINTMENT'
    URGENT = 'URGENT'
    LEAD = 'LEAD'
    FOLLOWUP = 'FOLLOWUP'
    SYSTEM = 'SYSTEM'

class User(Base):
    __tablename__ = 'User'
    
    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column('email', Text, nullable=False)
    passwordHash = Column('passwordHash', Text, nullable=False, quote=True)
    role = Column('role', Enum(Role, name='Role', create_type=False), nullable=False)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    __table_args__ = (
        Index('User_email_key', 'email', unique=True),
        {'quote': True}
    )

class FamilyGroup(Base):
    __tablename__ = 'FamilyGroup'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    canonicalPhone = Column('canonicalPhone', Text, nullable=False, quote=True)
    headPatientId = Column('headPatientId', UUID(as_uuid=True), ForeignKey('Patient.id', name='FamilyGroup_headPatientId_fkey', ondelete='SET NULL', onupdate='CASCADE'), nullable=True, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    headPatient = relationship('Patient', foreign_keys=[headPatientId], post_update=True)
    members = relationship('Patient', foreign_keys='Patient.familyId', back_populates='family')

    __table_args__ = (
        Index('FamilyGroup_canonicalPhone_idx', 'canonicalPhone'),
        Index('FamilyGroup_headPatientId_idx', 'headPatientId'),
        {'quote': True}
    )

class Patient(Base):
    __tablename__ = 'Patient'
    
    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    displayId = Column('displayId', String(10), unique=True, index=True, nullable=True)
    fullName = Column('fullName', Text, nullable=False, quote=True)
    phone = Column('phone', Text, nullable=False)
    email = Column('email', Text, nullable=True)
    familyId = Column('familyId', UUID(as_uuid=True), ForeignKey('FamilyGroup.id', name='Patient_familyId_fkey', ondelete='SET NULL', onupdate='CASCADE'), nullable=True, quote=True)
    isFamilyHead = Column('isFamilyHead', Boolean, nullable=False, server_default=text('false'), quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    family = relationship('FamilyGroup', foreign_keys=[familyId], back_populates='members')

    __table_args__ = (
        Index('Patient_phone_idx', 'phone'),
        Index('Patient_familyId_idx', 'familyId'),
        {'quote': True}
    )

class FamilyAccount(Base):
    __tablename__ = 'FamilyAccount'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    familyId = Column('familyId', UUID(as_uuid=True), ForeignKey('FamilyGroup.id', name='FamilyAccount_familyId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=False, quote=True)
    email = Column('email', Text, nullable=False, quote=True)
    phone = Column('phone', Text, nullable=True, quote=True)
    passwordHash = Column('passwordHash', Text, nullable=False, quote=True)
    mustChangePassword = Column('mustChangePassword', Boolean, nullable=False, server_default=text('true'), quote=True)
    isActive = Column('isActive', Boolean, nullable=False, server_default=text('true'), quote=True)
    lastLoginAt = Column('lastLoginAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    lastSelectedPatientId = Column('lastSelectedPatientId', UUID(as_uuid=True), ForeignKey('Patient.id', name='FamilyAccount_lastSelectedPatientId_fkey', ondelete='SET NULL'), nullable=True, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    family = relationship('FamilyGroup', foreign_keys=[familyId])
    lastSelectedPatient = relationship('Patient', foreign_keys=[lastSelectedPatientId])

    __table_args__ = (
        Index('FamilyAccount_email_key', 'email', unique=True),
        Index('FamilyAccount_familyId_key', 'familyId', unique=True),
        Index('FamilyAccount_familyId_idx', 'familyId'),
        {'quote': True}
    )

class FamilyAccountRefreshToken(Base):
    __tablename__ = 'FamilyAccountRefreshToken'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    familyAccountId = Column('familyAccountId', UUID(as_uuid=True), ForeignKey('FamilyAccount.id', name='FamilyAccountRefreshToken_familyAccountId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=False, quote=True)
    hashedToken = Column('hashedToken', Text, nullable=False, quote=True)
    familyId = Column('familyId', UUID(as_uuid=True), nullable=False, default=uuid.uuid4, quote=True)
    replacedBy = Column('replacedBy', UUID(as_uuid=True), ForeignKey('FamilyAccountRefreshToken.id', name='FamilyAccountRefreshToken_replacedBy_fkey', ondelete='SET NULL'), nullable=True, quote=True)
    revokedAt = Column('revokedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    expiresAt = Column('expiresAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)

    familyAccount = relationship('FamilyAccount', foreign_keys=[familyAccountId])

    __table_args__ = (
        Index('FamilyAccountRefreshToken_hashedToken_key', 'hashedToken', unique=True),
        Index('FamilyAccountRefreshToken_familyAccountId_idx', 'familyAccountId'),
        Index('FamilyAccountRefreshToken_familyId_idx', 'familyId'),
        {'quote': True}
    )

class Appointment(Base):
    __tablename__ = 'Appointment'
    
    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patientId = Column('patientId', UUID(as_uuid=True), ForeignKey('Patient.id', name='Appointment_patientId_fkey', ondelete='RESTRICT', onupdate='CASCADE'), nullable=True, quote=True)
    doctorId = Column('doctorId', UUID(as_uuid=True), ForeignKey('User.id', name='Appointment_doctorId_fkey', ondelete='RESTRICT', onupdate='CASCADE'), nullable=True, quote=True)
    treatment = Column('treatment', Text, nullable=False)
    guestName = Column('guestName', Text, nullable=True, quote=True)
    guestPhone = Column('guestPhone', Text, nullable=True, quote=True)
    guestEmail = Column('guestEmail', Text, nullable=True, quote=True)
    idempotencyKey = Column('idempotencyKey', UUID(as_uuid=True), unique=True, nullable=True, quote=True)
    startsAt = Column('startsAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    category = Column('category', Enum(AppointmentCategory, name='AppointmentCategory', create_type=False), nullable=False, default=AppointmentCategory.GENERAL, server_default='GENERAL')
    parentAppointmentId = Column('parentAppointmentId', UUID(as_uuid=True), ForeignKey('Appointment.id', name='Appointment_parentAppointmentId_fkey', ondelete='SET NULL', onupdate='CASCADE'), nullable=True, quote=True)
    followUpNotes = Column('followUpNotes', Text, nullable=True, quote=True)
    
    patient = relationship('Patient', lazy='joined')
    notes = relationship('AppointmentNote', back_populates='appointment', order_by='AppointmentNote.createdAt.desc()')
    parentAppointment = relationship('Appointment', remote_side=[id], foreign_keys=[parentAppointmentId], back_populates='followUps', lazy='selectin')
    followUps = relationship('Appointment', back_populates='parentAppointment', foreign_keys=[parentAppointmentId], order_by='Appointment.startsAt.asc()', lazy='selectin')
    endsAt = Column('endsAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    status = Column('status', Enum(AppointmentStatus, name='AppointmentStatus', create_type=False), nullable=False)
    cancellationReason = Column('cancellationReason', Text, nullable=True, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    __table_args__ = (
        CheckConstraint('("endsAt" > "startsAt")', name='chk_appointment_times'),
        ExcludeConstraint(
            (text('"doctorId"'), '='),
            (text('tstzrange("startsAt", "endsAt")'), '&&'),
            where=text("status = ANY (ARRAY['REQUESTED'::\"AppointmentStatus\", 'CONFIRMED'::\"AppointmentStatus\"])"),
            name='no_overlapping_appointments',
            using='gist'
        ),
        ExcludeConstraint(
            (text('"patientId"'), '='),
            (text('tstzrange("startsAt", "endsAt")'), '&&'),
            where=text("status = ANY (ARRAY['REQUESTED'::\"AppointmentStatus\", 'CONFIRMED'::\"AppointmentStatus\"]) AND \"deletedAt\" IS NULL"),
            name='no_overlapping_patient_appointments',
            using='gist'
        ),
        Index('Appointment_category_idx', 'category'),
        Index('Appointment_parentAppointmentId_idx', 'parentAppointmentId'),
        {'quote': True}
    )

class AppointmentNote(Base):
    __tablename__ = 'AppointmentNote'
    
    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    appointmentId = Column('appointmentId', UUID(as_uuid=True), ForeignKey('Appointment.id', name='AppointmentNote_appointmentId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=False, quote=True)
    authorId = Column('authorId', UUID(as_uuid=True), ForeignKey('User.id', name='AppointmentNote_authorId_fkey', ondelete='RESTRICT', onupdate='CASCADE'), nullable=False, quote=True)
    note = Column('note', Text, nullable=False)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    appointment = relationship('Appointment', back_populates='notes')
    author = relationship('User', lazy='joined')

    __table_args__ = (
        Index('AppointmentNote_appointmentId_idx', 'appointmentId'),
        {'quote': True}
    )

class RefreshToken(Base):
    __tablename__ = 'RefreshToken'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column('userId', UUID(as_uuid=True), ForeignKey('User.id', name='RefreshToken_userId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=False, quote=True)
    hashedToken = Column('hashedToken', Text, nullable=False, quote=True)
    familyId = Column('familyId', UUID(as_uuid=True), nullable=False, default=uuid.uuid4, quote=True)
    replacedBy = Column('replacedBy', UUID(as_uuid=True), ForeignKey('RefreshToken.id', name='RefreshToken_replacedBy_fkey', ondelete='SET NULL'), nullable=True, quote=True)
    revokedAt = Column('revokedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    expiresAt = Column('expiresAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)

    __table_args__ = (
        Index('RefreshToken_hashedToken_key', 'hashedToken', unique=True),
        Index('RefreshToken_familyId_idx', 'familyId'),
        {'quote': True}
    )

class AuditLog(Base):
    __tablename__ = 'AuditLog'
    __table_args__ = {'quote': True}

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actorId = Column('actorId', UUID(as_uuid=True), nullable=True, quote=True)
    action = Column('action', Text, nullable=False)
    resourceType = Column('resourceType', Text, nullable=False, quote=True)
    resourceId = Column('resourceId', UUID(as_uuid=True), nullable=True, quote=True)
    result = Column('result', Enum(AuditResult, name='AuditResult', create_type=False), nullable=False)
    metadata_ = Column('metadata', JSONB, nullable=True)
    timestamp = Column('timestamp', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'))

class Lead(Base):
    __tablename__ = 'Lead'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column('name', Text, nullable=False)
    phone = Column('phone', Text, nullable=False)
    email = Column('email', Text, nullable=True)
    status = Column('status', Enum(LeadStatus, name='LeadStatus', create_type=False), nullable=False)
    priority = Column('priority', Enum(Priority, name='Priority', create_type=False), nullable=False, default=Priority.NORMAL)
    source = Column('source', Enum(Source, name='Source', create_type=False), nullable=False, default=Source.INQUIRY)
    desiredTreatment = Column('desiredTreatment', Text, nullable=True, quote=True)
    notes = Column('notes', Text, nullable=True)
    
    leadQualification = Column('leadQualification', Enum(LeadQualification, name='LeadQualification', create_type=False), nullable=False, default=LeadQualification.UNREVIEWED, server_default='UNREVIEWED', quote=True)
    negativeReason = Column('negativeReason', Text, nullable=True, quote=True)
    
    idempotencyKey = Column('idempotencyKey', UUID(as_uuid=True), nullable=True, quote=True)
    payloadFingerprint = Column('payloadFingerprint', Text, nullable=True, quote=True)
    
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    __table_args__ = (
        Index('Lead_phone_idx', 'phone'),
        Index('Lead_idempotencyKey_key', 'idempotencyKey', unique=True, postgresql_where=text('"idempotencyKey" IS NOT NULL')),
        {'quote': True}
    )

class Blog(Base):
    __tablename__ = 'Blog'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column('title', Text, nullable=False)
    metaTitle = Column('metaTitle', Text, nullable=True, quote=True)
    slug = Column('slug', Text, nullable=False)
    excerpt = Column('excerpt', Text, nullable=True)
    content = Column('content', Text, nullable=False)
    coverImage = Column('coverImage', Text, nullable=True, quote=True)
    coverImageUpdatedAt = Column('coverImageUpdatedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    imagePrompt = Column('imagePrompt', Text, nullable=True, quote=True)
    imagePromptDetails = Column('imagePromptDetails', JSONB, nullable=True, quote=True)
    imagePromptUpdatedAt = Column('imagePromptUpdatedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    category = Column('category', Text, nullable=True)
    tags = Column('tags', ARRAY(Text), nullable=True)
    authorId = Column('authorId', UUID(as_uuid=True), ForeignKey('User.id', name='Blog_authorId_fkey', ondelete='RESTRICT', onupdate='CASCADE'), nullable=False, quote=True)
    status = Column('status', Enum(BlogStatus, name='BlogStatus', create_type=False), nullable=False)
    publishedAt = Column('publishedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    scheduledAt = Column('scheduledAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    scheduledBy = Column('scheduledBy', UUID(as_uuid=True), ForeignKey('User.id', name='Blog_scheduledBy_fkey', ondelete='SET NULL', onupdate='CASCADE'), nullable=True, quote=True)
    publicationAttempts = Column('publicationAttempts', Integer, nullable=False, server_default=text('0'), quote=True)
    lastPublicationError = Column('lastPublicationError', Text, nullable=True, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    idempotencyKey = Column('idempotencyKey', Text, nullable=True, quote=True)

    __table_args__ = (
        Index('Blog_slug_key', 'slug', unique=True),
        Index('ix_Blog_status_scheduledAt', 'status', 'scheduledAt'),
        Index('Blog_authorId_idempotencyKey_key', 'authorId', 'idempotencyKey', unique=True, postgresql_where=text('"idempotencyKey" IS NOT NULL')),
        {'quote': True}
    )

class BlogIdempotency(Base):
    __tablename__ = 'BlogIdempotency'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    userId = Column('userId', UUID(as_uuid=True), ForeignKey('User.id', name='BlogIdempotency_userId_fkey', ondelete='CASCADE'), nullable=False, quote=True)
    endpoint = Column('endpoint', Text, nullable=False)
    key = Column('key', Text, nullable=False)
    payloadHash = Column('payloadHash', Text, nullable=False, quote=True)
    blogId = Column('blogId', UUID(as_uuid=True), ForeignKey('Blog.id', name='BlogIdempotency_blogId_fkey', ondelete='SET NULL'), nullable=True, quote=True)
    responsePayload = Column('responsePayload', JSONB, nullable=True, quote=True)
    status = Column('status', Text, nullable=False, server_default=text("'PENDING'"))
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)

    __table_args__ = (
        Index('ix_BlogIdempotency_user_endpoint_key', 'userId', 'endpoint', 'key', unique=True),
        {'quote': True}
    )


class CoverImageGenerationRequest(Base):
    __tablename__ = 'CoverImageGenerationRequest'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    blogId = Column(
        'blogId',
        UUID(as_uuid=True),
        ForeignKey('Blog.id', name='CoverImageGenerationRequest_blogId_fkey', ondelete='RESTRICT', onupdate='CASCADE'),
        nullable=False,
        quote=True,
    )
    requestedByUserId = Column(
        'requestedByUserId',
        UUID(as_uuid=True),
        ForeignKey('User.id', name='CoverImageGenerationRequest_requestedByUserId_fkey', ondelete='RESTRICT', onupdate='CASCADE'),
        nullable=False,
        quote=True,
    )
    status = Column('status', Text, nullable=False, default='PENDING_SUBMISSION')
    studioIntegrationId = Column('studioIntegrationId', Text, nullable=True, quote=True)
    studioRequestId = Column('studioRequestId', Text, nullable=True, quote=True)
    studioImageId = Column('studioImageId', Text, nullable=True, quote=True)
    promptSha256 = Column('promptSha256', Text, nullable=False, quote=True)
    style = Column('style', Text, nullable=False, default='Commercial Photography')
    aspectRatio = Column('aspectRatio', Text, nullable=False, default='16:9', quote=True)
    deliveredCoverImageUrl = Column('deliveredCoverImageUrl', Text, nullable=True, quote=True)
    failureCode = Column('failureCode', Text, nullable=True, quote=True)
    failureMessage = Column('failureMessage', Text, nullable=True, quote=True)
    rejectionReason = Column('rejectionReason', Text, nullable=True, quote=True)
    cancelReason = Column('cancelReason', Text, nullable=True, quote=True)
    submittedAt = Column('submittedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    completedAt = Column('completedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    cancelledAt = Column('cancelledAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)

    __table_args__ = (
        Index(
            'uq_cover_image_req_one_active_per_blog',
            'blogId',
            unique=True,
            postgresql_where=text("status IN ('PENDING_SUBMISSION', 'PENDING_APPROVAL', 'QUEUED', 'PROCESSING', 'CANCELLING')"),
        ),
        Index(
            'uq_cover_image_req_studio_request_id',
            'studioRequestId',
            unique=True,
            postgresql_where=text('"studioRequestId" IS NOT NULL'),
        ),
        Index('ix_CoverImageGenerationRequest_blogId_createdAt', 'blogId', 'createdAt'),
        Index('ix_CoverImageGenerationRequest_status', 'status'),
        {'quote': True},
    )


class CoverImageUploadTicket(Base):
    __tablename__ = 'CoverImageUploadTicket'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    requestId = Column(
        'requestId',
        UUID(as_uuid=True),
        ForeignKey('CoverImageGenerationRequest.id', name='CoverImageUploadTicket_requestId_fkey', ondelete='CASCADE', onupdate='CASCADE'),
        nullable=False,
        quote=True,
    )
    blogId = Column(
        'blogId',
        UUID(as_uuid=True),
        ForeignKey('Blog.id', name='CoverImageUploadTicket_blogId_fkey', ondelete='RESTRICT', onupdate='CASCADE'),
        nullable=False,
        quote=True,
    )
    studioIntegrationId = Column('studioIntegrationId', Text, nullable=False, quote=True)
    studioRequestId = Column('studioRequestId', Text, nullable=False, quote=True)
    tokenHash = Column('tokenHash', Text, nullable=False, quote=True)
    status = Column('status', Text, nullable=False, default='ACTIVE')
    expiresAt = Column('expiresAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    usedAt = Column('usedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    revokedAt = Column('revokedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    uploadedSha256 = Column('uploadedSha256', Text, nullable=True, quote=True)
    uploadedBytes = Column('uploadedBytes', Integer, nullable=True, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)

    __table_args__ = (
        Index('uq_CoverImageUploadTicket_tokenHash', 'tokenHash', unique=True),
        Index('ix_CoverImageUploadTicket_requestId_status', 'requestId', 'status'),
        Index('ix_CoverImageUploadTicket_blogId', 'blogId'),
        {'quote': True},
    )


class CoverImageDeliveryNonce(Base):
    __tablename__ = 'CoverImageDeliveryNonce'

    nonceHash = Column('nonceHash', Text, primary_key=True, quote=True)
    integrationId = Column('integrationId', Text, nullable=False, quote=True)
    expiresAt = Column('expiresAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)

    __table_args__ = (
        Index('ix_CoverImageDeliveryNonce_expiresAt', 'expiresAt'),
        {'quote': True},
    )


class ImageStudioCallbackCredential(Base):
    """
    Kush Dental-issued API authentication credentials and delivery-signing secrets
    used by Image Generator Studio when calling Kush Dental's GET upload-ticket,
    PUT upload, and POST status callback endpoints.

    - keyHash stores HMAC-SHA256 of the raw API key (never plaintext).
    - signingSecretEnc stores AES-256-GCM ciphertext of the delivery-signing secret (never plaintext).
    """
    __tablename__ = 'ImageStudioCallbackCredential'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    label = Column('label', Text, nullable=False, default='Image Generator Studio')
    keyPrefix = Column('keyPrefix', Text, nullable=False, quote=True)
    keyHash = Column('keyHash', Text, nullable=False, quote=True)
    signingSecretEnc = Column('signingSecretEnc', Text, nullable=False, quote=True)
    signingSecretFingerprint = Column('signingSecretFingerprint', Text, nullable=False, quote=True)
    status = Column('status', Text, nullable=False, default='ACTIVE')
    createdByUserId = Column(
        'createdByUserId',
        UUID(as_uuid=True),
        ForeignKey('User.id', name='ImageStudioCallbackCredential_createdByUserId_fkey', ondelete='SET NULL', onupdate='CASCADE'),
        nullable=True,
        quote=True,
    )
    revokedByUserId = Column(
        'revokedByUserId',
        UUID(as_uuid=True),
        ForeignKey('User.id', name='ImageStudioCallbackCredential_revokedByUserId_fkey', ondelete='SET NULL', onupdate='CASCADE'),
        nullable=True,
        quote=True,
    )
    revokeReason = Column('revokeReason', Text, nullable=True, quote=True)
    rotatedFromId = Column(
        'rotatedFromId',
        UUID(as_uuid=True),
        ForeignKey('ImageStudioCallbackCredential.id', name='ImageStudioCallbackCredential_rotatedFromId_fkey', ondelete='SET NULL', onupdate='CASCADE'),
        nullable=True,
        quote=True,
    )
    expiresAt = Column('expiresAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    lastUsedAt = Column('lastUsedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    revokedAt = Column('revokedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    __table_args__ = (
        Index('uq_ImageStudioCallbackCredential_keyPrefix', 'keyPrefix', unique=True),
        Index('ix_ImageStudioCallbackCredential_status', 'status'),
        {'quote': True},
    )


class ImageStudioOutboundCredential(Base):
    """
    Kush Dental-generated and Kush Dental-owned outbound API keys (kdg_live_*)
    used by Kush Dental to authenticate outgoing generation requests to Image
    Generator Studio.

    - Plaintext key is displayed ONLY ONCE upon issuance or rotation.
    - keyHash stores domain-separated HMAC-SHA256 hash for integrity verification.
    - apiKeyEnc stores domain-separated AES-256-GCM ciphertext strictly for Kush
      Dental's server-side outbound HTTP requests to Studio (never returned in API responses).
    - Image Generator Studio stores ONLY a salted hash of this key and never generates it.
    """
    __tablename__ = 'ImageStudioOutboundCredential'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    label = Column('label', Text, nullable=False, default='Image Generator Studio Outbound')
    keyPrefix = Column('keyPrefix', Text, nullable=False, quote=True)
    keyHash = Column('keyHash', Text, nullable=False, quote=True)
    apiKeyEnc = Column('apiKeyEnc', Text, nullable=False, quote=True)
    status = Column('status', Text, nullable=False, default='STAGED')
    createdByUserId = Column(
        'createdByUserId',
        UUID(as_uuid=True),
        ForeignKey('User.id', name='ImageStudioOutboundCredential_createdByUserId_fkey', ondelete='SET NULL', onupdate='CASCADE'),
        nullable=True,
        quote=True,
    )
    activatedByUserId = Column(
        'activatedByUserId',
        UUID(as_uuid=True),
        ForeignKey('User.id', name='ImageStudioOutboundCredential_activatedByUserId_fkey', ondelete='SET NULL', onupdate='CASCADE'),
        nullable=True,
        quote=True,
    )
    revokedByUserId = Column(
        'revokedByUserId',
        UUID(as_uuid=True),
        ForeignKey('User.id', name='ImageStudioOutboundCredential_revokedByUserId_fkey', ondelete='SET NULL', onupdate='CASCADE'),
        nullable=True,
        quote=True,
    )
    revokeReason = Column('revokeReason', Text, nullable=True, quote=True)
    rotatedFromId = Column(
        'rotatedFromId',
        UUID(as_uuid=True),
        ForeignKey('ImageStudioOutboundCredential.id', name='ImageStudioOutboundCredential_rotatedFromId_fkey', ondelete='SET NULL', onupdate='CASCADE'),
        nullable=True,
        quote=True,
    )
    expiresAt = Column('expiresAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    lastUsedAt = Column('lastUsedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    activatedAt = Column('activatedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    revokedAt = Column('revokedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    __table_args__ = (
        Index('uq_ImageStudioOutboundCredential_keyPrefix', 'keyPrefix', unique=True),
        Index('ix_ImageStudioOutboundCredential_status', 'status'),
        {'quote': True},
    )


class ImageStudioClientConfig(Base):
    """
    Singleton encrypted storage for Kush Dental's outbound Image Generator Studio
    connection settings (Studio Base URL + Studio-issued igk_live_* API key).
    Allows Clinic Owners (DOCTOR / ADMIN) to configure and rotate the Studio key
    from the Kush Dental portal without SSH or .env edits.
    """
    __tablename__ = 'ImageStudioClientConfig'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    singletonKey = Column('singletonKey', Text, nullable=False, server_default=text("'default'"), quote=True)
    studioBaseUrl = Column('studioBaseUrl', Text, nullable=True, quote=True)
    studioApiKeyEnc = Column('studioApiKeyEnc', Text, nullable=True, quote=True)
    studioApiKeyPrefix = Column('studioApiKeyPrefix', Text, nullable=True, quote=True)
    updatedByUserId = Column(
        'updatedByUserId',
        UUID(as_uuid=True),
        ForeignKey('User.id', name='ImageStudioClientConfig_updatedByUserId_fkey', ondelete='SET NULL', onupdate='CASCADE'),
        nullable=True,
        quote=True,
    )
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)

    __table_args__ = (
        Index('uq_ImageStudioClientConfig_singletonKey', 'singletonKey', unique=True),
        {'quote': True},
    )

class ContactStatus(enum.Enum):
    OPEN = 'OPEN'
    IN_PROGRESS = 'IN_PROGRESS'
    CONTACTED = 'CONTACTED'
    COMPLETED = 'COMPLETED'
    NO_RESPONSE = 'NO_RESPONSE'
    CANCELLED = 'CANCELLED'

class Contact(Base):
    __tablename__ = 'Contact'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patientId = Column('patientId', UUID(as_uuid=True), ForeignKey('Patient.id', name='Contact_patientId_fkey', ondelete='RESTRICT', onupdate='CASCADE'), nullable=True, quote=True)
    leadId = Column('leadId', UUID(as_uuid=True), ForeignKey('Lead.id', name='Contact_leadId_fkey', ondelete='RESTRICT', onupdate='CASCADE'), nullable=True, quote=True)
    appointmentId = Column('appointmentId', UUID(as_uuid=True), ForeignKey('Appointment.id', name='Contact_appointmentId_fkey', ondelete='RESTRICT', onupdate='CASCADE'), nullable=True, quote=True)
    
    status = Column('status', Enum(ContactStatus, name='ContactStatus', create_type=False), nullable=False, default=ContactStatus.OPEN)
    priority = Column('priority', Enum(Priority, name='Priority', create_type=False), nullable=False, default=Priority.NORMAL)
    source = Column('source', Enum(Source, name='Source', create_type=False), nullable=False, default=Source.INQUIRY)
    notes = Column('notes', Text, nullable=True)
    outcome = Column('outcome', Text, nullable=True)
    
    nextFollowUpAt = Column('nextFollowUpAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    __table_args__ = (
        Index('Contact_status_idx', 'status'),
        Index('Contact_patientId_idx', 'patientId'),
        Index('Contact_leadId_key', 'leadId', unique=True, postgresql_where=text('"leadId" IS NOT NULL')),
        CheckConstraint('"patientId" IS NOT NULL OR "leadId" IS NOT NULL OR "appointmentId" IS NOT NULL', name='chk_contact_has_relation'),
        {'quote': True}
    )

class OutboxEvent(Base):
    __tablename__ = 'OutboxEvent'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    eventType = Column('eventType', Text, nullable=False)
    aggregateId = Column('aggregateId', Text, nullable=False, quote=True)
    idempotencyKey = Column('idempotencyKey', UUID(as_uuid=True), nullable=True, quote=True)
    payload = Column('payload', JSONB, nullable=False)
    status = Column('status', Enum(OutboxStatus, name='OutboxStatus', create_type=False), nullable=False, default=OutboxStatus.PENDING)
    attemptCount = Column('attemptCount', Integer, nullable=False, default=0, quote=True)
    nextAttemptAt = Column('nextAttemptAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)
    celeryTaskId = Column('celeryTaskId', Text, nullable=True, quote=True)
    lastError = Column('lastError', Text, nullable=True, quote=True)
    
    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, quote=True)
    processedAt = Column('processedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    __table_args__ = (
        Index('OutboxEvent_status_idx', 'status'),
        Index('OutboxEvent_idempotencyKey_key', 'idempotencyKey', unique=True, postgresql_where=text('"idempotencyKey" IS NOT NULL')),
        {'quote': True}
    )

class Notification(Base):
    __tablename__ = 'Notification'

    id = Column('id', UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    recipientId = Column('recipientId', UUID(as_uuid=True), ForeignKey('User.id', name='Notification_recipientId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=True, quote=True)
    patientId = Column('patientId', UUID(as_uuid=True), ForeignKey('Patient.id', name='Notification_patientId_fkey', ondelete='CASCADE', onupdate='CASCADE'), nullable=True, quote=True)
    type = Column('type', Enum(NotificationType, name='NotificationType', create_type=False), nullable=False)
    priority = Column('priority', Enum(Priority, name='Priority', create_type=False), nullable=False, default=Priority.NORMAL)
    title = Column('title', Text, nullable=False)
    message = Column('message', Text, nullable=False)
    link = Column('link', Text, nullable=True)

    isRead = Column('isRead', Boolean, nullable=False, server_default=text('false'), quote=True)
    readAt = Column('readAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    isDismissed = Column('isDismissed', Boolean, nullable=False, server_default=text('false'), quote=True)
    dismissedAt = Column('dismissedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    idempotencyKey = Column('idempotencyKey', Text, nullable=True, quote=True)
    entityType = Column('entityType', Text, nullable=True, quote=True)
    entityId = Column('entityId', UUID(as_uuid=True), nullable=True, quote=True)

    createdAt = Column('createdAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    updatedAt = Column('updatedAt', TIMESTAMP(timezone=True, precision=3), nullable=False, server_default=text('CURRENT_TIMESTAMP'), quote=True)
    deletedAt = Column('deletedAt', TIMESTAMP(timezone=True, precision=3), nullable=True, quote=True)

    recipient = relationship('User', foreign_keys=[recipientId])
    patient = relationship('Patient', foreign_keys=[patientId])

    __table_args__ = (
        Index('Notification_recipientId_idx', 'recipientId'),
        Index('Notification_patientId_idx', 'patientId'),
        Index('Notification_isRead_idx', 'isRead'),
        Index('Notification_priority_idx', 'priority'),
        Index('Notification_type_idx', 'type'),
        Index('Notification_createdAt_idx', 'createdAt'),
        Index('Notification_idempotencyKey_key', 'idempotencyKey', unique=True, postgresql_where=text('"idempotencyKey" IS NOT NULL')),
        {'quote': True}
    )
