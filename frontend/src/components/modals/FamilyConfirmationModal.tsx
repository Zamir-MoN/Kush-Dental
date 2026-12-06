import React, { useState, useEffect, useRef } from 'react';
import { Users, X, Check, Loader2, AlertCircle, ExternalLink, UserCheck } from 'lucide-react';

export interface CandidateFamily {
  familyId: string;
  familyHead?: {
    id?: string;
    fullName: string;
    phone?: string;
    displayId?: string;
  };
  members?: Array<{
    id?: string;
    fullName: string;
    phone?: string;
    displayId?: string;
    isFamilyHead?: boolean;
  }>;
}

export interface FamilyConfirmationData {
  familyId?: string;
  targetType?: string;
  targetId?: string;
  familyHead?: {
    id?: string;
    fullName: string;
    phone?: string;
    displayId?: string;
  };
  familyHeadName?: string;
  newPatient?: {
    fullName: string;
    phone?: string;
  };
  patientName?: string;
  sharedPhone?: string;
  phone?: string;
  candidates?: CandidateFamily[];
}

interface FamilyConfirmationModalProps {
  isOpen: boolean;
  data: FamilyConfirmationData | null;
  isLoading?: boolean;
  isSubmitting?: boolean;
  error?: string | null;
  onConfirm: (targetFamilyId?: string) => void;
  onCancel: () => void;
  onReviewPatient?: (patientId: string) => void;
}

export const FamilyConfirmationModal: React.FC<FamilyConfirmationModalProps> = ({
  isOpen,
  data,
  isLoading = false,
  isSubmitting = false,
  error = null,
  onConfirm,
  onCancel,
  onReviewPatient
}) => {
  const loading = isLoading || isSubmitting;
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');

  useEffect(() => {
    if (data) {
      if (data.candidates && data.candidates.length > 0) {
        setSelectedFamilyId(data.candidates[0].familyId);
      } else if (data.familyId) {
        setSelectedFamilyId(data.familyId);
      }
    }
  }, [data]);

  useEffect(() => {
    if (isOpen) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !loading) {
          onCancel();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      confirmBtnRef.current?.focus();
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, loading, onCancel]);

  if (!isOpen || !data) return null;

  // Selected candidate or default
  const candidates = data.candidates || [];
  const selectedCandidate = candidates.find(c => c.familyId === selectedFamilyId) || (candidates.length > 0 ? candidates[0] : null);

  const headName = selectedCandidate?.familyHead?.fullName || data.familyHead?.fullName || data.familyHeadName || 'Existing Family Head';
  const headDisplayId = (selectedCandidate?.familyHead?.displayId || data.familyHead?.displayId) ? ` (${selectedCandidate?.familyHead?.displayId || data.familyHead?.displayId})` : '';
  const headPatientId = selectedCandidate?.familyHead?.id || data.familyHead?.id;
  const newPatientName = data.newPatient?.fullName || data.patientName || 'New Patient';
  const phoneNumber = data.sharedPhone || data.phone || '';

  const handleReviewClick = () => {
    if (headPatientId && onReviewPatient) {
      onReviewPatient(headPatientId);
    } else {
      onCancel();
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="family-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onCancel();
        }
      }}
    >
      <div 
        className="w-full max-w-lg bg-[#FAF7F2] rounded-3xl border border-[#E2DACB] shadow-2xl p-6 sm:p-7 space-y-5 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-[#E8E2D5]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#DCA51B]/15 text-[#8C6B14] border border-[#DCA51B]/30">
              <Users size={22} className="text-[#8C6B14]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="family-modal-title" className="text-lg font-bold text-zinc-900 tracking-tight">
                  Patient details already exist
                </h2>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  Existing Family Found
                </span>
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">
                Duplicate phone detected
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/50 transition-colors cursor-pointer disabled:opacity-40"
            aria-label="Close confirmation"
          >
            <X size={18} />
          </button>
        </div>

        {/* Informational Prompt */}
        <div className="text-xs sm:text-sm text-zinc-700 leading-relaxed bg-[#F5EFE6] p-3.5 rounded-2xl border border-[#E2DACB]">
          A patient with this phone number is already registered. Would you like to add this patient to the existing family, or review the existing patient details first?
        </div>

        {/* Multiple candidates selection interface */}
        {candidates.length > 1 && (
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600">
              Select Existing Family Group ({candidates.length} found):
            </label>
            <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
              {candidates.map((cand) => {
                const isSelected = cand.familyId === selectedFamilyId;
                const head = cand.familyHead;
                const memberCount = cand.members?.length || 1;
                return (
                  <button
                    key={cand.familyId}
                    type="button"
                    onClick={() => setSelectedFamilyId(cand.familyId)}
                    className={`w-full text-left p-3 rounded-xl border text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-white border-[#DCA51B] shadow-sm ring-2 ring-[#DCA51B]/30'
                        : 'bg-white/70 hover:bg-white border-[#E2DACB]'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-zinc-900 flex items-center gap-1.5">
                        <UserCheck size={14} className={isSelected ? 'text-[#8C6B14]' : 'text-zinc-400'} />
                        <span>{head?.fullName || 'Family Head'}</span>
                        {head?.displayId && (
                          <span className="text-[11px] font-mono text-zinc-500">({head.displayId})</span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">
                        {memberCount} registered member{memberCount !== 1 ? 's' : ''} • {head?.phone || phoneNumber}
                      </div>
                    </div>
                    <span className={`w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0 ${
                      isSelected ? 'border-[#8C6B14] bg-[#8C6B14]' : 'border-zinc-300'
                    }`}>
                      {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Structured Comparison Grid */}
        <div className="bg-white rounded-2xl border border-[#E2DACB] p-4 space-y-3 shadow-2xs">
          <div className="flex items-start justify-between gap-2 text-xs sm:text-sm">
            <span className="text-zinc-500 font-medium">Existing Family Head:</span>
            <span className="font-bold text-zinc-900 text-right">
              {headName}{headDisplayId}
            </span>
          </div>

          {selectedCandidate?.members && selectedCandidate.members.length > 1 && (
            <div className="flex items-start justify-between gap-2 text-xs pt-2 border-t border-[#F2EDE4]">
              <span className="text-zinc-500 font-medium">Other Members:</span>
              <span className="text-zinc-700 text-right">
                {selectedCandidate.members
                  .filter(m => !m.isFamilyHead)
                  .map(m => m.fullName)
                  .join(', ') || 'None'}
              </span>
            </div>
          )}
          
          <div className="flex items-start justify-between gap-2 text-xs sm:text-sm pt-2 border-t border-[#F2EDE4]">
            <span className="text-zinc-500 font-medium">New Patient:</span>
            <span className="font-bold text-[#8C6B14] text-right">
              {newPatientName}
            </span>
          </div>

          <div className="flex items-start justify-between gap-2 text-xs sm:text-sm pt-2 border-t border-[#F2EDE4]">
            <span className="text-zinc-500 font-medium">Shared Phone Number:</span>
            <span className="font-mono text-zinc-800 text-right">
              {phoneNumber}
            </span>
          </div>
        </div>

        {/* Question Prompt */}
        <p className="text-xs sm:text-sm font-semibold text-zinc-800">
          Do you want to add <span className="font-bold text-zinc-950">{newPatientName}</span> to <span className="font-bold text-zinc-950">{headName}</span>'s existing family?
        </p>

        {/* Error notification if confirmation failed */}
        {error && (
          <div className="bg-red-50 text-red-700 p-3 rounded-xl border border-red-200 text-xs flex items-center gap-2">
            <AlertCircle size={16} className="flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Three Action Buttons: Review Existing Patient, Add to Existing Family, Cancel */}
        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          {headPatientId && (
            <button
              type="button"
              onClick={handleReviewClick}
              disabled={loading}
              className="py-2.5 px-3.5 rounded-xl border border-[#D5CBB9] bg-white hover:bg-[#FAF7F2] text-zinc-800 font-bold text-xs sm:text-sm shadow-2xs hover:shadow-xs transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <ExternalLink size={14} />
              <span>Review Existing Patient</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="py-2.5 px-3.5 rounded-xl border border-[#D5CBB9] bg-white hover:bg-[#FAF7F2] text-zinc-700 font-bold text-xs sm:text-sm shadow-2xs hover:shadow-xs transition-all cursor-pointer disabled:opacity-50 text-center"
          >
            Cancel / Review
          </button>
          
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={() => onConfirm(selectedFamilyId || data.familyId)}
            disabled={loading}
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs sm:text-sm shadow-xs hover:shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Adding to Family...</span>
              </>
            ) : (
              <>
                <Check size={16} />
                <span>Yes, Add to Existing Family</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
