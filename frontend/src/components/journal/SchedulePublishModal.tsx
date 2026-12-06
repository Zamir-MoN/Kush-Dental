import React, { useState, useEffect } from 'react';
import { Calendar, Clock, AlertCircle, X, Check, Globe } from 'lucide-react';
import {
  getClinicTodayDateStr,
  getClinicNowTimeStr,
  istToUtcIso,
  isFutureDateTimeIST,
  formatDateTime,
  CLINIC_TIMEZONE
} from '../../lib/formatters';

interface SchedulePublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (scheduledAtUtcIso: string) => Promise<void>;
  currentScheduledAt?: string | null;
  blogTitle?: string;
}

export const SchedulePublishModal: React.FC<SchedulePublishModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  currentScheduledAt,
  blogTitle,
}) => {
  const [date, setDate] = useState<string>('');
  const [time, setTime] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const minDate = getClinicTodayDateStr();

  // Initialize or reset date and time when opened
  useEffect(() => {
    if (!isOpen) return;

    setError(null);
    if (currentScheduledAt) {
      try {
        const d = new Date(currentScheduledAt);
        // Format to YYYY-MM-DD in Asia/Kolkata
        const dateStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: CLINIC_TIMEZONE,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(d);

        // Format to HH:mm in Asia/Kolkata
        const timeStr = new Intl.DateTimeFormat('en-GB', {
          timeZone: CLINIC_TIMEZONE,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }).format(d);

        setDate(dateStr);
        setTime(timeStr);
        return;
      } catch {
        // Fallback to default
      }
    }

    // Default: Today in clinic timezone, next hour rounded
    const today = getClinicTodayDateStr();
    setDate(today);

    try {
      const nowTime = getClinicNowTimeStr();
      const [h] = nowTime.split(':').map(Number);
      const nextH = (h + 1) % 24;
      const defaultTime = `${String(nextH).padStart(2, '0')}:00`;
      setTime(defaultTime);
    } catch {
      setTime('12:00');
    }
  }, [isOpen, currentScheduledAt]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const isValidFuture = date && time ? isFutureDateTimeIST(date, time) : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!date || !time) {
      setError('Please select both a date and time.');
      return;
    }

    if (!isFutureDateTimeIST(date, time)) {
      setError('Scheduled publication time must be strictly in the future (Asia/Kolkata time).');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const utcIso = istToUtcIso(date, time);
      await onConfirm(utcIso);
      onClose();
    } catch (err: any) {
      setError(err?.details?.detail || err?.message || 'Failed to schedule publication');
    } finally {
      setSubmitting(false);
    }
  };

  const previewIso = date && time ? istToUtcIso(date, time) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E8E2D5] space-y-5 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E8E2D5] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 text-indigo-700 rounded-xl border border-indigo-100">
              <Calendar size={20} />
            </div>
            <div>
              <h3 id="schedule-modal-title" className="text-lg font-bold text-zinc-900 leading-tight">
                {currentScheduledAt ? 'Reschedule Publication' : 'Schedule Publication'}
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Automatically publish this post at the exact chosen time.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-zinc-400 hover:text-zinc-700 p-1.5 rounded-lg hover:bg-zinc-100 transition-colors disabled:opacity-50"
            title="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {blogTitle && (
          <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#E8E2D5] text-xs text-zinc-700">
            <span className="font-semibold text-zinc-900">Post: </span>
            <span className="truncate inline-block max-w-[280px] align-bottom font-medium text-[#8C6B14]">
              {blogTitle}
            </span>
          </div>
        )}

        {/* Timezone Information Banner */}
        <div className="flex items-center gap-2 px-3 py-2 bg-amber-50/80 border border-amber-200/60 rounded-xl text-[11px] text-amber-900 font-medium">
          <Globe size={14} className="shrink-0 text-amber-600" />
          <span>Scheduled in <strong>Asia/Kolkata (IST · UTC+05:30)</strong></span>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Date Input */}
            <div>
              <label htmlFor="schedule-date" className="block text-xs font-bold text-zinc-700 mb-1.5 flex items-center gap-1.5">
                <Calendar size={13} className="text-zinc-500" />
                <span>Date</span>
              </label>
              <input
                id="schedule-date"
                type="date"
                min={minDate}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setError(null);
                }}
                required
                className="w-full px-3 py-2 bg-white border border-[#E8E2D5] rounded-xl text-xs sm:text-sm text-zinc-900 font-medium focus:outline-hidden focus:ring-2 focus:ring-[#DCA51B]/40 focus:border-[#DCA51B] transition-all"
              />
            </div>

            {/* Time Input */}
            <div>
              <label htmlFor="schedule-time" className="block text-xs font-bold text-zinc-700 mb-1.5 flex items-center gap-1.5">
                <Clock size={13} className="text-zinc-500" />
                <span>Time (IST)</span>
              </label>
              <input
                id="schedule-time"
                type="time"
                value={time}
                onChange={(e) => {
                  setTime(e.target.value);
                  setError(null);
                }}
                required
                className="w-full px-3 py-2 bg-white border border-[#E8E2D5] rounded-xl text-xs sm:text-sm text-zinc-900 font-medium focus:outline-hidden focus:ring-2 focus:ring-[#DCA51B]/40 focus:border-[#DCA51B] transition-all"
              />
            </div>
          </div>

          {/* Real-time Schedule Preview */}
          {previewIso && (
            <div className={`p-3 rounded-xl border text-xs transition-colors ${
              isValidFuture
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                : 'bg-rose-50/70 border-rose-200 text-rose-700'
            }`}>
              <div className="flex items-center gap-2 font-semibold">
                {isValidFuture ? <Check size={14} className="text-emerald-600" /> : <AlertCircle size={14} className="text-rose-600" />}
                <span>{isValidFuture ? 'Will publish automatically at:' : 'Selected time is in the past:'}</span>
              </div>
              <div className="mt-1 font-bold text-zinc-900 pl-5">
                {formatDateTime(previewIso)} <span className="text-[10px] text-zinc-500 font-normal">(Asia/Kolkata IST)</span>
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E8E2D5]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 border border-[#E8E2D5] hover:bg-zinc-50 text-zinc-700 text-xs sm:text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !isValidFuture}
              className="px-5 py-2 bg-[#DCA51B] hover:bg-[#C89516] text-[#171717] text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-[#171717]/30 border-t-[#171717] rounded-full animate-spin" />
                  <span>Scheduling...</span>
                </>
              ) : (
                <>
                  <Calendar size={15} />
                  <span>{currentScheduledAt ? 'Update Schedule' : 'Confirm Schedule'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
