import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { useCookieConsent } from '../../context/CookieConsentContext';
import { useLoading } from '../../context/LoadingContext';

export const CookieConsentOverlay: React.FC = () => {
  const { isUndecided, acceptAll, rejectOptional, openPreferences } = useCookieConsent();
  const { isLoaded } = useLoading();
  const dialogRef = useRef<HTMLDivElement>(null);
  const acceptBtnRef = useRef<HTMLButtonElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  // Handle scroll locking and Lenis pausing (strictly tied to isUndecided)
  useEffect(() => {
    if (!isUndecided) return;

    // Store previously focused element to restore when dismissed
    previousActiveElementRef.current = document.activeElement as HTMLElement | null;

    // Lock page scrolling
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
    // Catch asynchronous Lenis initialization on desktop
    const lenisTimer1 = setTimeout(stopLenisIfPresent, 100);
    const lenisTimer2 = setTimeout(stopLenisIfPresent, 350);

    const handleKeyDown = (e: KeyboardEvent) => {
      // Prevent Escape from dismissing the initial required decision
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Accessible Focus Trap within dialog
      if (e.key === 'Tab' && dialogRef.current) {
        const focusableElements = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        // If focus is currently outside the dialog, direct it inside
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

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      clearTimeout(lenisTimer1);
      clearTimeout(lenisTimer2);
      document.body.style.overflow = originalOverflow;
      if (typeof window !== 'undefined' && (window as any).__lenis) {
        try {
          (window as any).__lenis.start();
        } catch {
          // Ignore
        }
      }
      window.removeEventListener('keydown', handleKeyDown, true);

      // Restore focus to previous element if valid
      if (previousActiveElementRef.current && typeof previousActiveElementRef.current.focus === 'function') {
        try {
          previousActiveElementRef.current.focus();
        } catch {
          // Ignore
        }
      }
    };
  }, [isUndecided]);

  // Handle accessible initial focus synchronization once page loader finishes
  useEffect(() => {
    if (!isUndecided || !isLoaded) return;

    const timer = setTimeout(() => {
      acceptBtnRef.current?.focus();
    }, 50);

    return () => clearTimeout(timer);
  }, [isUndecided, isLoaded]);

  if (!isUndecided) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-end bg-black/65 backdrop-blur-xs select-none pointer-events-auto"
      role="presentation"
      data-testid="cookie-consent-overlay"
      onClick={(e) => {
        // Prevent backdrop click from dismissing the initial required choice
        e.stopPropagation();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-consent-heading"
        aria-describedby="cookie-consent-desc"
        data-testid="cookie-consent-panel"
        className="w-full bg-[#FAF7F2] border-t border-[#E8E2D5] shadow-[0_-8px_30px_rgba(0,0,0,0.25)] select-text text-zinc-900 max-h-[85vh] max-h-[85dvh] overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4 md:px-8 lg:px-10 xl:px-12 pb-[max(0.875rem,calc(env(safe-area-inset-bottom,0px)+0.75rem))] transition-all duration-300 ease-out transform-gpu will-change-transform"
        style={{ contain: 'layout style' }}
      >
        <div className="w-full flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 lg:gap-8">
          {/* Header & Copy with Luxury Brand Accent on Left */}
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 flex-1 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#DCA51B]/15 border border-[#DCA51B]/30 flex items-center justify-center text-[#8C5D00] shrink-0 mt-0.5 sm:mt-0">
              <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mb-1">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-[#8C5D00] font-sans">
                  Consent &amp; Privacy
                </span>
                <span className="hidden sm:inline text-zinc-300 select-none" aria-hidden="true">
                  •
                </span>
                <h2
                  id="cookie-consent-heading"
                  className="font-serif text-base sm:text-lg md:text-xl font-bold text-zinc-900 tracking-tight"
                >
                  Your Privacy Matters
                </h2>
              </div>
              <p
                id="cookie-consent-desc"
                className="text-zinc-600 text-xs sm:text-sm font-sans font-light leading-relaxed max-w-4xl xl:max-w-5xl"
              >
                We use essential storage to keep this website secure and working properly. With your permission, we may also use optional technologies for analytics or other purposes described in our{' '}
                <Link
                  to="/privacy-policy"
                  className="text-zinc-900 font-semibold underline hover:text-[#DCA51B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] rounded-sm transition-colors"
                >
                  Privacy Policy
                </Link>
                . You can accept all cookies, reject optional cookies, or customize your preferences.
              </p>
            </div>
          </div>

          {/* Action Buttons on Right: Customize, Reject Optional, and Accept All */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 shrink-0 pt-2 lg:pt-0 border-t border-[#E8E2D5]/70 lg:border-t-0">
            <button
              type="button"
              onClick={openPreferences}
              data-testid="customize-preferences-btn"
              className="px-3.5 sm:px-4 py-2.5 rounded-xl border border-zinc-300/80 hover:border-[#DCA51B]/80 bg-[#FAF7F2] hover:bg-zinc-100/80 text-zinc-700 hover:text-zinc-900 font-sans text-xs sm:text-sm font-medium tracking-wide transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-offset-2 cursor-pointer text-center min-h-[44px] whitespace-nowrap flex items-center justify-center gap-1.5"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
              <span>Customize</span>
            </button>
            <button
              type="button"
              onClick={rejectOptional}
              data-testid="reject-optional-btn"
              className="px-4 sm:px-5 py-2.5 rounded-xl border border-[#DCA51B]/60 bg-[#FAF7F2] hover:bg-[#DCA51B]/10 text-zinc-800 font-sans text-xs sm:text-sm font-semibold tracking-wide transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-offset-2 cursor-pointer text-center min-h-[44px] whitespace-nowrap"
            >
              Reject Optional
            </button>
            <button
              ref={acceptBtnRef}
              type="button"
              onClick={acceptAll}
              data-testid="accept-all-btn"
              className="btn-gold-solid px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-bold tracking-wider uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-offset-2 cursor-pointer text-center min-h-[44px] whitespace-nowrap shadow-md hover:shadow-lg transition-all"
            >
              <span>Accept All</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

