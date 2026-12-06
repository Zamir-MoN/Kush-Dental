import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Loader2, X, Trash2 } from 'lucide-react';

export interface RecordContextItem {
  label: string;
  value?: string | null;
}

export interface DeleteConfirmModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onConfirm: () => Promise<void> | void;
  title?: string;
  recordType: string;
  recordIdentifier?: string;
  recordContext?: RecordContextItem[];
  consequenceMessage?: string;
  relationshipWarning?: string;
  isDeleting?: boolean;
  error?: string | null;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  isOpen,
  onClose,
  onCancel,
  onConfirm,
  title = 'Delete This Record?',
  recordType,
  recordIdentifier,
  recordContext,
  consequenceMessage,
  relationshipWarning,
  isDeleting = false,
  error = null,
}) => {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const handleDismiss = onCancel || onClose || (() => {});
  const warningText = relationshipWarning || consequenceMessage;

  useEffect(() => {
    if (!isOpen) return;

    // Focus cancel button for safe keyboard navigation
    const timer = setTimeout(() => {
      cancelBtnRef.current?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        handleDismiss();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isDeleting, handleDismiss]);

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-dialog-title"
      aria-describedby="delete-dialog-message"
    >
      <div 
        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#E8E2D5] overflow-hidden transform transition-all animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Icon & Close Button */}
        <div className="flex items-start justify-between p-5 pb-0">
          <div className="h-12 w-12 rounded-2xl bg-rose-50 border border-rose-200/80 flex items-center justify-center text-rose-600 shadow-2xs">
            <Trash2 className="w-6 h-6 animate-pulse" />
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            disabled={isDeleting}
            className="p-1.5 text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 pt-3 space-y-3">
          <div className="flex items-center gap-2">
            <h3 id="delete-dialog-title" className="text-lg font-bold text-zinc-900 tracking-tight">
              {title}
            </h3>
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-zinc-100 text-zinc-700 border border-zinc-200">
              {recordType}
            </span>
          </div>

          <p id="delete-dialog-message" className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
            This action may permanently remove the selected record and its linked test data. Please confirm that you want to continue.
          </p>

          {/* Record Context List */}
          {recordContext && recordContext.length > 0 && (
            <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#E8E2D5] text-xs font-medium text-zinc-800 space-y-1.5">
              {recordContext.map((item, idx) => (
                <div key={idx} className="flex justify-between items-baseline gap-2">
                  <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider shrink-0">
                    {item.label}:
                  </span>
                  <span className="font-semibold text-zinc-900 truncate text-right">
                    {item.value || 'N/A'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Legacy Single Record Identifier */}
          {!recordContext && recordIdentifier && (
            <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#E8E2D5] text-xs font-medium text-zinc-800 break-words">
              <span className="text-[10px] uppercase font-bold text-zinc-400 block tracking-wider mb-0.5">
                Target Record
              </span>
              <span className="font-semibold text-zinc-900">{recordIdentifier}</span>
            </div>
          )}

          {/* Consequence / Relationship Warning */}
          {warningText && (
            <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200/80 text-[11px] sm:text-xs text-amber-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{warningText}</span>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="p-4 bg-[#FAF7F2]/60 border-t border-[#E8E2D5] flex items-center justify-end gap-2.5">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={handleDismiss}
            disabled={isDeleting}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-zinc-700 bg-white hover:bg-zinc-100 border border-zinc-200 transition-all cursor-pointer shadow-2xs disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 active:scale-95 transition-all shadow-xs disabled:opacity-50 cursor-pointer min-w-[90px]"
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                Deleting...
              </>
            ) : (
              'Delete'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
