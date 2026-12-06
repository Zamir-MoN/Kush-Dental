import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiClient } from '../../../lib/apiClient';
import { Phone, Calendar, Clock, ArrowLeft, CheckCircle2, FileText, Loader2, AlertCircle, Trash2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { formatDateTime } from '../../../lib/formatters';
import { FamilyConfirmationModal } from '../../../components/modals/FamilyConfirmationModal';
import type { FamilyConfirmationData } from '../../../components/modals/FamilyConfirmationModal';
import { useConfirm } from '../../../context/DialogContext';

interface ContactResponse {
  id: string;
  status: string;
  notes: string | null;
  outcome: string | null;
  nextFollowUpAt: string | null;
  createdAt: string;
  priority: string;
  source: string;
  patient: { id: string; fullName: string; phone: string } | null;
  lead: { id: string; name?: string; phone?: string; email?: string; notes?: string; status: string; desiredTreatment: string | null } | null;
  appointment: { id: string; status: string; startsAt: string } | null;
}

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  OPEN: ['OPEN', 'IN_PROGRESS', 'CONTACTED', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['IN_PROGRESS', 'CONTACTED', 'COMPLETED', 'NO_RESPONSE', 'CANCELLED'],
  CONTACTED: ['CONTACTED', 'COMPLETED', 'NO_RESPONSE', 'IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['COMPLETED'],
  NO_RESPONSE: ['NO_RESPONSE'],
  CANCELLED: ['CANCELLED'],
};

const TERMINAL_STATES = ['COMPLETED', 'NO_RESPONSE', 'CANCELLED'];

interface ContactDetailProps {
  isUrgentQueue?: boolean;
}

export const ContactDetail = ({ isUrgentQueue = false }: ContactDetailProps) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const [contact, setContact] = useState<ContactResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const { user } = useAuth();
  const [isDeleting, setIsDeleting] = useState(false);
  const [isConverting, setIsConverting] = useState(false);

  // Family Confirmation State
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [familyModalData, setFamilyModalData] = useState<FamilyConfirmationData | null>(null);
  const [familyModalError, setFamilyModalError] = useState<string | null>(null);
  const [confirmingFamily, setConfirmingFamily] = useState(false);

  // Form State
  const [status, setStatus] = useState('');
  const [notes, setNotes] = useState('');
  const [outcome, setOutcome] = useState('');
  const [nextFollowUpAt, setNextFollowUpAt] = useState('');

  useEffect(() => {
    const fetchContact = async () => {
      try {
        setIsLoading(true);
        const res = await apiClient<ContactResponse>(`/api/v1/contacts/${id}`);
        setContact(res);
        setStatus(res.status);
        setNotes(res.notes || '');
        setOutcome(res.outcome || '');
        if (res.nextFollowUpAt) {
          const date = new Date(res.nextFollowUpAt);
          date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
          setNextFollowUpAt(date.toISOString().slice(0, 16));
        }
      } catch (err) {
        setError('Failed to load contact details.');
      } finally {
        setIsLoading(false);
      }
    };
    if (id) fetchContact();
  }, [id]);

  const isUrgent = isUrgentQueue || contact?.priority === 'URGENT' || contact?.source === 'URGENT_VISIT';

  const navigateToAppointmentBooking = (patient: { id: string; fullName: string; phone: string; email?: string }) => {
    navigate(`/staff/appointments/new?patientId=${patient.id}&category=URGENT_VISIT&contactId=${id}`, {
      state: {
        prefill: {
          patientId: patient.id,
          patient: patient,
          category: 'URGENT_VISIT',
          treatment: contact?.lead?.desiredTreatment || 'Urgent Dental Care',
          contactId: id,
        }
      }
    });
  };

  const handleConvertLead = async () => {
    if (!contact?.lead?.id) return;
    try {
      setIsConverting(true);
      setError(null);
      setSuccessMsg(null);
      await apiClient(`/api/v1/leads/${contact.lead.id}/convert`, { method: 'POST' });
      const res = await apiClient<ContactResponse>(`/api/v1/contacts/${id}`);
      setContact(res);
      setStatus(res.status);
      setSuccessMsg('Lead successfully converted to Patient.');
    } catch (err: any) {
      if (err.status === 409) {
        const detail = err.details?.detail;
        if (detail && detail.code === "EXISTING_FAMILY_FOUND") {
          setFamilyModalData(detail);
          setFamilyModalError(null);
          setShowFamilyModal(true);
          return;
        }
        if (detail && detail.code === "AMBIGUOUS_LEGACY_FAMILY") {
          setError(detail.message || 'Multiple historical records share this phone number. Please review existing patients.');
          return;
        }
        if (detail && detail.code === "PATIENT_ALREADY_EXISTS") {
          setError(detail.message || 'Patient already exists with this phone number and name.');
          return;
        }
      }
      setError(err.message || 'Failed to convert lead');
    } finally {
      setIsConverting(false);
    }
  };

  const handleCreateAppointment = async () => {
    if (contact?.patient) {
      navigateToAppointmentBooking(contact.patient);
      return;
    }

    if (contact?.lead?.id) {
      try {
        setIsConverting(true);
        setError(null);
        setSuccessMsg(null);
        await apiClient(`/api/v1/leads/${contact.lead.id}/convert`, { method: 'POST' });
        const res = await apiClient<ContactResponse>(`/api/v1/contacts/${id}`);
        setContact(res);
        setStatus(res.status);
        if (res.patient) {
          navigateToAppointmentBooking(res.patient);
        } else {
          setError('Patient conversion succeeded, but patient record could not be loaded.');
        }
      } catch (err: any) {
        if (err.status === 409) {
          const detail = err.details?.detail;
          if (detail && detail.code === "EXISTING_FAMILY_FOUND") {
            setFamilyModalData(detail);
            setFamilyModalError(null);
            setShowFamilyModal(true);
            return;
          }
          if (detail && detail.code === "AMBIGUOUS_LEGACY_FAMILY") {
            setError(detail.message || 'Multiple historical records share this phone number. Please review existing patients.');
            return;
          }
          if (detail && detail.code === "PATIENT_ALREADY_EXISTS") {
            setError(detail.message || 'Patient already exists with this phone number and name.');
            return;
          }
        }
        setError(err.message || 'Failed to convert lead to patient before booking');
      } finally {
        setIsConverting(false);
      }
    }
  };

  const handleConfirmFamilyAddition = async () => {
    if (!contact?.lead?.id || !familyModalData) return;
    try {
      setConfirmingFamily(true);
      setFamilyModalError(null);
      await apiClient(`/api/v1/leads/${contact.lead.id}/convert`, {
        method: 'POST',
        data: {
          confirmExistingFamily: true,
          familyId: familyModalData.familyId
        }
      });
      const res = await apiClient<ContactResponse>(`/api/v1/contacts/${id}`);
      setContact(res);
      setStatus(res.status);
      setShowFamilyModal(false);
      setSuccessMsg('Lead successfully converted and added to existing family.');
      if (res.patient) {
        navigateToAppointmentBooking(res.patient);
      }
    } catch (err: any) {
      setFamilyModalError(err.details?.detail || err.message || 'Failed to add patient to family');
    } finally {
      setConfirmingFamily(false);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    try {
      setIsSaving(true);
      setError(null);
      setSuccessMsg(null);
      
      const trimmedOutcome = outcome.trim();
      
      // Validation for terminal state outcome
      if (status !== contact?.status && TERMINAL_STATES.includes(status) && !trimmedOutcome) {
        setError(`Outcome is required when marking request as ${status === 'CANCELLED' ? 'Cancelled (reason)' : 'Completed'}.`);
        setIsSaving(false);
        return;
      }

      // 1. Status update if changed
      if (status !== contact?.status) {
        await apiClient(`/api/v1/contacts/${id}/status`, {
          method: 'PATCH',
          data: { status, outcome: trimmedOutcome || null }
        });
      }
      
      // 2. Generic update
      const isTerminal = TERMINAL_STATES.includes(status);
      const updateData: any = {
        notes: notes.trim() || null,
        outcome: trimmedOutcome || null,
      };
      if (!isUrgent) {
        updateData.nextFollowUpAt = isTerminal ? null : (nextFollowUpAt ? new Date(nextFollowUpAt).toISOString() : null);
      }

      const res = await apiClient<ContactResponse>(`/api/v1/contacts/${id}`, {
        method: 'PATCH',
        data: updateData,
      });

      setContact(res);
      setStatus(res.status);
      setNotes(res.notes || '');
      setOutcome(res.outcome || '');
      if (!isUrgent && res.nextFollowUpAt) {
        const date = new Date(res.nextFollowUpAt);
        date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
        setNextFollowUpAt(date.toISOString().slice(0, 16));
      } else if (!isUrgent) {
        setNextFollowUpAt('');
      }
      
      setSuccessMsg(isUrgent ? 'Urgent request updated successfully.' : 'Follow-up updated successfully.');
    } catch (err: any) {
      const msg = typeof err.details?.detail === 'string'
        ? err.details.detail
        : (err.message || 'Failed to update follow-up');
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: 'Delete Follow-up',
      message: 'Are you sure you want to soft-delete this follow-up record?',
      confirmText: 'Delete Follow-up',
      variant: 'danger',
    });
    if (!ok) {
      return;
    }
    try {
      setIsDeleting(true);
      await apiClient(`/api/v1/contacts/${id}`, { method: 'DELETE' });
      navigate('/staff/contacts');
    } catch (err: any) {
      setError(err.message || 'Failed to delete follow-up');
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="w-8 h-8 animate-spin text-[#DCA51B]" />
      </div>
    );
  }

  if (error && !contact) {
    return (
      <div className="bg-red-50 text-red-600 p-6 rounded-xl flex items-start">
        <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 mr-3" />
        <div>
          <h3 className="text-sm font-medium">Error Loading Follow-up</h3>
          <p className="mt-1 text-sm">{error}</p>
          <button onClick={() => navigate('/staff/contacts')} className="mt-4 text-sm font-medium text-red-700 hover:text-red-800">
            ← Back to Contacts
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6 max-w-4xl mx-auto pb-12">
      <button
        onClick={() => navigate(isUrgent ? '/staff/appointments?tab=urgent-requests' : '/staff/contacts')}
        className="group flex items-center text-xs sm:text-sm font-semibold text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 mr-1 transition-transform group-hover:-translate-x-0.5" />
        Back to {isUrgent ? 'Pending Requests' : 'List'}
      </button>

      {successMsg && (
        <div className="bg-emerald-50 text-emerald-700 p-3.5 sm:p-4 rounded-xl flex items-center border border-emerald-200 text-xs sm:text-sm shadow-2xs">
          <CheckCircle2 className="w-5 h-5 mr-2 text-emerald-600 animate-bounce" />
          {successMsg}
        </div>
      )}

      {error && contact && (
        <div className="bg-red-50 text-red-600 p-3.5 sm:p-4 rounded-xl flex items-center border border-red-200 text-xs sm:text-sm shadow-2xs">
          <AlertCircle className="w-5 h-5 mr-2" />
          {error}
        </div>
      )}

      <div className="bg-white shadow-xs rounded-2xl border border-[#E8E2D5] overflow-hidden">
        {/* Header section with patient info */}
        <div className="p-4 sm:p-6 bg-gradient-to-r from-[#FAF3E0]/50 to-transparent border-b border-[#E8E2D5]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="h-12 w-12 sm:h-16 sm:w-16 bg-gradient-to-br from-[#E5B22D] to-[#B8871B] rounded-2xl flex items-center justify-center text-[#141518] text-xl sm:text-2xl font-bold shadow-xs">
                {(contact?.patient?.fullName || contact?.lead?.name || 'U').charAt(0).toUpperCase()}
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 tracking-tight flex items-center gap-2">
                  {contact?.patient?.fullName || contact?.lead?.name || 'Unknown Patient'}
                  {contact?.priority === 'URGENT' && (
                    <span className="px-2 py-1 bg-red-100 text-red-800 text-[10px] font-bold rounded uppercase tracking-wider border border-red-200 ml-2">
                      Urgent Priority
                    </span>
                  )}
                </h1>
                <div className="mt-0.5 sm:mt-1 flex space-x-6 text-xs sm:text-sm text-zinc-500">
                  <a href={`tel:${contact?.patient?.phone || contact?.lead?.phone}`} className="group flex items-center hover:text-[#8C6B14] transition-colors">
                    <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-1.5 text-zinc-400 group-hover:text-[#DCA51B] transition-colors" />
                    {contact?.patient?.phone || contact?.lead?.phone || 'N/A'}
                  </a>
                  {contact?.source === 'URGENT_VISIT' && (
                    <span className="flex items-center text-red-700/80 font-medium">
                      Source: Urgent Visit Request
                    </span>
                  )}
                  {(!contact?.patient && contact?.lead?.email) && (
                    <span className="flex items-center text-zinc-500 font-medium">
                      Email: {contact.lead.email}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              {!contact?.patient && contact?.lead && (
                <button
                  onClick={handleConvertLead}
                  disabled={isConverting}
                  className="flex items-center px-4 py-2 text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-xl shadow-xs hover:shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-75"
                >
                  {isConverting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                  Convert Lead to Patient
                </button>
              )}
              <button
                onClick={handleCreateAppointment}
                disabled={isConverting}
                className="flex items-center px-4 py-2 text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] rounded-xl shadow-xs hover:shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-75"
              >
                {isConverting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Calendar className="w-4 h-4 mr-2" />}
                Create Appointment
              </button>
              {!isUrgent && user?.role === 'DOCTOR' && (
                <button
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="flex items-center px-3.5 sm:px-4 py-2 text-xs font-bold uppercase tracking-wider text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl transition-all border border-rose-200 disabled:opacity-50 cursor-pointer active:scale-95"
                >
                  {isDeleting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
                  Delete Follow-up
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
            {/* Left Column: Form Controls */}
            <div className="space-y-4 sm:space-y-5">
              <h3 className="text-sm sm:text-base font-bold text-zinc-900 border-b border-[#E8E2D5] pb-2">
                {isUrgent ? 'Urgent Request Details' : 'Follow-up Details'}
              </h3>
              
              <div>
                <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  disabled={contact ? TERMINAL_STATES.includes(contact.status) : false}
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-xs sm:text-sm text-zinc-900 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] disabled:bg-zinc-100 disabled:text-zinc-500 transition-all cursor-pointer font-medium"
                >
                  {contact && ALLOWED_TRANSITIONS[contact.status]?.includes('OPEN') && <option value="OPEN">Open</option>}
                  {contact && ALLOWED_TRANSITIONS[contact.status]?.includes('IN_PROGRESS') && <option value="IN_PROGRESS">In Progress</option>}
                  {contact && ALLOWED_TRANSITIONS[contact.status]?.includes('CONTACTED') && <option value="CONTACTED">Contacted</option>}
                  {contact && ALLOWED_TRANSITIONS[contact.status]?.includes('COMPLETED') && <option value="COMPLETED">Completed</option>}
                  {contact && ALLOWED_TRANSITIONS[contact.status]?.includes('NO_RESPONSE') && <option value="NO_RESPONSE">No Response</option>}
                  {contact && ALLOWED_TRANSITIONS[contact.status]?.includes('CANCELLED') && <option value="CANCELLED">Cancelled</option>}
                </select>
              </div>

              {!isUrgent && (
                <div>
                  <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">Next Follow-up At</label>
                  <input
                    type="datetime-local"
                    value={nextFollowUpAt}
                    onChange={(e) => setNextFollowUpAt(e.target.value)}
                    disabled={TERMINAL_STATES.includes(status)}
                    className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-sm text-zinc-900 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] disabled:bg-zinc-100 transition-all"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">Internal Notes</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-sm text-zinc-900 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
                  placeholder="Notes from call or message..."
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">Outcome</label>
                <textarea
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  rows={2}
                  className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-sm text-zinc-900 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
                  placeholder="Final resolution..."
                />
              </div>

              <div className="pt-2">
                <button
                  onClick={handleSave}
                  disabled={isSaving}
                  className="group w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] font-bold rounded-xl shadow-xs hover:shadow-md transition-all disabled:opacity-50 active:scale-95 cursor-pointer"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : (
                    <CheckCircle2 size={16} className="transition-transform duration-300 group-hover:scale-125" />
                  )}
                  <span>{isUrgent ? 'Save Request' : 'Save Follow-up'}</span>
                </button>
              </div>
            </div>

            {/* Right Column: References */}
            <div className="space-y-4 sm:space-y-6">
              <h3 className="text-sm sm:text-base font-bold text-zinc-900 border-b border-[#E8E2D5] pb-2">Related Information</h3>
              
              {contact?.lead && (
                <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#E2DACB] group">
                  <h4 className="text-xs font-bold text-zinc-700 uppercase tracking-wider mb-2 flex items-center">
                    <FileText className="w-4 h-4 mr-1.5 text-[#DCA51B] transition-transform group-hover:scale-110" /> Initial Lead Enquiry
                  </h4>
                  <dl className="space-y-2 text-xs sm:text-sm">
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">Status</dt>
                      <dd className="font-semibold text-zinc-900">{contact.lead.status}</dd>
                    </div>
                    {contact.lead.desiredTreatment && (
                      <div className="flex justify-between">
                        <dt className="text-zinc-500">Treatment</dt>
                        <dd className="font-semibold text-zinc-900">{contact.lead.desiredTreatment}</dd>
                      </div>
                    )}
                    {contact.lead.notes && (
                      <div className="flex flex-col mt-2 pt-2 border-t border-[#E2DACB]/50">
                        <dt className="text-zinc-500 mb-1">Problem Description</dt>
                        <dd className="font-medium text-zinc-800 whitespace-pre-wrap">{contact.lead.notes}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              )}

              {contact?.appointment && (
                <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#E2DACB] group">
                  <h4 className="text-xs font-bold text-zinc-700 uppercase tracking-wider mb-2 flex items-center">
                    <Calendar className="w-4 h-4 mr-1.5 text-[#DCA51B] anim-icon-pulse" /> Related Appointment
                  </h4>
                  <dl className="space-y-2 text-xs sm:text-sm">
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">Status</dt>
                      <dd className="font-semibold text-zinc-900">{contact.appointment.status}</dd>
                    </div>
                    <div className="flex justify-between items-center">
                      <dt className="text-zinc-500">Scheduled For</dt>
                      <dd className="font-bold text-[#8C6B14] flex items-center bg-[#FAF3E0] border border-[#DCA51B]/30 px-2.5 py-1 rounded-lg text-xs">
                        <Clock className="w-3.5 h-3.5 mr-1 text-[#DCA51B] anim-icon-float" />
                        {formatDateTime(contact.appointment.startsAt)}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <FamilyConfirmationModal
        isOpen={showFamilyModal}
        data={familyModalData}
        isLoading={confirmingFamily}
        error={familyModalError}
        onConfirm={handleConfirmFamilyAddition}
        onCancel={() => {
          setShowFamilyModal(false);
          setFamilyModalError(null);
        }}
      />
    </div>
  );
};
