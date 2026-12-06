import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Loader2, CheckCircle2, XCircle, Clock, Ban, AlertCircle, Info } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

export interface CoverImageRequestSummary {
  id: string;
  blogId: string;
  status:
    | 'PENDING_SUBMISSION'
    | 'PENDING_APPROVAL'
    | 'QUEUED'
    | 'PROCESSING'
    | 'CANCELLING'
    | 'COMPLETED'
    | 'REJECTED'
    | 'FAILED'
    | 'EXPIRED'
    | 'CANCELLED'
    | 'BLOG_DELETED';
  studioRequestId?: string | null;
  style?: string;
  aspectRatio?: string;
  deliveredCoverImageUrl?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
  rejectionReason?: string | null;
  cancelReason?: string | null;
  submittedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BlogCoverImageStatusPayload {
  blogId: string;
  hasImagePrompt: boolean;
  imagePromptUpdatedAt?: string | null;
  coverImage?: string | null;
  coverImageUpdatedAt?: string | null;
  activeRequest?: CoverImageRequestSummary | null;
  latestRequest?: CoverImageRequestSummary | null;
  studioReady?: boolean | null;
}

const ACTIVE_STATUSES = new Set([
  'PENDING_SUBMISSION',
  'PENDING_APPROVAL',
  'QUEUED',
  'PROCESSING',
  'CANCELLING',
]);

interface CoverImageGenerationControlProps {
  blogId: string | null;
  canGenerate: boolean;
  hasImagePrompt: boolean;
  onCoverImageDelivered: (coverImageUrl: string, coverImageUpdatedAt: string | null) => void;
  onMetadataSync?: (meta: { hasImagePrompt: boolean; imagePromptUpdatedAt: string | null }) => void;
  pollIntervalMs?: number;
}

/**
 * Blog-ID-isolated Generate Image button & status tracker (D1, D2, D3).
 *
 * - Sends POST /api/v1/blog/{blogId}/cover-image/generate directly to Kush Dental backend
 *   (which retrieves the exact backend-stored prompt for this Blog ID and pushes it to Studio).
 * - NEVER receives, displays, or stores any raw imagePrompt or imagePromptDetails (D2).
 * - Strictly pins all state and responses to the currently open blogId so a delayed
 *   response for Blog A can NEVER update Blog B (D3).
 */
export const CoverImageGenerationControl: React.FC<CoverImageGenerationControlProps> = ({
  blogId,
  canGenerate,
  hasImagePrompt,
  onCoverImageDelivered,
  onMetadataSync,
  pollIntervalMs = 4000,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [activeRequest, setActiveRequest] = useState<CoverImageRequestSummary | null>(null);
  const [latestRequest, setLatestRequest] = useState<CoverImageRequestSummary | null>(null);
  const [studioReady, setStudioReady] = useState<boolean | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const currentBlogIdRef = useRef<string | null>(blogId);
  currentBlogIdRef.current = blogId;

  const appliedRequestIdsRef = useRef<Set<string>>(new Set());

  const applyStatusSnapshot = useCallback(
    (snapshot: BlogCoverImageStatusPayload | null) => {
      if (!snapshot || !currentBlogIdRef.current) return;
      // Strict Blog ID isolation guard: discard stale/cross-blog responses
      if (snapshot.blogId && snapshot.blogId !== currentBlogIdRef.current) {
        return;
      }

      if (onMetadataSync && typeof snapshot.hasImagePrompt === 'boolean') {
        onMetadataSync({
          hasImagePrompt: snapshot.hasImagePrompt,
          imagePromptUpdatedAt: snapshot.imagePromptUpdatedAt ?? null,
        });
      }

      const nextActive = snapshot.activeRequest ?? null;
      const nextLatest = snapshot.latestRequest ?? null;
      setActiveRequest(nextActive);
      setLatestRequest(nextLatest);
      if (typeof snapshot.studioReady === 'boolean') {
        setStudioReady(snapshot.studioReady);
      }

      if (
        nextLatest &&
        nextLatest.status === 'COMPLETED' &&
        nextLatest.blogId === currentBlogIdRef.current &&
        (nextLatest.deliveredCoverImageUrl || snapshot.coverImage) &&
        !appliedRequestIdsRef.current.has(nextLatest.id)
      ) {
        appliedRequestIdsRef.current.add(nextLatest.id);
        const finalUrl = nextLatest.deliveredCoverImageUrl || snapshot.coverImage || '';
        if (finalUrl) {
          onCoverImageDelivered(finalUrl, snapshot.coverImageUpdatedAt ?? null);
        }
      }
    },
    [onCoverImageDelivered, onMetadataSync]
  );

  // Reset per-blog UI state immediately whenever open Blog ID changes (D3)
  useEffect(() => {
    setActiveRequest(null);
    setLatestRequest(null);
    setStudioReady(null);
    setLocalError(null);
    setSubmitting(false);
    setCancelling(false);
  }, [blogId]);

  // Fetch safe cover-image generation status & Studio readiness for THIS Blog ID
  useEffect(() => {
    if (!blogId || !canGenerate) return;

    let cancelled = false;
    const targetBlogId = blogId;

    (async () => {
      try {
        const res = await apiClient<BlogCoverImageStatusPayload>(
          `/api/v1/blog/${targetBlogId}/cover-image/status`,
          { method: 'GET' }
        );
        if (!cancelled && currentBlogIdRef.current === targetBlogId) {
          applyStatusSnapshot(res);
        }
      } catch {
        // Non-fatal: editor remains fully usable even if status probe fails
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [blogId, canGenerate, hasImagePrompt, applyStatusSnapshot]);

  // Lightweight browser -> Kush Dental status check ONLY while THIS blog has an active job
  useEffect(() => {
    if (!blogId || !activeRequest || !ACTIVE_STATUSES.has(activeRequest.status)) {
      return;
    }
    const targetBlogId = blogId;
    let cancelled = false;

    const timer = window.setInterval(async () => {
      if (cancelled || currentBlogIdRef.current !== targetBlogId) return;
      try {
        const res = await apiClient<BlogCoverImageStatusPayload>(
          `/api/v1/blog/${targetBlogId}/cover-image/status`,
          { method: 'GET' }
        );
        if (!cancelled && currentBlogIdRef.current === targetBlogId) {
          applyStatusSnapshot(res);
        }
      } catch {
        // Ignore transient poll errors; next tick retries
      }
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [blogId, activeRequest, pollIntervalMs, applyStatusSnapshot]);

  const handleGenerateClick = async () => {
    if (!blogId || !canGenerate || !hasImagePrompt || studioReady === false || submitting) return;
    if (activeRequest && ACTIVE_STATUSES.has(activeRequest.status)) return;

    const targetBlogId = blogId;
    setSubmitting(true);
    setLocalError(null);

    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : undefined;

    try {
      const created = await apiClient<CoverImageRequestSummary>(
        `/api/v1/blog/${targetBlogId}/cover-image/generate`,
        {
          method: 'POST',
          data: {},
          ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
        }
      );
      if (currentBlogIdRef.current === targetBlogId && created && created.blogId === targetBlogId) {
        setActiveRequest(created);
        setLatestRequest(created);
      }
    } catch (err: any) {
      if (currentBlogIdRef.current === targetBlogId) {
        setLocalError(
          err?.details?.detail || err?.message || 'Unable to submit cover image generation request.'
        );
      }
    } finally {
      if (currentBlogIdRef.current === targetBlogId) {
        setSubmitting(false);
      }
    }
  };

  const handleCancelClick = async () => {
    if (!blogId || !activeRequest || cancelling) return;
    const targetBlogId = blogId;
    const targetReqId = activeRequest.id;
    setCancelling(true);
    setLocalError(null);

    try {
      const updated = await apiClient<CoverImageRequestSummary>(
        `/api/v1/blog/${targetBlogId}/cover-image/requests/${targetReqId}/cancel`,
        { method: 'POST', data: { reason: 'Cancelled from blog editor' } }
      );
      if (currentBlogIdRef.current === targetBlogId) {
        setActiveRequest(null);
        setLatestRequest(updated);
      }
    } catch (err: any) {
      if (currentBlogIdRef.current === targetBlogId) {
        setLocalError(err?.details?.detail || err?.message || 'Unable to cancel generation request.');
      }
    } finally {
      if (currentBlogIdRef.current === targetBlogId) {
        setCancelling(false);
      }
    }
  };

  if (!canGenerate) {
    return null;
  }

  const isBusy = Boolean(submitting || (activeRequest && ACTIVE_STATUSES.has(activeRequest.status)));
  const isStudioUnconfigured = studioReady === false;
  const isDisabled = !blogId || !hasImagePrompt || isStudioUnconfigured || isBusy;

  const buttonTitle = !blogId
    ? 'Save or generate this blog post first to enable AI cover image generation.'
    : !hasImagePrompt
      ? 'No saved AI image prompt is attached to this blog post yet. Generate content with AI first or upload a WebP image manually.'
      : isStudioUnconfigured
        ? 'Image Generator Studio is not configured yet. Open Image Studio Settings to connect it.'
        : isBusy
          ? 'An AI cover image generation request is currently in progress for this blog post.'
          : 'Generate a cover image for this blog post using Image Generator Studio';

  const statusToShow = activeRequest || latestRequest;
  const showDisabledHint = !isBusy && (!blogId || !hasImagePrompt || isStudioUnconfigured);

  return (
    <>
      <button
        type="button"
        data-testid="generate-cover-image-btn"
        onClick={handleGenerateClick}
        disabled={isDisabled}
        title={buttonTitle}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border transition-all shadow-xs ${
          isDisabled
            ? 'bg-zinc-100 text-zinc-400 border-zinc-200 cursor-not-allowed'
            : 'bg-[#FAF3E0] text-[#8C6B14] border-[#DCA51B]/50 hover:bg-[#F5EACB] cursor-pointer'
        }`}
      >
        {isBusy ? (
          <>
            <Loader2 size={13} className="animate-spin text-[#DCA51B]" />
            <span>{submitting ? 'Sending to Studio...' : 'Generating Image...'}</span>
          </>
        ) : (
          <>
            <Sparkles size={13} className="text-[#DCA51B]" />
            <span>Generate Image</span>
          </>
        )}
      </button>

      {showDisabledHint && (
        <div
          data-testid="cover-image-generation-hint"
          className="mt-2 w-full basis-full rounded-xl border border-[#E8E2D5] bg-[#FAF7F2] px-3 py-2 text-[11px] text-slate-600 flex items-start gap-2"
        >
          <Info size={14} className="shrink-0 text-[#8C6B14] mt-0.5" />
          <span>
            {!blogId ? (
              'Save this draft or click Generate with AI first to enable AI cover image generation.'
            ) : !hasImagePrompt ? (
              'This post does not have an AI image prompt attached yet. Generate the post with AI first, or upload a WebP cover image manually.'
            ) : (
              <>
                Image Generator Studio is not connected yet. Configure credentials in{' '}
                <Link
                  to="/staff/image-studio"
                  data-testid="cover-image-settings-link"
                  className="font-bold underline text-[#8C6B14] hover:text-[#6e530e]"
                >
                  Image Studio Settings
                </Link>{' '}
                to enable AI cover image generation.
              </>
            )}
          </span>
        </div>
      )}

      {localError && (
        <div
          data-testid="cover-image-generation-error"
          className="mt-2 w-full basis-full bg-red-50 text-red-700 px-3 py-2 rounded-xl text-xs border border-red-200 flex items-center gap-2"
        >
          <AlertCircle size={14} className="shrink-0 text-red-600" />
          <span>{localError}</span>
        </div>
      )}

      {statusToShow && (
        <div
          data-testid="cover-image-generation-status"
          data-generation-status={statusToShow.status}
          className="mt-2 w-full basis-full rounded-xl border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 bg-[#FAF7F2] border-[#E2DACB] text-zinc-700"
        >
          <div className="flex items-center gap-2">
            {statusToShow.status === 'PENDING_APPROVAL' || statusToShow.status === 'PENDING_SUBMISSION' ? (
              <>
                <Clock size={14} className="text-amber-600 shrink-0" />
                <span>
                  <strong>Pending Admin Approval:</strong> Cover image request sent to Image Generator Studio.
                </span>
              </>
            ) : statusToShow.status === 'QUEUED' || statusToShow.status === 'PROCESSING' ? (
              <>
                <Loader2 size={14} className="animate-spin text-[#DCA51B] shrink-0" />
                <span>
                  <strong>Generating Cover Image:</strong> Approved in Studio and rendering now...
                </span>
              </>
            ) : statusToShow.status === 'COMPLETED' ? (
              <>
                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                <span className="text-emerald-800">
                  <strong>Cover Image Ready:</strong> Delivered from Studio and applied as WebP (draft preserved).
                </span>
              </>
            ) : statusToShow.status === 'REJECTED' ? (
              <>
                <Ban size={14} className="text-rose-600 shrink-0" />
                <span className="text-rose-800">
                  <strong>Request Rejected:</strong> {statusToShow.rejectionReason || 'Rejected by Studio administrator.'}
                </span>
              </>
            ) : statusToShow.status === 'FAILED' ? (
              <>
                <XCircle size={14} className="text-rose-600 shrink-0" />
                <span className="text-rose-800">
                  <strong>Generation Failed:</strong> {statusToShow.failureMessage || 'Please try again or upload a cover image manually.'}
                </span>
              </>
            ) : statusToShow.status === 'CANCELLED' ? (
              <>
                <Ban size={14} className="text-zinc-500 shrink-0" />
                <span>
                  <strong>Cancelled:</strong> Cover image generation request was cancelled.
                </span>
              </>
            ) : statusToShow.status === 'EXPIRED' ? (
              <>
                <Clock size={14} className="text-zinc-500 shrink-0" />
                <span>
                  <strong>Expired:</strong> Approval window elapsed in Studio. You can generate again.
                </span>
              </>
            ) : (
              <span>Status: {statusToShow.status}</span>
            )}
          </div>

          {activeRequest && ACTIVE_STATUSES.has(activeRequest.status) && (
            <button
              type="button"
              data-testid="cancel-cover-image-btn"
              onClick={handleCancelClick}
              disabled={cancelling}
              className="px-2.5 py-1 text-[11px] font-bold rounded-lg border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              {cancelling ? 'Cancelling...' : 'Cancel Request'}
            </button>
          )}
        </div>
      )}
    </>
  );
};
