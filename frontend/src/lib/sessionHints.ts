// Non-sensitive session hint markers (used to avoid firing doomed refresh calls for anonymous visitors)
const STAFF_SESSION_KEY = 'kush_staff_session';
const PATIENT_SESSION_KEY = 'kush_patient_session';

export const setStaffSessionMarker = (active: boolean) => {
  try {
    if (active) {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STAFF_SESSION_KEY, '1');
      }
      if (typeof document !== 'undefined') {
        document.cookie = `staff_session=1; path=/; max-age=${30 * 24 * 60 * 60}; SameSite=Lax`;
      }
    } else {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STAFF_SESSION_KEY);
      }
      if (typeof document !== 'undefined') {
        document.cookie = 'staff_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
      }
    }
  } catch {
    // Storage access might be restricted in privacy mode
  }
};

export const hasStaffSessionHint = (): boolean => {
  try {
    if (typeof window !== 'undefined' && window.location?.pathname?.startsWith('/staff')) {
      return true;
    }
    if (typeof document !== 'undefined' && document.cookie && /(?:^|;\s*)staff_session=1(?=;|$)/.test(document.cookie)) {
      return true;
    }
    if (typeof localStorage !== 'undefined' && localStorage.getItem(STAFF_SESSION_KEY) === '1') {
      return true;
    }
  } catch {
    // Safe default fallback
  }
  return false;
};

export const setPatientSessionMarker = (active: boolean) => {
  try {
    if (active) {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PATIENT_SESSION_KEY, '1');
      }
      if (typeof document !== 'undefined') {
        document.cookie = `patient_session=1; path=/; max-age=${30 * 24 * 60 * 60}; SameSite=Lax`;
      }
    } else {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(PATIENT_SESSION_KEY);
      }
      if (typeof document !== 'undefined') {
        document.cookie = 'patient_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
      }
    }
  } catch {
    // Storage access might be restricted
  }
};

export const hasPatientSessionHint = (): boolean => {
  try {
    if (typeof window !== 'undefined' && (
      window.location?.pathname?.startsWith('/patient') ||
      window.location?.pathname?.startsWith('/book/manage')
    )) {
      return true;
    }
    if (typeof document !== 'undefined' && document.cookie && /(?:^|;\s*)patient_session=1(?=;|$)/.test(document.cookie)) {
      return true;
    }
    if (typeof localStorage !== 'undefined' && localStorage.getItem(PATIENT_SESSION_KEY) === '1') {
      return true;
    }
  } catch {
    // Safe default fallback
  }
  return false;
};
