import React, { useState, useEffect } from 'react';
import { Link, useParams, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Edit2, AlertCircle, CheckCircle, Ban, RefreshCw, XCircle, Clock, CheckCircle2, Loader2, UserPlus } from 'lucide-react';
import { apiClient } from '../../../lib/apiClient';
import { AppointmentForm } from './AppointmentForm';
import { formatDate, formatTime, formatDateTime } from '../../../lib/formatters';
import { FamilyConfirmationModal } from '../../../components/modals/FamilyConfirmationModal';
import type { FamilyConfirmationData } from '../../../components/modals/FamilyConfirmationModal';
import { useConfirm } from '../../../context/DialogContext';

interface AppointmentDetailProps {
  isDoctor: boolean;
}

export const AppointmentDetail: React.FC<AppointmentDetailProps> = ({ isDoctor }) => {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new';
  const location = useLocation();
  const navigate = useNavigate();
  const { confirm } = useConfirm();

  const [appointment, setAppointment] = useState<any>(null);
  const [loading, setLoading] = useState(!isNew);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>((location.state as any)?.successMsg || null);

  useEffect(() => {
    if ((location.state as any)?.successMsg) {
      window.history.replaceState({}, document.title);
    }
  }, [location]);
  const [isEditing, setIsEditing] = useState(isNew);
  const [statusLoading, setStatusLoading] = useState(false);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [isAssigning, setIsAssigning] = useState(false);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Family conversion state
  const [isConverting, setIsConverting] = useState(false);
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [familyModalData, setFamilyModalData] = useState<FamilyConfirmationData | null>(null);
  const [familyModalError, setFamilyModalError] = useState<string | null>(null);
  const [confirmingFamily, setConfirmingFamily] = useState(false);

  useEffect(() => {
    if (isNew) return;
    const fetchAppointment = async () => {
      try {
        setLoading(true);
        const data = await apiClient<any>(`/api/v1/appointments/${id}`);
        setAppointment(data);
      } catch (err: any) {
        setError(err.details?.detail || err.message || 'Failed to load appointment');
      } finally {
        setLoading(false);
      }
    };
    
    const fetchDoctors = async () => {
      try {
        const data = await apiClient<any[]>('/api/v1/appointments/doctors');
        setDoctors(data);
      } catch (err) {
        console.error('Failed to load doctors');
      }
    };

    fetchAppointment();
    fetchDoctors();
  }, [id, isNew]);

  const handleAssignDoctor = async () => {
    if (!selectedDoctorId) return;
    try {
      setStatusLoading(true);
      setError(null);
      const data = await apiClient<any>(`/api/v1/appointments/${id}`, {
        method: 'PATCH',
        data: { doctorId: selectedDoctorId }
      });
      setAppointment(data);
      setIsAssigning(false);
    } catch (err: any) {
      setError(err.details?.detail || err.message || 'Failed to assign doctor');
    } finally {
      setStatusLoading(false);
    }
  };

  const handleStatusUpdate = async (status: string) => {
    const ok = await confirm({
      title: 'Update Appointment Status',
      message: `Are you sure you want to change the status to ${status}?`,
      confirmText: 'Update Status',
      variant: status === 'CANCELLED' ? 'danger' : 'info',
    });
    if (!ok) return;
    try {
      setStatusLoading(true);
      setError(null);
      const data = await apiClient<any>(`/api/v1/appointments/${id}/status`, {
        method: 'PATCH',
        data: { status }
      });
      setAppointment(data);
    } catch (err: any) {
      if (err.status === 403) {
        setError('You do not have permission to perform this status transition.');
      } else {
        setError(err.details?.detail || err.message || 'Failed to update status');
      }
    } finally {
      setStatusLoading(false);
    }
  };

  const submitCancel = async () => {
    const reason = cancelReason.trim();
    if (!reason) return;
    try {
      setStatusLoading(true);
      setError(null);
      const data = await apiClient<any>(`/api/v1/appointments/${id}/status`, {
        method: 'PATCH',
        data: { status: 'CANCELLED', cancellationReason: reason }
      });
      setAppointment(data);
      setShowCancelModal(false);
      setCancelReason('');
    } catch (err: any) {
      if (err.status === 403) {
        setError('You do not have permission to perform this status transition.');
      } else {
        setError(err.details?.detail || err.message || 'Failed to cancel appointment');
      }
    } finally {
      setStatusLoading(false);
    }
  };

  const [isAddingNote, setIsAddingNote] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [noteLoading, setNoteLoading] = useState(false);

  const handleAddNote = async () => {
    if (!newNote.trim()) return;
    try {
      setNoteLoading(true);
      setError(null);
      const data = await apiClient<any>(`/api/v1/appointments/${id}/notes`, {
        method: 'POST',
        data: { note: newNote.trim() }
      });
      setAppointment((prev: any) => ({
        ...prev,
        notes: [data, ...(prev.notes || [])]
      }));
      setNewNote('');
      setIsAddingNote(false);
      setSuccessMsg('Internal note saved successfully');
    } catch (err: any) {
      setError(err.details?.detail || err.message || 'Failed to add internal note');
    } finally {
      setNoteLoading(false);
    }
  };

  const handleConvertGuestToPatient = async (confirmAddToFamily: boolean = false, familyId?: string) => {
    if (!appointment || !appointment.id) return;
    try {
      setIsConverting(true);
      setError(null);
      setFamilyModalError(null);

      const res = await apiClient<any>(`/api/v1/appointments/${appointment.id}/convert`, {
        method: 'POST',
        data: {
          confirmAddToFamily,
          familyId,
        },
      });

      setSuccessMsg(res.message || 'Guest converted to patient successfully.');
      setShowFamilyModal(false);
      setFamilyModalData(null);
      const refreshed = await apiClient<any>(`/api/v1/appointments/${appointment.id}`);
      setAppointment(refreshed);
    } catch (err: any) {
      const errorDetail = err.details?.detail || err.details;
      if (err.status === 409) {
        if (errorDetail?.code === 'EXISTING_FAMILY_FOUND') {
          setFamilyModalData({
            targetType: 'appointment',
            targetId: appointment.id,
            familyHeadName: errorDetail.familyHeadName || 'Existing Family Head',
            patientName: appointment.guestName || errorDetail.patientName || '',
            phone: appointment.guestPhone || errorDetail.phone || '',
            familyId: errorDetail.familyId,
          });
          setShowFamilyModal(true);
          return;
        } else if (errorDetail?.code === 'AMBIGUOUS_LEGACY_FAMILY') {
          setError(errorDetail.message || 'Multiple existing patient profiles share this phone number. Please review manually before converting.');
          return;
        } else if (errorDetail?.code === 'PATIENT_ALREADY_EXISTS') {
          setError(errorDetail.message || 'A patient with this name and phone number already exists.');
          return;
        }
      }
      setError(errorDetail?.message || errorDetail || err.message || 'Failed to convert guest to patient');
    } finally {
      setIsConverting(false);
    }
  };

  const handleConfirmFamilyAddition = async () => {
    if (!familyModalData) return;
    setConfirmingFamily(true);
    setFamilyModalError(null);
    try {
      const res = await apiClient<any>(`/api/v1/appointments/${familyModalData.targetId}/convert`, {
        method: 'POST',
        data: {
          confirmAddToFamily: true,
          familyId: familyModalData.familyId,
        },
      });
      setShowFamilyModal(false);
      setFamilyModalData(null);
      setSuccessMsg(res.message || 'Guest converted to patient and linked to family successfully.');
      const refreshed = await apiClient<any>(`/api/v1/appointments/${appointment.id}`);
      setAppointment(refreshed);
    } catch (err: any) {
      const errorDetail = err.details?.detail || err.details;
      setFamilyModalError(errorDetail?.message || errorDetail || err.message || 'Failed to link patient to existing family');
    } finally {
      setConfirmingFamily(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'REQUESTED': return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'CONFIRMED': return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'CANCELLED': return 'bg-rose-50 text-rose-800 border-rose-200';
      case 'COMPLETED': return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'NO_SHOW': return 'bg-stone-100 text-stone-700 border-stone-200';
      default: return 'bg-stone-100 text-stone-700 border-stone-200';
    }
  };

  const getCategoryBadge = (category?: string) => {
    switch (category) {
      case 'URGENT_VISIT':
        return {
          label: 'Urgent Visit',
          classes: 'bg-red-50 text-red-700 border-red-200'
        };
      case 'FOLLOW_UP':
        return {
          label: 'Follow-up',
          classes: 'bg-purple-50 text-purple-700 border-purple-200'
        };
      case 'GENERAL':
      default:
        return {
          label: 'General',
          classes: 'bg-blue-50 text-blue-700 border-blue-200'
        };
    }
  };

  if (loading) return <div className="p-12 text-center text-zinc-400">Loading appointment details...</div>;
  if (!appointment && !isNew) return <div className="p-12 text-center text-rose-400">{error || 'Appointment not found'}</div>;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-4">
          <Link to="/staff/appointments" className="p-2.5 bg-[#FAF7F2] rounded-2xl shadow-[3px_3px_7px_#E5DFD3,-3px_-3px_7px_#FFFFFF] border border-white/80 text-slate-700 hover:text-[#7C3AED] hover:shadow-[5px_5px_12px_#DCD5C7,-5px_-5px_12px_#FFFFFF] transition-all">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-800 tracking-tight">
              {isNew ? 'New Appointment' : 'Appointment Details'}
            </h1>
            {!isNew && (
              <p className="text-xs font-mono text-slate-500 mt-0.5">
                ID: {appointment.id}
              </p>
            )}
          </div>
        </div>
        
        {!isNew && !isEditing && (
          <button
            onClick={() => setIsEditing(true)}
            className="inline-flex items-center px-4 py-2 border border-white/80 rounded-2xl shadow-[3px_3px_7px_#E5DFD3,-3px_-3px_7px_#FFFFFF] text-xs font-bold uppercase tracking-wider text-slate-700 bg-[#FAF7F2] hover:bg-white hover:text-[#7C3AED] hover:shadow-[5px_5px_12px_#DCD5C7,-5px_-5px_12px_#FFFFFF] transition-all cursor-pointer"
          >
            <Edit2 size={14} className="mr-2 text-[#DC95FF]" />
            Edit / Reschedule
          </button>
        )}
      </div>

      {successMsg && !isEditing && (
        <div className="bg-emerald-950/40 text-emerald-300 p-4 rounded-xl flex items-start border border-emerald-500/30 text-sm mb-4">
          <CheckCircle2 className="w-5 h-5 mr-2 flex-shrink-0 mt-0.5 text-emerald-400" />
          <p>{successMsg}</p>
        </div>
      )}

      {error && !isEditing && (
        <div className="bg-rose-950/40 text-rose-300 p-4 rounded-xl flex items-start border border-rose-500/30 text-sm mb-4">
          <AlertCircle className="w-5 h-5 mr-2 flex-shrink-0 mt-0.5 text-rose-400" />
          <p>{error}</p>
        </div>
      )}

      {isEditing || isNew ? (
        <AppointmentForm 
          isDoctor={isDoctor}
          appointment={appointment}
          onSuccess={(apt) => {
            if (isNew) {
               navigate(`/staff/appointments`, { state: { successMsg: 'Appointment booked successfully' } });
               return;
            }
            setAppointment(apt);
            setIsEditing(false);
          }}
          onCancel={!isNew ? () => setIsEditing(false) : undefined}
        />
      ) : (
        <div className="bg-[#FAF7F2] shadow-[8px_8px_18px_#E5DFD3,-8px_-8px_18px_#FFFFFF] rounded-3xl border border-white/85 p-6 sm:p-8 space-y-8">
          <div className="flex flex-col sm:flex-row justify-between gap-6 pb-6 border-b border-[#E8E2D5]/70">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Category & Status</h2>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center px-3 py-1 rounded-lg text-xs font-bold uppercase tracking-wider border ${getCategoryBadge(appointment.category).classes}`}>
                  {getCategoryBadge(appointment.category).label}
                </span>
                <span className={`inline-flex items-center px-3 py-1 rounded-lg text-xs font-bold uppercase tracking-wider border ${getStatusColor(appointment.status)}`}>
                  {appointment.status}
                </span>
              </div>
              {appointment.status === 'CANCELLED' && appointment.cancellationReason && (
                <div className="mt-4 p-3 bg-rose-950/20 border border-rose-500/20 rounded-xl">
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-rose-500/70 mb-1">Cancellation Reason</h3>
                  <p className="text-sm text-zinc-300">{appointment.cancellationReason}</p>
                </div>
              )}
            </div>
            
            <div className="flex flex-wrap gap-2.5">
              {appointment.status === 'REQUESTED' && (
                <>
                  <button
                    onClick={() => handleStatusUpdate('CONFIRMED')}
                    disabled={statusLoading}
                    className="inline-flex items-center px-4 py-2.5 border border-emerald-400 text-xs font-bold uppercase tracking-wider rounded-xl shadow-[3px_3px_7px_#E5DFD3,-3px_-3px_7px_#FFFFFF] text-emerald-800 bg-[#ECFDF5] hover:bg-[#D1FAE5] hover:shadow-[5px_5px_12px_#DCD5C7,-5px_-5px_12px_#FFFFFF] hover:-translate-y-0.5 active:shadow-[inset_2px_2px_4px_#A7F3D0] disabled:opacity-40 transition-all cursor-pointer"
                  >
                    <CheckCircle size={15} className="mr-1.5 text-emerald-600" /> Confirm
                  </button>
                  <button
                    onClick={() => { setError(null); setShowCancelModal(true); }}
                    disabled={statusLoading}
                    className="inline-flex items-center px-4 py-2.5 border border-rose-400 text-xs font-bold uppercase tracking-wider rounded-xl shadow-[3px_3px_7px_#E5DFD3,-3px_-3px_7px_#FFFFFF] text-rose-800 bg-[#FFF1F2] hover:bg-[#FFE4E6] hover:shadow-[5px_5px_12px_#DCD5C7,-5px_-5px_12px_#FFFFFF] hover:-translate-y-0.5 active:shadow-[inset_2px_2px_4px_#FECDD3] disabled:opacity-40 transition-all cursor-pointer"
                  >
                    <Ban size={15} className="mr-1.5 text-rose-600" /> Cancel
                  </button>
                </>
              )}

              {appointment.status === 'COMPLETED' && (
                <button
                  onClick={() => navigate(`/staff/appointments/${appointment.id}/follow-up`)}
                  className="inline-flex items-center px-4 py-2.5 border border-[#DC95FF]/60 text-xs font-bold uppercase tracking-wider rounded-xl shadow-[3px_3px_8px_rgba(220,149,255,0.4),-3px_-3px_8px_#FFFFFF] text-[#3B0764] bg-gradient-to-r from-[#DC95FF] to-[#FFF4BF] hover:shadow-[5px_5px_14px_rgba(220,149,255,0.5),-5px_-5px_14px_#FFFFFF] hover:-translate-y-0.5 active:scale-95 transition-all cursor-pointer"
                >
                  <Clock size={15} className="mr-1.5 text-[#581C87]" /> Schedule Follow-up
                </button>
              )}
              
              {isDoctor && appointment.status !== 'COMPLETED' && appointment.status !== 'CANCELLED' && (
                <>
                  <button
                    onClick={() => handleStatusUpdate('COMPLETED')}
                    disabled={statusLoading}
                    className="inline-flex items-center px-4 py-2.5 border border-blue-300 text-xs font-bold uppercase tracking-wider rounded-xl shadow-[3px_3px_7px_#E5DFD3,-3px_-3px_7px_#FFFFFF] text-blue-800 bg-[#EFF6FF] hover:bg-[#DBEAFE] hover:shadow-[5px_5px_12px_#DCD5C7,-5px_-5px_12px_#FFFFFF] disabled:opacity-40 transition-all cursor-pointer"
                  >
                    <RefreshCw size={15} className="mr-1.5 text-blue-600" /> Complete
                  </button>
                  <button
                    onClick={() => handleStatusUpdate('NO_SHOW')}
                    disabled={statusLoading}
                    className="inline-flex items-center px-4 py-2.5 border border-amber-300 text-xs font-bold uppercase tracking-wider rounded-xl shadow-[3px_3px_7px_#E5DFD3,-3px_-3px_7px_#FFFFFF] text-amber-800 bg-[#FFFBEB] hover:bg-[#FEF3C7] hover:shadow-[5px_5px_12px_#DCD5C7,-5px_-5px_12px_#FFFFFF] disabled:opacity-40 transition-all cursor-pointer"
                  >
                    <XCircle size={15} className="mr-1.5 text-amber-600" /> No Show
                  </button>
                </>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            
            {/* Card 1: Requested At (FIND-17) */}
            <div className="sm:col-span-2 p-3.5 sm:p-4 rounded-2xl bg-[#FAF7F2] border border-white/90 shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF] flex items-center gap-3.5">
              <div className="bg-[#FAF7F2] shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-white/70 p-2.5 rounded-xl flex items-center justify-center text-[#B8871B] shrink-0">
                <Clock size={20} className="text-[#B8871B]" />
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">Requested At</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-800">{formatDateTime(appointment.createdAt)}</dd>
              </div>
            </div>

            {/* Card 2: Appointment (FIND-17) */}
            <div className="sm:col-span-2 p-4 sm:p-5 rounded-2xl bg-[#FAF7F2] border border-white/90 shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF]">
              <dt className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Appointment</dt>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="text-[10px] uppercase text-slate-400 font-bold mb-1">Date</div>
                  <dd className="text-sm font-semibold text-slate-800">{formatDate(appointment.startsAt)}</dd>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-400 font-bold mb-1">Requested Time</div>
                  <dd className="text-sm font-semibold text-slate-800">{formatTime(appointment.startsAt)}</dd>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-400 font-bold mb-1">Treatment</div>
                  <dd className="text-sm font-bold text-slate-900">{appointment.treatment}</dd>
                </div>
              </div>
            </div>

            {/* Card 3: Patient (FIND-17) */}
            {appointment.patientId ? (
              <div className="sm:col-span-1 p-4 sm:p-5 rounded-2xl bg-[#FAF7F2] border border-white/90 shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF]">
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Patient</dt>
                <dd className="text-sm font-bold text-slate-900 mb-1">
                  {appointment.patient?.fullName || 'Unknown'}
                </dd>
                <div className="text-xs font-mono text-slate-500">
                  ID: {appointment.patient?.displayId || appointment.patientId.substring(0,8)}
                </div>
              </div>
            ) : (
              <div className="sm:col-span-1 p-4 sm:p-5 rounded-2xl bg-[#FFFBEB] border border-amber-300/80 shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF] flex flex-col justify-between">
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2">Guest Request (No Patient)</dt>
                  <dd className="text-sm font-bold text-slate-900 break-words mb-2">
                    {appointment.guestName || 'Unknown'}
                  </dd>
                  <div className="text-xs text-slate-600 space-y-1 mb-4">
                    <div><span className="text-amber-800/80 font-medium">Phone:</span> {appointment.guestPhone || 'N/A'}</div>
                    <div><span className="text-amber-800/80 font-medium">Email:</span> {appointment.guestEmail || 'N/A'}</div>
                  </div>
                </div>
                <div>
                  <button
                    onClick={() => handleConvertGuestToPatient(false)}
                    disabled={isConverting}
                    className="inline-flex items-center justify-center w-full px-3 py-2 bg-[#DCA51B] hover:bg-[#F5C242] text-slate-900 font-bold text-xs rounded-xl shadow-[2px_2px_5px_#E5DFD3] transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isConverting ? (
                      <>
                        <Loader2 size={14} className="animate-spin mr-1.5" />
                        Converting...
                      </>
                    ) : (
                      <>
                        <UserPlus size={14} className="mr-1.5" />
                        Convert to Patient
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Card 4: Doctor (Companion Container in Grid) */}
            <div className="sm:col-span-1 p-4 sm:p-5 rounded-2xl bg-[#FAF7F2] border border-white/90 shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF]">
              <div className="flex justify-between items-start mb-2">
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">Doctor</dt>
                {!appointment.doctorId && (
                  <button 
                    onClick={() => setIsAssigning(!isAssigning)}
                    className="text-[10px] uppercase font-bold text-[#8C6B14] hover:text-[#B8871B] transition-colors cursor-pointer"
                  >
                    {isAssigning ? 'Cancel' : 'Assign Doctor'}
                  </button>
                )}
              </div>
              
              <dd className="text-sm font-semibold text-slate-800">
                {appointment.doctorId ? (
                   doctors.find(d => d.id === appointment.doctorId)?.name || `ID: ${appointment.doctorId.substring(0,8)}`
                ) : (
                  <span className="text-slate-400 italic">Unassigned</span>
                )}
              </dd>
              
              {isAssigning && !appointment.doctorId && (
                <div className="mt-4 space-y-3">
                  <select
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E8E2D5] rounded-xl text-sm text-slate-800 shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF] focus:ring-2 focus:ring-[#DCA51B]/40 focus:border-[#DCA51B] transition-all cursor-pointer font-medium outline-none"
                  >
                    <option value="">Select Doctor</option>
                    {doctors.map(d => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                  <button
                    onClick={handleAssignDoctor}
                    disabled={!selectedDoctorId || statusLoading}
                    className="w-full px-3 py-2 bg-[#DCA51B] text-slate-900 text-xs font-bold uppercase rounded-xl hover:bg-[#F5C242] shadow-[2px_2px_5px_#E5DFD3] disabled:opacity-50 transition-all cursor-pointer"
                  >
                    {statusLoading ? 'Saving...' : 'Save Assignment'}
                  </button>
                </div>
              )}
            </div>
            
          </dl>

          {/* Follow-up History & Related Appointments Section (Phase 6) */}
          <div className="pt-6 border-t border-[#E8E2D5]/70 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Follow-up History & Related Appointments
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Traceable clinical relationship between visits
                </p>
              </div>
              {appointment.status === 'COMPLETED' && (
                <Link
                  to={`/staff/appointments/${appointment.id}/follow-up`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#3B0764] bg-gradient-to-r from-[#DC95FF] to-[#FFF4BF] border border-[#DC95FF]/60 shadow-xs hover:shadow-sm active:scale-95 transition-all"
                >
                  <Clock size={13} />
                  <span>+ Schedule Follow-up</span>
                </Link>
              )}
            </div>

            {/* If this is a follow-up, show its originating appointment */}
            {appointment.parentAppointment && (
              <div className="p-4 sm:p-5 bg-white border border-[#E8E2D5] rounded-2xl shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg border border-purple-200">
                    Originating Appointment
                  </span>
                  <Link
                    to={`/staff/appointments/${appointment.parentAppointment.id}`}
                    className="text-xs font-bold text-[#8C6B14] hover:underline flex items-center gap-1"
                  >
                    <span>View Original Visit</span>
                    <span>&rarr;</span>
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-zinc-500 block">Date & Time:</span>
                    <span className="font-semibold text-zinc-900">{formatDateTime(appointment.parentAppointment.startsAt)}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Treatment:</span>
                    <span className="font-bold text-zinc-900">{appointment.parentAppointment.treatment}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Status:</span>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase ${getStatusColor(appointment.parentAppointment.status)}`}>
                      {appointment.parentAppointment.status}
                    </span>
                  </div>
                </div>
                {appointment.followUpNotes && (
                  <div className="mt-2 pt-2 border-t border-zinc-100">
                    <span className="text-[11px] font-bold uppercase text-zinc-500 block mb-0.5">Follow-up Clinical Notes:</span>
                    <p className="text-xs text-zinc-800 bg-[#FAF7F2] p-2.5 rounded-xl border border-[#E2DACB]/60 whitespace-pre-wrap">
                      {appointment.followUpNotes}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* If this appointment has child follow-ups */}
            {appointment.followUps && appointment.followUps.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Subsequent Follow-ups ({appointment.followUps.length})
                </h4>
                <div className="space-y-2.5">
                  {appointment.followUps.map((fu: any) => (
                    <div
                      key={fu.id}
                      onClick={() => navigate(`/staff/appointments/${fu.id}`)}
                      className="p-3.5 sm:p-4 bg-white hover:bg-[#FAF7F2] border border-[#E8E2D5] rounded-2xl shadow-xs transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-zinc-900">{formatDateTime(fu.startsAt)}</span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-purple-50 text-purple-700 border border-purple-200">
                            Follow-up
                          </span>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${getStatusColor(fu.status)}`}>
                            {fu.status}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-600 font-medium">
                          Treatment: <span className="text-zinc-900 font-semibold">{fu.treatment}</span>
                        </div>
                        {fu.followUpNotes && (
                          <p className="text-[11px] text-zinc-500 italic truncate max-w-lg">
                            Note: {fu.followUpNotes}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5 text-xs font-bold text-[#8C6B14] hover:underline">
                        <span>Open Details</span>
                        <span>&rarr;</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!appointment.parentAppointment && (!appointment.followUps || appointment.followUps.length === 0) && (
              <div className="p-4 bg-white/70 border border-dashed border-[#E8E2D5] rounded-2xl text-xs text-zinc-500 text-center">
                {appointment.status === 'COMPLETED' 
                  ? "No follow-up visits have been scheduled yet for this appointment. Click 'Schedule Follow-up' above to create one."
                  : "No related follow-up appointments recorded."}
              </div>
            )}
          </div>

          {appointment.status === 'COMPLETED' && (
            <div className="pt-6 border-t border-[#E8E2D5]/70 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Internal Notes</h3>
              
              <div className="space-y-3">
                {appointment.notes && appointment.notes.length > 0 ? (
                  appointment.notes.map((note: any) => (
                    <div key={note.id} className="p-4 sm:p-5 bg-white border border-[#E8E2D5] rounded-2xl shadow-xs">
                      <div className="flex justify-between items-start mb-2">
                        <div className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">
                          {formatDateTime(note.createdAt)} — {note.author?.email || 'Unknown'} {note.author?.role ? `(${note.author.role})` : ''}
                        </div>
                      </div>
                      <p className="text-sm font-medium text-slate-800 whitespace-pre-wrap leading-relaxed">{note.note}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-500 italic">No internal notes yet.</p>
                )}
              </div>

              {!isAddingNote ? (
                <button
                  onClick={() => setIsAddingNote(true)}
                  className="inline-flex items-center px-4 py-2.5 border border-[#D6CDBD] rounded-xl shadow-xs text-xs font-bold uppercase tracking-wider text-slate-800 bg-white hover:bg-stone-50 hover:border-[#DCA51B] transition-all cursor-pointer"
                >
                  + Add Internal Note
                </button>
              ) : (
                <div className="p-5 bg-white border border-[#E8E2D5] rounded-2xl shadow-sm space-y-3 mt-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Add Internal Note</h4>
                  <textarea
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="Enter internal clinical notes, recommendations, or findings here..."
                    className="w-full bg-[#FAF7F2] border border-[#D6CDBD] rounded-xl p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/20 outline-none resize-none"
                    rows={4}
                  />
                  <div className="flex justify-end gap-3">
                    <button
                      onClick={() => { setIsAddingNote(false); setNewNote(''); }}
                      disabled={noteLoading}
                      className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-stone-100 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleAddNote}
                      disabled={!newNote.trim() || noteLoading}
                      className="px-4 py-2 rounded-xl text-sm font-bold bg-[#DCA51B] hover:bg-[#C99516] text-slate-950 disabled:opacity-50 transition-colors cursor-pointer shadow-xs"
                    >
                      {noteLoading ? 'Saving...' : 'Save Note'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-[#13151A] border border-[#22252E] rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-2">Cancel Appointment</h3>
            <p className="text-sm text-zinc-400 mb-4">Are you sure you want to cancel this appointment?</p>
            
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
              Cancellation Reason *
            </label>
            <textarea
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
              className="w-full bg-[#181A22] border border-[#2A2E3B] rounded-xl p-3 text-sm text-white mb-2 focus:border-rose-500/50 focus:ring-1 focus:ring-rose-500/50 outline-none resize-none"
              rows={3}
              placeholder="e.g. Patient requested cancellation"
            />
            
            {error && (
               <div className="text-rose-400 text-sm mb-4 bg-rose-950/30 p-3 rounded-lg border border-rose-500/30">
                 {error}
               </div>
            )}
            {!error && <div className="mb-4" />}
            
            <div className="flex justify-end gap-3">
              <button
                onClick={() => { setShowCancelModal(false); setCancelReason(''); setError(null); }}
                className="px-4 py-2 rounded-xl text-sm font-bold text-zinc-400 hover:text-white hover:bg-[#181A22] transition-colors cursor-pointer"
                disabled={statusLoading}
              >
                Keep Appointment
              </button>
              <button
                onClick={submitCancel}
                disabled={!cancelReason.trim() || statusLoading}
                className="px-4 py-2 rounded-xl text-sm font-bold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 transition-colors cursor-pointer"
              >
                {statusLoading ? 'Cancelling...' : 'Cancel Appointment'}
              </button>
            </div>
          </div>
        </div>
      )}

      <FamilyConfirmationModal
        isOpen={showFamilyModal}
        data={familyModalData}
        isSubmitting={confirmingFamily}
        error={familyModalError}
        onConfirm={handleConfirmFamilyAddition}
        onCancel={() => {
          setShowFamilyModal(false);
          setFamilyModalData(null);
          setFamilyModalError(null);
        }}
      />
    </div>
  );
};
