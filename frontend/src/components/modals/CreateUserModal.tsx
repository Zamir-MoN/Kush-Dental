import React, { useState, useEffect, useRef } from 'react';
import { UserPlus, X, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { CustomSelect } from '../ui/CustomSelect';

export interface CreatedUser {
  id: string;
  email: string;
  role: 'DOCTOR' | 'STAFF' | 'ADMIN';
  createdAt: string;
  updatedAt: string;
}

interface CreateUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (user: CreatedUser) => void;
  onUserCreated?: (user: CreatedUser) => void;
}

export const CreateUserModal: React.FC<CreateUserModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onUserCreated,
}) => {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'STAFF' | 'DOCTOR'>('STAFF');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setEmail('');
      setRole('STAFF');
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setError(null);
      setIsSubmitting(false);

      const timer = setTimeout(() => {
        emailInputRef.current?.focus();
      }, 50);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isSubmitting) {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);

      return () => {
        clearTimeout(timer);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();

    if (!cleanEmail) {
      setError('Email address is required.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please provide a valid email address.');
      return;
    }

    if (!password) {
      setError('Password is required.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (password.length > 128) {
      setError('Password cannot exceed 128 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = {
        email: cleanEmail,
        password,
        role,
      };

      const created = await apiClient<CreatedUser>('/api/v1/users', {
        method: 'POST',
        data: payload,
      });

      (onSuccess || onUserCreated)?.(created);
      onClose();
    } catch (err: any) {
      const detail = err.details?.detail || err.response?.data?.detail;
      const detailMsg = typeof detail === 'string' ? detail : (detail?.message || detail?.detail);

      if (err.status === 409) {
        setError(detailMsg || 'An account with this email address already exists.');
      } else if (err.status === 422) {
        setError(detailMsg || err.message || 'Validation error: please verify password and email formatting.');
      } else if (err.status === 403) {
        setError('You do not have permission to create user accounts.');
      } else {
        setError(detailMsg || err.message || 'Failed to create user account.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-user-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-lg bg-[#FAF7F2] rounded-3xl border border-[#E2DACB] shadow-2xl p-6 sm:p-8 space-y-6 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-[#E8E2D5]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#DCA51B]/15 text-[#8C6B14] border border-[#DCA51B]/30 shadow-xs">
              <UserPlus size={22} className="text-[#8C6B14]" />
            </div>
            <div>
              <h2 id="create-user-title" className="text-lg sm:text-xl font-bold text-zinc-900 tracking-tight">
                Create User Account
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Provision a new internal account for staff or doctor
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="p-1.5 text-zinc-400 hover:text-zinc-600 rounded-xl hover:bg-zinc-200/50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="bg-red-50 text-red-700 p-3.5 sm:p-4 rounded-xl text-xs sm:text-sm border border-red-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
            <div className="flex-1 font-medium">{error}</div>
          </div>
        )}

        {/* User Creation Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-4 sm:space-y-5">
          <div>
            <label htmlFor="create-user-email" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Email Address <span className="text-red-500">*</span>
            </label>
            <input
              ref={emailInputRef}
              id="create-user-email"
              type="email"
              required
              disabled={isSubmitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. staff.member@kushdental.in"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E2DACB] text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#DCA51B]/50 focus:border-[#DCA51B] transition-all text-sm disabled:opacity-50"
            />
          </div>

          <div>
            <label htmlFor="create-user-role" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Account Role <span className="text-red-500">*</span>
            </label>
            <CustomSelect
              id="create-user-role"
              disabled={isSubmitting}
              value={role}
              onChange={(val) => setRole(val as 'STAFF' | 'DOCTOR')}
              className="w-full"
              options={[
                { value: 'STAFF', label: 'Staff (Operations, Leads, Patients)' },
                { value: 'DOCTOR', label: 'Doctor (Clinical, User Management)' },
              ]}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="create-user-password" className="block text-xs font-bold uppercase tracking-wider text-zinc-600">
                Password <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-xs text-zinc-500 hover:text-zinc-700 flex items-center gap-1 cursor-pointer"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{showPassword ? 'Hide' : 'Show'}</span>
              </button>
            </div>
            <input
              id="create-user-password"
              type={showPassword ? 'text' : 'password'}
              required
              disabled={isSubmitting}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              minLength={8}
              maxLength={128}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E2DACB] text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#DCA51B]/50 focus:border-[#DCA51B] transition-all text-sm disabled:opacity-50"
            />
          </div>

          <div>
            <label htmlFor="create-user-confirm-password" className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
              Confirm Password <span className="text-red-500">*</span>
            </label>
            <input
              id="create-user-confirm-password"
              type={showPassword ? 'text' : 'password'}
              required
              disabled={isSubmitting}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              minLength={8}
              maxLength={128}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E2DACB] text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#DCA51B]/50 focus:border-[#DCA51B] transition-all text-sm disabled:opacity-50"
            />
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E8E2D5]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm text-zinc-600 hover:bg-zinc-200/60 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-[#141518] bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] shadow-sm hover:brightness-105 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Creating User...</span>
                </>
              ) : (
                <>
                  <UserPlus size={16} />
                  <span>Create Account</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
