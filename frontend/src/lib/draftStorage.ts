/**
 * Local Draft Storage & Recovery Utility for Kush Dental Blog Editor.
 *
 * Provides a resilient, dual-layer recovery system:
 * 1. IndexedDB primary persistent store (unlimited quota, supports large drafts & rich media).
 * 2. Synchronous window.localStorage secondary mirror & fallback (instant synchronous access, offline resilience).
 *
 * D2 Strict Prompt Privacy:
 * - NEVER stores raw imagePrompt or imagePromptDetails in localStorage or IndexedDB.
 * - Automatically strips any legacy Stage 1E-0 cached prompt fields on read/write/scrub.
 */

export interface LocalDraftData {
  id?: string;
  userId: string;
  title: string;
  metaTitle?: string;
  slug?: string;
  excerpt?: string;
  content: string;
  coverImage?: string;
  coverImageUpdatedAt?: string | null;
  hasImagePrompt?: boolean;
  imagePromptUpdatedAt?: string | null;
  category?: string;
  tags?: string[];
  localSavedAt: string; // ISO 8601 string
  serverUpdatedAt?: string; // ISO 8601 string
  version: number;
}

export interface RecoverySession {
  userId: string;
  draftId?: string | null;
  state: 'active' | 'saved' | 'dismissed';
  title?: string;
  metaTitle?: string;
  excerpt?: string;
  content?: string;
  coverImage?: string;
  lastActiveAt: string;
  serverUpdatedAt?: string;
  isServerPersisted?: boolean;
}

const STORAGE_PREFIX = 'kush_blog_draft_';
const SESSION_PREFIX = 'kush_recovery_session_';
const DISMISSED_PREFIX = 'kush_dismissed_drafts_';

const IDB_NAME = 'kush_dental_draft_db';
const IDB_VERSION = 1;
const IDB_STORE_DRAFTS = 'drafts';
const IDB_STORE_SESSIONS = 'sessions';

/**
 * Strips any raw prompt fields so they can never be persisted or read back from browser storage (D2).
 */
function sanitizeDraftObject<T extends Record<string, any>>(obj: T): T {
  if (!obj || typeof obj !== 'object') return obj;
  const cleaned: Record<string, any> = { ...obj };
  delete cleaned.imagePrompt;
  delete cleaned.imagePromptDetails;
  delete cleaned.image_prompt;
  delete cleaned.image_prompt_details;
  return cleaned as T;
}

// ---------------------------------------------------------------------------
// IndexedDB Helper Functions
// ---------------------------------------------------------------------------

function openDraftDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_DRAFTS)) {
          db.createObjectStore(IDB_STORE_DRAFTS, { keyPath: 'storageKey' });
        }
        if (!db.objectStoreNames.contains(IDB_STORE_SESSIONS)) {
          db.createObjectStore(IDB_STORE_SESSIONS, { keyPath: 'userId' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(storeName: string, value: any): Promise<void> {
  try {
    const db = await openDraftDB();
    if (!db) return;
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.put(value);
  } catch (err) {
    console.debug(`[DraftStorage IDB] Put failed in ${storeName}:`, err);
  }
}

async function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  try {
    const db = await openDraftDB();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ? (req.result.data as T) || (req.result as T) : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  try {
    const db = await openDraftDB();
    if (!db) return;
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.delete(key);
  } catch {
    // ignore
  }
}

/**
 * Proactively scrubs any legacy Stage 1E-0 raw imagePrompt / imagePromptDetails keys
 * left behind in browser localStorage or IndexedDB for this user (D2).
 */
export function scrubLegacyPromptStorage(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;

  try {
    if (window.localStorage) {
      const prefix = `${STORAGE_PREFIX}${userId}_`;
      const keysToClean: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && (k.startsWith(prefix) || k === `${SESSION_PREFIX}${userId}`)) {
          keysToClean.push(k);
        }
      }
      for (const k of keysToClean) {
        const raw = window.localStorage.getItem(k);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          if (
            parsed &&
            typeof parsed === 'object' &&
            ('imagePrompt' in parsed || 'imagePromptDetails' in parsed || 'image_prompt' in parsed)
          ) {
            window.localStorage.setItem(k, JSON.stringify(sanitizeDraftObject(parsed)));
          }
        } catch {
          // ignore malformed entry
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  // Also scrub IndexedDB records asynchronously
  void (async () => {
    try {
      const db = await openDraftDB();
      if (!db) return;
      const tx = db.transaction(IDB_STORE_DRAFTS, 'readwrite');
      const store = tx.objectStore(IDB_STORE_DRAFTS);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const val = cursor.value;
        if (
          val &&
          val.data &&
          typeof val.data === 'object' &&
          ('imagePrompt' in val.data || 'imagePromptDetails' in val.data)
        ) {
          cursor.update({ ...val, data: sanitizeDraftObject(val.data) });
        }
        cursor.continue();
      };
    } catch {
      // ignore IDB errors
    }
  })();
}

// ---------------------------------------------------------------------------
// Storage Keys & Dismissed Sets
// ---------------------------------------------------------------------------

function getStorageKey(userId: string, draftId?: string | null): string {
  const safeDraftId = draftId && draftId.trim() ? draftId.trim() : 'new';
  return `${STORAGE_PREFIX}${userId}_${safeDraftId}`;
}

function getDismissedDraftIds(userId: string): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return new Set();
  try {
    const raw = window.localStorage.getItem(`${DISMISSED_PREFIX}${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function addDismissedDraftId(userId: string, draftId: string): void {
  if (typeof window === 'undefined' || !window.localStorage || !userId || !draftId) return;
  try {
    const current = getDismissedDraftIds(userId);
    current.add(draftId);
    window.localStorage.setItem(`${DISMISSED_PREFIX}${userId}`, JSON.stringify(Array.from(current)));
  } catch {
    // ignore storage quota error
  }
}

// ---------------------------------------------------------------------------
// Draft Persistence (IndexedDB + localStorage) — D2 Strict Prompt Privacy
// ---------------------------------------------------------------------------

export function saveLocalDraft(
  userId: string,
  draftId: string | null | undefined,
  data: Partial<LocalDraftData>
): void {
  if (typeof window === 'undefined' || !userId) return;

  try {
    const key = getStorageKey(userId, draftId);
    const existing = getLocalDraft(userId, draftId);
    const hasCanonicalId = Boolean(draftId && draftId !== 'new');

    const updated: LocalDraftData = sanitizeDraftObject({
      id: hasCanonicalId ? draftId! : existing?.id,
      userId,
      title: data.title !== undefined ? data.title : existing?.title || '',
      metaTitle: data.metaTitle !== undefined ? data.metaTitle : existing?.metaTitle,
      slug: data.slug !== undefined ? data.slug : existing?.slug,
      excerpt: data.excerpt !== undefined ? data.excerpt : existing?.excerpt,
      content: data.content !== undefined ? data.content : existing?.content || '',
      coverImage: data.coverImage !== undefined ? data.coverImage : existing?.coverImage,
      coverImageUpdatedAt:
        data.coverImageUpdatedAt !== undefined
          ? data.coverImageUpdatedAt
          : existing?.coverImageUpdatedAt,
      hasImagePrompt: hasCanonicalId
        ? (data.hasImagePrompt !== undefined ? Boolean(data.hasImagePrompt) : existing?.hasImagePrompt)
        : undefined,
      imagePromptUpdatedAt: hasCanonicalId
        ? (data.imagePromptUpdatedAt !== undefined
            ? data.imagePromptUpdatedAt
            : existing?.imagePromptUpdatedAt)
        : undefined,
      category: data.category !== undefined ? data.category : existing?.category,
      tags: data.tags !== undefined ? data.tags : existing?.tags,
      localSavedAt: data.localSavedAt || new Date().toISOString(),
      serverUpdatedAt: data.serverUpdatedAt || existing?.serverUpdatedAt,
      version: (existing?.version || 0) + 1,
    });

    if (window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(updated));
    }

    idbPut(IDB_STORE_DRAFTS, { storageKey: key, data: updated, updatedAt: updated.localSavedAt });
  } catch (err) {
    console.warn('[DraftStorage] Failed to save local draft copy:', err);
  }
}

export function getLocalDraft(
  userId: string,
  draftId?: string | null
): LocalDraftData | null {
  if (typeof window === 'undefined' || !userId) return null;

  try {
    const key = getStorageKey(userId, draftId);
    if (window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const hadLegacyPrompt = 'imagePrompt' in parsed || 'imagePromptDetails' in parsed;
          const sanitized = sanitizeDraftObject(parsed) as LocalDraftData;
          if (hadLegacyPrompt) {
            window.localStorage.setItem(key, JSON.stringify(sanitized));
          }
          return sanitized;
        }
      }
    }
    return null;
  } catch (err) {
    console.warn('[DraftStorage] Failed to parse local draft:', err);
    return null;
  }
}

export async function getDraftFromStorage(
  userId: string,
  draftId?: string | null
): Promise<LocalDraftData | null> {
  const local = getLocalDraft(userId, draftId);
  if (local) return local;

  const key = getStorageKey(userId, draftId);
  const fromIdb = await idbGet<LocalDraftData>(IDB_STORE_DRAFTS, key);
  return fromIdb ? sanitizeDraftObject(fromIdb) : null;
}

export function clearLocalDraft(
  userId: string,
  draftId?: string | null
): void {
  if (typeof window === 'undefined' || !userId) return;

  try {
    const key = getStorageKey(userId, draftId);
    if (window.localStorage) {
      window.localStorage.removeItem(key);
    }
    idbDelete(IDB_STORE_DRAFTS, key);
  } catch (err) {
    console.warn('[DraftStorage] Failed to clear local draft:', err);
  }
}

export function hasNewerLocalDraft(
  userId: string,
  draftId?: string | null,
  serverUpdatedAt?: string | null
): boolean {
  const local = getLocalDraft(userId, draftId);
  if (!local || !local.localSavedAt) return false;
  if (!serverUpdatedAt) return true;

  try {
    const localTime = new Date(local.localSavedAt).getTime();
    const serverTime = new Date(serverUpdatedAt).getTime();
    return localTime - serverTime > 2000;
  } catch {
    return false;
  }
}

export function getAllLocalDraftsForUser(userId: string): LocalDraftData[] {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return [];

  const results: LocalDraftData[] = [];
  try {
    const prefix = `${STORAGE_PREFIX}${userId}_`;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        const raw = window.localStorage.getItem(key);
        if (raw) {
          try {
            results.push(sanitizeDraftObject(JSON.parse(raw)));
          } catch {
            // ignore corrupted item
          }
        }
      }
    }
  } catch (err) {
    console.warn('[DraftStorage] Failed to list drafts:', err);
  }
  return results.sort((a, b) => new Date(b.localSavedAt).getTime() - new Date(a.localSavedAt).getTime());
}

// ---------------------------------------------------------------------------
// Recovery Session Tracking ('active' | 'saved' | 'dismissed')
// ---------------------------------------------------------------------------

export function recordActiveEditingSession(
  userId: string,
  draftId: string | null | undefined,
  data: Partial<LocalDraftData> & { isServerPersisted?: boolean }
): void {
  if (typeof window === 'undefined' || !userId) return;

  const isPersisted = Boolean(data.isServerPersisted);

  const session: RecoverySession = sanitizeDraftObject({
    userId,
    draftId: draftId && draftId !== 'new' ? draftId : null,
    state: isPersisted ? 'saved' : 'active',
    isServerPersisted: isPersisted,
    title: data.title || '',
    metaTitle: data.metaTitle || '',
    excerpt: data.excerpt || '',
    content: data.content || '',
    coverImage: data.coverImage || '',
    lastActiveAt: new Date().toISOString(),
    serverUpdatedAt: data.serverUpdatedAt,
  });

  try {
    if (window.localStorage) {
      window.localStorage.setItem(`${SESSION_PREFIX}${userId}`, JSON.stringify(session));
    }
    idbPut(IDB_STORE_SESSIONS, session);
  } catch (err) {
    console.warn('[DraftStorage] Failed to record active session:', err);
  }
}

export function markSessionCleanlySaved(
  userId: string,
  draftId?: string | null
): void {
  if (typeof window === 'undefined' || !userId) return;

  try {
    const session: RecoverySession = {
      userId,
      draftId: draftId && draftId !== 'new' ? draftId : null,
      state: 'saved',
      isServerPersisted: true,
      lastActiveAt: new Date().toISOString(),
    };

    if (window.localStorage) {
      window.localStorage.setItem(`${SESSION_PREFIX}${userId}`, JSON.stringify(session));
      window.localStorage.removeItem(`${STORAGE_PREFIX}${userId}_new`);
    }
    idbPut(IDB_STORE_SESSIONS, session);
    idbDelete(IDB_STORE_DRAFTS, getStorageKey(userId, 'new'));
  } catch (err) {
    console.warn('[DraftStorage] Failed to mark session saved:', err);
  }
}

export function dismissActiveSession(
  userId: string,
  draftId?: string | null
): void {
  if (typeof window === 'undefined' || !userId) return;

  try {
    if (draftId) {
      addDismissedDraftId(userId, draftId);
    }

    const session: RecoverySession = {
      userId,
      draftId: draftId || null,
      state: 'dismissed',
      lastActiveAt: new Date().toISOString(),
    };

    if (window.localStorage) {
      window.localStorage.setItem(`${SESSION_PREFIX}${userId}`, JSON.stringify(session));
      window.localStorage.removeItem(`${STORAGE_PREFIX}${userId}_new`);
    }
    idbPut(IDB_STORE_SESSIONS, session);
  } catch (err) {
    console.warn('[DraftStorage] Failed to dismiss active session:', err);
  }
}

export function getActiveInterruptedSession(
  userId: string
): RecoverySession | null {
  if (typeof window === 'undefined' || !userId) return null;

  try {
    let raw: string | null = null;
    if (window.localStorage) {
      raw = window.localStorage.getItem(`${SESSION_PREFIX}${userId}`);
    }
    if (!raw) return null;

    const session: RecoverySession = sanitizeDraftObject(JSON.parse(raw));
    if (!session || session.state !== 'active') {
      return null;
    }

    if (session.isServerPersisted || (session.draftId && session.draftId !== 'new')) {
      return null;
    }

    if (session.draftId && getDismissedDraftIds(userId).has(session.draftId)) {
      return null;
    }

    const hasTitle = Boolean(session.title && session.title.trim().length > 0);
    const textContent = (session.content || '').replace(/<[^>]*>/g, '').trim();
    const hasContent = textContent.length > 0;

    if (!hasTitle && !hasContent) {
      return null;
    }

    return session;
  } catch (err) {
    console.warn('[DraftStorage] Failed to get active session:', err);
    return null;
  }
}

export function clearNewDraftRecovery(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    if (window.localStorage) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${userId}_new`);
      const raw = window.localStorage.getItem(`${SESSION_PREFIX}${userId}`);
      if (raw) {
        try {
          const session: RecoverySession = sanitizeDraftObject(JSON.parse(raw));
          if (!session.draftId || session.draftId === 'new') {
            session.state = 'saved';
            session.isServerPersisted = true;
            window.localStorage.setItem(`${SESSION_PREFIX}${userId}`, JSON.stringify(session));
          }
        } catch {
          // ignore
        }
      }
    }
    idbDelete(IDB_STORE_DRAFTS, getStorageKey(userId, 'new'));
  } catch (err) {
    console.warn('[DraftStorage] Failed to clear new draft recovery:', err);
  }
}
