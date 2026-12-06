import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, Lock, Eye, EyeOff, AlertCircle, ArrowRight, ShieldCheck, HeartHandshake, Loader2, AlertTriangle, Calendar, Award } from 'lucide-react';
import { usePatientAuth } from '../../context/PatientAuthContext';
import { ApiError } from '../../lib/apiClient';
import { AnimatedLogo } from '../../components/ui/AnimatedLogo';
import { ProfileSelectionModal } from '../../components/portal/ProfileSelectionModal';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: any) => void;
          renderButton: (parent: HTMLElement, options: any) => void;
          prompt: (momentListener?: any) => void;
          cancel: () => void;
        };
      };
    };
  }
}

const GoogleIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
  </svg>
);

export const PatientLogin: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<'idle' | 'ready' | 'unconfigured' | 'error'>('idle');

  const {
    login,
    loginWithGoogle,
    isAuthenticated,
    hasActiveProfile,
    requiresProfileSelection,
    isProfileSelectorOpen,
  } = usePatientAuth();

  const navigate = useNavigate();
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  // If already logged in and active profile selected, redirect to profile or home
  useEffect(() => {
    if (isAuthenticated && hasActiveProfile && !requiresProfileSelection) {
      navigate('/portal/profile', { replace: true });
    }
  }, [isAuthenticated, hasActiveProfile, requiresProfileSelection, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await login({ email, password });
      if (response.requiresProfileSelection) {
        // Modal opens automatically via context
      } else {
        // Single profile selected automatically on backend
        navigate('/portal/profile', { replace: true });
      }
    } catch (err: any) {
      if (err instanceof ApiError) {
        setError(err.message || 'Invalid email or password.');
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleCredentialResponse = useCallback(async (response: { credential?: string }) => {
    if (!response || !response.credential) {
      setError('Google identity verification was not completed. Please try again.');
      return;
    }

    setError(null);
    setIsGoogleSubmitting(true);

    try {
      const tokenResp = await loginWithGoogle(response.credential);
      if (tokenResp.requiresProfileSelection) {
        // Multi-profile account: modal opens automatically
      } else {
        navigate('/portal/profile', { replace: true });
      }
    } catch (err: any) {
      const status = err?.status || (err instanceof ApiError ? err.status : undefined);
      if (status === 403) {
        setError(err.message || 'This Google account is not associated with an activated patient portal account. Please contact reception.');
      } else if (status === 401) {
        setError(err.message || 'Invalid or expired Google identity token. Please try again.');
      } else if (status === 503) {
        setError(err?.message || 'Google authentication is temporarily unavailable. Please use your email and initial password.');
      } else {
        setError(err?.message || 'Google sign-in could not be completed. Please try again or use your password.');
      }
    } finally {
      setIsGoogleSubmitting(false);
    }
  }, [loginWithGoogle, navigate]);

  // Initialize Google Identity Services
  useEffect(() => {
    if (!googleClientId) {
      setGoogleStatus('unconfigured');
      return;
    }

    const initGoogle = () => {
      try {
        if (window.google?.accounts?.id && googleBtnContainerRef.current) {
          window.google.accounts.id.initialize({
            client_id: googleClientId,
            callback: handleGoogleCredentialResponse,
            auto_select: false,
            cancel_on_tap_outside: true,
          });

          // Clear prior rendered button if any
          googleBtnContainerRef.current.innerHTML = '';

          window.google.accounts.id.renderButton(
            googleBtnContainerRef.current,
            {
              type: 'standard',
              theme: 'outline',
              size: 'large',
              text: 'continue_with',
              shape: 'pill',
              logo_alignment: 'left',
              width: 320,
            }
          );
          setGoogleStatus('ready');
        }
      } catch (err) {
        console.warn('Google Identity Services initialization notice:', err);
        setGoogleStatus('error');
      }
    };

    if (window.google?.accounts?.id) {
      initGoogle();
    } else {
      const existingScript = document.getElementById('google-gsi-client');
      if (!existingScript) {
        const script = document.createElement('script');
        script.id = 'google-gsi-client';
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = () => {
          initGoogle();
        };
        script.onerror = () => {
          script.remove();
          setGoogleStatus('error');
        };
        document.head.appendChild(script);
      } else {
        existingScript.addEventListener('load', initGoogle);
        return () => existingScript.removeEventListener('load', initGoogle);
      }
    }
  }, [googleClientId, handleGoogleCredentialResponse]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex flex-col justify-center pt-24 pb-12 sm:pt-28 sm:pb-16 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      {/* Background Decorative Accents */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-gradient-to-b from-[#DCA51B]/10 to-transparent pointer-events-none blur-3xl" />

      {/* Main Split Layout Container */}
      <div className="mx-auto w-full max-w-4xl relative z-10">
        <div className="bg-[#FAF7F2] border border-[#DDD5C5] rounded-3xl shadow-[14px_14px_32px_rgba(195,185,170,0.4),-10px_-10px_24px_rgba(255,255,255,0.9)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          
          {/* Left Hero / Brand Showcase Column (Desktop Only: hidden on mobile) */}
          <div className="hidden lg:flex lg:col-span-5 bg-gradient-to-br from-[#1E2024] via-[#16171B] to-[#0F1013] p-7 sm:p-10 flex-col justify-between relative text-stone-100 overflow-hidden">
            {/* Ambient luxury glow overlay */}
            <div className="absolute -top-24 -left-24 w-64 h-64 rounded-full bg-[#DCA51B]/20 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -right-24 w-64 h-64 rounded-full bg-[#DCA51B]/15 blur-3xl pointer-events-none" />

            <div className="relative z-10">
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.4 }}
                className="inline-flex items-center justify-center p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 shadow-inner mb-6"
              >
                <AnimatedLogo size={42} animate={true} className="w-10 h-10" />
              </motion.div>

              <h1 className="font-serif font-black text-2xl sm:text-3xl text-white tracking-tight leading-tight">
                Patient & Family Portal
              </h1>
              <p className="mt-2.5 text-xs sm:text-sm text-stone-300 font-normal leading-relaxed">
                Seamless digital access to upcoming appointments, treatment records, and linked family profiles.
              </p>

              {/* Highlights List */}
              <div className="mt-8 space-y-3.5 pt-6 border-t border-white/10 text-xs text-stone-300">
                <div className="flex items-start gap-3">
                  <div className="p-1.5 rounded-lg bg-[#DCA51B]/20 border border-[#DCA51B]/30 text-[#DCA51B] shrink-0 mt-0.5">
                    <Calendar size={14} />
                  </div>
                  <div>
                    <strong className="text-white font-medium block">Live Appointment Status</strong>
                    <span>Track upcoming visits, token positions, and rescheduled slots.</span>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 shrink-0 mt-0.5">
                    <ShieldCheck size={14} />
                  </div>
                  <div>
                    <strong className="text-white font-medium block">Secure Family Health Records</strong>
                    <span>Switch between family dependents under a single phone number.</span>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-1.5 rounded-lg bg-amber-500/20 border border-amber-500/30 text-amber-400 shrink-0 mt-0.5">
                    <Award size={14} />
                  </div>
                  <div>
                    <strong className="text-white font-medium block">Personalized Care Insights</strong>
                    <span>View doctor notes, treatment summaries, and follow-up guidance.</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Clinic Footer in Left Column */}
            <div className="relative z-10 mt-8 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] text-stone-400">
              <span>Dr. Amit Kumar BDS, MDS</span>
              <span className="text-[#DCA51B] font-semibold">Precision Dentistry</span>
            </div>
          </div>

          {/* Form Column */}
          <div className="w-full lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-[#FAF7F2]">
            <div className="max-w-md w-full mx-auto">
              {/* Mobile-only clinic logo & badge */}
              <div className="lg:hidden text-center mb-6">
                <div className="inline-flex items-center justify-center p-2.5 rounded-2xl bg-[#EFEAE2] border border-[#DDD5C5] shadow-sm mb-3">
                  <AnimatedLogo size={36} animate={true} className="w-9 h-9" />
                </div>
                <h1 className="font-serif font-black text-2xl text-slate-900 tracking-tight">
                  Patient Portal
                </h1>
                <p className="mt-1 text-xs text-slate-600">
                  Access your appointments, family profiles & records
                </p>
              </div>

              <div className="hidden lg:block mb-6">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  Sign in to your account
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500">
                  Enter your registered contact details or use Google
                </p>
              </div>

              {/* Global Error Banner */}
              {error && (
                <motion.div
                  initial={{ opacity: 0, height: 0, scale: 0.95 }}
                  animate={{ opacity: 1, height: 'auto', scale: 1 }}
                  transition={{ duration: 0.2 }}
                  id="patient-login-error"
                  data-testid="patient-login-error"
                  className="mb-5 rounded-2xl bg-rose-50 p-3.5 border border-rose-200 text-rose-800 shadow-xs flex items-center gap-2.5 text-xs sm:text-sm font-semibold"
                >
                  <AlertCircle size={18} className="text-rose-600 shrink-0" />
                  <span>{error}</span>
                </motion.div>
              )}

              <form className="space-y-4" onSubmit={handleSubmit}>
                {/* Email Field */}
                <div>
                  <label
                    htmlFor="patient-email"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1.5"
                  >
                    Registered Email
                  </label>
                  <div className="relative group">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Mail size={16} className="text-slate-400 group-focus-within:text-[#9E730E] transition-colors" />
                    </div>
                    <input
                      id="patient-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      disabled={isSubmitting || isGoogleSubmitting}
                      className="block w-full rounded-2xl bg-white border border-[#D6CDBD] pl-10 pr-4 py-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 shadow-[inset_1px_1px_3px_rgba(0,0,0,0.06)] focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/20 transition-all outline-none disabled:opacity-60"
                      placeholder="your.email@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                {/* Password Field */}
                <div>
                  <label
                    htmlFor="patient-password"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative group">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Lock size={16} className="text-slate-400 group-focus-within:text-[#9E730E] transition-colors" />
                    </div>
                    <input
                      id="patient-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      disabled={isSubmitting || isGoogleSubmitting}
                      className="block w-full rounded-2xl bg-white border border-[#D6CDBD] pl-10 pr-11 py-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 shadow-[inset_1px_1px_3px_rgba(0,0,0,0.06)] focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/20 transition-all outline-none disabled:opacity-60"
                      placeholder="••••••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {/* Initial Password Helpful Notice */}
                <div className="rounded-xl bg-[#F6F1E8] p-3 border border-[#E0D7C6] text-[11.5px] text-slate-700 flex items-start gap-2 shadow-[inset_1px_1px_3px_rgba(0,0,0,0.03)]">
                  <ShieldCheck size={16} className="text-[#9E730E] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-900">First time logging in?</span> Your initial password is your 10-digit registered phone number (without +91). Contact our reception if your account is not yet activated.
                  </div>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isSubmitting || isGoogleSubmitting}
                  data-testid="patient-login-submit"
                  className="w-full btn-gold-solid py-3.5 px-4 rounded-2xl text-xs font-black tracking-wider uppercase flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(220,165,27,0.35)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Signing In...</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </form>

              {/* Method Divider */}
              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#DDD5C5]" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-[#FAF7F2] px-3 text-slate-500 font-extrabold tracking-wider text-[10px] rounded-full border border-[#DDD5C5] shadow-2xs">
                    Or continue with
                  </span>
                </div>
              </div>

              {/* Method B — Continue with Google */}
              <div className="space-y-3">
                <div 
                  id="google-patient-signin-section"
                  data-testid="google-patient-signin-section"
                  className="flex flex-col items-center justify-center min-h-[44px]"
                >
                  {isGoogleSubmitting ? (
                    <div 
                      id="google-patient-verifying-indicator"
                      data-testid="google-patient-verifying-indicator"
                      className="flex items-center justify-center gap-2.5 py-3 px-6 rounded-full bg-[#FAF7F2] border border-[#DDD5C5] shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] text-xs font-bold text-[#9E730E]"
                    >
                      <Loader2 size={16} className="animate-spin text-[#DCA51B]" />
                      <span>Verifying Google identity...</span>
                    </div>
                  ) : (
                    <>
                      <div 
                        id="google-patient-signin-btn-container"
                        ref={googleBtnContainerRef} 
                        className="flex justify-center w-full"
                      />
                      {googleStatus === 'unconfigured' && (
                        <div 
                          id="google-patient-unconfigured-notice"
                          data-testid="google-patient-unconfigured-notice"
                          className="flex items-center justify-center gap-2 rounded-2xl bg-white border border-[#DDD5C5] py-2.5 px-4 text-xs font-semibold text-slate-700 text-center w-full shadow-xs"
                        >
                          <GoogleIcon className="w-4 h-4 shrink-0 opacity-80" />
                          <span>Continue with Google</span>
                        </div>
                      )}
                      {googleStatus === 'error' && (
                        <div 
                          id="google-patient-error-notice"
                          data-testid="google-patient-error-notice"
                          className="flex items-center justify-center gap-2 rounded-2xl bg-slate-100 border border-slate-200 py-2 px-3 text-xs text-slate-600 text-center w-full"
                        >
                          <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                          <span>Google sign-in unavailable. Please use password login.</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Additional Links */}
              <div className="mt-6 pt-4 border-t border-[#DDD5C5] text-center space-y-2">
                <Link
                  to="/#contact"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9E730E] hover:text-[#B88714] transition-colors"
                >
                  <HeartHandshake size={14} className="text-[#DCA51B]" />
                  Send an Inquiry
                </Link>
                <div>
                  <Link
                    to="/"
                    className="text-[11px] text-slate-500 hover:text-slate-800 underline underline-offset-2 transition-colors"
                  >
                    Back to Kush Dental Home
                  </Link>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Profile Selection Modal if multiple profiles exist */}
      <ProfileSelectionModal
        isOpen={isProfileSelectorOpen}
        onProfileSelected={() => {
          navigate('/portal/profile', { replace: true });
        }}
      />
    </div>
  );
};
