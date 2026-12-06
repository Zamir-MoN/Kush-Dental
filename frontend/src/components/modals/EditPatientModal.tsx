import React, { useState, useEffect, useRef } from 'react';
import { UserCheck, X, Loader2, AlertCircle, Lock } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

export interface EditablePatient {
  id: string;
  displayId?: string;
  fullName: string;
  phone: string;
  email?: string | null;
}

interface EditPatientModalProps {
  isOpen: boolean;
  patient: EditablePatient | null;
  onClose: () => void;
  onSuccess?: (updatedPatient: EditablePatient) => void;
  onPatientUpdated?: (updatedPatient: EditablePatient) => void;
}

export const EditPatientModal: React.FC<EditPatientModalProps> = ({
  isOpen,
  patient,
  onClose,
  onSuccess,
  onPatientUpdated,
}) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && patient) {
      setFullName(patient.fullName || '');
      setPhone(patient.phone || '');
      setEmail(patient.email || '');
      setError(null);
      setIsSubmitting(false);

      const timer = setTimeout(() => {
        nameInputRef.current?.focus();
      }, 50);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isSubmitting) {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);

      return () => {
        clearTimeout(timer);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, patient, isSubmitting, onClose]);

  if (!isOpen || !patient) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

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
      setIsSubmitting(true);
      const payload: { fullName: string; phone: string; email: string | null } = {
        fullName: cleanName,
        phone: cleanPhone,
        email: cleanEmail ? cleanEmail : null,
      };

      const updated = await apiClient<EditablePatient>(`/api/v1/patients/${patient.id}`, {
        method: 'PATCH',
        data: payload
      });

      (onSuccess || onPatientUpdated)?.(updated);
      onClose();
    } catch (err: any) {
      const detail = err.details?.detail;
      const detailMsg = typeof detail === 'string' ? detail : (detail?.message || detail?.detail);
      if (err.status === 409) {
        setError(detailMsg || err.message || 'Another patient with this name and phone number already exists.');
      } else if (err.status === 422) {
        setError(err.message || 'Validation error: please check the submitted fields.');
      } else if (err.status === 403) {
        setError('You do not have permission to modify patient demographics.');
      } else if (err.status === 404) {
        setError('Patient record not found or has been removed.');
      } else {
        setError(detailMsg || err.message || 'Failed to update patient demographics.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-patient-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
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
              <UserCheck size={22} className="text-[#8C6B14]" />
            </div>
            <div>
              <h2 id="edit-patient-title" className="text-lg sm:text-xl font-bold text-zinc-900 tracking-tight">
                Edit Demographics
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Update contact and demographic details for {patient.fullName}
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
          <div className="bg-red-50 text-red-700 p-3.5 sm:p-4 rounded-xl text-xs sm:text-sm border border-red-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
            <div className="flex-1 font-medium">{error}</div>
          </div>
        )}

        {/* Immutable ID Notice */}
        <div className="p-3 bg-[#FAF3E0]/70 border border-[#E8E2D5] rounded-xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-zinc-600 font-medium">
            <Lock size={14} className="text-zinc-400" />
            <span>Patient ID:</span>
            <span className="font-mono font-bold text-zinc-900">{patient.displayId || patient.id}</span>
          </div>
          <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 bg-white px-2 py-0.5 rounded-md border border-[#E2DACB]">
            Immutable
          </span>
        </div>

        {/* Edit Form */}
        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
          <div>
            <label htmlFor="edit-patient-name" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Full Name <span className="text-red-500">*</span>
            </label>
            <input
              id="edit-patient-name"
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
            <label htmlFor="edit-patient-phone" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Phone Number <span className="text-red-500">*</span>
            </label>
            <input
              id="edit-patient-phone"
              type="tel"
              required
              disabled={isSubmitting}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9876543210 or +91 98765 43210"
              className="block w-full px-3.5 py-2.5 bg-white border border-[#E2DACB] rounded-xl text-zinc-900 text-sm placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all outline-none disabled:bg-zinc-100 disabled:text-zinc-500"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Enter at least 10 digits. Country codes are automatically standardized.
            </p>
          </div>

          <div>
            <label htmlFor="edit-patient-email" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Email Address <span className="text-xs font-normal text-zinc-400">(Optional)</span>
            </label>
            <input
              id="edit-patient-email"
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
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <UserCheck size={15} />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
