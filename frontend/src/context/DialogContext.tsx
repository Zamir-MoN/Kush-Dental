import React, { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, AlertCircle, CheckCircle2, HelpCircle } from 'lucide-react';

export type DialogVariant = 'danger' | 'warning' | 'info' | 'success' | 'confirm';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: DialogVariant;
}

export interface AlertOptions {
  title?: string;
  message: string;
  buttonText?: string;
  variant?: DialogVariant;
}

interface DialogContextValue {
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
  alert: (options: AlertOptions | string) => Promise<void>;
}

const DialogContext = createContext<DialogContextValue | undefined>(undefined);

export const DialogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [dialogState, setDialogState] = useState<{
    isOpen: boolean;
    isConfirm: boolean;
    title: string;
    message: string;
    confirmText: string;
    cancelText: string;
    variant: DialogVariant;
    resolve?: (value: any) => void;
  }>({
    isOpen: false,
    isConfirm: true,
    title: '',
    message: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    variant: 'danger',
  });

  const confirm = useCallback((options: ConfirmOptions | string): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      const opts = typeof options === 'string' ? { message: options } : options;
      setDialogState({
        isOpen: true,
        isConfirm: true,
        title: opts.title || 'Please Confirm',
        message: opts.message,
        confirmText: opts.confirmText || 'Confirm',
        cancelText: opts.cancelText || 'Cancel',
        variant: opts.variant || 'danger',
        resolve,
      });
    });
  }, []);

  const alert = useCallback((options: AlertOptions | string): Promise<void> => {
    return new Promise<void>((resolve) => {
      const opts = typeof options === 'string' ? { message: options } : options;
      setDialogState({
        isOpen: true,
        isConfirm: false,
        title: opts.title || 'Notice',
        message: opts.message,
        confirmText: opts.buttonText || 'OK',
        cancelText: '',
        variant: opts.variant || 'info',
        resolve,
      });
    });
  }, []);

  const handleCancel = useCallback(() => {
    if (dialogState.resolve) {
      dialogState.resolve(false);
    }
    setDialogState((prev) => ({ ...prev, isOpen: false }));
  }, [dialogState.resolve]);

  const handleConfirm = useCallback(() => {
    if (dialogState.resolve) {
      dialogState.resolve(true);
    }
    setDialogState((prev) => ({ ...prev, isOpen: false }));
  }, [dialogState.resolve]);

  // Close / dismiss dialog on Escape key
  React.useEffect(() => {
    if (!dialogState.isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (dialogState.isConfirm) {
          handleCancel();
        } else {
          handleConfirm();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dialogState.isOpen, dialogState.isConfirm, handleCancel, handleConfirm]);

  const getVariantStyles = (variant: DialogVariant) => {
    switch (variant) {
      case 'danger':
        return {
          icon: <AlertTriangle className="w-5 h-5 text-rose-600" />,
          iconBg: 'bg-rose-50 border-rose-200/60 shadow-[0_2px_8px_rgba(225,29,72,0.12)]',
          confirmBtn: 'bg-rose-600 hover:bg-rose-700 text-white shadow-[0_4px_14px_rgba(225,29,72,0.3)] hover:shadow-[0_6px_20px_rgba(225,29,72,0.4)]',
        };
      case 'warning':
        return {
          icon: <AlertCircle className="w-5 h-5 text-amber-600" />,
          iconBg: 'bg-amber-50 border-amber-200/60 shadow-[0_2px_8px_rgba(217,119,6,0.12)]',
          confirmBtn: 'bg-gradient-to-r from-amber-500 to-[#DCA51B] hover:brightness-105 text-white shadow-[0_4px_14px_rgba(220,165,27,0.3)]',
        };
      case 'success':
        return {
          icon: <CheckCircle2 className="w-5 h-5 text-emerald-600" />,
          iconBg: 'bg-emerald-50 border-emerald-200/60 shadow-[0_2px_8px_rgba(16,185,129,0.12)]',
          confirmBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-[0_4px_14px_rgba(16,185,129,0.3)]',
        };
      case 'info':
      case 'confirm':
      default:
        return {
          icon: <HelpCircle className="w-5 h-5 text-[#B88714]" />,
          iconBg: 'bg-amber-50/80 border-[#E8DFC8] shadow-[0_2px_8px_rgba(220,165,27,0.12)]',
          confirmBtn: 'bg-[#18181B] hover:bg-black text-[#FAF7F2] hover:text-white shadow-[0_4px_14px_rgba(24,24,27,0.2)]',
        };
    }
  };

  const currentVariant = getVariantStyles(dialogState.variant);

  return (
    <DialogContext.Provider value={{ confirm, alert }}>
      {children}

      <AnimatePresence>
        {dialogState.isOpen && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={dialogState.isConfirm ? handleCancel : handleConfirm}
              className="absolute inset-0 bg-stone-900/40 backdrop-blur-sm"
            />

            {/* Modal Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="relative w-full max-w-md bg-[#FAF7F2] border border-[#DDD5C5] rounded-2xl shadow-[0_20px_50px_rgba(24,24,27,0.15),0_4px_12px_rgba(24,24,27,0.06)] p-6 sm:p-7 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Subtle warm decorative top accent */}
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#DCA51B]/50 to-transparent" />

              <div className="flex items-start gap-4">
                <div className={`p-2.5 rounded-xl border shrink-0 ${currentVariant.iconBg}`}>
                  {currentVariant.icon}
                </div>
                <div className="flex-1 min-w-0 pt-0.5">
                  <h3 className="text-lg font-bold text-stone-900 tracking-tight leading-snug">
                    {dialogState.title}
                  </h3>
                  <p className="mt-2 text-sm text-stone-600 leading-relaxed break-words whitespace-pre-wrap">
                    {dialogState.message}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div 
                onKeyDown={(e) => {
                  if (!dialogState.isConfirm) return;
                  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                    e.preventDefault();
                    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
                    if (buttons.length < 2) return;
                    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
                    const nextIndex = currentIndex === 0 ? 1 : 0;
                    buttons[nextIndex]?.focus();
                  }
                }}
                className="mt-6 sm:mt-7 flex items-center justify-end gap-3 pt-3 border-t border-[#EAE3D2]"
              >
                {dialogState.isConfirm && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="px-4 py-2.5 rounded-xl border border-[#D5CCBA] text-sm font-semibold text-stone-700 bg-white hover:bg-stone-50 active:scale-[0.98] transition shadow-[0_2px_4px_rgba(0,0,0,0.03)] cursor-pointer"
                  >
                    {dialogState.cancelText}
                  </button>
                )}
                <button
                  type="button"
                  autoFocus
                  onClick={handleConfirm}
                  className={`px-5 py-2.5 rounded-xl text-sm font-semibold transition active:scale-[0.98] cursor-pointer ${currentVariant.confirmBtn}`}
                >
                  {dialogState.confirmText}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </DialogContext.Provider>
  );
};

const defaultDialogContext: DialogContextValue = {
  confirm: async () => true,
  alert: async () => {},
};

export const useConfirm = () => {
  const context = useContext(DialogContext);
  if (!context) {
    return defaultDialogContext;
  }
  return context;
};
