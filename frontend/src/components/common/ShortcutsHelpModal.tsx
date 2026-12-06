import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Keyboard, FileText, LayoutDashboard, HelpCircle } from 'lucide-react';
import { isMacPlatform } from '../../lib/shortcuts';

interface ShortcutsHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  context?: 'all' | 'editor' | 'dashboard';
}

interface ShortcutItem {
  keys: string[];
  description: string;
  badge?: string;
}

export const ShortcutsHelpModal: React.FC<ShortcutsHelpModalProps> = ({
  isOpen,
  onClose,
  context = 'all'
}) => {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isMac = isMacPlatform();
  const modKey = isMac ? '⌘' : 'Ctrl';

  const editorShortcuts: ShortcutItem[] = [
    {
      keys: [modKey, 'S'],
      description: 'Save current post as draft',
      badge: 'Editor'
    },
    {
      keys: [modKey, isMac ? '↵' : 'Enter'],
      description: 'Save draft (never publishes)',
      badge: 'Editor'
    },
    {
      keys: [modKey, isMac ? '⇧' : 'Shift', 'P'],
      description: 'Open live article preview',
      badge: 'Preview'
    },
    {
      keys: ['Esc'],
      description: 'Close active modal, preview, or dialog',
      badge: 'Navigation'
    }
  ];

  const dashboardShortcuts: ShortcutItem[] = [
    {
      keys: [modKey, 'K'],
      description: 'Open unified global search',
      badge: 'Search'
    },
    {
      keys: ['/'],
      description: 'Focus search bar (when not typing in an input)',
      badge: 'Quick Focus'
    },
    {
      keys: ['↑', '↓'],
      description: 'Navigate sidebar menu, dropdowns, and search results',
      badge: 'Navigation'
    },
    {
      keys: ['←', '→'],
      description: 'Navigate category tabs and segmented filters',
      badge: 'Navigation'
    },
    {
      keys: [modKey, 'S'],
      description: 'Save the active form (e.g. Appointment, Patient)',
      badge: 'Forms'
    },
    {
      keys: ['Esc'],
      description: 'Close topmost active modal, dropdown, or search',
      badge: 'Navigation'
    }
  ];

  const generalShortcuts: ShortcutItem[] = [
    {
      keys: ['?'],
      description: 'Toggle this keyboard shortcuts reference',
      badge: 'Help'
    }
  ];

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard Shortcuts Reference"
        className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-sm p-4 sm:p-6 flex items-center justify-center"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-2xl bg-[#FAF7F2] rounded-3xl border border-[#DDD5C5] shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Banner */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#E8E2D5] bg-[#FAF7F2]/95 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-[#FAF3E0] border border-[#DCA51B]/40 flex items-center justify-center text-[#B88714]">
                <Keyboard size={17} />
              </div>
              <div>
                <h2 className="text-base font-bold text-zinc-900 tracking-tight">Keyboard Shortcuts</h2>
                <p className="text-xs text-zinc-500">
                  Platform: {isMac ? 'macOS (Command ⌘)' : 'Windows / Linux (Ctrl)'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close shortcuts reference"
              className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 hover:bg-[#E8E2D5]/50 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Shortcuts Lists */}
          <div className="p-6 sm:p-8 space-y-6 max-h-[75vh] overflow-y-auto custom-scrollbar bg-[#FAF7F2]">
            {/* Blog Editor Section */}
            {(context === 'all' || context === 'editor') && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
                  <FileText size={14} className="text-[#DCA51B]" />
                  <span>Blog Editor</span>
                </div>
                <div className="bg-white rounded-2xl border border-[#E8E2D5] divide-y divide-[#E8E2D5] overflow-hidden shadow-xs">
                  {editorShortcuts.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3.5 sm:px-4 hover:bg-[#FAF7F2]/60 transition-colors">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs sm:text-sm font-medium text-zinc-800">{item.description}</span>
                        {item.badge && (
                          <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-semibold text-zinc-500 bg-zinc-100 rounded-md">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.keys.map((k, kIdx) => (
                          <kbd
                            key={kIdx}
                            className="px-2 py-1 text-xs font-mono font-bold text-zinc-800 bg-[#FAF7F2] border border-[#D5CCBA] rounded-lg shadow-xs min-w-[24px] text-center"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Admin Dashboard Section */}
            {(context === 'all' || context === 'dashboard') && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
                  <LayoutDashboard size={14} className="text-[#DCA51B]" />
                  <span>Admin Dashboard</span>
                </div>
                <div className="bg-white rounded-2xl border border-[#E8E2D5] divide-y divide-[#E8E2D5] overflow-hidden shadow-xs">
                  {dashboardShortcuts.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3.5 sm:px-4 hover:bg-[#FAF7F2]/60 transition-colors">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs sm:text-sm font-medium text-zinc-800">{item.description}</span>
                        {item.badge && (
                          <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-semibold text-zinc-500 bg-zinc-100 rounded-md">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.keys.map((k, kIdx) => (
                          <kbd
                            key={kIdx}
                            className="px-2 py-1 text-xs font-mono font-bold text-zinc-800 bg-[#FAF7F2] border border-[#D5CCBA] rounded-lg shadow-xs min-w-[24px] text-center"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* General Section */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
                <HelpCircle size={14} className="text-[#DCA51B]" />
                <span>General</span>
              </div>
              <div className="bg-white rounded-2xl border border-[#E8E2D5] divide-y divide-[#E8E2D5] overflow-hidden shadow-xs">
                {generalShortcuts.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3.5 sm:px-4 hover:bg-[#FAF7F2]/60 transition-colors">
                    <span className="text-xs sm:text-sm font-medium text-zinc-800">{item.description}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.keys.map((k, kIdx) => (
                        <kbd
                          key={kIdx}
                          className="px-2 py-1 text-xs font-mono font-bold text-zinc-800 bg-[#FAF7F2] border border-[#D5CCBA] rounded-lg shadow-xs min-w-[24px] text-center"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Bar */}
          <div className="flex items-center justify-between px-6 py-3.5 border-t border-[#E8E2D5] bg-[#FAF7F2]">
            <span className="text-xs text-zinc-500">
              Press <kbd className="px-1.5 py-0.5 font-mono text-[11px] bg-white border border-[#D5CCBA] rounded">Esc</kbd> anytime to dismiss
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-bold text-zinc-700 bg-white hover:bg-zinc-50 border border-[#D5CCBA] rounded-xl shadow-xs transition-all cursor-pointer"
            >
              Got it
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

