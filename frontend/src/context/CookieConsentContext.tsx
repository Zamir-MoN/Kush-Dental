import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { ConsentRecord } from '../lib/cookieConsent';
import {
  getStoredConsent,
  saveConsent,
  onConsentChange,
  CONSENT_STORAGE_KEY,
} from '../lib/cookieConsent';

interface CookieConsentContextType {
  consent: ConsentRecord | null;
  isUndecided: boolean;
  isPreferencesOpen: boolean;
  acceptAll: () => void;
  rejectOptional: () => void;
  saveCustom: (categories: { analytics: boolean; marketing: boolean }) => void;
  openPreferences: () => void;
  closePreferences: () => void;
}

const CookieConsentContext = createContext<CookieConsentContextType | undefined>(undefined);

export const CookieConsentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [consent, setConsent] = useState<ConsentRecord | null>(() => getStoredConsent());
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);

  // Sync state if storage changes across tabs or window events
  useEffect(() => {
    // 1. Same-window custom event subscription
    const unsubscribe = onConsentChange((updatedRecord) => {
      setConsent(updatedRecord);
    });

    const handleReset = () => {
      setConsent(null);
    };

    window.addEventListener('kush_consent_reset', handleReset);

    // 2. Cross-tab native browser storage synchronization
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === CONSENT_STORAGE_KEY || e.key === null) {
        const currentRecord = getStoredConsent();
        setConsent(currentRecord);
      }
    };

    window.addEventListener('storage', handleStorageChange);

    return () => {
      unsubscribe();
      window.removeEventListener('kush_consent_reset', handleReset);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const acceptAll = useCallback(() => {
    saveConsent('all');
    setConsent(getStoredConsent());
    setIsPreferencesOpen(false);
  }, []);

  const rejectOptional = useCallback(() => {
    saveConsent('essential');
    setConsent(getStoredConsent());
    setIsPreferencesOpen(false);
  }, []);

  const saveCustom = useCallback((categories: { analytics: boolean; marketing: boolean }) => {
    saveConsent('custom', categories);
    setConsent(getStoredConsent());
    setIsPreferencesOpen(false);
  }, []);

  const openPreferences = useCallback(() => {
    setIsPreferencesOpen(true);
  }, []);

  const closePreferences = useCallback(() => {
    setIsPreferencesOpen(false);
  }, []);

  const isUndecided = consent === null;

  return (
    <CookieConsentContext.Provider
      value={{
        consent,
        isUndecided,
        isPreferencesOpen,
        acceptAll,
        rejectOptional,
        saveCustom,
        openPreferences,
        closePreferences
      }}
    >
      {children}
    </CookieConsentContext.Provider>
  );
};

export const useCookieConsent = (): CookieConsentContextType => {
  const context = useContext(CookieConsentContext);
  if (!context) {
    // Resilient fallback when components like Footer are rendered in isolated unit tests
    return {
      consent: null,
      isUndecided: false,
      isPreferencesOpen: false,
      acceptAll: () => {},
      rejectOptional: () => {},
      saveCustom: () => {},
      openPreferences: () => {},
      closePreferences: () => {},
    };
  }
  return context;
};

