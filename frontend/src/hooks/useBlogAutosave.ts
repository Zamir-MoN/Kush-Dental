import { useState, useEffect, useRef, useCallback } from 'react';
import { apiClient, getAccessToken, getCsrfToken, buildUrl } from '../lib/apiClient';
import { saveLocalDraft, recordActiveEditingSession, markSessionCleanlySaved, clearLocalDraft } from '../lib/draftStorage';
import type { AutosaveStatus } from '../components/journal/AutosaveStatusBadge';

export interface BlogDraftPayload {
  title: string;
  metaTitle?: string;
  excerpt?: string;
  content: string;
  coverImage?: string;
  clearCoverImage?: boolean;
  coverImageModified?: boolean;
  category?: string;
  tags?: string[];
  slug?: string;
}

function serializeEditableBlogPayload(payload: BlogDraftPayload): string {
  return JSON.stringify({
    title: payload.title || '',
    metaTitle: payload.metaTitle ?? undefined,
    slug: payload.slug ?? undefined,
    excerpt: payload.excerpt ?? undefined,
    content: payload.content || '',
    coverImage: payload.coverImage ?? undefined,
    clearCoverImage: Boolean(payload.clearCoverImage),
    category: payload.category ?? undefined,
    tags: payload.tags ?? undefined,
  });
}

/**
 * Coalesces a newer queued autosave payload onto an earlier pending payload.
 * Preserves any explicit cover-image mutation flag while strictly NEVER carrying
 * raw imagePrompt / imagePromptDetails in client payloads (D2).
 */
export function mergePendingBlogPayload(
  existing: BlogDraftPayload | null,
  incoming: BlogDraftPayload
): BlogDraftPayload {
  const cleanIncoming: BlogDraftPayload = {
    title: incoming.title,
    metaTitle: incoming.metaTitle,
    excerpt: incoming.excerpt,
    content: incoming.content,
    coverImage: incoming.coverImage,
    clearCoverImage: incoming.clearCoverImage,
    coverImageModified: incoming.coverImageModified,
    category: incoming.category,
    tags: incoming.tags,
    slug: incoming.slug,
  };

  if (!existing) {
    return cleanIncoming;
  }

  const coverModified = Boolean(existing.coverImageModified || cleanIncoming.coverImageModified);
  return {
    ...cleanIncoming,
    coverImage:
      cleanIncoming.coverImageModified || cleanIncoming.coverImage !== undefined
        ? cleanIncoming.coverImage
        : existing.coverImage,
    coverImageModified: coverModified,
    clearCoverImage: cleanIncoming.coverImageModified
      ? Boolean(cleanIncoming.clearCoverImage)
      : Boolean(existing.clearCoverImage),
  };
}

export interface UseBlogAutosaveOptions {
  initialDraftId?: string | null;
  userId?: string;
  formData: BlogDraftPayload;
  coverImageUpdatedAt?: string | null;
  onDraftCreated?: (newId: string) => void;
  onServerResponse?: (response: any) => void;
  debounceMs?: number;
  enabled?: boolean;
}

export function useBlogAutosave({
  initialDraftId = null,
  userId = '',
  formData,
  coverImageUpdatedAt = null,
  onDraftCreated,
  onServerResponse,
  debounceMs = 1500,
  enabled = true,
}: UseBlogAutosaveOptions) {
  const [draftId, setDraftId] = useState<string | null>(initialDraftId);
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [lastServerUpdatedAt, setLastServerUpdatedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const formDataRef = useRef(formData);
  formDataRef.current = formData;

  const draftIdRef = useRef(draftId);
  draftIdRef.current = draftId;

  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const lastServerUpdatedAtRef = useRef<string | null>(lastServerUpdatedAt);
  lastServerUpdatedAtRef.current = lastServerUpdatedAt;

  const coverImageUpdatedAtRef = useRef<string | null>(coverImageUpdatedAt);
  useEffect(() => {
    if (!coverImageUpdatedAt) return;
    if (
      !coverImageUpdatedAtRef.current ||
      Date.parse(coverImageUpdatedAt) >= Date.parse(coverImageUpdatedAtRef.current)
    ) {
      coverImageUpdatedAtRef.current = coverImageUpdatedAt;
    }
  }, [coverImageUpdatedAt]);

  // Track last known coverImage synced with server so typing edits never send stale coverImage
  const syncedCoverImageRef = useRef<string>(formData.coverImage || '');
  const lastSavedEditablePayloadRef = useRef<string>('');
  const lastSavedTimeRef = useRef<number>(Date.now());
  const saveSeqRef = useRef<number>(0);
  const debounceTimerRef = useRef<any>(null);
  const isDirtyRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const isInitializedRef = useRef<boolean>(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `draft-idem-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  );

  const activeCreationPromiseRef = useRef<Promise<string | null> | null>(null);
  const isSavingRef = useRef<boolean>(false);
  const pendingPayloadRef = useRef<BlogDraftPayload | null>(null);

  const updateDraftId = useCallback((newId: string | null) => {
    draftIdRef.current = newId;
    setDraftId(newId);
  }, []);

  /**
   * Synchronize a server-delivered cover image (e.g. from Image Generator Studio)
   * into the autosave baseline so subsequent text edits do NOT treat it as dirty
   * and never overwrite it with stale state.
   */
  const syncServerCoverImage = useCallback((coverUrl: string, updatedAt?: string | null) => {
    syncedCoverImageRef.current = coverUrl || '';
    if (updatedAt) {
      coverImageUpdatedAtRef.current = updatedAt;
    }
    const updatedBaseline: BlogDraftPayload = {
      ...formDataRef.current,
      coverImage: coverUrl || '',
    };
    lastSavedEditablePayloadRef.current = serializeEditableBlogPayload(updatedBaseline);
  }, []);

  useEffect(() => {
    if (initialDraftId) {
      updateDraftId(initialDraftId);
    }
  }, [initialDraftId, updateDraftId]);

  const hasMeaningfulContent = useCallback((data: BlogDraftPayload): boolean => {
    const hasTitle = Boolean(data.title && data.title.trim().length > 0);
    const textContent = (data.content || '').replace(/<[^>]*>/g, '').trim();
    const hasContent = textContent.length > 0;
    return hasTitle || hasContent;
  }, []);

  const isPayloadAlreadySaved = useCallback((payload: BlogDraftPayload): boolean => {
    const editableKey = serializeEditableBlogPayload(payload);
    return editableKey === lastSavedEditablePayloadRef.current && !payload.coverImageModified;
  }, []);

  const buildAutosaveBody = useCallback((payloadToSave: BlogDraftPayload) => {
    const currentCover = payloadToSave.coverImage || '';
    const coverChanged =
      Boolean(payloadToSave.coverImageModified) ||
      Boolean(payloadToSave.clearCoverImage) ||
      currentCover !== syncedCoverImageRef.current;

    const body: Record<string, any> = {
      id: draftIdRef.current || undefined,
      idempotencyKey: !draftIdRef.current ? idempotencyKeyRef.current : undefined,
      title: payloadToSave.title?.trim() || 'Untitled Draft',
      metaTitle: payloadToSave.metaTitle?.trim() || undefined,
      slug: payloadToSave.slug || undefined,
      excerpt: payloadToSave.excerpt || undefined,
      content: payloadToSave.content || '',
      category: payloadToSave.category || undefined,
      tags: payloadToSave.tags || undefined,
      clientUpdatedAt: lastServerUpdatedAtRef.current ? new Date(lastServerUpdatedAtRef.current) : undefined,
    };

    // Only transmit coverImage when the editor explicitly modified it; always include
    // clientCoverImageUpdatedAt so backend protects freshly delivered AI cover images.
    if (coverChanged) {
      if (payloadToSave.clearCoverImage || currentCover === '') {
        body.clearCoverImage = true;
      } else {
        body.coverImage = currentCover;
      }
      if (coverImageUpdatedAtRef.current) {
        body.clientCoverImageUpdatedAt = coverImageUpdatedAtRef.current;
      }
    }

    return { body, coverChanged, sentCover: currentCover };
  }, []);

  const executeSaveRequest = useCallback(
    async (payloadToSave: BlogDraftPayload): Promise<string | null> => {
      const seq = ++saveSeqRef.current;
      setStatus('saving');
      setError(null);

      try {
        const headers: Record<string, string> = {};
        if (!draftIdRef.current) {
          headers['Idempotency-Key'] = idempotencyKeyRef.current;
        }

        const { body, coverChanged, sentCover } = buildAutosaveBody(payloadToSave);

        const response: any = await apiClient('/api/v1/blog/autosave', {
          method: 'POST',
          headers,
          data: body,
        });

        if (!isMountedRef.current) {
          return response?.id || draftIdRef.current;
        }

        if (seq !== saveSeqRef.current) {
          if (!isSavingRef.current && !pendingPayloadRef.current) {
            setStatus('saved');
          }
          return response?.id || draftIdRef.current;
        }

        const returnedId = response?.id;
        const now = new Date();

        if (!draftIdRef.current && returnedId) {
          updateDraftId(returnedId);
          if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
            window.history.replaceState(null, '', `/staff/blog/${returnedId}/edit`);
          }
          if (onDraftCreated) {
            onDraftCreated(returnedId);
          }
        }

        const serverUpdatedAt = response?.updatedAt || now.toISOString();
        if (typeof response?.coverImageUpdatedAt === 'string' && response.coverImageUpdatedAt) {
          coverImageUpdatedAtRef.current = response.coverImageUpdatedAt;
        }
        if (typeof response?.coverImage === 'string') {
          syncedCoverImageRef.current = response.coverImage;
        } else if (response?.coverImage === null && coverChanged) {
          syncedCoverImageRef.current = '';
        } else if (coverChanged) {
          syncedCoverImageRef.current = sentCover;
        }

        setLastSavedAt(now);
        setLastServerUpdatedAt(serverUpdatedAt);
        lastServerUpdatedAtRef.current = serverUpdatedAt;
        setStatus('saved');
        isDirtyRef.current = false;
        lastSavedTimeRef.current = Date.now();
        lastSavedEditablePayloadRef.current = serializeEditableBlogPayload({
          ...payloadToSave,
          coverImage: syncedCoverImageRef.current,
          clearCoverImage: false,
          coverImageModified: false,
        });

        if (userIdRef.current) {
          const finalId = returnedId || draftIdRef.current;
          if (returnedId) {
            clearLocalDraft(userIdRef.current, 'new');
          }
          markSessionCleanlySaved(userIdRef.current, finalId);

          // D2: Persist ONLY safe draft fields + safe boolean/timestamp metadata (zero raw prompt)
          saveLocalDraft(userIdRef.current, finalId, {
            title: payloadToSave.title,
            metaTitle: payloadToSave.metaTitle,
            slug: payloadToSave.slug,
            excerpt: payloadToSave.excerpt,
            content: payloadToSave.content,
            coverImage: syncedCoverImageRef.current,
            coverImageUpdatedAt: response?.coverImageUpdatedAt ?? coverImageUpdatedAtRef.current,
            category: payloadToSave.category,
            tags: payloadToSave.tags,
            id: finalId,
            hasImagePrompt:
              typeof response?.hasImagePrompt === 'boolean' ? response.hasImagePrompt : undefined,
            imagePromptUpdatedAt: response?.imagePromptUpdatedAt ?? undefined,
            serverUpdatedAt,
          });
        }

        if (onServerResponse && response) {
          onServerResponse(response);
        }

        return returnedId;
      } catch (err: any) {
        if (!isMountedRef.current) return null;
        if (seq !== saveSeqRef.current) return null;
        console.warn('[Autosave] Backend autosave failed:', err);
        setError(err.message || 'Autosave failed');
        setStatus('error');

        if (userIdRef.current) {
          saveLocalDraft(userIdRef.current, draftIdRef.current || 'new', {
            title: payloadToSave.title,
            metaTitle: payloadToSave.metaTitle,
            slug: payloadToSave.slug,
            excerpt: payloadToSave.excerpt,
            content: payloadToSave.content,
            coverImage: payloadToSave.coverImage,
            category: payloadToSave.category,
            tags: payloadToSave.tags,
            serverUpdatedAt: lastServerUpdatedAtRef.current || undefined,
          });
        }
        return null;
      }
    },
    [buildAutosaveBody, onDraftCreated, onServerResponse, updateDraftId]
  );

  const performSave = useCallback(
    async (payloadToSave: BlogDraftPayload, _immediate: boolean = false): Promise<string | null> => {
      if (!hasMeaningfulContent(payloadToSave)) {
        return draftIdRef.current;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        pendingPayloadRef.current = mergePendingBlogPayload(
          pendingPayloadRef.current,
          payloadToSave
        );
        if (userIdRef.current) {
          saveLocalDraft(userIdRef.current, draftIdRef.current || 'new', {
            ...pendingPayloadRef.current,
            serverUpdatedAt: lastServerUpdatedAtRef.current || undefined,
          });
        }
        if (isMountedRef.current) {
          setStatus('offline');
        }
        return draftIdRef.current;
      }

      if (activeCreationPromiseRef.current) {
        pendingPayloadRef.current = mergePendingBlogPayload(
          pendingPayloadRef.current,
          payloadToSave
        );
        const createdId = await activeCreationPromiseRef.current;
        if (pendingPayloadRef.current && !isSavingRef.current) {
          const nextPayload = pendingPayloadRef.current;
          pendingPayloadRef.current = null;
          return await performSave(nextPayload, true);
        }
        return createdId;
      }

      if (isSavingRef.current) {
        pendingPayloadRef.current = mergePendingBlogPayload(
          pendingPayloadRef.current,
          payloadToSave
        );
        return draftIdRef.current;
      }

      if (isPayloadAlreadySaved(payloadToSave)) {
        if (isMountedRef.current && status === 'saving') {
          setStatus('saved');
        }
        return draftIdRef.current;
      }

      isSavingRef.current = true;
      const isInitialCreation = !draftIdRef.current;

      try {
        if (isInitialCreation) {
          const creationPromise = executeSaveRequest(payloadToSave);
          activeCreationPromiseRef.current = creationPromise;
          return await creationPromise;
        }
        return await executeSaveRequest(payloadToSave);
      } finally {
        isSavingRef.current = false;
        activeCreationPromiseRef.current = null;

        if (pendingPayloadRef.current) {
          const nextPayload = pendingPayloadRef.current;
          pendingPayloadRef.current = null;
          if (!isPayloadAlreadySaved(nextPayload)) {
            void performSave(nextPayload, true);
          } else if (isMountedRef.current) {
            setStatus('saved');
          }
        }
      }
    },
    [hasMeaningfulContent, isPayloadAlreadySaved, executeSaveRequest, status]
  );

  const saveNow = useCallback(
    async (overrideData?: Partial<BlogDraftPayload>): Promise<string | null> => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const hasExplicitCoverChange = Boolean(
        overrideData &&
          (overrideData.coverImageModified ||
            overrideData.clearCoverImage ||
            (Object.prototype.hasOwnProperty.call(overrideData, 'coverImage') &&
              (overrideData.coverImage || '') !== syncedCoverImageRef.current))
      );
      const dataToSave: BlogDraftPayload = {
        ...formDataRef.current,
        ...(overrideData || {}),
        ...(hasExplicitCoverChange ? { coverImageModified: true } : {}),
      };
      return await performSave(dataToSave, true);
    },
    [performSave]
  );

  const markRecovered = useCallback(() => {
    setStatus('recovered');
    setLastSavedAt(new Date());
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const currentEditableStr = serializeEditableBlogPayload(formData);
    if (!isInitializedRef.current) {
      isInitializedRef.current = true;
      syncedCoverImageRef.current = formData.coverImage || '';
      lastSavedEditablePayloadRef.current = currentEditableStr;
      return;
    }

    if (currentEditableStr === lastSavedEditablePayloadRef.current) {
      return;
    }

    isDirtyRef.current = true;

    if (userIdRef.current) {
      recordActiveEditingSession(userIdRef.current, draftIdRef.current || 'new', {
        title: formData.title,
        metaTitle: formData.metaTitle,
        excerpt: formData.excerpt,
        content: formData.content,
        coverImage: formData.coverImage,
        id: draftIdRef.current || undefined,
        serverUpdatedAt: lastServerUpdatedAtRef.current || undefined,
      });
      saveLocalDraft(userIdRef.current, draftIdRef.current || 'new', {
        title: formData.title,
        metaTitle: formData.metaTitle,
        slug: formData.slug,
        excerpt: formData.excerpt,
        content: formData.content,
        coverImage: formData.coverImage,
        category: formData.category,
        tags: formData.tags,
        id: draftIdRef.current || undefined,
        serverUpdatedAt: lastServerUpdatedAtRef.current || undefined,
      });
    }

    if (hasMeaningfulContent(formData)) {
      const timeSinceLastSave = Date.now() - lastSavedTimeRef.current;
      if (timeSinceLastSave > 3500) {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        performSave(formDataRef.current, false);
      } else {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = setTimeout(() => {
          performSave(formDataRef.current, false);
        }, debounceMs);
      }
    }

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [formData, enabled, debounceMs, hasMeaningfulContent, performSave]);

  useEffect(() => {
    const handleOnline = () => {
      const queued = pendingPayloadRef.current;
      const syncPayload = queued
        ? isDirtyRef.current
          ? mergePendingBlogPayload(queued, formDataRef.current)
          : queued
        : formDataRef.current;
      if ((isDirtyRef.current || queued) && hasMeaningfulContent(syncPayload)) {
        pendingPayloadRef.current = null;
        performSave(syncPayload, true);
      } else if (status === 'offline') {
        setStatus('saved');
      }
    };

    const handleOffline = () => {
      setStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [status, hasMeaningfulContent, performSave]);

  useEffect(() => {
    const flushPending = () => {
      const queued = pendingPayloadRef.current;
      if (!isDirtyRef.current && !queued) {
        return;
      }

      const flushSource = queued
        ? isDirtyRef.current
          ? mergePendingBlogPayload(queued, formDataRef.current)
          : queued
        : formDataRef.current;

      if (!hasMeaningfulContent(flushSource)) {
        return;
      }

      if (userIdRef.current) {
        saveLocalDraft(userIdRef.current, draftIdRef.current || 'new', {
          title: flushSource.title,
          metaTitle: flushSource.metaTitle,
          slug: flushSource.slug,
          excerpt: flushSource.excerpt,
          content: flushSource.content,
          coverImage: flushSource.coverImage,
          category: flushSource.category,
          tags: flushSource.tags,
          id: draftIdRef.current || undefined,
          serverUpdatedAt: lastServerUpdatedAtRef.current || undefined,
        });
      }

      try {
        const { body } = buildAutosaveBody(flushSource);
        const payload = JSON.stringify(body);

        const token = getAccessToken();
        const csrfToken = getCsrfToken();
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        if (csrfToken) {
          headers['X-CSRF-Token'] = csrfToken;
        }

        const url =
          typeof buildUrl === 'function'
            ? buildUrl('/api/v1/blog/autosave').toString()
            : '/api/v1/blog/autosave';

        fetch(url, {
          method: 'POST',
          headers,
          body: payload,
          keepalive: true,
          credentials: 'include',
        }).catch(() => {
          // Non-fatal: already persisted to local storage
        });
      } catch {
        // Fallback already secured in local storage
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPending();
      }
    };

    const handlePageHide = () => {
      flushPending();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      flushPending();
    };
  }, [hasMeaningfulContent, buildAutosaveBody]);

  return {
    draftId,
    setDraftId: updateDraftId,
    status,
    setStatus,
    lastSavedAt,
    lastServerUpdatedAt,
    error,
    saveNow,
    syncServerCoverImage,
    markRecovered,
    isDirty: isDirtyRef.current,
  };
}
