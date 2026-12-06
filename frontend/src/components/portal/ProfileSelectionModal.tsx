import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Crown, User, Check, AlertCircle, Loader2, ArrowRight, X } from 'lucide-react';
import { usePatientAuth, type PatientProfile } from '../../context/PatientAuthContext';

interface ProfileSelectionModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  onProfileSelected?: (patient: PatientProfile) => void;
}

export const ProfileSelectionModal: React.FC<ProfileSelectionModalProps> = ({
  isOpen: propIsOpen,
  onClose: propOnClose,
  onProfileSelected,
}) => {
  const {
    availableProfiles,
    selectedPatient,
    switchProfile,
    isProfileSelectorOpen,
    closeProfileSelector,
    logout,
  } = usePatientAuth();

  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Controlled either through context state or direct props
  const isOpen = propIsOpen !== undefined ? propIsOpen : isProfileSelectorOpen;
  const handleClose = propOnClose || closeProfileSelector;

  // Stop background page scrolling (both native and Lenis) while the modal is open
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    const originalTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    const lenisInstance = typeof window !== 'undefined' ? (window as any).__lenis : null;
    if (lenisInstance && typeof lenisInstance.stop === 'function') {
      lenisInstance.stop();
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.touchAction = originalTouchAction;
      if (lenisInstance && typeof lenisInstance.start === 'function') {
        lenisInstance.start();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSelect = async (patient: PatientProfile) => {
    if (selectingId) return;
    setError(null);
    setSelectingId(patient.id);

    try {
      await switchProfile(patient.id);
      if (onProfileSelected) {
        onProfileSelected(patient);
      }
      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to switch profile. Please try again.');
    } finally {
      setSelectingId(null);
    }
  };

  return (
    <AnimatePresence>
      <div 
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-selection-title"
        className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      >
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
          onClick={() => {
            // Only allow closing if a profile is already selected
            if (selectedPatient) {
              handleClose();
            }
          }}
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 16 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-lg rounded-3xl bg-[#FAF7F2] border border-[#DDD5C5] shadow-[0_24px_64px_rgba(20,21,24,0.24)] p-6 sm:p-8 overflow-hidden z-10"
        >
          {/* Subtle Top Gold Accent Line */}
          <div className="absolute top-0 left-8 right-8 h-[2px] bg-gradient-to-r from-transparent via-[#DCA51B] to-transparent" />

          {/* Close button (only shown if an active profile already exists) */}
          {selectedPatient && (
            <button
              type="button"
              onClick={handleClose}
              className="absolute top-5 right-5 p-2 rounded-full text-slate-500 hover:text-slate-800 hover:bg-[#EAE4D9] transition-colors cursor-pointer"
              aria-label="Close profile selection"
            >
              <X size={18} />
            </button>
          )}

          {/* Header */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#EFEAE2] border border-[#DDD5C5] text-[#DCA51B] mb-3 shadow-inner">
              <User size={24} className="text-[#B88714]" />
            </div>
            <h2 id="profile-selection-title" className="font-serif font-black text-2xl sm:text-3xl text-slate-900 tracking-tight">
              Who are you?
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 font-medium">
              Select the patient profile you want to access.
            </p>
          </div>

          {/* Error Alert */}
          {error && (
            <div className="mb-4 rounded-2xl bg-rose-50 p-3.5 border border-rose-200 text-rose-800 flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
              <AlertCircle size={18} className="text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Profile List */}
          <div 
            data-lenis-prevent="true"
            className="space-y-3 max-h-[55vh] overflow-y-auto overscroll-contain pr-1.5 custom-scrollbar"
          >
            {availableProfiles.length === 0 ? (
              <div className="text-center py-8 text-slate-500 text-sm">
                No patient profiles found under this family account.
              </div>
            ) : (
              availableProfiles.map((profile) => {
                const isSelected = selectedPatient?.id === profile.id;
                const isCurrentlySelecting = selectingId === profile.id;

                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => handleSelect(profile)}
                    disabled={!!selectingId}
                    data-testid={`profile-card-${profile.id}`}
                    className={`w-full text-left p-4 rounded-2xl border transition-all duration-200 flex items-center justify-between group cursor-pointer ${
                      isSelected
                        ? 'bg-white border-[#DCA51B] shadow-[0_4px_16px_rgba(220,165,27,0.18)] ring-2 ring-[#DCA51B]/30'
                        : 'bg-[#F2ECE1] border-[#DDD5C5] hover:bg-white hover:border-[#C4B29C] hover:shadow-md'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 font-bold text-sm ${
                        profile.isFamilyHead
                          ? 'bg-[#DCA51B]/15 text-[#9E730E] border border-[#DCA51B]/40'
                          : 'bg-white text-slate-700 border border-[#DDD5C5]'
                      }`}>
                        {profile.isFamilyHead ? (
                          <Crown size={20} className="text-[#B88714]" />
                        ) : (
                          <span>{profile.fullName.charAt(0).toUpperCase()}</span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-base truncate">
                            {profile.fullName}
                          </span>
                          {profile.isFamilyHead && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#FAF0D7] text-[#9E730E] border border-[#ECD394]">
                              <Crown size={10} />
                              Head of Family
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 truncate">
                          {profile.displayId && (
                            <span className="font-mono font-semibold text-slate-600">
                              {profile.displayId}
                            </span>
                          )}
                          {profile.phone && (
                            <span>• {profile.phone}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 ml-3">
                      {isCurrentlySelecting ? (
                        <Loader2 size={18} className="animate-spin text-[#DCA51B]" />
                      ) : isSelected ? (
                        <span className="w-7 h-7 rounded-full bg-[#DCA51B] text-slate-950 flex items-center justify-center font-bold">
                          <Check size={16} />
                        </span>
                      ) : (
                        <ArrowRight size={18} className="text-slate-400 group-hover:text-[#DCA51B] group-hover:translate-x-0.5 transition-all" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer note & Logout option */}
          <div className="mt-6 pt-4 border-t border-[#E5DDD0] flex items-center justify-between text-xs text-slate-500">
            <span>Logged in as family account</span>
            <button
              type="button"
              onClick={async () => {
                await logout();
                handleClose();
              }}
              className="text-slate-600 hover:text-rose-600 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
