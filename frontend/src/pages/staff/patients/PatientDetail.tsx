import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Phone, Mail, Calendar, Clock, ChevronRight, Loader2, AlertCircle, Edit3, CheckCircle2, Trash2, ShieldCheck, UserCheck, Lock, Unlock } from 'lucide-react';
import { apiClient } from '../../../lib/apiClient';
import { formatDate, formatTime, formatDateTime } from '../../../lib/formatters';
import { FamilyRelationshipCard, type FamilyGroup } from './FamilyRelationshipCard';
import { EditPatientModal, type EditablePatient } from '../../../components/modals/EditPatientModal';
import { isManualDeleteEnabled } from '../../../lib/features';
import { DeleteConfirmModal } from '../../../components/modals/DeleteConfirmModal';

export interface AccountStatus {
  status: 'NOT_ACTIVATED' | 'ACTIVE' | 'ATTENTION_REQUIRED' | 'DEACTIVATED';
  email?: string | null;
  loginEmail?: string | null;
  phone?: string | null;
  familyId?: string | null;
  isHead?: boolean;
  mustChangePassword?: boolean;
  createdAt?: string | null;
  reason?: string | null;
  message?: string | null;
}

interface Patient {
  id: string;
  displayId?: string;
  fullName: string;
  phone: string;
  email?: string | null;
  familyId?: string | null;
  isFamilyHead?: boolean;
}

interface Appointment {
  id: string;
  treatment: string;
  startsAt: string;
  endsAt: string;
  status: string;
  doctorId?: string;
}

interface AppointmentListResponse {
  data: Appointment[];
  total: number;
  skip: number;
  limit: number;
}

export const PatientDetail = () => {  // Formatting handled by imported global utilities
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  
  const [patient, setPatient] = useState<Patient | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [family, setFamily] = useState<FamilyGroup | null>(null);
  const [isFamilyLoading, setIsFamilyLoading] = useState(false);
  
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [updateBanner, setUpdateBanner] = useState<string | null>(null);
  
  // Temporary Manual Delete State - Patient
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Temporary Manual Delete State - Appointment
  const [aptToDelete, setAptToDelete] = useState<Appointment | null>(null);
  const [isAptDeleteModalOpen, setIsAptDeleteModalOpen] = useState(false);
  const [isAptDeleting, setIsAptDeleting] = useState(false);
  const [aptDeleteError, setAptDeleteError] = useState<string | null>(null);

  // Patient Portal Account State
  const [accountStatus, setAccountStatus] = useState<AccountStatus | null>(null);
  const [isActivatingAccount, setIsActivatingAccount] = useState(false);
  const [isTogglingAccount, setIsTogglingAccount] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);

  const handleDeletePatient = async () => {
    if (!patient?.id) return;
    try {
      setIsDeleting(true);
      setDeleteError(null);
      await apiClient(`/api/v1/patients/${patient.id}`, { method: 'DELETE' });
      navigate('/staff/patients');
    } catch (err: any) {
      if (err.status === 409) {
        setDeleteError(err.details?.detail || 'Cannot delete patient: this record has active or confirmed appointments. Please cancel or delete the appointments first.');
      } else {
        setDeleteError(err.details?.detail || err.message || 'Failed to delete patient');
      }
      setIsDeleting(false);
    }
  };

  const handleDeleteAppointment = async () => {
    if (!aptToDelete) return;
    try {
      setIsAptDeleting(true);
      setAptDeleteError(null);
      await apiClient(`/api/v1/appointments/${aptToDelete.id}`, { method: 'DELETE' });
      setAppointments(prev => prev.filter(a => a.id !== aptToDelete.id));
      setIsAptDeleteModalOpen(false);
      setAptToDelete(null);
    } catch (err: any) {
      setAptDeleteError(err.details?.detail || err.message || 'Failed to delete appointment');
    } finally {
      setIsAptDeleting(false);
    }
  };
  
  const LIMIT = 5;

  const handlePatientUpdated = (updated: EditablePatient) => {
    setPatient((prev) =>
      prev
        ? {
            ...prev,
            fullName: updated.fullName,
            phone: updated.phone,
            email: updated.email,
          }
        : null
    );
    setUpdateBanner('Patient demographics updated successfully.');
    setTimeout(() => {
      setUpdateBanner(null);
    }, 4000);
  };

  const fetchPatientData = async () => {
    setIsLoading(true);
    setError(null);
    setFamily(null);
    try {
      const p = await apiClient<Patient>(`/api/v1/patients/${id}`);
      setPatient(p);
      
      const response = await apiClient<AppointmentListResponse>(`/api/v1/appointments?patientId=${id}&orderDesc=true&limit=${LIMIT}`);
      setAppointments(response.data);
      if (response.data.length < LIMIT) {
        setHasMore(false);
      }

      if (p.familyId) {
        setIsFamilyLoading(true);
        try {
          const fam = await apiClient<FamilyGroup>(`/api/v1/patients/${id}/family`);
          setFamily(fam);
        } catch (famErr) {
          console.warn('Failed to load family relationship:', famErr);
        } finally {
          setIsFamilyLoading(false);
        }
      }

      // Fetch patient portal account status
      try {
        const acc = await apiClient<AccountStatus>(`/api/v1/patients/${id}/account`);
        setAccountStatus(acc);
      } catch (accErr) {
        console.warn('Failed to load portal account status:', accErr);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load patient details');
    } finally {
      setIsLoading(false);
    }
  };

  const handleActivateAccount = async () => {
    if (!patient?.id) return;
    try {
      setIsActivatingAccount(true);
      setAccountError(null);
      setAccountSuccess(null);
      const res = await apiClient<{ success: boolean; email: string; message: string }>(
        `/api/v1/patients/${patient.id}/activate-account`,
        { method: 'POST' }
      );
      setAccountStatus(prev => prev ? { ...prev, status: 'ACTIVE', email: res.email } : null);
      setAccountSuccess(`Portal account activated! Login ID: ${res.email}. Initial password: Phone without +91.`);
    } catch (err: any) {
      const detail = err.details?.detail;
      const msg = typeof detail === 'string' ? detail : (detail?.message || err.message || 'Failed to activate portal account');
      setAccountError(msg);
    } finally {
      setIsActivatingAccount(false);
    }
  };

  const handleToggleAccount = async (action: 'deactivate' | 'reactivate') => {
    if (!patient?.id) return;
    try {
      setIsTogglingAccount(true);
      setAccountError(null);
      setAccountSuccess(null);
      await apiClient(`/api/v1/patients/${patient.id}/${action}-account`, { method: 'POST' });
      const nextStatus = action === 'deactivate' ? 'DEACTIVATED' : 'ACTIVE';
      setAccountStatus(prev => prev ? { ...prev, status: nextStatus } : null);
      setAccountSuccess(action === 'deactivate' ? 'Portal account deactivated.' : 'Portal account reactivated.');
    } catch (err: any) {
      setAccountError(err.details?.detail || err.message || `Failed to ${action} account`);
    } finally {
      setIsTogglingAccount(false);
    }
  };

  useEffect(() => {
    if (id) {
      fetchPatientData();
    }
  }, [id]);

  const loadMoreAppointments = async () => {
    if (isLoadingMore || !hasMore) return;
    
    setIsLoadingMore(true);
    try {
      const skip = appointments.length;
      const response = await apiClient<AppointmentListResponse>(`/api/v1/appointments?patientId=${id}&orderDesc=true&skip=${skip}&limit=${LIMIT}`);
      
      if (response.data.length > 0) {
        setAppointments(prev => [...prev, ...response.data]);
      }
      if (response.data.length < LIMIT) {
        setHasMore(false);
      }
    } catch (err: any) {
      console.error('Failed to load more appointments:', err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-[#DCA51B]" />
      </div>
    );
  }

  if (error || !patient) {
    return (
      <div className="bg-red-50 text-red-700 p-6 rounded-2xl border border-red-200 flex items-start space-x-3">
        <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
        <div>
          <h3 className="text-sm font-semibold">Error Loading Patient</h3>
          <p className="mt-1 text-sm">{error || 'Patient not found'}</p>
          <button 
            onClick={() => navigate('/staff/patients')}
            className="mt-4 text-xs font-bold uppercase tracking-wider text-red-700 hover:text-red-800"
          >
            &larr; Back to Patients
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      <div>
        <button 
          onClick={() => navigate('/staff/patients')}
          className="inline-flex items-center text-sm font-medium text-zinc-500 hover:text-zinc-900 mb-2 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Back to Directory
        </button>
      </div>

      {updateBanner && (
        <div className="flex items-center gap-2 p-3.5 sm:p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 flex-shrink-0" />
          <span>{updateBanner}</span>
        </div>
      )}

      <div className="bg-white shadow-sm rounded-2xl overflow-hidden border border-[#E8E2D5]">
        <div className="p-6 sm:p-8 bg-gradient-to-r from-[#FAF3E0]/60 to-transparent">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center space-x-5 min-w-0">
              <div className="h-16 w-16 bg-gradient-to-br from-[#E5B22D] to-[#B8871B] rounded-2xl flex items-center justify-center flex-shrink-0 text-[#141518] text-2xl font-bold shadow-md">
                {patient.fullName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-bold text-zinc-900 tracking-tight truncate">{patient.fullName}</h1>
                  <button
                    type="button"
                    onClick={() => setIsEditOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider text-zinc-700 bg-white hover:bg-[#FAF3E0] border border-[#E2DACB] hover:border-[#DCA51B] transition-all cursor-pointer shadow-2xs active:scale-95"
                    title="Edit patient demographics"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#8C6B14]" />
                    <span>Edit</span>
                  </button>
                  {isManualDeleteEnabled() && (
                    <button
                      type="button"
                      onClick={() => setIsDeleteModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider text-rose-600 bg-white hover:bg-rose-50 border border-rose-200 hover:border-rose-300 transition-all cursor-pointer shadow-2xs active:scale-95"
                      title="Delete patient"
                      aria-label="Delete patient"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-col sm:flex-row sm:space-x-6 space-y-2 sm:space-y-0 text-sm text-zinc-500">
                  <a href={`tel:${patient.phone}`} className="flex items-center hover:text-[#8C6B14] transition-colors">
                    <Phone className="w-4 h-4 mr-1.5 text-zinc-400" />
                    {patient.phone}
                  </a>
                  {patient.email && (
                    <a href={`mailto:${patient.email}`} className="flex items-center hover:text-[#8C6B14] transition-colors">
                      <Mail className="w-4 h-4 mr-1.5 text-zinc-400" />
                      {patient.email}
                    </a>
                  )}
                </div>
              </div>
            </div>

            <FamilyRelationshipCard
              currentPatientId={patient.id}
              isFamilyHead={patient.isFamilyHead}
              familyId={patient.familyId}
              family={family}
              isLoading={isFamilyLoading}
              onNavigateToHead={(headId) => navigate(`/staff/patients/${headId}`)}
            />
          </div>
        </div>
        
        <div className="border-t border-[#E8E2D5]">
          <dl className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E8E2D5]">
            <div className="px-6 py-5">
              <dt className="text-xs font-bold uppercase tracking-wider text-zinc-400">Patient ID</dt>
              <dd className="mt-1 text-xs font-mono text-zinc-700 break-all">{patient.displayId || patient.id}</dd>
            </div>
            <div className="px-6 py-5">
              <dt className="text-xs font-bold uppercase tracking-wider text-zinc-400">Total Appointments</dt>
              <dd className="mt-1 text-2xl font-bold text-zinc-900">{appointments.length}{hasMore ? '+' : ''}</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Account Management Card */}
      <div data-testid="patient-portal-account-card" className="bg-white shadow-sm rounded-2xl overflow-hidden border border-[#E8E2D5]">
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="p-2.5 rounded-2xl bg-[#DCA51B]/15 text-[#8C6B14] border border-[#DCA51B]/30 flex-shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-base font-bold text-zinc-900">Patient Portal Account</h3>
                {accountStatus?.status === 'ACTIVE' && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Active
                  </span>
                )}
                {accountStatus?.status === 'NOT_ACTIVATED' && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-zinc-100 text-zinc-600 border border-zinc-200">
                    Not Activated
                  </span>
                )}
                {accountStatus?.status === 'ATTENTION_REQUIRED' && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
                    Attention Required
                  </span>
                )}
                {accountStatus?.status === 'DEACTIVATED' && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
                    Deactivated
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                {accountStatus?.status === 'ACTIVE' && `Login Email: ${accountStatus.email || accountStatus.loginEmail || patient.email || 'N/A'}`}
                {accountStatus?.status === 'NOT_ACTIVATED' && "Patient does not yet have active portal access. Activate to grant portal credentials."}
                {accountStatus?.status === 'ATTENTION_REQUIRED' && (accountStatus.reason || accountStatus.message || "Please update patient demographics to enable portal access.")}
                {accountStatus?.status === 'DEACTIVATED' && "Account is deactivated. Patient cannot log in."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-shrink-0">
            {accountStatus?.status === 'NOT_ACTIVATED' && (
              <button
                type="button"
                data-testid="activate-account-btn"
                onClick={handleActivateAccount}
                disabled={isActivatingAccount}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] shadow-sm hover:shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {isActivatingAccount ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                <span>Activate Account</span>
              </button>
            )}

            {accountStatus?.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => handleToggleAccount('deactivate')}
                disabled={isTogglingAccount}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider text-rose-600 bg-white hover:bg-rose-50 border border-rose-200 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isTogglingAccount ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                <span>Deactivate Access</span>
              </button>
            )}

            {accountStatus?.status === 'DEACTIVATED' && (
              <button
                type="button"
                onClick={() => handleToggleAccount('reactivate')}
                disabled={isTogglingAccount}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider text-emerald-700 bg-white hover:bg-emerald-50 border border-emerald-200 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isTogglingAccount ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlock className="w-3.5 h-3.5" />}
                <span>Reactivate Access</span>
              </button>
            )}
          </div>
        </div>

        {/* Account Messages / Notices */}
        {accountError && (
          <div className="p-3.5 mx-6 mb-5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-700 text-xs">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{accountError}</span>
          </div>
        )}
        {accountSuccess && (
          <div className="p-3.5 mx-6 mb-5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2 text-emerald-800 text-xs">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{accountSuccess}</span>
          </div>
        )}
      </div>

      <div className="mt-8">
        <h2 className="text-xl font-bold text-zinc-900 tracking-tight mb-4">Appointment History</h2>
        
        {appointments.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-sm border border-[#E8E2D5] p-8 text-center">
            <Calendar className="mx-auto h-12 w-12 text-zinc-300 mb-3" />
            <h3 className="text-sm font-semibold text-zinc-800">No appointments</h3>
            <p className="mt-1 text-sm text-zinc-500">This patient hasn't booked any appointments yet.</p>
          </div>
        ) : (
          <div className="bg-white shadow-sm overflow-hidden rounded-2xl border border-[#E8E2D5]">
            <ul role="list" className="divide-y divide-[#E8E2D5]">
              {appointments.map((apt) => {
                return (
                  <li key={apt.id}>
                    <button
                      onClick={() => navigate(`/staff/appointments/${apt.id}`)}
                      className="block w-full text-left transition-all duration-150 hover:bg-[#1A1D25] border-l-2 border-l-transparent hover:border-l-[#DCA51B] group cursor-pointer"
                    >
                      <div className="px-5 py-4 sm:px-6 flex items-center justify-between">
                        <div className="flex flex-col sm:flex-row sm:items-center w-full min-w-0 pr-4">
                          <div className="flex items-center w-48 flex-shrink-0">
                            <div className="flex-shrink-0 bg-[#FAF3E0] border border-[#DCA51B]/30 p-2 rounded-xl mr-3.5">
                              <Calendar className="h-4 w-4 text-[#8C6B14]" />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-zinc-900">
                                {formatDate(apt.startsAt)}
                              </p>
                              <p className="text-xs text-zinc-500 flex items-center mt-0.5">
                                <Clock className="w-3 h-3 mr-1 text-zinc-400" />
                                {formatTime(apt.startsAt)}
                              </p>
                            </div>
                          </div>
                          <div className="mt-2 sm:mt-0 sm:ml-4 flex-1 min-w-0">
                            <p className="text-sm font-semibold text-zinc-900 truncate">
                              {apt.treatment}
                            </p>
                            <div className="mt-1 flex items-center">
                              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold uppercase tracking-wider border
                                ${apt.status === 'SCHEDULED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 
                                  apt.status === 'COMPLETED' ? 'bg-zinc-100 text-zinc-700 border-zinc-200' :
                                  apt.status === 'CANCELLED' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                                  'bg-[#FAF3E0] text-[#8C6B14] border-[#DCA51B]/40'}`}>
                                {apt.status.toLowerCase()}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {isManualDeleteEnabled() && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAptToDelete(apt);
                                setIsAptDeleteModalOpen(true);
                              }}
                              className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Delete appointment"
                              aria-label="Delete appointment"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                          <ChevronRight className="h-5 w-5 text-zinc-400" />
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
            
            {hasMore && (
              <div className="px-4 py-3.5 border-t border-[#E8E2D5] bg-[#FAF7F2]/50 text-center">
                <button
                  onClick={loadMoreAppointments}
                  disabled={isLoadingMore}
                  className="text-xs font-bold uppercase tracking-wider text-[#8C6B14] hover:text-[#B8871B] transition-colors disabled:opacity-50"
                >
                  {isLoadingMore ? 'Loading...' : 'Load more appointments'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {patient && (
        <EditPatientModal
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          patient={patient}
          onPatientUpdated={handlePatientUpdated}
        />
      )}

      {isManualDeleteEnabled() && (
        <>
          <DeleteConfirmModal
            isOpen={isDeleteModalOpen}
            title="Delete This Record?"
            recordType="Patient Profile"
            recordContext={[
              { label: 'Patient Name', value: patient?.fullName || 'Unknown' },
              { label: 'Phone', value: patient?.phone || 'N/A' },
              { label: 'Patient ID', value: patient?.displayId || patient?.id }
            ]}
            relationshipWarning="Deleting this patient will soft-delete their profile and unlink any family head relationships. Deletion will be rejected if active or scheduled appointments exist."
            isDeleting={isDeleting}
            error={deleteError}
            onConfirm={handleDeletePatient}
            onCancel={() => {
              setIsDeleteModalOpen(false);
              setDeleteError(null);
            }}
          />

          <DeleteConfirmModal
            isOpen={isAptDeleteModalOpen}
            title="Delete This Record?"
            recordType="Appointment"
            recordContext={[
              { label: 'Treatment', value: aptToDelete?.treatment || 'General Visit' },
              { label: 'Date & Time', value: aptToDelete?.startsAt ? formatDateTime(aptToDelete.startsAt) : 'N/A' },
              { label: 'Reference ID', value: aptToDelete?.id }
            ]}
            relationshipWarning="Deleting this appointment will unlink any associated inquiry and remove clinical notes attached specifically to this visit. The patient profile will remain intact."
            isDeleting={isAptDeleting}
            error={aptDeleteError}
            onConfirm={handleDeleteAppointment}
            onCancel={() => {
              setIsAptDeleteModalOpen(false);
              setAptToDelete(null);
              setAptDeleteError(null);
            }}
          />
        </>
      )}
    </div>
  );
};
