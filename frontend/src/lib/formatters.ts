export const CLINIC_TIMEZONE = 'Asia/Kolkata';

export const formatDate = (dateInput: string | Date | undefined | null): string => {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { 
    timeZone: CLINIC_TIMEZONE,
    month: 'short', 
    day: 'numeric', 
    year: 'numeric' 
  }).format(d);
};

export const formatTime = (dateInput: string | Date | undefined | null): string => {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { 
    timeZone: CLINIC_TIMEZONE,
    hour: 'numeric', 
    minute: '2-digit', 
    hour12: true 
  }).format(d);
};

export const formatDateTime = (dateInput: string | Date | undefined | null): string => {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { 
    timeZone: CLINIC_TIMEZONE,
    month: 'short', 
    day: 'numeric', 
    year: 'numeric',
    hour: 'numeric', 
    minute: '2-digit', 
    hour12: true 
  }).format(d);
};

/**
 * Normalizes any date parameter (YYYY-MM-DD or ISO timestamp) to a clinic calendar date string (YYYY-MM-DD)
 * in the Asia/Kolkata timezone. Returns empty string if input is falsy or invalid.
 * Date-only strings like "2026-08-20" are kept exactly as is without timestamp conversion drift.
 */
export const normalizeClinicDate = (dateInput?: string | null): string => {
  if (!dateInput) return '';
  const trimmed = dateInput.trim();
  // Pure date string (YYYY-MM-DD) - return directly to prevent timezone shifts
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  // If it is an ISO timestamp or date-time string, parse and convert to Asia/Kolkata calendar day
  const d = new Date(trimmed);
  if (isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: CLINIC_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
};

/**
 * Returns today's date formatted as YYYY-MM-DD in the clinic's timezone (Asia/Kolkata).
 */
export const getClinicTodayDateStr = (): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: CLINIC_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
};

/**
 * Given a clinic date string (YYYY-MM-DD), returns the ISO start and end UTC boundary strings
 * covering that entire Indian calendar day (Asia/Kolkata, UTC+05:30).
 *
 * For example, for "2026-10-17":
 * - Inclusive start: 2026-10-16T18:30:00.000Z (00:00:00 IST on 2026-10-17)
 * - Exclusive end:   2026-10-17T18:30:00.000Z (00:00:00 IST on 2026-10-18)
 */
export const getDayBoundariesUtc = (dateStr: string): { startIso: string; endIso: string } => {
  const dateOnly = (dateStr || '').trim().split('T')[0];
  const parts = dateOnly.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    const fallback = new Date();
    return {
      startIso: fallback.toISOString(),
      endIso: fallback.toISOString(),
    };
  }
  const [year, month, day] = parts;
  // Indian Standard Time (Asia/Kolkata) is permanently UTC+05:30 (330 minutes = 19,800,000 ms)
  const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
  
  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
};

/**
 * Converts a date string (YYYY-MM-DD) and time string (HH:mm) in Asia/Kolkata timezone to a UTC ISO string.
 */
export const istToUtcIso = (dateStr: string, timeStr: string): string => {
  const parts = dateStr.trim().split('-').map(Number);
  const timeParts = timeStr.trim().split(':').map(Number);
  if (parts.length !== 3 || timeParts.length < 2 || parts.some(isNaN) || timeParts.some(isNaN)) {
    return new Date().toISOString();
  }
  const [year, month, day] = parts;
  const [hours, minutes] = timeParts;
  // Asia/Kolkata is permanently UTC+05:30 (330 minutes)
  const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
  const utcMs = Date.UTC(year, month - 1, day, hours, minutes, 0, 0) - IST_OFFSET_MS;
  return new Date(utcMs).toISOString();
};

/**
 * Checks if a date (YYYY-MM-DD) and time (HH:mm) in Asia/Kolkata is strictly in the future.
 */
export const isFutureDateTimeIST = (dateStr: string, timeStr: string): boolean => {
  if (!dateStr || !timeStr) return false;
  const parts = dateStr.trim().split('-').map(Number);
  const timeParts = timeStr.trim().split(':').map(Number);
  if (parts.length !== 3 || timeParts.length < 2 || parts.some(isNaN) || timeParts.some(isNaN)) {
    return false;
  }
  const [year, month, day] = parts;
  const [hours, minutes] = timeParts;
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return false;
  }
  const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
  const targetUtcMs = Date.UTC(year, month - 1, day, hours, minutes, 0, 0) - IST_OFFSET_MS;
  return targetUtcMs > Date.now();
};

/**
 * Checks whether HTML content has meaningful text or media.
 */
export const isHtmlContentEmpty = (content?: string | null): boolean => {
  if (!content || !content.trim()) return true;
  const stripped = content.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&#160;/g, ' ').trim();
  const hasImage = /<img\s+[^>]*src=/i.test(content);
  return stripped.length === 0 && !hasImage;
};

/**
 * Returns current time in Asia/Kolkata as HH:mm (24-hour format) string.
 */
export const getClinicNowTimeStr = (): string => {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: CLINIC_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date());
  } catch {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
};


