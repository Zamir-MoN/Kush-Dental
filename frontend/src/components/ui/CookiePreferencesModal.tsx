import React, { useState, useEffect, useRef } from 'react';
import { X, Check, Lock, Sliders, Shield } from 'lucide-react';
import { useCookieConsent } from '../../context/CookieConsentContext';

export const CookiePreferencesModal: React.FC = () => {
  const { consent, isPreferencesOpen, closePreferences, acceptAll, rejectOptional, saveCustom } = useCookieConsent();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [marketingEnabled, setMarketingEnabled] = useState(false);

  // Sync state whenever consent changes or modal opens
  useEffect(() => {
    if (consent) {
      setAnalyticsEnabled(Boolean(consent.categories.analytics));
      setMarketingEnabled(Boolean(consent.categories.marketing));
    } else {
      setAnalyticsEnabled(false);
      setMarketingEnabled(false);
    }
  }, [consent, isPreferencesOpen]);

  // Focus trapping, accessible Escape handling, and scroll locking
  useEffect(() => {
    if (!isPreferencesOpen) return;

    previousActiveElementRef.current = document.activeElement as HTMLElement | null;

    // Lock page background scrolling
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Safely pause Lenis smooth scroll engine
    const stopLenisIfPresent = () => {
      if (typeof window !== 'undefined' && (window as any).__lenis) {
        try {
          (window as any).__lenis.stop();
        } catch {
          // Ignore
        }
      }
    };
    stopLenisIfPresent();

    const handleKeyDown = (e: KeyboardEvent) => {
      // Allow Escape to close the preferences modal
      if (e.key === 'Escape') {
        e.preventDefault();
        closePreferences();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusableElements = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        // Direct focus inside modal if lost outside
        if (!dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          firstElement.focus();
          return;
        }

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      if (typeof window !== 'undefined' && (window as any).__lenis) {
        try {
          (window as any).__lenis.start();
        } catch {
          // Ignore
        }
      }
      window.removeEventListener('keydown', handleKeyDown);
      if (previousActiveElementRef.current && typeof previousActiveElementRef.current.focus === 'function') {
        try {
          previousActiveElementRef.current.focus();
        } catch {
          // Ignore
        }
      }
    };
  }, [isPreferencesOpen, closePreferences]);

  if (!isPreferencesOpen) {
    return null;
  }

  const handleSaveCustom = () => {
    saveCustom({
      analytics: analyticsEnabled,
      marketing: marketingEnabled
    });
  };

  return (
    <div
      className="fixed inset-0 z-[10002] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs select-none"
      role="presentation"
      data-testid="cookie-preferences-backdrop"
      onClick={closePreferences}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-preferences-heading"
        aria-describedby="cookie-preferences-desc"
        className="relative w-full max-w-2xl bg-[#FAF7F2] border border-[#E8E2D5] rounded-3xl p-6 sm:p-8 shadow-2xl max-h-[90vh] max-h-[90dvh] flex flex-col select-text text-zinc-900 transition-all duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#E8E2D5]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#DCA51B]/15 border border-[#DCA51B]/30 flex items-center justify-center text-[#C49216]">
              <Sliders className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="cookie-preferences-heading"
                className="font-serif text-2xl font-bold text-zinc-900 tracking-tight"
              >
                Cookie Preferences
              </h2>
              <p id="cookie-preferences-desc" className="text-xs text-zinc-500 font-sans">
                Review and update your data and cookie permissions.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closePreferences}
            aria-label="Close preferences"
            className="p-2 rounded-full hover:bg-zinc-200/60 text-zinc-500 hover:text-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Categories Body */}
        <div className="flex-1 overflow-y-auto py-5 space-y-4 pr-1">
          {/* Category 1: Strictly Necessary (Locked) */}
          <div className="p-4 rounded-2xl bg-white border border-[#E8E2D5] shadow-xs">
            <div className="flex items-center justify-between gap-4 mb-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#C49216]" aria-hidden="true" />
                <h3 className="font-sans font-bold text-sm text-zinc-900">Strictly Necessary Storage</h3>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-zinc-100 text-zinc-600 border border-zinc-200">
                <Lock className="w-3 h-3" aria-hidden="true" /> Always Active
              </span>
            </div>
            <p className="text-xs text-zinc-600 font-sans leading-relaxed">
              Required for essential security, CSRF protection, Turnstile bot verification on booking and contact forms, SPA recovery, and recording your consent preferences. These cannot be switched off.
            </p>
          </div>

          {/* Category 2: Analytics & Performance */}
          <div className="p-4 rounded-2xl bg-white border border-[#E8E2D5] shadow-xs">
            <div className="flex items-center justify-between gap-4 mb-2">
              <div>
                <h3 className="font-sans font-bold text-sm text-zinc-900">Analytics &amp; Performance</h3>
                <span className="text-[11px] text-zinc-400 font-sans">Optional</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                  className="sr-only peer"
                  aria-label="Toggle Analytics and Performance cookies"
                />
                <div className="w-11 h-6 bg-zinc-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#DCA51B]"></div>
              </label>
            </div>
            <p className="text-xs text-zinc-600 font-sans leading-relaxed">
              Allows aggregate analysis of visitor traffic to improve page responsiveness and clinical booking navigation. No third-party tracking scripts run without your consent.
            </p>
          </div>

          {/* Category 3: Marketing & Promotional */}
          <div className="p-4 rounded-2xl bg-white border border-[#E8E2D5] shadow-xs">
            <div className="flex items-center justify-between gap-4 mb-2">
              <div>
                <h3 className="font-sans font-bold text-sm text-zinc-900">Marketing &amp; Updates</h3>
                <span className="text-[11px] text-zinc-400 font-sans">Optional</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={marketingEnabled}
                  onChange={(e) => setMarketingEnabled(e.target.checked)}
                  className="sr-only peer"
                  aria-label="Toggle Marketing and Updates cookies"
                />
                <div className="w-11 h-6 bg-zinc-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#DCA51B]"></div>
              </label>
            </div>
            <p className="text-xs text-zinc-600 font-sans leading-relaxed">
              Enables personalized treatment updates and external campaign measurement. No advertising pixels are loaded unless approved.
            </p>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="pt-4 border-t border-[#E8E2D5] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={rejectOptional}
              data-testid="prefs-reject-all"
              className="px-4 py-2.5 rounded-xl border border-[#DCA51B]/60 bg-[#FAF7F2] hover:bg-[#DCA51B]/10 text-zinc-800 text-xs font-semibold tracking-wide transition-all cursor-pointer min-h-[44px]"
            >
              Reject Optional
            </button>
            <button
              type="button"
              onClick={acceptAll}
              data-testid="prefs-accept-all"
              className="px-4 py-2.5 rounded-xl border border-[#DCA51B] bg-[#DCA51B]/20 hover:bg-[#DCA51B]/30 text-zinc-900 text-xs font-bold tracking-wide transition-all cursor-pointer min-h-[44px]"
            >
              Accept All
            </button>
          </div>

          <button
            type="button"
            onClick={handleSaveCustom}
            data-testid="prefs-save-custom"
            className="btn-gold-luxury px-6 py-2.5 text-xs font-bold tracking-wider uppercase cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px]"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>Save Preferences</span>
          </button>
        </div>
      </div>
    </div>
  );
};

