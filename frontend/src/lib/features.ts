/**
 * Centralized feature flags for Kush Dental Clinic.
 * Allows safe, single-point toggling of temporary administrative and testing features.
 */

export const isManualDeleteEnabled = (): boolean => {
  return import.meta.env.VITE_ENABLE_MANUAL_DELETE === 'true';
};
