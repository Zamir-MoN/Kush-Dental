import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Mail, Lock, Eye, EyeOff, AlertCircle, ArrowRight, ShieldCheck, Loader2, AlertTriangle, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePatientAuth } from '../../context/PatientAuthContext';
import { AnimatedLogo } from '../ui/AnimatedLogo';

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

export interface PatientLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const PatientLoginModal: React.FC<PatientLoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<'idle' | 'ready' | 'unconfigured' | 'error'>('idle');

  const navigate = useNavigate();
  const { setAuthenticatedUser, isAuthenticated: isStaffAuth } = useAuth();
  const { login, loginWithGoogle, isAuthenticated: isPatientAuth } = usePatientAuth();
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const googleCallbackRef = useRef<(response: { credential?: string }) => void>(() => {});

  // If already authenticated when modal opens or becomes authenticated, close modal & redirect
  useEffect(() => {
    if (isOpen) {
      if (isStaffAuth) {
        onClose();
        navigate('/staff/dashboard');
      } else if (isPatientAuth) {
        onClose();
        navigate('/book');
      }
    }
  }, [isOpen, isStaffAuth, isPatientAuth, onClose, navigate]);

  // Lock background scrolling and Lenis while modal is open (compensating scrollbar width to prevent layout shift)
  useEffect(() => {
    if (!isOpen) return;

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const originalOverflow = document.body.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const lenisInstance = typeof window !== 'undefined' ? (window as any).__lenis : null;
    if (lenisInstance && typeof lenisInstance.stop === 'function') {
      lenisInstance.stop();
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
      if (lenisInstance && typeof lenisInstance.start === 'function') {
        lenisInstance.start();
      }
    };
  }, [isOpen]);

  // Dismiss on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Clear form state when modal closes/opens
  useEffect(() => {
    if (isOpen) {
      setError(null);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const data: any = await login({ email: email.trim(), password: password.trim() });
      if (data?.role === 'DOCTOR' || data?.role === 'STAFF') {
        setAuthenticatedUser(data.access_token, data.user);
        onSuccess?.();
        onClose();
        navigate(data.redirect_url || '/staff/dashboard');
      } else {
        onSuccess?.();
        onClose();
        if (data?.redirect_url) navigate(data.redirect_url);
      }
    } catch (err: any) {
      setError(err?.message || 'Invalid email or password.');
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
      const data: any = await loginWithGoogle(response.credential);
      if (data?.role === 'DOCTOR' || data?.role === 'STAFF') {
        setAuthenticatedUser(data.access_token, data.user);
        onSuccess?.();
        onClose();
        navigate(data.redirect_url || '/staff/dashboard');
      } else {
        onSuccess?.();
        onClose();
        if (data?.redirect_url) navigate(data.redirect_url);
      }
    } catch (err: any) {
      const status = err?.status;
      if (status === 403) {
        setError(err?.message || 'This Google account is not authorized. Please contact reception.');
      } else if (status === 401) {
        setError(err?.message || 'Invalid or expired Google identity token. Please try again.');
      } else if (status === 503) {
        setError(err?.message || 'Google authentication is temporarily unavailable. Please use your email and initial password.');
      } else {
        setError(err?.message || 'Google sign-in could not be completed. Please try again or use your password.');
      }
    } finally {
      setIsGoogleSubmitting(false);
    }
  }, [loginWithGoogle, setAuthenticatedUser, onSuccess, onClose, navigate]);

  useEffect(() => {
    googleCallbackRef.current = handleGoogleCredentialResponse;
  }, [handleGoogleCredentialResponse]);

  // Initialize Google Identity Services (only once per modal open; never re-wipe on callback identity changes)
  useEffect(() => {
    if (!isOpen) return;

    if (!googleClientId) {
      setGoogleStatus('unconfigured');
      return;
    }

    const initGoogle = () => {
      try {
        if (window.google?.accounts?.id && googleBtnContainerRef.current) {
          window.google.accounts.id.initialize({
            client_id: googleClientId,
            callback: (res: { credential?: string }) => googleCallbackRef.current(res),
            auto_select: false,
            cancel_on_tap_outside: true,
          });

          googleBtnContainerRef.current.innerHTML = '';

          const buttonWidth = Math.min(320, Math.max(240, googleBtnContainerRef.current.clientWidth || 300));

          window.google.accounts.id.renderButton(
            googleBtnContainerRef.current,
            {
              type: 'standard',
              theme: 'outline',
              size: 'large',
              text: 'continue_with',
              shape: 'pill',
              logo_alignment: 'left',
              width: buttonWidth,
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
  }, [isOpen, googleClientId]);

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <div 
          role="dialog"
          aria-modal="true"
          aria-labelledby="patient-login-modal-title"
          className="fixed inset-0 z-[120] flex items-start sm:items-center justify-center p-4 sm:p-6 overflow-y-auto overscroll-contain"
        >
          {/* Dim Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="fixed inset-0 bg-black/65 transform-gpu"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="relative my-auto w-full max-w-md rounded-3xl bg-[#FAF7F2] border border-[#DDD5C5] shadow-[0_24px_64px_rgba(20,21,24,0.24)] p-5 sm:p-8 overflow-hidden z-10 transform-gpu"
          >
            {/* Top Luxury Gold Sheen Accent Line */}
            <div className="absolute top-0 left-8 right-8 h-[2px] bg-gradient-to-r from-transparent via-[#DCA51B] to-transparent pointer-events-none" />

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              data-testid="patient-login-modal-close"
              className="absolute top-5 right-5 p-2 rounded-full text-slate-500 hover:text-slate-800 hover:bg-[#EAE4D9] transition-colors cursor-pointer"
              aria-label="Close login modal"
            >
              <X size={18} />
            </button>

            {/* Modal Header */}
            <div className="text-center mb-6">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#EFEAE2] border border-[#DDD5C5] shadow-inner mb-3">
                <AnimatedLogo size={32} animate={false} className="w-8 h-8" />
              </div>
              <h2 id="patient-login-modal-title" className="font-serif font-black text-2xl text-slate-900 tracking-tight">
                Patient Sign In
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Patient, doctor & staff access portal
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
                className="mb-4 rounded-2xl bg-rose-50 p-3.5 border border-rose-200 text-rose-800 shadow-xs flex items-center gap-2.5 text-xs font-semibold"
              >
                <AlertCircle size={18} className="text-rose-600 shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}

            <form className="space-y-4" onSubmit={handleSubmit}>
              {/* Email Field */}
              <div>
                <label
                  htmlFor="modal-patient-email"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1.5"
                >
                  Registered Email
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <Mail size={16} className="text-slate-400 group-focus-within:text-[#9E730E] transition-colors" />
                  </div>
                  <input
                    id="modal-patient-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    disabled={isSubmitting || isGoogleSubmitting}
                    className="block w-full rounded-2xl bg-white border border-[#D6CDBD] pl-10 pr-4 py-2.5 sm:py-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 shadow-[inset_1px_1px_3px_rgba(0,0,0,0.06)] focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/20 transition-all outline-none disabled:opacity-60"
                    placeholder="your.email@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              {/* Password Field */}
              <div>
                <label
                  htmlFor="modal-patient-password"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <Lock size={16} className="text-slate-400 group-focus-within:text-[#9E730E] transition-colors" />
                  </div>
                  <input
                    id="modal-patient-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    disabled={isSubmitting || isGoogleSubmitting}
                    className="block w-full rounded-2xl bg-white border border-[#D6CDBD] pl-10 pr-11 py-2.5 sm:py-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 shadow-[inset_1px_1px_3px_rgba(0,0,0,0.06)] focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/20 transition-all outline-none disabled:opacity-60"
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

              {/* Initial Password Notice */}
              <div className="rounded-xl bg-[#F6F1E8] p-3 border border-[#E0D7C6] text-[11px] sm:text-[11.5px] text-slate-700 flex items-start gap-2 shadow-[inset_1px_1px_3px_rgba(0,0,0,0.03)]">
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
                className="w-full btn-gold-solid py-3 px-4 rounded-2xl text-xs font-black tracking-wider uppercase flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(220,165,27,0.35)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-all"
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

            {/* Divider */}
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#DDD5C5]" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-[#FAF7F2] px-3 text-slate-500 font-extrabold tracking-wider text-[10px] rounded-full border border-[#DDD5C5]">
                  Or continue with
                </span>
              </div>
            </div>

            {/* Google Sign-in Section */}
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
                    className="flex items-center justify-center gap-2.5 py-2.5 px-6 rounded-full bg-[#FAF7F2] border border-[#DDD5C5] text-xs font-bold text-[#9E730E]"
                  >
                    <Loader2 size={16} className="animate-spin text-[#DCA51B]" />
                    <span>Verifying Google identity...</span>
                  </div>
                ) : (
                  <>
                    <div 
                      id="google-patient-signin-btn-container"
                      ref={googleBtnContainerRef} 
                      className={`flex items-center justify-center w-full min-h-[44px] transition-opacity duration-150 ${googleStatus === 'ready' ? 'opacity-100' : 'opacity-0'}`}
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

            {/* Modal Footer Assistance Note */}
            <div className="mt-4 pt-3 border-t border-[#DDD5C5] text-center">
              <span className="text-[11px] text-slate-500">
                Need help accessing your records? Call our reception at{' '}
                <a href="tel:+917310889252" className="text-[#9E730E] font-bold hover:underline">
                  +91 73108 89252
                </a>
              </span>
            </div>

          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
};

