import React, { useState, useEffect, useRef } from 'react';
import { UserPlus, X, Loader2, AlertCircle, ExternalLink, Info } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../lib/apiClient';
import { FamilyConfirmationModal, type FamilyConfirmationData } from './FamilyConfirmationModal';

export interface CreatedPatient {
  id: string;
  displayId: string;
  fullName: string;
  phone: string;
  email?: string | null;
  familyId?: string | null;
  isFamilyHead?: boolean;
}

interface CreatePatientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (patient: CreatedPatient) => void;
  onPatientCreated?: (patient: CreatedPatient) => void;
}

export const CreatePatientModal: React.FC<CreatePatientModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onPatientCreated,
}) => {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Existing Family Confirmation state
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [familyModalData, setFamilyModalData] = useState<FamilyConfirmationData | null>(null);
  const [isConfirmingFamily, setIsConfirmingFamily] = useState(false);
  const [familyModalError, setFamilyModalError] = useState<string | null>(null);

  // Exact duplicate conflict state (Rule C)
  const [existingPatientConflict, setExistingPatientConflict] = useState<{
    id: string;
    fullName: string;
    phone: string;
    displayId?: string;
  } | null>(null);

  // Early precheck hint state
  const [phonePrecheckHint, setPhonePrecheckHint] = useState<string | null>(null);
  const precheckAbortRef = useRef<AbortController | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setFullName('');
      setPhone('');
      setEmail('');
      setError(null);
      setIsSubmitting(false);
      setShowFamilyModal(false);
      setFamilyModalData(null);
      setFamilyModalError(null);
      setExistingPatientConflict(null);
      setPhonePrecheckHint(null);

      const timer = setTimeout(() => {
        nameInputRef.current?.focus();
      }, 50);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isSubmitting && !showFamilyModal) {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);

      return () => {
        clearTimeout(timer);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, onClose]);

  // Debounced early phone duplicate precheck
  useEffect(() => {
    const rawDigits = phone.replace(/\D/g, '');
    if (rawDigits.length < 10) {
      setPhonePrecheckHint(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        precheckAbortRef.current?.abort();
        precheckAbortRef.current = new AbortController();

        const res = await apiClient<{
          hasExisting: boolean;
          families: Array<{ familyHead?: { fullName: string; displayId?: string } }>;
          patients: Array<{ fullName: string; displayId?: string }>;
        }>(`/api/v1/patients/check-phone?phone=${encodeURIComponent(phone.trim())}`);

        if (res.hasExisting) {
          const names = res.patients.map(p => p.fullName).slice(0, 2).join(', ');
          setPhonePrecheckHint(
            names
              ? `Existing patient record found (${names}). Submitting will prompt to link family or review.`
              : 'Existing family record found for this number. Submitting will prompt to link family.'
          );
        } else {
          setPhonePrecheckHint(null);
        }
      } catch {
        // Precheck is an enhancement; silent ignore on network error
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [phone]);

  if (!isOpen) return null;

  const submitPatient = async (confirmExistingFamily = false, targetFamilyId?: string) => {
    setError(null);
    setFamilyModalError(null);
    setExistingPatientConflict(null);

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();

    if (!cleanName) {
      setError('Patient full name is required.');
      return;
    }

    if (cleanName.length < 2) {
      setError('Patient name must be at least 2 characters.');
      return;
    }

    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
      setError('Please provide a valid phone number with at least 10 digits.');
      return;
    }

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please provide a valid email address.');
      return;
    }

    try {
      if (confirmExistingFamily) {
        setIsConfirmingFamily(true);
      } else {
        setIsSubmitting(true);
      }

      const payload: {
        fullName: string;
        phone: string;
        email?: string;
        confirmExistingFamily?: boolean;
        targetFamilyId?: string;
      } = {
        fullName: cleanName,
        phone: cleanPhone,
      };
      if (cleanEmail) {
        payload.email = cleanEmail;
      }
      if (confirmExistingFamily) {
        payload.confirmExistingFamily = true;
      }
      if (targetFamilyId) {
        payload.targetFamilyId = targetFamilyId;
      }

      const created = await apiClient<CreatedPatient>('/api/v1/patients', {
        method: 'POST',
        data: payload
      });

      setShowFamilyModal(false);
      (onSuccess || onPatientCreated)?.(created);
      onClose();
    } catch (err: any) {
      const detail = err.details?.detail;
      const detailMsg = typeof detail === 'string' ? detail : (detail?.message || detail?.detail);

      if (err.status === 409) {
        if (detail && detail.code === 'EXISTING_FAMILY_FOUND') {
          setFamilyModalData(detail);
          setShowFamilyModal(true);
          return;
        }
        if (detail && detail.code === 'PATIENT_ALREADY_EXISTS') {
          setExistingPatientConflict(detail.existingPatient || null);
          setError(detail.message || 'A patient with this exact phone number and name already exists.');
          return;
        }
        if (confirmExistingFamily) {
          setFamilyModalError(detailMsg || err.message || 'Failed to add to existing family.');
        } else {
          setError(detailMsg || err.message || 'A patient with this exact phone number and name already exists.');
        }
      } else if (err.status === 422) {
        const msg = err.message || 'Validation error: please check the submitted fields.';
        if (confirmExistingFamily) setFamilyModalError(msg); else setError(msg);
      } else if (err.status === 403) {
        const msg = 'You do not have permission to register new patients.';
        if (confirmExistingFamily) setFamilyModalError(msg); else setError(msg);
      } else {
        const msg = detailMsg || err.message || 'Failed to create patient record.';
        if (confirmExistingFamily) setFamilyModalError(msg); else setError(msg);
      }
    } finally {
      setIsSubmitting(false);
      setIsConfirmingFamily(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    await submitPatient(false);
  };

  const handleConfirmFamilyAddition = async (targetFamilyId?: string) => {
    const familyIdToUse = targetFamilyId || familyModalData?.familyId;
    await submitPatient(true, familyIdToUse);
  };

  const handleReviewExistingConflict = (patientId: string) => {
    onClose();
    navigate(`/staff/patients/${patientId}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-patient-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting && !showFamilyModal) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-lg bg-[#FAF7F2] rounded-3xl border border-[#E2DACB] shadow-2xl p-6 sm:p-8 space-y-6 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-[#E8E2D5]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#DCA51B]/15 text-[#8C6B14] border border-[#DCA51B]/30 shadow-xs">
              <UserPlus size={22} className="text-[#8C6B14]" />
            </div>
            <div>
              <h2 id="create-patient-title" className="text-lg sm:text-xl font-bold text-zinc-900 tracking-tight">
                New Patient Registration
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Register a new patient into the clinic directory
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="p-1.5 text-zinc-400 hover:text-zinc-600 rounded-xl hover:bg-zinc-200/50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="bg-red-50 text-red-700 p-3.5 sm:p-4 rounded-xl text-xs sm:text-sm border border-red-200 flex flex-col gap-2.5">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
              <div className="flex-1 font-medium">{error}</div>
            </div>
            {existingPatientConflict && (
              <div className="flex items-center justify-end pt-1 border-t border-red-200/70">
                <button
                  type="button"
                  onClick={() => handleReviewExistingConflict(existingPatientConflict.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-red-800 hover:text-red-950 underline cursor-pointer"
                >
                  <ExternalLink size={13} />
                  <span>Review Existing Patient ({existingPatientConflict.fullName})</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Registration Form */}
        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
          <div>
            <label htmlFor="create-patient-name" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Full Name <span className="text-red-500">*</span>
            </label>
            <input
              id="create-patient-name"
              ref={nameInputRef}
              type="text"
              required
              disabled={isSubmitting}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Rajesh Kumar"
              className="block w-full px-3.5 py-2.5 bg-white border border-[#E2DACB] rounded-xl text-zinc-900 text-sm placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all outline-none disabled:bg-zinc-100 disabled:text-zinc-500"
            />
          </div>

          <div>
            <label htmlFor="create-patient-phone" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Phone Number <span className="text-red-500">*</span>
            </label>
            <input
              id="create-patient-phone"
              type="tel"
              required
              disabled={isSubmitting}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9876543210 or +91 98765 43210"
              className="block w-full px-3.5 py-2.5 bg-white border border-[#E2DACB] rounded-xl text-zinc-900 text-sm placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all outline-none disabled:bg-zinc-100 disabled:text-zinc-500"
            />
            {phonePrecheckHint ? (
              <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200/60 p-2 rounded-lg flex items-center gap-1.5">
                <Info size={13} className="flex-shrink-0 text-amber-600" />
                <span>{phonePrecheckHint}</span>
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-zinc-500">
                Enter at least 10 digits. Country codes (e.g. +91) are automatically standardized.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="create-patient-email" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Email Address <span className="text-xs font-normal text-zinc-400">(Optional)</span>
            </label>
            <input
              id="create-patient-email"
              type="email"
              disabled={isSubmitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. rajesh.kumar@example.com"
              className="block w-full px-3.5 py-2.5 bg-white border border-[#E2DACB] rounded-xl text-zinc-900 text-sm placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all outline-none disabled:bg-zinc-100 disabled:text-zinc-500"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E8E2D5]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 border border-[#E2DACB] rounded-xl text-xs font-bold uppercase tracking-wider text-zinc-700 bg-white hover:bg-[#FAF7F2] transition-colors disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] shadow-sm hover:shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Registering...</span>
                </>
              ) : (
                <>
                  <UserPlus size={15} />
                  <span>Register Patient</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      <FamilyConfirmationModal
        isOpen={showFamilyModal}
        data={familyModalData}
        isLoading={isConfirmingFamily}
        isSubmitting={isConfirmingFamily}
        error={familyModalError}
        onConfirm={handleConfirmFamilyAddition}
        onCancel={() => {
          setShowFamilyModal(false);
          setFamilyModalError(null);
        }}
        onReviewPatient={(patientId) => {
          setShowFamilyModal(false);
          onClose();
          navigate(`/staff/patients/${patientId}`);
        }}
      />
    </div>
  );
};
