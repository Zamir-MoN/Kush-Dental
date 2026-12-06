import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  Crown, 
  Calendar, 
  Clock, 
  Phone, 
  Mail, 
  Shield, 
  KeyRound, 
  AlertCircle, 
  CheckCircle2, 
  Users, 
  Loader2, 
  ArrowRight,
  RefreshCw,
  LogOut,
  CalendarCheck,
  Check
} from 'lucide-react';
import { usePatientAuth, type PatientProfile as IPatientProfile } from '../../context/PatientAuthContext';
import apiClient, { ApiError } from '../../lib/apiClient';
import { copyToClipboard } from '../../lib/shareUtils';
import { ProfileSelectionModal } from '../../components/portal/ProfileSelectionModal';

interface AppointmentItem {
  id: string;
  patientId: string;
  patientName: string;
  startTime: string;
  endTime?: string | null;
  status: string;
  serviceType?: string | null;
  notes?: string | null;
  createdAt: string;
}

export const PatientProfile: React.FC = () => {
  const {
    selectedPatient,
    familyAccount,
    availableProfiles,
    switchProfile,
    changePassword,
    logout,
    mustChangePassword,
    isAuthenticated,
    openProfileSelector,
    isProfileSelectorOpen,
  } = usePatientAuth();

  const navigate = useNavigate();

  // Appointments state (strictly isolated)
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [isLoadingAppointments, setIsLoadingAppointments] = useState(false);
  const [appointmentError, setAppointmentError] = useState<string | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Switching profile local loading state
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  // Copy to clipboard feedback state
  const [copyFeedback, setCopyFeedback] = useState<{
    field: 'phone' | 'email';
    message: string;
    isError: boolean;
  } | null>(null);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopy = useCallback(async (field: 'phone' | 'email', text?: string | null) => {
    if (!text) return;

    if (copyTimeoutRef.current) {
      clearTimeout(copyTimeoutRef.current);
    }

    const success = await copyToClipboard(text);
    if (success) {
      setCopyFeedback({
        field,
        message: field === 'phone' ? 'Phone number copied' : 'Email copied',
        isError: false,
      });
    } else {
      setCopyFeedback({
        field,
        message: 'Unable to copy. Please copy manually.',
        isError: true,
      });
    }

    copyTimeoutRef.current = setTimeout(() => {
      setCopyFeedback(null);
    }, 2500);
  }, []);

  // Redirect if not authenticated
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/portal/login', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  // Fetch appointments for active profile
  const fetchAppointments = useCallback(async () => {
    if (!selectedPatient) return;

    try {
      setIsLoadingAppointments(true);
      setAppointmentError(null);
      const res: { appointments: AppointmentItem[]; total: number } = await apiClient(
        '/api/v1/patient-portal/appointments'
      );
      setAppointments(res.appointments || []);
    } catch (err: any) {
      console.warn('Failed to load appointments:', err);
      setAppointmentError('Could not load appointment history.');
    } finally {
      setIsLoadingAppointments(false);
    }
  }, [selectedPatient]);

  // Re-fetch appointments whenever active profile changes
  useEffect(() => {
    // Clear stale appointments immediately on profile transition
    setAppointments([]);
    if (selectedPatient) {
      fetchAppointments();
    }
  }, [selectedPatient, fetchAppointments]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    try {
      setIsChangingPassword(true);
      await changePassword(currentPassword, newPassword);
      setPasswordSuccess('Password successfully updated!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      if (err instanceof ApiError) {
        setPasswordError(err.message || 'Failed to update password.');
      } else {
        setPasswordError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleQuickSwitch = async (profile: IPatientProfile) => {
    if (switchingId || profile.id === selectedPatient?.id) return;
    try {
      setSwitchingId(profile.id);
      await switchProfile(profile.id);
    } catch (err) {
      console.error('Failed to switch profile:', err);
    } finally {
      setSwitchingId(null);
    }
  };

  if (!selectedPatient) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center pt-24 pb-12">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="animate-spin text-[#DCA51B]" />
          <span className="text-sm font-semibold text-slate-600">Loading patient profile...</span>
        </div>
      </div>
    );
  }

  const formatDateTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const getStatusBadge = (status: string) => {
    const s = status.toUpperCase();
    if (s === 'CONFIRMED' || s === 'SCHEDULED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CalendarCheck size={11} />
          {status}
        </span>
      );
    }
    if (s === 'COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">
          <CheckCircle2 size={11} />
          {status}
        </span>
      );
    }
    if (s === 'CANCELLED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
          {status}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
        {status}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] pt-24 sm:pt-28 pb-16 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Must Change Password Banner */}
        {mustChangePassword && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl bg-amber-50 p-4 border border-amber-200 text-amber-900 shadow-sm flex items-start gap-3 text-xs sm:text-sm font-medium"
          >
            <Shield size={20} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Security Notice:</span> You are currently using your initial phone password. For the security of your medical and family portal records, please update your password below.
            </div>
          </motion.div>
        )}

        {/* Profile Hero Card */}
        <div className="rounded-3xl bg-[#E5DDD0]/80 border border-[#CFC0AC] p-6 sm:p-8 shadow-[0_16px_40px_rgba(20,21,24,0.06)] backdrop-blur-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4 sm:gap-6">
            <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center font-black text-2xl shrink-0 shadow-sm ${
              selectedPatient.isFamilyHead
                ? 'bg-[#DCA51B] text-slate-950 ring-4 ring-[#DCA51B]/20'
                : 'bg-white text-slate-800 border border-[#DDD5C5]'
            }`}>
              {selectedPatient.isFamilyHead ? (
                <Crown size={36} className="text-slate-950" />
              ) : (
                <span>{selectedPatient.fullName.charAt(0).toUpperCase()}</span>
              )}
            </div>

            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-serif font-black text-2xl sm:text-3xl text-slate-900 tracking-tight">
                  {selectedPatient.fullName}
                </h1>
                {selectedPatient.isFamilyHead ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-[#FAF0D7] text-[#9E730E] border border-[#ECD394]">
                    <Crown size={12} />
                    Head of Family
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-[#EFEAE2] text-slate-700 border border-[#DDD5C5]">
                    Family Member
                  </span>
                )}
              </div>

              <div className="mt-2 flex items-center gap-3 flex-wrap text-xs text-slate-600 font-medium">
                {selectedPatient.displayId && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-[#DDD5C5] font-mono font-bold text-slate-800">
                    ID: {selectedPatient.displayId}
                  </span>
                )}
                {selectedPatient.phone && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      handleCopy('phone', selectedPatient.phone);
                    }}
                    title="Click to copy phone number"
                    aria-label={`Copy phone number ${selectedPatient.phone}`}
                    data-testid="header-copy-phone-btn"
                    className="relative group inline-flex items-center gap-1.5 px-1.5 py-0.5 -mx-1.5 rounded-md transition-colors cursor-pointer hover:bg-black/5 hover:text-slate-900 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-offset-1 select-none"
                  >
                    {copyFeedback?.field === 'phone' && !copyFeedback.isError ? (
                      <Check size={13} className="text-emerald-600 shrink-0" />
                    ) : (
                      <Phone size={13} className="text-slate-500 shrink-0 group-hover:text-slate-700 transition-colors" />
                    )}
                    <span>{selectedPatient.phone}</span>

                    {copyFeedback?.field === 'phone' && (
                      <span
                        role="status"
                        aria-live="polite"
                        className={`absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 text-[11px] font-bold rounded-lg shadow-md z-30 pointer-events-none transition-all flex items-center gap-1 ${
                          copyFeedback.isError
                            ? 'bg-rose-800 text-white shadow-rose-900/20'
                            : 'bg-slate-900 text-white shadow-slate-900/20'
                        }`}
                      >
                        {!copyFeedback.isError && <Check size={12} className="text-emerald-400 shrink-0" />}
                        <span>{copyFeedback.message}</span>
                        <span
                          className={`absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent ${
                            copyFeedback.isError ? 'border-t-rose-800' : 'border-t-slate-900'
                          }`}
                        />
                      </span>
                    )}
                  </button>
                )}
                {selectedPatient.email && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      handleCopy('email', selectedPatient.email);
                    }}
                    title="Click to copy email address"
                    aria-label={`Copy email address ${selectedPatient.email}`}
                    data-testid="header-copy-email-btn"
                    className="relative group inline-flex items-center gap-1.5 px-1.5 py-0.5 -mx-1.5 rounded-md transition-colors cursor-pointer hover:bg-black/5 hover:text-slate-900 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-offset-1 select-none"
                  >
                    {copyFeedback?.field === 'email' && !copyFeedback.isError ? (
                      <Check size={13} className="text-emerald-600 shrink-0" />
                    ) : (
                      <Mail size={13} className="text-slate-500 shrink-0 group-hover:text-slate-700 transition-colors" />
                    )}
                    <span>{selectedPatient.email}</span>

                    {copyFeedback?.field === 'email' && (
                      <span
                        role="status"
                        aria-live="polite"
                        className={`absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 text-[11px] font-bold rounded-lg shadow-md z-30 pointer-events-none transition-all flex items-center gap-1 ${
                          copyFeedback.isError
                            ? 'bg-rose-800 text-white shadow-rose-900/20'
                            : 'bg-slate-900 text-white shadow-slate-900/20'
                        }`}
                      >
                        {!copyFeedback.isError && <Check size={12} className="text-emerald-400 shrink-0" />}
                        <span>{copyFeedback.message}</span>
                        <span
                          className={`absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent ${
                            copyFeedback.isError ? 'border-t-rose-800' : 'border-t-slate-900'
                          }`}
                        />
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-3 shrink-0">
            {availableProfiles.length > 1 && (
              <button
                type="button"
                onClick={openProfileSelector}
                data-testid="header-switch-profile-btn"
                className="btn-gold-solid py-2.5 px-4 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-[0_4px_16px_rgba(220,165,27,0.3)] cursor-pointer"
              >
                <Users size={15} />
                <span>Switch Profile</span>
              </button>
            )}

            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
              className="py-2.5 px-3.5 rounded-2xl bg-white border border-[#DDD5C5] text-slate-700 hover:text-rose-700 hover:border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              title="Sign Out"
            >
              <LogOut size={15} />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Family Profiles Bar */}
        {availableProfiles.length > 1 && (
          <div className="rounded-3xl bg-white border border-[#DDD5C5] p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Users size={18} className="text-[#B88714]" />
                <h2 className="font-serif font-black text-slate-900 text-base">
                  Family Members in this Account
                </h2>
              </div>
              <span className="text-xs text-slate-500 font-medium">
                {availableProfiles.length} profiles linked
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {availableProfiles.map((profile) => {
                const isCurrent = profile.id === selectedPatient.id;
                const isSwitching = switchingId === profile.id;

                return (
                  <div
                    key={profile.id}
                    className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                      isCurrent
                        ? 'bg-[#FAF0D7]/60 border-[#DCA51B] ring-1 ring-[#DCA51B]/40 shadow-xs'
                        : 'bg-[#FAF7F2] border-[#DDD5C5] hover:border-[#C4B29C]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900 text-xs sm:text-sm truncate">
                          {profile.fullName}
                        </span>
                        {profile.isFamilyHead && (
                          <Crown size={12} className="text-[#9E730E] shrink-0" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 block">
                        {profile.isFamilyHead ? 'Head of Family' : 'Family Member'}
                      </span>
                    </div>

                    {isCurrent ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#DCA51B] text-slate-950">
                        Active
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleQuickSwitch(profile)}
                        disabled={!!switchingId}
                        data-testid={`quick-switch-${profile.id}`}
                        className="px-2.5 py-1 rounded-xl bg-white border border-[#DDD5C5] hover:border-[#DCA51B] text-slate-700 hover:text-slate-950 text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isSwitching ? (
                          <Loader2 size={12} className="animate-spin text-[#DCA51B]" />
                        ) : (
                          <>
                            <span>Switch</span>
                            <ArrowRight size={11} />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Two Column Layout: Appointments & Password Settings */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left 2 Cols: Appointment History strictly for selectedPatient */}
          <div className="lg:col-span-2 space-y-4">
            <div className="rounded-3xl bg-white border border-[#DDD5C5] p-5 sm:p-6 shadow-xs">
              <div className="flex items-center justify-between mb-5 pb-4 border-b border-[#EFEAE2]">
                <div>
                  <h2 className="font-serif font-black text-slate-900 text-lg">
                    Appointments for {selectedPatient.fullName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Your scheduled, upcoming, and past dental visits
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={fetchAppointments}
                    disabled={isLoadingAppointments}
                    className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-[#FAF7F2] transition-colors cursor-pointer"
                    title="Refresh appointments"
                    aria-label="Refresh appointments"
                  >
                    <RefreshCw size={16} className={isLoadingAppointments ? 'animate-spin text-[#DCA51B]' : ''} />
                  </button>

                  <Link
                    to="/book"
                    className="btn-gold-solid py-1.5 px-3.5 rounded-full text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <Calendar size={13} />
                    <span>Book New</span>
                  </Link>
                </div>
              </div>

              {/* Error state */}
              {appointmentError && (
                <div className="rounded-2xl bg-rose-50 p-4 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 mb-4">
                  <AlertCircle size={16} className="text-rose-600 shrink-0" />
                  <span>{appointmentError}</span>
                </div>
              )}

              {/* List */}
              {isLoadingAppointments && appointments.length === 0 ? (
                <div className="py-12 text-center text-slate-500 flex flex-col items-center gap-2">
                  <Loader2 size={24} className="animate-spin text-[#DCA51B]" />
                  <span className="text-xs font-medium">Loading appointments for {selectedPatient.fullName}...</span>
                </div>
              ) : appointments.length === 0 ? (
                <div className="py-12 text-center text-slate-500">
                  <div className="w-12 h-12 rounded-full bg-[#FAF7F2] border border-[#DDD5C5] mx-auto flex items-center justify-center text-slate-400 mb-3">
                    <Calendar size={20} />
                  </div>
                  <h3 className="font-bold text-slate-800 text-sm">No appointments found</h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    {selectedPatient.fullName} currently has no active or past dental visits on record.
                  </p>
                  <Link
                    to="/book"
                    className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#9E730E] hover:text-[#7A5807] transition-colors"
                  >
                    <span>Schedule an appointment now</span>
                    <ArrowRight size={13} />
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {appointments.map((apt) => (
                    <div
                      key={apt.id}
                      data-testid={`appointment-card-${apt.id}`}
                      className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#DDD5C5] hover:border-[#C4B29C] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">
                            {apt.serviceType || 'General Dental Consultation'}
                          </span>
                          {getStatusBadge(apt.status)}
                        </div>

                        <div className="mt-1 flex items-center gap-3 text-xs text-slate-600 flex-wrap">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                            <Clock size={12} className="text-[#9E730E]" />
                            {formatDateTime(apt.startTime)}
                          </span>
                        </div>

                        {apt.notes && (
                          <p className="mt-1 text-xs text-slate-500 italic">
                            "{apt.notes}"
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right 1 Col: Account Security & Password Change */}
          <div className="space-y-6">
            <div className="rounded-3xl bg-white border border-[#DDD5C5] p-5 sm:p-6 shadow-xs">
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#EFEAE2]">
                <KeyRound size={18} className="text-[#B88714]" />
                <h2 className="font-serif font-black text-slate-900 text-base">
                  Change Password
                </h2>
              </div>

              {passwordSuccess && (
                <div className="mb-4 rounded-2xl bg-emerald-50 p-3 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  <span>{passwordSuccess}</span>
                </div>
              )}

              {passwordError && (
                <div className="mb-4 rounded-2xl bg-rose-50 p-3 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                  <AlertCircle size={16} className="text-rose-600 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}

              <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="block w-full rounded-xl bg-[#FAF7F2] border border-[#DDD5C5] px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#DCA51B] focus:ring-1 focus:ring-[#DCA51B] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                    New Password
                  </label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    className="block w-full rounded-xl bg-[#FAF7F2] border border-[#DDD5C5] px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#DCA51B] focus:ring-1 focus:ring-[#DCA51B] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="block w-full rounded-xl bg-[#FAF7F2] border border-[#DDD5C5] px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#DCA51B] focus:ring-1 focus:ring-[#DCA51B] outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isChangingPassword}
                  className="w-full btn-gold-solid py-2 px-3 rounded-xl text-xs font-black tracking-wider uppercase flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 mt-2"
                >
                  {isChangingPassword ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <span>Update Password</span>
                  )}
                </button>
              </form>
            </div>

            {/* Account Metadata Card */}
            <div className="rounded-3xl bg-[#F2ECE1] border border-[#DDD5C5] p-5 text-xs text-slate-600 space-y-2">
              <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                <Shield size={14} className="text-[#9E730E]" />
                <span>Family Account Details</span>
              </div>
              <div className="text-[11px] leading-relaxed">
                Login Identity: <span className="font-semibold text-slate-800">{familyAccount?.email}</span>
              </div>
              <div className="text-[10px] text-slate-500 pt-1 border-t border-[#E5DDD0]">
                All profile selections, appointment queries, and notifications are securely verified against our clinical backend.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Profile Selection Modal */}
      <ProfileSelectionModal
        isOpen={isProfileSelectorOpen}
      />
    </div>
  );
};
