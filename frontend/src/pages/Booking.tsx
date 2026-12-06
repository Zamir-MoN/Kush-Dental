import { useRef, useState } from 'react';
import { motion, useInView } from 'framer-motion';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Clock, Info, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react';
import { apiClient, getPatientAccessToken } from '../lib/apiClient';
import {
  TURNSTILE_WIDGET_UNAVAILABLE_MESSAGE,
  getPublicFormErrorMessage,
  shouldRotateIdempotencyOnError,
} from '../lib/formError';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { getRouteMetadata } from '../seo/metadataConfig';
import { usePatientAuth } from '../context/PatientAuthContext';
import type { TurnstileInstance } from '@marsidev/react-turnstile';
import { TurnstileWidget } from '../components/ui/TurnstileWidget';
import { useTurnstileVisibility } from '../hooks/useTurnstileVisibility';
import { CLINIC_HOURS, formatTime12Hour } from '../lib/clinicHours';
import {
  ToothSparkleIcon,
  DentalMirrorIcon,
  SmileCurveIcon,
  DentalImplantIcon,
  DentalCrownIcon,
  ToothIcon
} from '../components/common/DentalIcons';

const Reveal = ({ children, delay = 0, className = '' }: { children: React.ReactNode, delay?: number, className?: string }) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-50px" });

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 20 }}
      animate={isInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
      transition={{ duration: 0.6, delay, ease: [0.16, 1, 0.3, 1] as const }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

const treatmentOptions = [
  { name: 'Routine Dental Checkup', icon: DentalMirrorIcon },
  { name: 'Cosmetic Veneers', icon: SmileCurveIcon },
  { name: 'Teeth Whitening', icon: ToothSparkleIcon },
  { name: 'Dental Implants', icon: DentalImplantIcon },
  { name: 'Clear Aligners', icon: DentalCrownIcon },
  { name: 'Emergency Toothache', icon: ToothIcon }
];

const matchTreatment = (query: string | null): string => {
  if (!query) return treatmentOptions[0].name;
  const q = query.toLowerCase().replace(/[-_]/g, ' ').trim();

  const exact = treatmentOptions.find(t => t.name.toLowerCase() === q);
  if (exact) return exact.name;

  const partial = treatmentOptions.find(t =>
    t.name.toLowerCase().includes(q) || q.includes(t.name.toLowerCase())
  );
  if (partial) return partial.name;

  if (q.includes('implant')) return 'Dental Implants';
  if (q.includes('aligner')) return 'Clear Aligners';
  if (q.includes('whiten')) return 'Teeth Whitening';
  if (q.includes('smile') || q.includes('veneer') || q.includes('cosmetic')) return 'Cosmetic Veneers';
  if (q.includes('toothache') || q.includes('wisdom') || q.includes('canal') || q.includes('surgery')) return 'Emergency Toothache';

  return treatmentOptions[0].name;
};

interface BookingDraft {
  selectedTreatment?: string;
  selectedDateIso?: string;
  selectedTime?: string;
  fullName?: string;
  phone?: string;
  email?: string;
  privacyConsent?: boolean;
  marketingConsent?: boolean;
}

const BOOKING_DRAFT_KEY = 'kush_draft_booking';

const loadSavedBookingDraft = (): BookingDraft => {
  if (typeof window === 'undefined' || !window.sessionStorage) return {};
  try {
    const raw = sessionStorage.getItem(BOOKING_DRAFT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const Booking = () => {
  useDocumentHead(getRouteMetadata('/book')!);

  const [searchParams] = useSearchParams();
  const { selectedPatient, familyAccount } = usePatientAuth();
  
  const savedDraft = loadSavedBookingDraft();

  const [selectedTreatment, setSelectedTreatment] = useState<string>(() => {
    if (savedDraft.selectedTreatment) return savedDraft.selectedTreatment;
    return matchTreatment(searchParams.get('service') || searchParams.get('treatment'));
  });
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileInstance>(null);

  const configuredSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
  const isProd = import.meta.env.PROD;
  const turnstileSiteKey = configuredSiteKey || (!isProd ? '1x00000000000000000000AA' : '');
  const isTurnstileConfigured = Boolean(turnstileSiteKey);

  const [fullName, setFullName] = useState(savedDraft.fullName ?? selectedPatient?.fullName ?? '');
  const [phone, setPhone] = useState(savedDraft.phone ?? selectedPatient?.phone ?? familyAccount?.phone ?? '');
  const [email, setEmail] = useState(savedDraft.email ?? selectedPatient?.email ?? familyAccount?.email ?? '');
  const [privacyConsent, setPrivacyConsent] = useState(savedDraft.privacyConsent ?? false);
  const [marketingConsent, setMarketingConsent] = useState(savedDraft.marketingConsent ?? false);

  const isSubmittingRef = useRef(false);
  const {
    sectionRef: turnstileSectionRef,
    turnstileReady,
    triggerTurnstile,
  } = useTurnstileVisibility();

  const [currentMonth, setCurrentMonth] = useState(() => {
    if (savedDraft.selectedDateIso) {
      const d = new Date(savedDraft.selectedDateIso);
      return new Date(d.getFullYear(), d.getMonth(), 1);
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    if (savedDraft.selectedDateIso) {
      const d = new Date(savedDraft.selectedDateIso);
      d.setHours(0, 0, 0, 0);
      return d;
    }
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    return tomorrow;
  });
  const [selectedTime, setSelectedTime] = useState<string>(savedDraft.selectedTime || '10:30 AM');

  const updateDraft = (updates: Partial<BookingDraft>) => {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    try {
      const current: BookingDraft = {
        selectedTreatment,
        selectedDateIso: selectedDate.toISOString(),
        selectedTime,
        fullName,
        phone,
        email,
        privacyConsent,
        marketingConsent,
        ...updates
      };
      sessionStorage.setItem(BOOKING_DRAFT_KEY, JSON.stringify(current));
    } catch {
      // Ignore
    }
  };

  const generateCalendar = (baseDate: Date) => {
    const year = baseDate.getFullYear();
    const month = baseDate.getMonth();

    const firstDay = new Date(year, month, 1);
    const startingDayOfWeek = firstDay.getDay();

    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const calendarDays = [];

    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startingDayOfWeek - 1; i >= 0; i--) {
      calendarDays.push(new Date(year, month - 1, prevMonthLastDay - i, 0, 0, 0, 0));
    }

    for (let i = 1; i <= daysInMonth; i++) {
      calendarDays.push(new Date(year, month, i, 0, 0, 0, 0));
    }

    const trailingDays = (7 - (calendarDays.length % 7)) % 7;
    for (let i = 1; i <= trailingDays; i++) {
      calendarDays.push(new Date(year, month + 1, i, 0, 0, 0, 0));
    }

    return calendarDays;
  };

  // Use standard crypto.randomUUID() where supported, fallback if needed
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36));

  const handleFormChange = () => {
    if (crypto.randomUUID) {
      setIdempotencyKey(crypto.randomUUID());
    } else {
      setIdempotencyKey(Math.random().toString(36).substring(2) + Date.now().toString(36));
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;
    isSubmittingRef.current = true;
    setLoading(true);
    setError(null);

    const form = e.currentTarget;
    const formData = new FormData(form);

    const startsAt = new Date(selectedDate);
    const [time, period] = selectedTime.split(' ');
    let [hours, minutes] = time.split(':').map(Number);
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    startsAt.setHours(hours, minutes, 0, 0);
    if (!privacyConsent) {
      setError('Please acknowledge the Privacy Policy before submitting.');
      setLoading(false);
      isSubmittingRef.current = false;
      return;
    }

    const data = {
      name: fullName.trim() || formData.get('fullName'),
      email: email.trim() || formData.get('email') || undefined,
      phone: phone.trim() || formData.get('phone'),
      desiredTreatment: selectedTreatment || formData.get('treatment') || 'Consultation',
      website_url: formData.get('website_url'),
      captcha_token: captchaToken,
      startsAt: startsAt.toISOString(),
      privacyConsent: true,
      marketingConsent: marketingConsent
    };

    if (!captchaToken) {
      setError('Please wait for human verification to complete, or try reloading the page.');
      setLoading(false);
      isSubmittingRef.current = false;
      return;
    }

    try {
      const patientToken = getPatientAccessToken();
      const headers: Record<string, string> = {
        'Idempotency-Key': idempotencyKey
      };
      if (patientToken) {
        headers['Authorization'] = `Bearer ${patientToken}`;
      }

      await apiClient('/api/v1/public/appointments', {
        method: 'POST',
        data,
        skipAuth: !patientToken,
        headers
      });

      // Clear draft storage only on confirmed backend persistence
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          sessionStorage.removeItem(BOOKING_DRAFT_KEY);
        }
      } catch {
        // Ignore
      }

      setSubmitted(true);
      setTimeout(() => setSubmitted(false), 4500);
      form.reset();
      setFullName('');
      setPhone('');
      setEmail('');
      setPrivacyConsent(false);
      setMarketingConsent(false);
      handleFormChange(); // regenerate for future bookings
    } catch (err: any) {
      // Clear spent token and reset Turnstile widget for fresh token generation
      setCaptchaToken(null);
      try {
        turnstileRef.current?.reset();
      } catch {
        // Ignore widget reset error
      }
      if (shouldRotateIdempotencyOnError(err)) {
        handleFormChange();
      }

      // Never clear form fields on error; keep entered data intact for safe retry
      setError(getPublicFormErrorMessage(err));
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <main className="flex-grow max-w-[1400px] mx-auto w-full px-4 sm:px-6 lg:px-12 py-12 flex flex-col lg:flex-row gap-10 lg:gap-12 relative z-10 pt-28 md:pt-36 pb-24">

      {/* Booking Flow (Left Canvas) */}
      <div className="flex-grow flex flex-col gap-8">
        <Reveal className="flex flex-col mb-4">
          <nav aria-label="Breadcrumb" className="mb-4">
            <Link to="/" className="inline-flex items-center gap-2 group w-fit text-xs font-bold uppercase tracking-widest text-zinc-500 hover:text-[#DCA51B] transition-colors">
              <ArrowLeft className="w-4 h-4 text-[#DCA51B] transition-transform group-hover:-translate-x-1" />
              <span>Back to Home</span>
            </Link>
          </nav>

          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[54px] text-zinc-900 leading-[1.1] mb-3">
            Book Your Dental Visit<span className="text-[#DCA51B]">.</span>
          </h1>
          <p className="text-zinc-600 text-sm sm:text-base font-sans font-light max-w-2xl leading-relaxed">
            Choose your treatment and pick a convenient appointment date and time with Dr. Amit Kumar.
          </p>
        </Reveal>

        {submitted ? (
          <Reveal>
            <div className="luxury-card rounded-3xl p-8 sm:p-14 text-center flex flex-col items-center">
              <div className="w-16 h-16 rounded-full bg-[#DCA51B]/15 border border-[#DCA51B] flex items-center justify-center mb-5">
                <CheckCircle2 className="w-8 h-8 text-[#DCA51B]" />
              </div>
              <h2 className="font-serif font-bold text-3xl text-zinc-900 mb-3">Appointment Requested</h2>
              <p className="text-zinc-600 text-base max-w-lg font-sans leading-relaxed font-light mb-8">
                Thank you! Our dental team has received your request and will contact you promptly to confirm your appointment.
              </p>
              <Link to="/" className="btn-gold-luxury">
                <span>RETURN TO HOME</span>
              </Link>
            </div>
          </Reveal>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            {error && (
              <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm border border-red-100 text-center font-medium">
                {error}
              </div>
            )}

            {/* Honeypot field for anti-spam */}
            <div style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true">
              <label htmlFor="booking_website_url">Website URL</label>
              <input type="text" id="booking_website_url" name="website_url" tabIndex={-1} autoComplete="off" />
            </div>

            {/* Step 1: Treatment */}
            <Reveal delay={0.1}>
              <div className="luxury-card rounded-3xl p-6 sm:p-8">
                <div className="flex items-center gap-3 mb-6">
                  <span className="w-7 h-7 rounded-full bg-[#FAF7F2] border border-[#DCA51B]/40 text-[#DCA51B] font-serif font-bold text-sm flex items-center justify-center">1</span>
                  <h2 className="font-serif text-2xl font-bold text-zinc-900">Select Treatment</h2>
                </div>
                <div className="flex flex-wrap gap-3">
                  {treatmentOptions.map((treatment) => {
                    const Icon = treatment.icon;
                    return (
                      <label key={treatment.name} className="cursor-pointer relative group">
                        <input 
                          type="radio" 
                          name="treatment" 
                          value={treatment.name} 
                          checked={selectedTreatment === treatment.name} 
                          onChange={() => {
                            setSelectedTreatment(treatment.name);
                            updateDraft({ selectedTreatment: treatment.name });
                          }}
                          className="peer sr-only" 
                        />
                        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF7F2] text-zinc-700 font-sans text-xs sm:text-sm font-medium border border-[#E8E2D5] peer-checked:border-[#DCA51B] peer-checked:bg-[#DCA51B] peer-checked:text-[#141518] peer-checked:font-bold transition-all transform group-hover:scale-[1.02] peer-checked:shadow-md">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{treatment.name}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </Reveal>

            {/* Step 2 & 3: Date and Time */}
            <Reveal delay={0.2}>
              <div className="luxury-card rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row gap-8">
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-full bg-[#FAF7F2] border border-[#DCA51B]/40 text-[#DCA51B] font-serif font-bold text-sm flex items-center justify-center">2</span>
                      <h2 className="font-serif text-2xl font-bold text-zinc-900">Select Date</h2>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-4">
                      <button
                        type="button"
                        aria-label="Previous month"
                        onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))}
                        className="p-1 rounded-lg hover:bg-zinc-100 transition-colors text-zinc-500"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <span className="font-sans font-semibold text-sm text-zinc-700 min-w-[110px] text-center" data-testid="month-year-header">
                        {currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                      </span>
                      <button
                        type="button"
                        aria-label="Next month"
                        onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))}
                        className="p-1 rounded-lg hover:bg-zinc-100 transition-colors text-zinc-500"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-2 text-center font-sans text-xs font-semibold mb-3 text-zinc-400 uppercase tracking-wider">
                    <div>Su</div><div>Mo</div><div>Tu</div><div>We</div><div>Th</div><div>Fr</div><div>Sa</div>
                  </div>
                  <div className="grid grid-cols-7 gap-2 text-center font-sans text-sm mb-4">
                    {generateCalendar(currentMonth).map((date) => {
                      const isSelected = selectedDate.getTime() === date.getTime();
                      const today = new Date();
                      today.setHours(0, 0, 0, 0);
                      const isPast = date < today;
                      const isCurrentMonth = date.getMonth() === currentMonth.getMonth();
                      return (
                        <button
                          type="button"
                          key={date.toISOString()}
                          data-testid={isSelected ? "selected-date" : undefined}
                          disabled={isPast}
                          aria-label={date.toDateString()}
                          aria-current={isSelected ? "date" : undefined}
                          onClick={() => {
                            if (!isPast) {
                              setSelectedDate(date);
                              updateDraft({ selectedDateIso: date.toISOString() });
                              if (!isCurrentMonth) {
                                setCurrentMonth(new Date(date.getFullYear(), date.getMonth(), 1));
                              }
                            }
                          }}
                          className={`p-2 rounded-xl transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-inset ${isPast
                              ? 'text-zinc-300 cursor-not-allowed opacity-50'
                              : 'cursor-pointer'
                            } ${isSelected
                              ? 'bg-[#DCA51B] text-[#141518] font-bold shadow-sm transform hover:scale-105'
                              : !isPast
                                ? `hover:bg-[#DCA51B]/15 hover:text-[#DCA51B] ${!isCurrentMonth ? 'text-zinc-400' : 'text-zinc-700'}`
                                : ''
                            }`}
                        >
                          {date.getDate()}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-sm font-sans text-zinc-500 font-medium bg-[#FAF7F2] py-2 px-3 rounded-lg inline-block">
                    Selected: <span className="text-zinc-900 font-semibold" data-testid="selected-date-summary">{selectedDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span>
                  </div>
                </div>

                <div className="w-px bg-[#E8E2D5] hidden md:block" />

                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="w-7 h-7 rounded-full bg-[#FAF7F2] border border-[#DCA51B]/40 text-[#DCA51B] font-serif font-bold text-sm flex items-center justify-center">3</span>
                    <h2 className="font-serif text-2xl font-bold text-zinc-900">Preferred Time</h2>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {['09:00 AM', '10:30 AM', '02:00 PM', '04:30 PM'].map((time) => {
                      const isSelected = selectedTime === time;
                      return (
                        <label key={time} className="cursor-pointer group relative">
                          <input 
                            type="radio" 
                            name="time" 
                            value={time} 
                            checked={isSelected} 
                            onChange={() => {
                              setSelectedTime(time);
                              updateDraft({ selectedTime: time });
                            }} 
                            className="peer sr-only" 
                          />
                          <div className={`text-center py-3 rounded-xl border font-sans text-xs sm:text-sm transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-[#DCA51B] peer-focus-visible:ring-inset ${isSelected
                              ? 'border-[#DCA51B] text-[#141518] bg-[#DCA51B] font-bold shadow-sm'
                              : 'border-[#E8E2D5] bg-[#FAF7F2]/50 group-hover:border-[#DCA51B]/50'
                            }`}>
                            {time}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Step 4: Details — keep non-Reveal container so Turnstile never mounts inside opacity:0 / transformed wrappers */}
            <div>
              <div className="luxury-card rounded-3xl p-6 sm:p-8">
                <div className="flex items-center gap-3 mb-6">
                  <span className="w-7 h-7 rounded-full bg-[#FAF7F2] border border-[#DCA51B]/40 text-[#DCA51B] font-serif font-bold text-sm flex items-center justify-center">4</span>
                  <h2 className="font-serif text-2xl font-bold text-zinc-900">Patient Details</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

                  <div className="flex flex-col gap-2">
                    <label htmlFor="booking-full-name" className="text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">Full Name</label>
                    <input 
                      id="booking-full-name" 
                      name="fullName" 
                      aria-label="Full Name" 
                      required 
                      type="text" 
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        updateDraft({ fullName: e.target.value });
                      }}
                      placeholder="Johnathan Doe" 
                      className="w-full bg-[#FAF7F2] border border-[#E8E2D5] rounded-xl px-4 py-3.5 font-sans text-sm text-zinc-900 input-glow transition-all" 
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <label htmlFor="booking-phone" className="text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">Phone Number</label>
                    <input 
                      id="booking-phone" 
                      name="phone" 
                      aria-label="Phone Number" 
                      required 
                      type="tel" 
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        updateDraft({ phone: e.target.value });
                      }}
                      placeholder="9341131921" 
                      className="w-full bg-[#FAF7F2] border border-[#E8E2D5] rounded-xl px-4 py-3.5 font-sans text-sm text-zinc-900 input-glow transition-all" 
                    />
                  </div>

                  <div className="flex flex-col gap-2 md:col-span-2">
                    <label htmlFor="booking-email" className="text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">Email Address</label>
                    <input 
                      id="booking-email" 
                      name="email" 
                      aria-label="Email Address" 
                      required 
                      type="email" 
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        updateDraft({ email: e.target.value });
                      }}
                      placeholder="john@example.com" 
                      className="w-full bg-[#FAF7F2] border border-[#E8E2D5] rounded-xl px-4 py-3.5 font-sans text-sm text-zinc-900 input-glow transition-all" 
                    />
                  </div>

                </div>

                {/* Consent Checkboxes + Turnstile */}
                <div
                  ref={turnstileSectionRef}
                  onFocusCapture={triggerTurnstile}
                  onPointerDownCapture={triggerTurnstile}
                  onKeyDownCapture={triggerTurnstile}
                >
                  <div className="flex flex-col gap-3.5 mt-6 pt-5 border-t border-[#E8E2D5]">
                  <div className="flex items-start gap-3">
                    <input
                      id="booking-privacy-consent"
                      name="privacyConsent"
                      type="checkbox"
                      required
                      checked={privacyConsent}
                      onChange={(e) => {
                        setPrivacyConsent(e.target.checked);
                        updateDraft({ privacyConsent: e.target.checked });
                      }}
                      className="mt-1 h-4 w-4 rounded border-[#E8E2D5] text-[#DCA51B] focus:ring-[#DCA51B] focus:ring-offset-0 bg-[#FAF7F2] cursor-pointer"
                    />
                    <label htmlFor="booking-privacy-consent" className="text-xs text-zinc-600 font-sans leading-relaxed cursor-pointer select-none">
                      I have read the{' '}
                      <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer" className="font-semibold text-zinc-900 underline hover:text-[#DCA51B] transition-colors">
                        Privacy Policy
                      </Link>{' '}
                      and understand how my information will be used to respond to my request. <span className="text-rose-500">*</span>
                    </label>
                  </div>

                  <div className="flex items-start gap-3">
                    <input
                      id="booking-marketing-consent"
                      name="marketingConsent"
                      type="checkbox"
                      checked={marketingConsent}
                      onChange={(e) => {
                        setMarketingConsent(e.target.checked);
                        updateDraft({ marketingConsent: e.target.checked });
                      }}
                      className="mt-1 h-4 w-4 rounded border-[#E8E2D5] text-[#DCA51B] focus:ring-[#DCA51B] focus:ring-offset-0 bg-[#FAF7F2] cursor-pointer"
                    />
                    <label htmlFor="booking-marketing-consent" className="text-xs text-zinc-500 font-sans leading-relaxed cursor-pointer select-none">
                      I would like to receive optional updates and announcements from Kush Dental Clinic.
                    </label>
                  </div>
                </div>

                <div className="mt-4">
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
                </div>

                <button type="submit" disabled={loading || !captchaToken || !isTurnstileConfigured} className="btn-gold-luxury w-full mt-4 cursor-pointer group disabled:opacity-70 disabled:cursor-not-allowed">
                  <span>{loading ? 'SUBMITTING...' : 'SUBMIT APPOINTMENT REQUEST'}</span>
                  {!loading && <ArrowRight className="w-4 h-4 text-[#141518] group-hover:translate-x-1.5 transition-transform duration-300" />}
                </button>
                </div>
              </div>
            </div>

          </form>
        )}
      </div>

      {/* Sidebar */}
      <Reveal delay={0.2} className="w-full lg:w-80 flex-shrink-0 flex flex-col gap-6">
        <div className="luxury-card rounded-3xl p-6 sm:p-8 sticky top-28">

          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-2xl bg-[#FAF7F2] border border-[#DCA51B]/30 flex items-center justify-center text-[#DCA51B]">
              <Clock className="w-5 h-5 icon-subtle-pulse" />
            </div>
            <h3 className="font-serif text-xl font-bold text-zinc-900">Clinic Hours</h3>
          </div>

          <ul className="flex flex-col gap-3.5 font-sans text-xs sm:text-sm text-zinc-600">
            {CLINIC_HOURS.map((clinicDay) => (
              <li key={clinicDay.day} className="flex justify-between items-center border-b border-[#E8E2D5] pb-2 last:border-b-0 last:pb-0">
                <span className={`font-medium ${clinicDay.isConcierge ? 'text-zinc-400' : 'text-zinc-900'}`}>{clinicDay.day}</span>
                {clinicDay.isConcierge ? (
                  <span className="text-xs uppercase tracking-wider text-[#DCA51B]">By Concierge</span>
                ) : (
                  <span>{formatTime12Hour(clinicDay.open!)} – {formatTime12Hour(clinicDay.close!)}</span>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-8 p-4 bg-[#FAF7F2] rounded-2xl border border-[#DCA51B]/25 flex flex-col gap-2.5">
            <div className="flex gap-2.5 items-center text-xs font-bold uppercase tracking-wider text-[#C49216]">
              <Info className="w-4 h-4 shrink-0" />
              <span>Dental Emergency?</span>
            </div>
            <p className="font-sans text-xs text-zinc-600 leading-relaxed font-light">
              Severe toothache or oral trauma? Access same-day emergency triage:
            </p>
            <Link
              to="/urgent-visit"
              className="text-xs font-bold text-[#141518] hover:text-[#DCA51B] underline pt-0.5"
            >
              Request Urgent Care &rarr;
            </Link>
          </div>

        </div>
      </Reveal>

    </main>
  );
};

export default Booking;

