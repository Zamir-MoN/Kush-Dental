import React, { useState, useEffect, useCallback } from 'react';
import {
  Plug,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Trash2,
  RotateCw,
  Activity,
  ExternalLink,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../lib/apiClient';

export interface OutboundApiKeyMetadata {
  id: string;
  label: string;
  maskedKeyPrefix: string;
  status: string;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
  activatedAt?: string | null;
  revokedAt?: string | null;
  revokeReason?: string | null;
  rotatedFromId?: string | null;
  createdAt: string;
}

export interface OutboundApiKeyIssuedPayload {
  success: boolean;
  credential: OutboundApiKeyMetadata;
  revokedCredential?: OutboundApiKeyMetadata | null;
  activeCredential?: OutboundApiKeyMetadata | null;
  apiKey: string;
  shownOnce: boolean;
}

export interface OutboundApiKeyPromotePayload {
  success: boolean;
  credential: OutboundApiKeyMetadata;
  previousActiveCredential?: OutboundApiKeyMetadata | null;
  studioStatus: string;
  integrationId?: string | null;
  integrationName?: string | null;
  message: string;
  promotedAt: string;
}

export interface CallbackCredentialMetadata {
  id: string;
  label: string;
  maskedKeyPrefix: string;
  signingSecretFingerprint: string;
  status: string;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
  revokeReason?: string | null;
  rotatedFromId?: string | null;
  createdAt: string;
}

export interface CallbackCredentialIssuedPayload {
  success: boolean;
  credential: CallbackCredentialMetadata;
  revokedCredential?: CallbackCredentialMetadata | null;
  apiKey: string;
  deliverySigningSecret: string;
  shownOnce: boolean;
}

export interface StudioClientConfigMetadata {
  studioBaseUrl?: string | null;
  studioBaseUrlConfigured?: boolean;
  studioBaseUrlSource: 'DATABASE' | 'ENV' | 'NONE';
  studioBaseUrlError?: string | null;
  studioApiKeyConfigured: boolean;
  maskedStudioApiKeyPrefix?: string | null;
  studioApiKeySource: 'KUSH_DENTAL_OWNED' | 'LEGACY_DATABASE' | 'LEGACY_ENV' | 'NONE';
  legacyStudioKeyAllowed?: boolean;
  hasStagedOutboundKey?: boolean;
  maskedStagedKeyPrefix?: string | null;
  updatedAt?: string | null;
}

export interface ImageStudioSettingsPayload {
  callbackBaseUrl: string;
  callbackEndpoints: {
    uploadTicket: string;
    uploadPrefix: string;
    statusCallback: string;
  };
  outboundCredentials: {
    credentials: OutboundApiKeyMetadata[];
    activeCount: number;
    stagedCount?: number;
  };
  callbackCredentials: {
    credentials: CallbackCredentialMetadata[];
    activeCount: number;
    envFallbackConfigured: boolean;
  };
  studioClientConfig: StudioClientConfigMetadata;
  outboundKeyReady: boolean;
  stagedOutboundKeyReady?: boolean;
  callbackReady: boolean;
  studioReady: boolean;
}

export interface StudioAuthTestPayload {
  success: boolean;
  reachable: boolean;
  authenticated: boolean;
  studioStatus: string;
  integrationName?: string | null;
  message: string;
  checkedAt: string;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export const ImageStudioSettings: React.FC = () => {
  const [settings, setSettings] = useState<ImageStudioSettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // One-time reveal states — strictly in React memory, never persisted to browser storage
  const [outboundReveal, setOutboundReveal] = useState<{
    apiKey: string;
    label: string;
    action: 'generated' | 'rotated';
  } | null>(null);

  const [issuedReveal, setIssuedReveal] = useState<{
    apiKey: string;
    deliverySigningSecret: string;
    label: string;
    action: 'generated' | 'rotated';
  } | null>(null);

  // Copy feedback keyed by field id
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Outbound API key actions (kdg_live_*)
  const [newOutboundLabel, setNewOutboundLabel] = useState('Image Generator Studio Outbound');
  const [outboundBusy, setOutboundBusy] = useState(false);
  const [promotingOutboundId, setPromotingOutboundId] = useState<string | null>(null);
  const [outboundFeedback, setOutboundFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [pendingOutboundAction, setPendingOutboundAction] = useState<{
    type: 'rotate' | 'revoke';
    credential: OutboundApiKeyMetadata;
  } | null>(null);
  const [outboundActionReason, setOutboundActionReason] = useState('');

  // Callback credential actions (kdi_live_* + kds_live_*)
  const [newCredLabel, setNewCredLabel] = useState('Image Generator Studio');
  const [credBusy, setCredBusy] = useState(false);
  const [credFeedback, setCredFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [pendingCredAction, setPendingCredAction] = useState<{
    type: 'rotate' | 'revoke';
    credential: CallbackCredentialMetadata;
  } | null>(null);
  const [credActionReason, setCredActionReason] = useState('');

  // Studio Base URL configuration form
  const [studioBaseUrlInput, setStudioBaseUrlInput] = useState('');
  const [studioSaving, setStudioSaving] = useState(false);
  const [studioClearing, setStudioClearing] = useState(false);
  const [confirmClearKey, setConfirmClearKey] = useState(false);
  const [studioFeedback, setStudioFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Live auth test against Studio /api/v1/external/me
  const [testingAuth, setTestingAuth] = useState(false);
  const [authTestResult, setAuthTestResult] = useState<StudioAuthTestPayload | null>(null);

  // Guarantee in-memory secrets are cleared immediately on unmount
  useEffect(() => {
    return () => {
      setOutboundReveal(null);
      setIssuedReveal(null);
    };
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiClient<ImageStudioSettingsPayload>(
        '/api/v1/integrations/image-studio/settings',
        { method: 'GET' }
      );
      setSettings(data);
      setStudioBaseUrlInput(data.studioClientConfig.studioBaseUrl || '');
    } catch (err: any) {
      setLoadError(err?.details?.detail || err?.message || 'Could not load Image Studio settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleCopy = async (id: string, value: string) => {
    if (!value) return;
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedKey(id);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === id ? null : curr));
      }, 1800);
    }
  };

  // --- Outbound kdg_live_* API Key Handlers ---

  const handleGenerateOutboundKey = async () => {
    if (outboundBusy) return;
    setOutboundBusy(true);
    setOutboundFeedback(null);
    try {
      const cleanLabel = newOutboundLabel.trim() || 'Image Generator Studio Outbound';
      const created = await apiClient<OutboundApiKeyIssuedPayload>(
        '/api/v1/integrations/image-studio/outbound-credentials',
        {
          method: 'POST',
          data: { label: cleanLabel },
        }
      );
      setOutboundReveal({
        apiKey: created.apiKey,
        label: created.credential.label,
        action: 'generated',
      });
      setOutboundFeedback({
        type: 'success',
        message:
          'New STAGED Kush Dental outbound API key (kdg_live_*) generated. Copy it now, submit it in Studio, have Studio Admin run Test Connection & approve/promote it, then click Verify & Activate below. Existing active credentials stay live.',
      });
      await loadSettings();
    } catch (err: any) {
      setOutboundFeedback({
        type: 'error',
        message: err?.details?.detail || err?.message || 'Failed to generate Kush Dental API key.',
      });
    } finally {
      setOutboundBusy(false);
    }
  };

  const handlePromoteOutboundKey = async (cred: OutboundApiKeyMetadata) => {
    if (outboundBusy || promotingOutboundId) return;
    setPromotingOutboundId(cred.id);
    setOutboundFeedback(null);
    try {
      const res = await apiClient<OutboundApiKeyPromotePayload>(
        `/api/v1/integrations/image-studio/outbound-credentials/${cred.id}/promote`,
        { method: 'POST', data: {} }
      );
      setAuthTestResult(null);
      setOutboundFeedback({
        type: 'success',
        message:
          res.message ||
          `Verified with Image Generator Studio (${res.studioStatus}) and promoted ${cred.maskedKeyPrefix} to ACTIVE.`,
      });
      await loadSettings();
    } catch (err: any) {
      setOutboundFeedback({
        type: 'error',
        message:
          err?.details?.detail ||
          err?.message ||
          'Staged key could not be verified on Studio yet. Ensure Studio Admin ran Test Connection and promoted it first.',
      });
    } finally {
      setPromotingOutboundId(null);
    }
  };

  const handleConfirmOutboundAction = async () => {
    if (!pendingOutboundAction || outboundBusy) return;
    const { type, credential } = pendingOutboundAction;
    setOutboundBusy(true);
    setOutboundFeedback(null);
    try {
      const reason = outboundActionReason.trim() || undefined;
      if (type === 'rotate') {
        const rotated = await apiClient<OutboundApiKeyIssuedPayload>(
          `/api/v1/integrations/image-studio/outbound-credentials/${credential.id}/rotate`,
          {
            method: 'POST',
            data: { label: credential.label, ...(reason ? { reason } : {}) },
          }
        );
        setOutboundReveal({
          apiKey: rotated.apiKey,
          label: rotated.credential.label,
          action: 'rotated',
        });
        setOutboundFeedback({
          type: 'success',
          message:
            'Replacement Kush Dental key generated in STAGED state. Your existing active key stays live with zero interruption until Studio Admin verifies/promotes the new key and you click Verify & Activate here.',
        });
      } else {
        await apiClient<OutboundApiKeyMetadata>(
          `/api/v1/integrations/image-studio/outbound-credentials/${credential.id}/revoke`,
          {
            method: 'POST',
            data: reason ? { reason } : {},
          }
        );
        setAuthTestResult(null);
        setOutboundFeedback({
          type: 'success',
          message:
            credential.status === 'STAGED'
              ? 'Staged outbound key draft revoked. Active credentials remain untouched.'
              : 'Kush Dental outbound API key revoked immediately.',
        });
      }
      setPendingOutboundAction(null);
      setOutboundActionReason('');
      await loadSettings();
    } catch (err: any) {
      setOutboundFeedback({
        type: 'error',
        message: err?.details?.detail || err?.message || `Failed to ${type} Kush Dental API key.`,
      });
    } finally {
      setOutboundBusy(false);
    }
  };

  // --- Callback Credential (kdi_live_* + kds_live_*) Handlers ---

  const handleGenerateCredential = async () => {
    if (credBusy) return;
    setCredBusy(true);
    setCredFeedback(null);
    try {
      const cleanLabel = newCredLabel.trim() || 'Image Generator Studio';
      const created = await apiClient<CallbackCredentialIssuedPayload>(
        '/api/v1/integrations/image-studio/credentials',
        {
          method: 'POST',
          data: { label: cleanLabel },
        }
      );
      setIssuedReveal({
        apiKey: created.apiKey,
        deliverySigningSecret: created.deliverySigningSecret,
        label: created.credential.label,
        action: 'generated',
      });
      setCredFeedback({
        type: 'success',
        message: 'New Kush Dental callback credentials generated. Copy both values now — they are shown only once.',
      });
      await loadSettings();
    } catch (err: any) {
      setCredFeedback({
        type: 'error',
        message: err?.details?.detail || err?.message || 'Failed to generate callback credentials.',
      });
    } finally {
      setCredBusy(false);
    }
  };

  const handleConfirmCredAction = async () => {
    if (!pendingCredAction || credBusy) return;
    const { type, credential } = pendingCredAction;
    setCredBusy(true);
    setCredFeedback(null);
    try {
      const reason = credActionReason.trim() || undefined;
      if (type === 'rotate') {
        const rotated = await apiClient<CallbackCredentialIssuedPayload>(
          `/api/v1/integrations/image-studio/credentials/${credential.id}/rotate`,
          {
            method: 'POST',
            data: { label: credential.label, ...(reason ? { reason } : {}) },
          }
        );
        setIssuedReveal({
          apiKey: rotated.apiKey,
          deliverySigningSecret: rotated.deliverySigningSecret,
          label: rotated.credential.label,
          action: 'rotated',
        });
        setCredFeedback({
          type: 'success',
          message:
            'Callback credentials rotated and prior active upload tickets invalidated. Update the new values in Image Generator Studio (Studio Admin re-approval is required).',
        });
      } else {
        await apiClient<CallbackCredentialMetadata>(
          `/api/v1/integrations/image-studio/credentials/${credential.id}/revoke`,
          {
            method: 'POST',
            data: reason ? { reason } : {},
          }
        );
        setCredFeedback({
          type: 'success',
          message: 'Callback credential revoked immediately and active upload tickets invalidated.',
        });
      }
      setPendingCredAction(null);
      setCredActionReason('');
      await loadSettings();
    } catch (err: any) {
      setCredFeedback({
        type: 'error',
        message: err?.details?.detail || err?.message || `Failed to ${type} callback credential.`,
      });
    } finally {
      setCredBusy(false);
    }
  };

  // --- Studio Base URL & Connection Verification ---

  const applyStudioBaseUrlUpdate = async (nextUrl: string | null) => {
    setStudioSaving(true);
    try {
      const updated = await apiClient<StudioClientConfigMetadata>(
        '/api/v1/integrations/image-studio/studio-config',
        {
          method: 'PUT',
          data: { studioBaseUrl: nextUrl },
        }
      );
      setStudioBaseUrlInput(updated.studioBaseUrl || '');
      setAuthTestResult(null);
      if (nextUrl === null) {
        setStudioFeedback({
          type: 'success',
          message:
            updated.studioBaseUrlSource === 'ENV'
              ? 'Dashboard Base URL override cleared. Active connection now using server-configured default URL.'
              : 'Dashboard Studio Base URL cleared.',
        });
      } else {
        setStudioFeedback({
          type: 'success',
          message:
            'Image Generator Studio Base URL saved. Click "Verify Studio Connection" after Studio Admin approves your integration.',
        });
      }
      await loadSettings();
    } catch (err: any) {
      setStudioFeedback({
        type: 'error',
        message: err?.details?.detail || err?.message || 'Could not save Studio Base URL.',
      });
    } finally {
      setStudioSaving(false);
    }
  };

  const handleSaveStudioConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (studioSaving) return;
    setStudioFeedback(null);

    const trimmedUrl = studioBaseUrlInput.trim();
    await applyStudioBaseUrlUpdate(trimmedUrl ? trimmedUrl : null);
  };

  const handleClearStudioBaseUrl = async () => {
    if (studioSaving) return;
    setStudioFeedback(null);
    await applyStudioBaseUrlUpdate(null);
  };

  const handleClearLegacyStudioKey = async () => {
    if (studioClearing) return;
    setStudioClearing(true);
    setStudioFeedback(null);
    try {
      await apiClient<StudioClientConfigMetadata>(
        '/api/v1/integrations/image-studio/studio-config',
        { method: 'DELETE' }
      );
      setConfirmClearKey(false);
      setAuthTestResult(null);
      setStudioFeedback({
        type: 'success',
        message: 'Legacy Studio-issued key removed from Kush Dental database.',
      });
      await loadSettings();
    } catch (err: any) {
      setStudioFeedback({
        type: 'error',
        message: err?.details?.detail || err?.message || 'Could not remove legacy Studio key.',
      });
    } finally {
      setStudioClearing(false);
    }
  };

  const handleTestStudioAuth = async () => {
    if (testingAuth) return;
    setTestingAuth(true);
    setStudioFeedback(null);
    try {
      const res = await apiClient<StudioAuthTestPayload>(
        '/api/v1/integrations/image-studio/test-studio-auth',
        { method: 'POST', data: {} }
      );
      setAuthTestResult(res);
    } catch (err: any) {
      setStudioFeedback({
        type: 'error',
        message: err?.details?.detail || err?.message || 'Unable to verify Studio connection.',
      });
    } finally {
      setTestingAuth(false);
    }
  };

  if (loading && !settings) {
    return (
      <div className="flex items-center justify-center min-h-[360px]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#DCA51B]/20 border-t-[#DCA51B]" />
          <span className="text-xs font-semibold text-zinc-500">Loading Image Studio settings...</span>
        </div>
      </div>
    );
  }

  const outboundCreds = settings?.outboundCredentials?.credentials ?? [];
  const activeOutboundCount = settings?.outboundCredentials?.activeCount ?? 0;
  const stagedOutboundCount =
    settings?.outboundCredentials?.stagedCount ?? outboundCreds.filter((c) => c.status === 'STAGED').length;
  const credentials = settings?.callbackCredentials?.credentials ?? [];
  const activeCredCount = settings?.callbackCredentials?.activeCount ?? 0;
  const studioCfg = settings?.studioClientConfig;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-2xl bg-white border border-[#E8E2D5] p-5 sm:p-6 shadow-xs">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-serif font-bold text-slate-900 flex items-center gap-3">
            <span className="p-2.5 rounded-xl bg-[#FAF3E0] border border-[#DCA51B]/40 text-[#8C6B14] shrink-0">
              <Plug size={20} />
            </span>
            <span>Image Studio Integration</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed max-w-2xl">
            Generate and manage Kush Dental-owned API keys for Image Generator Studio, then submit your keys and callback endpoints in Studio for administrator approval.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <Link
            to="/staff/blog"
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 px-4 py-2.5 text-xs font-bold rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] text-slate-800 hover:border-[#DCA51B] hover:bg-[#FAF3E0] transition-colors"
          >
            <span>Open Blog Manager</span>
            <ExternalLink size={14} className="text-[#8C6B14] shrink-0" />
          </Link>
          <button
            type="button"
            onClick={loadSettings}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 px-4 py-2.5 text-xs font-bold rounded-xl bg-white border border-[#E8E2D5] text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 flex items-center gap-2.5"
        >
          <AlertCircle size={18} className="shrink-0 text-rose-600" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Setup Readiness Checklist */}
      {settings && (
        <section
          aria-label="Integration readiness"
          className="rounded-2xl bg-white border border-[#E8E2D5] p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFEAE0]">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Connection Readiness</h2>
              <p className="text-xs text-slate-500 mt-0.5">Complete all three steps to enable live image generation.</p>
            </div>
            <span
              data-testid="integration-readiness-badge"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${
                settings.studioReady
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {settings.studioReady ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
              {settings.studioReady ? 'Credentials Configured' : 'Setup Incomplete'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
            <div
              className={`rounded-xl border p-4 space-y-1.5 transition-colors ${
                settings.outboundKeyReady
                  ? 'bg-emerald-50/35 border-emerald-200/80'
                  : 'bg-[#FAF7F2] border-[#E8E2D5]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${settings.outboundKeyReady ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  <span>1. Kush Dental API Key</span>
                </div>
              </div>
              <p className="text-slate-600 leading-relaxed">
                {activeOutboundCount > 0
                  ? `${activeOutboundCount} active kdg_live_* key${activeOutboundCount === 1 ? '' : 's'}${stagedOutboundCount > 0 ? ' + 1 staged draft awaiting activation' : ''}.`
                  : stagedOutboundCount > 0
                    ? '1 staged kdg_live_* key awaiting Studio Admin approval & Verify & Activate.'
                    : 'Generate a Kush Dental-owned kdg_live_* API key below and submit it in Image Generator Studio.'}
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-1.5 transition-colors ${
                settings.callbackReady
                  ? 'bg-emerald-50/35 border-emerald-200/80'
                  : 'bg-[#FAF7F2] border-[#E8E2D5]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${settings.callbackReady ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  <span>2. Callback Credentials</span>
                </div>
              </div>
              <p className="text-slate-600 leading-relaxed">
                {settings.callbackReady
                  ? `${activeCredCount} active callback pair${activeCredCount === 1 ? '' : 's'} ready for Studio delivery & status updates.`
                  : 'Generate a Kush Dental callback credential pair below and submit it in Image Generator Studio.'}
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-1.5 transition-colors ${
                authTestResult?.authenticated
                  ? 'bg-emerald-50/35 border-emerald-200/80'
                  : 'bg-[#FAF7F2] border-[#E8E2D5]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      authTestResult?.authenticated
                        ? 'bg-emerald-500'
                        : authTestResult
                          ? 'bg-rose-500'
                          : studioCfg?.studioBaseUrl
                            ? 'bg-slate-400'
                            : 'bg-amber-500'
                    }`}
                  />
                  <span>3. Studio URL &amp; Approval</span>
                </div>
              </div>
              <p className="text-slate-600 leading-relaxed">
                {authTestResult
                  ? `${authTestResult.studioStatus}: ${authTestResult.message}`
                  : studioCfg?.studioBaseUrl
                    ? 'Click "Verify Studio Connection" below after Studio Admin approves your integration.'
                    : 'Save the Image Generator Studio Base URL below.'}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Section 1: Kush Dental-Owned Outbound API Key (kdg_live_*) */}
      <section className="rounded-2xl bg-white border border-[#E8E2D5] p-6 shadow-xs space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <KeyRound size={18} className="text-[#8C6B14]" />
            <span>Kush Dental Outbound API Key (kdg_live_*)</span>
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Generated and owned entirely by Kush Dental. Kush Dental uses this key to authenticate outgoing image generation requests to Image Generator Studio. Submit this key in your Studio Clinic Owner dashboard — Image Generator Studio stores only a salted hash and never generates keys for Kush Dental.
          </p>
        </div>

        {outboundFeedback && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
              outboundFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {outboundFeedback.type === 'success' ? (
              <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle size={15} className="shrink-0 text-rose-600" />
            )}
            <span>{outboundFeedback.message}</span>
          </div>
        )}

        {/* Show-Once Reveal Box for kdg_live_* (React memory only) */}
        {outboundReveal && (
          <div
            data-testid="kd-outbound-reveal"
            className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  {outboundReveal.action === 'rotated'
                    ? 'Rotated Kush Dental API Key — Shown Only Once'
                    : 'New Kush Dental API Key — Shown Only Once'}
                </h3>
                <p className="text-xs text-amber-900 mt-0.5">
                  Copy this <code>kdg_live_*</code> key and paste it into your Image Generator Studio Integration Settings now. It is held in memory only and cannot be displayed again once cleared.
                </p>
              </div>
              <button
                type="button"
                data-testid="dismiss-kdg-reveal-btn"
                onClick={() => setOutboundReveal(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-amber-900 text-white hover:bg-amber-950 cursor-pointer"
              >
                <EyeOff size={13} />
                <span>Done — Clear Key</span>
              </button>
            </div>

            <div className="rounded-xl bg-white border border-amber-200 p-3 space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Kush Dental Outbound API Key (kdg_live_*)
              </span>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code
                  data-testid="revealed-kdg-api-key"
                  className="text-xs font-mono font-bold text-slate-900 break-all select-all"
                >
                  {outboundReveal.apiKey}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy('reveal-kdg-key', outboundReveal.apiKey)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-[#FAF3E0] border border-[#DCA51B]/50 text-[#8C6B14] cursor-pointer"
                >
                  {copiedKey === 'reveal-kdg-key' ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedKey === 'reveal-kdg-key' ? 'Copied' : 'Copy API Key'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Generate New Outbound Key Row */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 p-4 rounded-xl bg-[#FAF7F2] border border-[#E8E2D5]">
          <div className="flex-1 space-y-1">
            <label htmlFor="kd-new-outbound-label" className="block text-xs font-bold text-slate-800">
              API Key Label
            </label>
            <input
              id="kd-new-outbound-label"
              type="text"
              maxLength={120}
              value={newOutboundLabel}
              onChange={(e) => setNewOutboundLabel(e.target.value)}
              placeholder="Image Generator Studio Outbound"
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-white border border-[#E2DACB] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#DCA51B]/40"
            />
          </div>
          <button
            type="button"
            data-testid="generate-kdg-key-btn"
            onClick={handleGenerateOutboundKey}
            disabled={outboundBusy || stagedOutboundCount >= 1}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 px-4 py-2.5 text-xs font-bold rounded-xl bg-[#DCA51B] hover:bg-[#c89415] text-[#141518] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {outboundBusy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
            <span>Generate Kush Dental API Key</span>
          </button>
        </div>
        {stagedOutboundCount >= 1 && (
          <p className="text-[11px] text-amber-700">
            A STAGED outbound key already exists. Verify &amp; Activate it after Studio Admin promotes it, or revoke the staged draft first.
          </p>
        )}

        {/* Outbound API Keys List */}
        {outboundCreds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2DACB] p-6 text-center text-xs text-slate-500">
            No Kush Dental outbound API key generated yet. Click <strong>Generate Kush Dental API Key</strong> above, then submit the generated <code>kdg_live_*</code> key in Image Generator Studio.
          </div>
        ) : (
          <div className="space-y-2.5">
            {outboundCreds.map((cred) => (
              <div
                key={cred.id}
                data-testid={`kdg-cred-row-${cred.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E8E2D5] bg-slate-50/70 p-3.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        cred.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : cred.status === 'STAGED'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-200 text-slate-600 border-slate-300'
                      }`}
                    >
                      {cred.status}
                    </span>
                    <span className="text-xs font-bold text-slate-900">{cred.label}</span>
                    <code className="text-xs font-mono text-slate-700">{cred.maskedKeyPrefix}</code>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Created {formatDateTime(cred.createdAt)}
                    {cred.activatedAt ? ` · Activated ${formatDateTime(cred.activatedAt)}` : ''}
                    {` · Last used ${formatDateTime(cred.lastUsedAt)}`}
                    {cred.revokedAt ? ` · Revoked ${formatDateTime(cred.revokedAt)}` : ''}
                  </p>
                </div>

                {cred.status === 'STAGED' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`promote-kdg-cred-${cred.id}`}
                      onClick={() => handlePromoteOutboundKey(cred)}
                      disabled={outboundBusy || promotingOutboundId === cred.id}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                    >
                      {promotingOutboundId === cred.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={13} />
                      )}
                      <span>Verify &amp; Activate</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`revoke-kdg-cred-${cred.id}`}
                      onClick={() => {
                        setPendingOutboundAction({ type: 'revoke', credential: cred });
                        setOutboundActionReason('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 size={13} />
                      <span>Revoke Draft</span>
                    </button>
                  </div>
                )}

                {cred.status === 'ACTIVE' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`rotate-kdg-cred-${cred.id}`}
                      disabled={outboundBusy || stagedOutboundCount >= 1}
                      onClick={() => {
                        setPendingOutboundAction({ type: 'rotate', credential: cred });
                        setOutboundActionReason('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-white border border-[#E2DACB] text-slate-700 hover:bg-[#FAF3E0] cursor-pointer disabled:opacity-50"
                    >
                      <RotateCw size={13} />
                      <span>Stage Rotation</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`revoke-kdg-cred-${cred.id}`}
                      onClick={() => {
                        setPendingOutboundAction({ type: 'revoke', credential: cred });
                        setOutboundActionReason('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 size={13} />
                      <span>Revoke</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Inline Rotate / Revoke Confirmation Dialog for Outbound Key */}
        {pendingOutboundAction && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="outbound-confirm-heading"
            className="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-4 space-y-3"
          >
            <h3 id="outbound-confirm-heading" className="text-sm font-bold text-slate-900">
              {pendingOutboundAction.type === 'rotate'
                ? `Stage Rotation for "${pendingOutboundAction.credential.label}"?`
                : pendingOutboundAction.credential.status === 'STAGED'
                  ? `Revoke Staged Draft "${pendingOutboundAction.credential.label}"?`
                  : `Revoke "${pendingOutboundAction.credential.label}"?`}
            </h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              {pendingOutboundAction.type === 'rotate'
                ? 'This generates a fresh STAGED replacement kdg_live_* key while keeping your current ACTIVE key live with zero downtime. Submit the new key in Studio, have Studio Admin test & promote it, then click Verify & Activate.'
                : pendingOutboundAction.credential.status === 'STAGED'
                  ? 'This discards only the staged draft key. Active credentials continue working normally.'
                  : 'This immediately disables outbound generation requests using this key (falling back to any remaining active or legacy key if configured).'}
            </p>
            <input
              type="text"
              maxLength={300}
              value={outboundActionReason}
              onChange={(e) => setOutboundActionReason(e.target.value)}
              placeholder="Optional reason for audit log..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-[#E2DACB]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingOutboundAction(null)}
                disabled={outboundBusy}
                className="px-3 py-1.5 text-xs font-bold rounded-lg bg-white border border-slate-300 text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-kdg-cred-action-btn"
                onClick={handleConfirmOutboundAction}
                disabled={outboundBusy}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg text-white cursor-pointer disabled:opacity-50 ${
                  pendingOutboundAction.type === 'rotate' ? 'bg-amber-700 hover:bg-amber-800' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {outboundBusy
                  ? 'Processing...'
                  : pendingOutboundAction.type === 'rotate'
                    ? 'Confirm Rotation'
                    : 'Confirm Revocation'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Kush Dental Callback Base URL & Exact Endpoints */}
      {settings && (
        <section className="rounded-2xl bg-white border border-[#E8E2D5] p-6 shadow-xs space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck size={18} className="text-[#8C6B14]" />
              <span>Kush Dental Callback Endpoints</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Submit your API Base URL, GET Upload Ticket endpoint, and POST Status Callback endpoint inside Image Generator Studio.
            </p>
          </div>

          <div className="rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] p-3.5 space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Kush Dental API Base URL
            </span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code
                data-testid="kd-callback-base-url"
                className="text-xs sm:text-sm font-mono font-bold text-slate-900 break-all"
              >
                {settings.callbackBaseUrl || 'Not set'}
              </code>
              {settings.callbackBaseUrl && (
                <button
                  type="button"
                  onClick={() => handleCopy('base-url', settings.callbackBaseUrl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-white border border-[#E8E2D5] text-slate-700 hover:bg-[#FAF3E0] cursor-pointer"
                >
                  {copiedKey === 'base-url' ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                  <span>{copiedKey === 'base-url' ? 'Copied' : 'Copy Base URL'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {[
              { id: 'ep-ticket', method: 'GET', label: 'Upload Ticket Endpoint', url: settings.callbackEndpoints.uploadTicket },
              { id: 'ep-upload', method: 'PUT', label: 'Image Upload Prefix', url: settings.callbackEndpoints.uploadPrefix },
              { id: 'ep-status', method: 'POST', label: 'Status Callback Endpoint', url: settings.callbackEndpoints.statusCallback },
            ].map((ep) => (
              <div
                key={ep.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#FAF3E0] text-[#8C6B14] border border-[#DCA51B]/40">
                      {ep.method}
                    </span>
                    <span className="text-xs font-bold text-slate-800">{ep.label}</span>
                  </div>
                  <code className="block text-[11px] font-mono text-slate-600 break-all">{ep.url}</code>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(ep.id, ep.url)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {copiedKey === ep.id ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                  <span>{copiedKey === ep.id ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 3: Kush Dental Callback Credentials (kdi_live_* + kds_live_*) */}
      <section className="rounded-2xl bg-white border border-[#E8E2D5] p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <KeyRound size={18} className="text-[#8C6B14]" />
              <span>Kush Dental Callback Credentials</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Owned and issued by Kush Dental (maximum 2 active pairs). Authenticates Studio callbacks to Kush Dental&apos;s GET Upload Ticket, PUT Upload, and POST Status endpoints using <code>kdi_live_*</code> + HMAC-SHA256 (<code>kds_live_*</code>).
            </p>
          </div>
        </div>

        {credFeedback && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
              credFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {credFeedback.type === 'success' ? (
              <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle size={15} className="shrink-0 text-rose-600" />
            )}
            <span>{credFeedback.message}</span>
          </div>
        )}

        {/* Show-Once Reveal Box (React memory only) */}
        {issuedReveal && (
          <div
            data-testid="kd-credentials-reveal"
            className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  {issuedReveal.action === 'rotated'
                    ? 'Rotated Callback Credentials — Shown Only Once'
                    : 'New Callback Credentials — Shown Only Once'}
                </h3>
                <p className="text-xs text-amber-900 mt-0.5">
                  Copy both values into Image Generator Studio now. They are never stored in browser storage and cannot be displayed again once dismissed.
                </p>
              </div>
              <button
                type="button"
                data-testid="dismiss-kd-reveal-btn"
                onClick={() => setIssuedReveal(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-amber-900 text-white hover:bg-amber-950 cursor-pointer"
              >
                <EyeOff size={13} />
                <span>Done — Clear Secrets</span>
              </button>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl bg-white border border-amber-200 p-3 space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Kush Dental Callback API Key (kdi_live_*)
                </span>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code
                    data-testid="revealed-kd-api-key"
                    className="text-xs font-mono font-bold text-slate-900 break-all select-all"
                  >
                    {issuedReveal.apiKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('reveal-api-key', issuedReveal.apiKey)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-[#FAF3E0] border border-[#DCA51B]/50 text-[#8C6B14] cursor-pointer"
                  >
                    {copiedKey === 'reveal-api-key' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === 'reveal-api-key' ? 'Copied' : 'Copy API Key'}</span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-amber-200 p-3 space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Kush Dental Delivery Signing Secret (kds_live_*)
                </span>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code
                    data-testid="revealed-kd-signing-secret"
                    className="text-xs font-mono font-bold text-slate-900 break-all select-all"
                  >
                    {issuedReveal.deliverySigningSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('reveal-signing-secret', issuedReveal.deliverySigningSecret)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-[#FAF3E0] border border-[#DCA51B]/50 text-[#8C6B14] cursor-pointer"
                  >
                    {copiedKey === 'reveal-signing-secret' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === 'reveal-signing-secret' ? 'Copied' : 'Copy Signing Secret'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Generate New Callback Credentials Row */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 p-4 rounded-xl bg-[#FAF7F2] border border-[#E8E2D5]">
          <div className="flex-1 space-y-1">
            <label htmlFor="kd-new-cred-label" className="block text-xs font-bold text-slate-800">
              Credential Label
            </label>
            <input
              id="kd-new-cred-label"
              type="text"
              maxLength={120}
              value={newCredLabel}
              onChange={(e) => setNewCredLabel(e.target.value)}
              placeholder="Image Generator Studio"
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-white border border-[#E2DACB] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#DCA51B]/40"
            />
          </div>
          <button
            type="button"
            data-testid="generate-kd-credentials-btn"
            onClick={handleGenerateCredential}
            disabled={credBusy || activeCredCount >= 2}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-[#DCA51B] hover:bg-[#c89415] text-[#141518] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {credBusy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
            <span>Generate Callback Credentials</span>
          </button>
        </div>
        {activeCredCount >= 2 && (
          <p className="text-[11px] text-amber-700">
            Maximum of 2 active callback credential pairs reached. Rotate or revoke an existing pair to issue new credentials.
          </p>
        )}

        {/* Callback Credentials List */}
        {credentials.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2DACB] p-6 text-center text-xs text-slate-500">
            No Kush Dental callback credentials generated yet. Click <strong>Generate Callback Credentials</strong> above to get started.
          </div>
        ) : (
          <div className="space-y-2.5">
            {credentials.map((cred) => (
              <div
                key={cred.id}
                data-testid={`kd-cred-row-${cred.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E8E2D5] bg-slate-50/70 p-3.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        cred.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-200 text-slate-600 border-slate-300'
                      }`}
                    >
                      {cred.status}
                    </span>
                    <span className="text-xs font-bold text-slate-900">{cred.label}</span>
                    <code className="text-xs font-mono text-slate-700">{cred.maskedKeyPrefix}</code>
                    <span className="text-[11px] font-mono text-slate-500">
                      Secret #{cred.signingSecretFingerprint}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Created {formatDateTime(cred.createdAt)} · Last used {formatDateTime(cred.lastUsedAt)}
                    {cred.revokedAt ? ` · Revoked ${formatDateTime(cred.revokedAt)}` : ''}
                  </p>
                </div>

                {cred.status === 'ACTIVE' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`rotate-kd-cred-${cred.id}`}
                      onClick={() => {
                        setPendingCredAction({ type: 'rotate', credential: cred });
                        setCredActionReason('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-white border border-[#E2DACB] text-slate-700 hover:bg-[#FAF3E0] cursor-pointer"
                    >
                      <RotateCw size={13} />
                      <span>Rotate</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`revoke-kd-cred-${cred.id}`}
                      onClick={() => {
                        setPendingCredAction({ type: 'revoke', credential: cred });
                        setCredActionReason('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 size={13} />
                      <span>Revoke</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Inline Rotate / Revoke Confirmation Dialog for Callback Credentials */}
        {pendingCredAction && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cred-confirm-heading"
            className="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-4 space-y-3"
          >
            <h3 id="cred-confirm-heading" className="text-sm font-bold text-slate-900">
              {pendingCredAction.type === 'rotate'
                ? `Rotate "${pendingCredAction.credential.label}"?`
                : `Revoke "${pendingCredAction.credential.label}"?`}
            </h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              {pendingCredAction.type === 'rotate'
                ? 'This immediately revokes the current callback credential and any pending upload tickets, and generates a replacement pair. After updating credentials inside Image Generator Studio, Studio administrator re-approval will be required.'
                : 'This immediately blocks Studio callbacks using this credential and revokes any active upload tickets.'}
            </p>
            <input
              type="text"
              maxLength={300}
              value={credActionReason}
              onChange={(e) => setCredActionReason(e.target.value)}
              placeholder="Optional reason for audit log..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-[#E2DACB]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingCredAction(null)}
                disabled={credBusy}
                className="px-3 py-1.5 text-xs font-bold rounded-lg bg-white border border-slate-300 text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-kd-cred-action-btn"
                onClick={handleConfirmCredAction}
                disabled={credBusy}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg text-white cursor-pointer disabled:opacity-50 ${
                  pendingCredAction.type === 'rotate' ? 'bg-amber-700 hover:bg-amber-800' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {credBusy
                  ? 'Processing...'
                  : pendingCredAction.type === 'rotate'
                    ? 'Confirm Rotation'
                    : 'Confirm Revocation'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Section 4: Image Generator Studio Base URL & Connection Verification */}
      <section className="rounded-2xl bg-white border border-[#E8E2D5] p-6 shadow-xs space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Plug size={18} className="text-[#8C6B14]" />
            <span>Image Generator Studio Connection</span>
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Configure the Image Generator Studio Base URL. Outbound requests automatically authenticate using your active Kush Dental-owned <code>kdg_live_*</code> API key — no Studio-issued key is required.
          </p>
        </div>

        {studioCfg && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] p-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Active Studio Base URL ({studioCfg.studioBaseUrlSource})
              </span>
              <p
                data-testid="studio-base-url-status"
                className={`font-mono font-bold mt-1 break-all ${
                  studioCfg.studioBaseUrlError ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {studioCfg.studioBaseUrlError
                  ? `Invalid override: ${studioCfg.studioBaseUrlError}`
                  : studioCfg.studioBaseUrlSource === 'DATABASE'
                    ? studioCfg.studioBaseUrl
                    : studioCfg.studioBaseUrlSource === 'ENV'
                      ? 'Using server-configured default URL'
                      : 'Not configured'}
              </p>
            </div>
            <div className="rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] p-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Active Outbound Auth ({studioCfg.studioApiKeySource})
              </span>
              <p
                data-testid="studio-api-key-status"
                className="font-mono font-bold text-slate-900 mt-1"
              >
                {studioCfg.studioApiKeyConfigured
                  ? `${studioCfg.maskedStudioApiKeyPrefix || 'Configured'} (${
                      studioCfg.studioApiKeySource === 'KUSH_DENTAL_OWNED'
                        ? 'Kush Dental-owned'
                        : 'legacy fallback'
                    })`
                  : 'Not configured — generate a kdg_live_* key above'}
              </p>
            </div>
          </div>
        )}

        {studioFeedback && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
              studioFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {studioFeedback.type === 'success' ? (
              <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle size={15} className="shrink-0 text-rose-600" />
            )}
            <span>{studioFeedback.message}</span>
          </div>
        )}

        <form onSubmit={handleSaveStudioConfig} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="studio-base-url-input" className="block text-xs font-bold text-slate-800">
              Image Generator Studio Base URL
            </label>
            <input
              id="studio-base-url-input"
              type="url"
              value={studioBaseUrlInput}
              onChange={(e) => setStudioBaseUrlInput(e.target.value)}
              placeholder="https://studio.example.com (leave empty for server default)"
              autoComplete="off"
              spellCheck={false}
              className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl bg-white border border-[#E2DACB] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#DCA51B]/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              data-testid="save-studio-config-btn"
              disabled={studioSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-[#DCA51B] hover:bg-[#c89415] text-[#141518] transition-colors cursor-pointer disabled:opacity-50"
            >
              {studioSaving ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
              <span>{studioSaving ? 'Saving...' : 'Save Studio Base URL'}</span>
            </button>

            {studioCfg?.studioBaseUrlSource === 'DATABASE' && (
              <button
                type="button"
                data-testid="clear-studio-base-url-btn"
                onClick={handleClearStudioBaseUrl}
                disabled={studioSaving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 size={13} />
                <span>Clear Override</span>
              </button>
            )}

            <button
              type="button"
              data-testid="verify-studio-connection-btn"
              onClick={handleTestStudioAuth}
              disabled={testingAuth}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-[#FAF3E0] border border-[#DCA51B]/50 text-[#8C6B14] hover:bg-[#F5EACB] transition-colors cursor-pointer disabled:opacity-50"
            >
              {testingAuth ? <Loader2 size={14} className="animate-spin" /> : <Activity size={14} />}
              <span>{testingAuth ? 'Verifying...' : 'Verify Studio Connection'}</span>
            </button>

            {studioCfg?.studioApiKeySource === 'LEGACY_DATABASE' && !confirmClearKey && activeOutboundCount > 0 && (
              <button
                type="button"
                data-testid="remove-studio-key-btn"
                onClick={() => setConfirmClearKey(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Remove Legacy Key</span>
              </button>
            )}

            {studioCfg?.studioApiKeySource === 'LEGACY_DATABASE' && activeOutboundCount === 0 && (
              <span
                data-testid="legacy-fallback-protected-note"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-xl bg-amber-50 border border-amber-200 text-amber-800"
              >
                <ShieldCheck size={13} />
                <span>Legacy fallback protected until a kdg_live_* key is ACTIVE</span>
              </span>
            )}
          </div>
        </form>

        {confirmClearKey && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-rose-900 font-medium">
              Remove the legacy Studio-issued API key stored in Kush Dental&apos;s database?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearKey(false)}
                className="px-3 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-remove-studio-key-btn"
                onClick={handleClearLegacyStudioKey}
                disabled={studioClearing}
                className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {studioClearing ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        )}

        {authTestResult && (
          <div
            data-testid="studio-auth-test-result"
            className={`rounded-xl border p-4 text-xs space-y-1 ${
              authTestResult.authenticated
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              {authTestResult.authenticated ? (
                <CheckCircle2 size={15} className="text-emerald-600" />
              ) : (
                <AlertCircle size={15} className="text-amber-600" />
              )}
              <span>
                Studio Status: {authTestResult.studioStatus}
                {authTestResult.integrationName ? ` (${authTestResult.integrationName})` : ''}
              </span>
            </div>
            <p>{authTestResult.message}</p>
            <p className="text-[11px] opacity-75">Checked at {formatDateTime(authTestResult.checkedAt)}</p>
          </div>
        )}
      </section>
    </div>
  );
};
