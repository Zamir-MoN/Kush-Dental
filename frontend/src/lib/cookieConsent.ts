/**
 * Kush Dental Clinic - Cookie Consent & Multi-Tier Storage Governance
 *
 * Implements granular, versioned consent persistence across multiple resilient tiers:
 * Tier 1: localStorage (primary persistent store)
 * Tier 2: document.cookie (cross-device & private mode fallback)
 * Tier 3: sessionStorage (session fallback if persistent storage blocked)
 * Tier 4: In-memory fallback (sandbox / strict security environments)
 *
 * Pure first-party storage: No sensitive patient data, PII, or auth tokens are stored here.
 */

export const CONSENT_POLICY_VERSION = 1;
export const CONSENT_SCHEMA_VERSION = 1;
export const CONSENT_STORAGE_KEY = 'kush_cookie_consent_v1';

export interface CookieCategories {
  essential: boolean; // Always true
  analytics: boolean; // Optional: Usage analytics
  marketing: boolean; // Optional: Campaign / updates
}

export type ConsentDecision = 'all' | 'essential' | 'custom';

export interface ConsentRecord {
  policyVersion: number;
  schemaVersion: number;
  decision: ConsentDecision;
  categories: CookieCategories;
  timestamp: string; // ISO 8601
}

// In-memory fallback if all browser storage APIs are blocked by sandboxing or quotas
let memoryFallbackRecord: ConsentRecord | null = null;

/**
 * Safe browser storage access helpers that guarantee ZERO SecurityError exceptions.
 */
function safeGetLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage || null;
  } catch {
    return null;
  }
}

function safeGetSessionStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage || null;
  } catch {
    return null;
  }
}

function safeGetCookie(name: string): string | null {
  try {
    if (typeof document === 'undefined') return null;
    const cookies = document.cookie ? document.cookie.split(';') : [];
    const prefix = `${name}=`;
    for (let i = 0; i < cookies.length; i++) {
      const c = cookies[i].trim();
      if (c.startsWith(prefix)) {
        return decodeURIComponent(c.substring(prefix.length));
      }
    }
    return null;
  } catch {
    return null;
  }
}

function safeSetCookie(name: string, value: string, days: number = 365): void {
  try {
    if (typeof document === 'undefined') return;
    const maxAge = days * 24 * 60 * 60;
    const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const secureFlag = isHttps ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore cookie write failures
  }
}

function safeRemoveCookie(name: string): void {
  try {
    if (typeof document === 'undefined') return;
    document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
  } catch {
    // Ignore cookie removal failures
  }
}

/**
 * Validates whether an arbitrary parsed object strictly conforms to ConsentRecord schema.
 */
export function isValidConsentRecord(parsed: any): parsed is ConsentRecord {
  if (typeof parsed !== 'object' || parsed === null) return false;
  if (parsed.policyVersion !== CONSENT_POLICY_VERSION) return false;
  if (parsed.schemaVersion !== CONSENT_SCHEMA_VERSION) return false;
  if (!parsed.categories || typeof parsed.categories !== 'object') return false;
  if (parsed.categories.essential !== true) return false;
  if (typeof parsed.categories.analytics !== 'boolean') return false;
  if (typeof parsed.categories.marketing !== 'boolean') return false;
  if (parsed.decision !== 'all' && parsed.decision !== 'essential' && parsed.decision !== 'custom') return false;
  if (typeof parsed.timestamp !== 'string') return false;
  if (isNaN(Date.parse(parsed.timestamp))) return false;
  return true;
}

/**
 * Validates and retrieves current consent record across all available storage tiers.
 * Synchronizes between tiers if one tier is missing the valid record.
 * Returns null if no decision has been saved or if the saved policy version is outdated.
 */
export function getStoredConsent(): ConsentRecord | null {
  try {
    // Tier 1: Primary localStorage
    const local = safeGetLocalStorage();
    if (local) {
      const raw = local.getItem(CONSENT_STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (isValidConsentRecord(parsed)) {
            // Sync to cookie tier if cookie is missing
            if (!safeGetCookie(CONSENT_STORAGE_KEY)) {
              safeSetCookie(CONSENT_STORAGE_KEY, JSON.stringify(parsed));
            }
            return parsed;
          } else {
            // Safely evict corrupted or obsolete local record
            local.removeItem(CONSENT_STORAGE_KEY);
          }
        } catch {
          local.removeItem(CONSENT_STORAGE_KEY);
        }
      }
    }

    // Tier 2: Fallback Cookie store (crucial for iOS Safari private browsing & webviews)
    const cookieRaw = safeGetCookie(CONSENT_STORAGE_KEY);
    if (cookieRaw) {
      try {
        const parsed = JSON.parse(cookieRaw);
        if (isValidConsentRecord(parsed)) {
          // Restore to localStorage tier if available
          if (local) {
            try {
              local.setItem(CONSENT_STORAGE_KEY, JSON.stringify(parsed));
            } catch {
              // Ignore
            }
          }
          return parsed;
        } else {
          safeRemoveCookie(CONSENT_STORAGE_KEY);
        }
      } catch {
        safeRemoveCookie(CONSENT_STORAGE_KEY);
      }
    }

    // Tier 3: Fallback sessionStorage (preserves user decision across in-tab page loads)
    const session = safeGetSessionStorage();
    if (session) {
      const sessionRaw = session.getItem(CONSENT_STORAGE_KEY);
      if (sessionRaw) {
        try {
          const parsed = JSON.parse(sessionRaw);
          if (isValidConsentRecord(parsed)) {
            return parsed;
          } else {
            session.removeItem(CONSENT_STORAGE_KEY);
          }
        } catch {
          session.removeItem(CONSENT_STORAGE_KEY);
        }
      }
    }

    // Tier 4: In-memory fallback
    if (memoryFallbackRecord && isValidConsentRecord(memoryFallbackRecord)) {
      return memoryFallbackRecord;
    }

    return null;
  } catch {
    // Top-level fallback guard
    return memoryFallbackRecord && isValidConsentRecord(memoryFallbackRecord) ? memoryFallbackRecord : null;
  }
}

/**
 * Saves consent decision with version metadata across all storage tiers.
 * Dispatches 'kush_consent_updated' CustomEvent so all active components immediately update.
 */
export function saveConsent(
  decision: ConsentDecision,
  customOptions?: Partial<Omit<CookieCategories, 'essential'>>
): boolean {
  try {
    const categories: CookieCategories = {
      essential: true,
      analytics: decision === 'all' ? true : decision === 'essential' ? false : Boolean(customOptions?.analytics),
      marketing: decision === 'all' ? true : decision === 'essential' ? false : Boolean(customOptions?.marketing)
    };

    const record: ConsentRecord = {
      policyVersion: CONSENT_POLICY_VERSION,
      schemaVersion: CONSENT_SCHEMA_VERSION,
      decision,
      categories,
      timestamp: new Date().toISOString()
    };

    // 1. In-memory fallback always set
    memoryFallbackRecord = record;

    const serialized = JSON.stringify(record);

    // 2. Persist to localStorage
    const local = safeGetLocalStorage();
    if (local) {
      try {
        local.setItem(CONSENT_STORAGE_KEY, serialized);
      } catch {
        // Handled gracefully
      }
    }

    // 3. Persist to document.cookie (1-year lifetime, SameSite=Lax)
    safeSetCookie(CONSENT_STORAGE_KEY, serialized, 365);

    // 4. Persist to sessionStorage
    const session = safeGetSessionStorage();
    if (session) {
      try {
        session.setItem(CONSENT_STORAGE_KEY, serialized);
      } catch {
        // Handled gracefully
      }
    }

    // 5. Notify same-tab listeners
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kush_consent_updated', { detail: record }));
    }

    return true;
  } catch {
    if (typeof window !== 'undefined' && memoryFallbackRecord) {
      window.dispatchEvent(new CustomEvent('kush_consent_updated', { detail: memoryFallbackRecord }));
    }
    return true;
  }
}

/**
 * Checks whether the visitor has consented to a specific category.
 * Strictly necessary / essential storage is always permitted.
 */
export function hasConsentedTo(category: keyof CookieCategories): boolean {
  if (category === 'essential') return true;
  const current = getStoredConsent();
  if (!current) return false;
  return Boolean(current.categories[category]);
}

/**
 * Subscribes to consent updates. Returns cleanup function.
 */
export function onConsentChange(callback: (record: ConsentRecord) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<ConsentRecord>;
    if (customEvent.detail) {
      callback(customEvent.detail);
    }
  };

  window.addEventListener('kush_consent_updated', handler);
  return () => {
    window.removeEventListener('kush_consent_updated', handler);
  };
}

/**
 * Technology gating wrapper.
 * Ensures optional scripts or trackers only initialize if consented,
 * and calls cleanup if consent is subsequently withdrawn.
 */
export function gateOptionalTechnology<T>(
  category: keyof CookieCategories,
  onEnable: () => T,
  onDisable?: () => void
): () => void {
  let isEnabled = false;

  if (hasConsentedTo(category)) {
    isEnabled = true;
    onEnable();
  }

  const unsubscribe = onConsentChange((record) => {
    const permitted = Boolean(record.categories[category]);
    if (permitted && !isEnabled) {
      isEnabled = true;
      onEnable();
    } else if (!permitted && isEnabled) {
      isEnabled = false;
      onDisable?.();
    }
  });

  return unsubscribe;
}

/**
 * Resets stored consent across all storage tiers. Used when testing or re-evaluating consent.
 */
export function resetConsent(): void {
  memoryFallbackRecord = null;
  try {
    const local = safeGetLocalStorage();
    if (local) {
      try {
        local.removeItem(CONSENT_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }

    safeRemoveCookie(CONSENT_STORAGE_KEY);

    const session = safeGetSessionStorage();
    if (session) {
      try {
        session.removeItem(CONSENT_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kush_consent_reset'));
    }
  } catch {
    // Graceful no-op
  }
}

