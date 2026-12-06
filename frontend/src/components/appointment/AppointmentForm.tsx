import { useRef, useState, useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useScrollReveal } from '../../hooks/useGsap';
import { apiClient } from '../../lib/apiClient';
import {
  TURNSTILE_WIDGET_UNAVAILABLE_MESSAGE,
  getPublicFormErrorMessage,
  shouldRotateIdempotencyOnError,
} from '../../lib/formError';
import type { TurnstileInstance } from '@marsidev/react-turnstile';
import { TurnstileWidget } from '../ui/TurnstileWidget';
import { InteractiveClinicMap } from './InteractiveClinicMap';
import { Phone, CheckCircle2, Mail, AlertCircle } from 'lucide-react';

interface InquiryDraft {
  fullName?: string;
  email?: string;
  phone?: string;
  privacyConsent?: boolean;
  marketingConsent?: boolean;
}

const INQUIRY_DRAFT_KEY = 'kush_draft_inquiry_lead';

const loadSavedDraft = (): InquiryDraft => {
  if (typeof window === 'undefined' || !window.sessionStorage) return {};
  try {
    const raw = sessionStorage.getItem(INQUIRY_DRAFT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const ContactForm = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const turnstileRef = useRef<TurnstileInstance>(null);
  useScrollReveal(sectionRef);
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const serviceParam = searchParams.get('service') || searchParams.get('treatment');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

  // Phase 4E.1 (P2): Defer Turnstile loading until section approaches viewport or user interacts
  const isDeepLinked =
    location.hash === '#contact' ||
    location.hash === '#inquiry' ||
    (typeof window !== 'undefined' &&
      (window.location.hash === '#contact' || window.location.hash === '#inquiry'));
  const [turnstileReady, setTurnstileReady] = useState<boolean>(isDeepLinked);

  useEffect(() => {
    if (location.hash === '#contact' || location.hash === '#inquiry') {
      setTurnstileReady(true);
    }
  }, [location.hash]);

  // Turnstile configuration: Production strictly requires configured site key; no silent test fallback in production
  const configuredSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
  const isProd = import.meta.env.PROD;
  // In development or test runners, allow test key if not configured; in production, require configured key
  const turnstileSiteKey = configuredSiteKey || (!isProd ? '1x00000000000000000000AA' : '');
  const isTurnstileConfigured = Boolean(turnstileSiteKey);

  const triggerTurnstile = () => {
    if (!turnstileReady) {
      setTurnstileReady(true);
    }
  };

  useEffect(() => {
    if (turnstileReady) return;

    if (typeof IntersectionObserver === 'undefined') {
      setTurnstileReady(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setTurnstileReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px 0px' }
    );

    const target = sectionRef.current;
    if (target) {
      observer.observe(target);
    }

    return () => {
      observer.disconnect();
    };
  }, [turnstileReady]);

  const initialDraft = loadSavedDraft();
  const [fullName, setFullName] = useState(initialDraft.fullName || '');
  const [email, setEmail] = useState(initialDraft.email || '');
  const [phone, setPhone] = useState(initialDraft.phone || '');
  const [privacyConsent, setPrivacyConsent] = useState(initialDraft.privacyConsent ?? false);
  const [marketingConsent, setMarketingConsent] = useState(initialDraft.marketingConsent ?? false);
  
  const isSubmittingRef = useRef(false);

  const generateIdempotencyKey = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    // Fallback UUID v4 generator using crypto.getRandomValues
    return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c: any) =>
      (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
    );
  };

  const [idempotencyKey, setIdempotencyKey] = useState<string>(generateIdempotencyKey);

  // Sync draft updates to sessionStorage
  const updateDraft = (updates: Partial<InquiryDraft>) => {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    try {
      const current: InquiryDraft = {
        fullName,
        email,
        phone,
        privacyConsent,
        marketingConsent,
        ...updates
      };
      sessionStorage.setItem(INQUIRY_DRAFT_KEY, JSON.stringify(current));
    } catch {
      // Ignore sessionStorage quota or privacy errors
    }
  };

  const handleFormChange = () => {
    triggerTurnstile();
    setIdempotencyKey(generateIdempotencyKey());
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;
    isSubmittingRef.current = true;
    setLoading(true);
    setError(null);
    
    if (!privacyConsent) {
      setError('Please acknowledge the Privacy Policy before submitting.');
      setLoading(false);
      isSubmittingRef.current = false;
      return;
    }

    const form = e.currentTarget;
    const formData = new FormData(form);
    const data: Record<string, any> = {
      name: fullName.trim() || formData.get('fullName'),
      email: email.trim() || formData.get('email') || undefined,
      phone: phone.trim() || formData.get('phone'),
      website_url: formData.get('website_url'),
      captcha_token: captchaToken,
      privacyConsent: true,
      marketingConsent: marketingConsent
    };
    if (serviceParam) {
      data.desiredTreatment = decodeURIComponent(serviceParam).replace(/[-_]/g, ' ');
    }

    if (!isTurnstileConfigured) {
      setError('Verification service is temporarily unavailable. Please contact the clinic directly.');
      setLoading(false);
      isSubmittingRef.current = false;
      return;
    }

    if (!captchaToken) {
      setError('Please wait for human verification to complete, or try submitting again.');
      setLoading(false);
      isSubmittingRef.current = false;
      return;
    }

    try {
      await apiClient('/api/v1/public/leads', {
        method: 'POST',
        data,
        skipAuth: true,
        headers: {
          'Idempotency-Key': idempotencyKey
        }
      });
      
      // Clear saved session draft only after backend confirmed persistence
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          sessionStorage.removeItem(INQUIRY_DRAFT_KEY);
        }
      } catch {
        // Ignore
      }

      setSubmitted(true);
    } catch (err: any) {
      // Clear spent token and reset Turnstile widget for fresh token generation
      setCaptchaToken(null);
      try {
        turnstileRef.current?.reset();
      } catch {
        // Ignore widget reset error
      }
      if (shouldRotateIdempotencyOnError(err)) {
        setIdempotencyKey(generateIdempotencyKey());
      }

      // Never clear form fields on error; keep entered data intact for safe retry
      setError(getPublicFormErrorMessage(err));
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <section id="contact" ref={sectionRef} className="py-12 sm:py-16 lg:py-18 xl:py-20 px-4 sm:px-6 lg:px-12 bg-[#FAF7F2] overflow-hidden scroll-mt-24 sm:scroll-mt-28 relative">
      <span id="inquiry" className="sr-only" aria-hidden="true" />
      <div className="max-w-[1400px] mx-auto">
        
        <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-10 reveal-up">
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] text-zinc-900 leading-tight mb-2 tracking-tight">
            Have Questions? Let's Talk
          </h2>
          <p className="text-zinc-600 text-xs sm:text-sm lg:text-base font-sans font-light leading-relaxed">
            We're here to help. Reach out for any inquiries or to discuss your dental needs.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 lg:gap-10 bg-white shadow-xl p-4 sm:p-7 lg:p-10 rounded-2xl sm:rounded-3xl reveal-up items-stretch border border-[#E8E2D5]">
          
          {/* Left Column: Form */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            
            {submitted ? (
              <div className="bg-[#FAF7F2] p-6 sm:p-10 rounded-3xl text-center border border-[#DCA51B]/40 flex flex-col items-center">
                <div className="w-14 h-14 rounded-full bg-[#DCA51B]/15 border border-[#DCA51B] flex items-center justify-center mb-4">
                  <CheckCircle2 className="w-7 h-7 text-[#DCA51B]" />
                </div>
                <h3 className="font-serif font-bold text-2xl sm:text-3xl text-zinc-900 mb-2">Inquiry Sent</h3>
                <p className="text-zinc-600 text-xs sm:text-sm max-w-md font-sans leading-relaxed font-light">
                  Thank you! Our dental team will contact you shortly to address your inquiry.
                </p>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                onChange={handleFormChange}
                onFocusCapture={triggerTurnstile}
                onPointerDownCapture={triggerTurnstile}
                onKeyDownCapture={triggerTurnstile}
                className="space-y-3 sm:space-y-4"
              >
                {error && (
                  <div role="alert" className="bg-rose-50 text-rose-700 p-3.5 rounded-xl text-xs sm:text-sm border border-rose-200/80 font-medium flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <span className="flex-1">{error}</span>
                  </div>
                )}
                
                {/* Honeypot field for anti-spam */}
                <div style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true">
                  <label htmlFor="website_url">Website URL</label>
                  <input type="text" id="website_url" name="website_url" tabIndex={-1} autoComplete="off" />
                </div>
                <div>
                  <label htmlFor="appointment-full-name" className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-widest text-zinc-500 block mb-1 sm:mb-1.5 font-sans">
                    Full Name
                  </label>
                  <input 
                    id="appointment-full-name"
                    name="fullName"
                    aria-label="Full Name"
                    required
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      updateDraft({ fullName: e.target.value });
                    }}
                    placeholder="e.g. Eleanor Vance"
                    className="w-full bg-[#FAF7F2] border border-[#E8E2D5] rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 focus:outline-none focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/20 transition-all text-xs sm:text-sm text-zinc-900 font-sans" 
                    type="text" 
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
                  <div>
                    <label htmlFor="appointment-email" className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-widest text-zinc-500 block mb-1 sm:mb-1.5 font-sans">
                      Email Address
                    </label>
                    <input 
                      id="appointment-email"
                      name="email"
                      aria-label="Email Address"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        updateDraft({ email: e.target.value });
                      }}
                      placeholder="eleanor@example.com"
                      className="w-full bg-[#FAF7F2] border border-[#E8E2D5] rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 focus:outline-none focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/20 transition-all text-xs sm:text-sm text-zinc-900 font-sans" 
                      type="email" 
                    />
                  </div>
                  <div>
                    <label htmlFor="appointment-phone" className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-widest text-zinc-500 block mb-1 sm:mb-1.5 font-sans">
                      Phone Number
                    </label>
                    <input 
                      id="appointment-phone"
                      name="phone"
                      aria-label="Phone Number"
                      required
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        updateDraft({ phone: e.target.value });
                      }}
                      placeholder="9341131921"
                      className="w-full bg-[#FAF7F2] border border-[#E8E2D5] rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 focus:outline-none focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/20 transition-all text-xs sm:text-sm text-zinc-900 font-sans" 
                      type="tel" 
                    />
                  </div>
                </div>

                {/* Consent Checkboxes */}
                <div className="flex flex-col gap-2 pt-2 border-t border-[#E8E2D5]">
                  <div className="flex items-start gap-2.5">
                    <input
                      id="appointment-privacy-consent"
                      name="privacyConsent"
                      type="checkbox"
                      required
                      checked={privacyConsent}
                      onChange={(e) => {
                        setPrivacyConsent(e.target.checked);
                        updateDraft({ privacyConsent: e.target.checked });
                      }}
                      className="mt-0.5 h-4 w-4 rounded border-[#E8E2D5] text-[#DCA51B] focus:ring-[#DCA51B] focus:ring-offset-0 bg-[#FAF7F2] cursor-pointer shrink-0"
                    />
                    <label htmlFor="appointment-privacy-consent" className="text-[11px] sm:text-xs text-zinc-600 font-sans leading-snug sm:leading-relaxed cursor-pointer select-none">
                      I agree to the{' '}
                      <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-zinc-900 underline hover:text-[#DCA51B] transition-colors">
                        Privacy Policy
                      </Link>{' '}
                      for my inquiry. <span className="text-rose-500">*</span>
                    </label>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <input
                      id="appointment-marketing-consent"
                      name="marketingConsent"
                      type="checkbox"
                      checked={marketingConsent}
                      onChange={(e) => {
                        setMarketingConsent(e.target.checked);
                        updateDraft({ marketingConsent: e.target.checked });
                      }}
                      className="mt-0.5 h-4 w-4 rounded border-[#E8E2D5] text-[#DCA51B] focus:ring-[#DCA51B] focus:ring-offset-0 bg-[#FAF7F2] cursor-pointer shrink-0"
                    />
                    <label htmlFor="appointment-marketing-consent" className="text-[11px] sm:text-xs text-zinc-500 font-sans leading-snug sm:leading-relaxed cursor-pointer select-none">
                      Receive optional updates from Kush Dental Clinic.
                    </label>
                  </div>
                </div>

                {!isTurnstileConfigured && (
                  <div 
                    role="alert" 
                    className="p-3 rounded-lg border border-amber-200 bg-amber-50/80 text-amber-800 text-xs flex items-start gap-2.5 font-sans mt-2"
                  >
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p>
                      Verification service is temporarily unavailable. Please contact our clinic directly at{' '}
                      <a href="tel:9341131921" className="font-semibold underline hover:text-amber-950">
                        9341131921
                      </a>{' '}
                      or{' '}
                      <a href="mailto:bhdental23@gmail.com" className="font-semibold underline hover:text-amber-950">
                        bhdental23@gmail.com
                      </a>.
                    </p>
                  </div>
                )}

                <TurnstileWidget
                  turnstileRef={turnstileRef}
                  siteKey={turnstileSiteKey}
                  action="submit_appointment"
                  ready={turnstileReady && isTurnstileConfigured}
                  onToken={setCaptchaToken}
                  onErrorState={setError}
                  onClearWidgetError={() =>
                    setError((prev) => (prev === TURNSTILE_WIDGET_UNAVAILABLE_MESSAGE ? null : prev))
                  }
                />

                <button 
                  type="submit"
                  disabled={loading || !captchaToken || !isTurnstileConfigured}
                  className="btn-gold-solid w-full mt-2 cursor-pointer group py-3 text-xs disabled:opacity-70 disabled:cursor-not-allowed shadow-md hover:shadow-lg"
                >
                  <Phone className="w-4 h-4 shrink-0 group-hover:rotate-12 transition-transform duration-300" />
                  <span>{loading ? 'SUBMITTING...' : 'SEND INQUIRY'}</span>
                </button>
              </form>
            )}

            {/* Quick Clinic Info */}
            <div className="grid grid-cols-2 gap-3 sm:gap-6 pt-3.5 sm:pt-5 mt-3.5 sm:mt-5 border-t border-[#E8E2D5] text-[11px] sm:text-xs text-zinc-600 font-sans">
              <div className="flex flex-col gap-0.5 sm:gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <Phone className="w-3.5 h-3.5 text-[#DCA51B] shrink-0" />
                  <span className="font-semibold text-zinc-800">Contact</span>
                </div>
                <div className="pl-5 text-zinc-600 truncate">9341131921</div>
              </div>
              <div className="flex flex-col gap-0.5 sm:gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#DCA51B] shrink-0" />
                  <span className="font-semibold text-zinc-800">Email</span>
                </div>
                <div className="pl-5 text-zinc-600 truncate">bhdental23@gmail.com</div>
              </div>
            </div>

          </div>
          
          {/* Right Column: Interactive Clinic Map */}
          <div className="lg:col-span-6 w-full flex flex-col justify-stretch min-h-[220px] sm:min-h-[320px] lg:min-h-[380px]">
            <InteractiveClinicMap />
          </div>
          
        </div>
      </div>
    </section>
  );
};
