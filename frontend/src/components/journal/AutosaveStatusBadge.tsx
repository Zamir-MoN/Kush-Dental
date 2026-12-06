import React, { useState, useEffect } from 'react';
import { Check, Loader2, CloudOff, AlertCircle, History } from 'lucide-react';

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'error' | 'recovered';

export interface AutosaveStatusBadgeProps {
  status: AutosaveStatus;
  lastSavedAt: Date | null;
  onRetry?: () => void;
  className?: string;
}

function formatRelativeTime(date: Date | null): string {
  if (!date) return '';
  const now = Date.now();
  const diffSec = Math.floor((now - date.getTime()) / 1000);

  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  return `${diffHour}h ago`;
}

export const AutosaveStatusBadge: React.FC<AutosaveStatusBadgeProps> = ({
  status,
  lastSavedAt,
  onRetry,
  className = '',
}) => {
  const [, setTick] = useState(0);

  // Re-render periodically to keep "Saved X ago" time current
  useEffect(() => {
    if (status !== 'saved' || !lastSavedAt) return;
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 10000);
    return () => clearInterval(interval);
  }, [status, lastSavedAt]);

  if (status === 'idle') {
    return null;
  }

  let icon = <Check size={13} className="text-emerald-600" />;
  let text = `Saved ${formatRelativeTime(lastSavedAt)}`;
  let colorClasses = 'bg-emerald-50/80 text-emerald-800 border-emerald-200/60';

  if (status === 'saving') {
    icon = <Loader2 size={13} className="animate-spin text-[#DCA51B]" />;
    text = 'Saving...';
    colorClasses = 'bg-[#FAF3E0] text-[#8C6B14] border-[#DCA51B]/40';
  } else if (status === 'offline') {
    icon = <CloudOff size={13} className="text-amber-600" />;
    text = 'Offline — stored locally';
    colorClasses = 'bg-amber-50 text-amber-800 border-amber-200';
  } else if (status === 'error') {
    icon = <AlertCircle size={13} className="text-rose-600" />;
    text = 'Save failed — retrying';
    colorClasses = 'bg-rose-50 text-rose-800 border-rose-200';
  } else if (status === 'recovered') {
    icon = <History size={13} className="text-blue-600" />;
    text = 'Draft restored';
    colorClasses = 'bg-blue-50 text-blue-800 border-blue-200';
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border shadow-2xs transition-all duration-300 ${colorClasses} ${className}`}
    >
      {icon}
      <span>{text}</span>
      {status === 'error' && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-1 underline font-semibold hover:text-rose-950 cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  );
};

