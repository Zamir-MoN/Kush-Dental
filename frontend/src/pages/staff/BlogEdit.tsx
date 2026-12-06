import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Save, CheckCircle, XCircle, Sparkles, X, Upload, Loader2, Eye, Keyboard, History, Calendar, Send, Clock, RotateCw, AlertTriangle } from 'lucide-react';
import { SchedulePublishModal } from '../../components/journal/SchedulePublishModal';
import { formatDateTime, isHtmlContentEmpty } from '../../lib/formatters';
import { apiClient } from '../../lib/apiClient';
import { RichTextEditor } from '../../components/journal/RichTextEditor';
import { useAuth } from '../../context/AuthContext';
import { AIGenerationModal } from '../../components/journal/AIGenerationModal';
import { CoverImageGenerationControl } from '../../components/journal/CoverImageGenerationControl';
import { BlogPreviewModal } from '../../components/journal/BlogPreviewModal';
import { ShortcutsHelpModal } from '../../components/common/ShortcutsHelpModal';
import { AutosaveStatusBadge } from '../../components/journal/AutosaveStatusBadge';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useBlogAutosave } from '../../hooks/useBlogAutosave';
import { getModifierKeyLabel, getModifierSymbol } from '../../lib/shortcuts';
import { formatMarkdownToHtml } from '../../lib/markdown';
import { generateSlug } from '../../lib/slug';
import { uploadMediaImage } from '../../lib/media';
import { useConfirm } from '../../context/DialogContext';
import { getLocalDraft, clearLocalDraft, hasNewerLocalDraft, markSessionCleanlySaved, scrubLegacyPromptStorage } from '../../lib/draftStorage';

export const BlogEdit: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const { confirm, alert } = useConfirm();
  const isDoctor = user?.role === 'DOCTOR' || (user?.role as string) === 'ADMIN';
  const [isAIModalOpen, setIsAIModalOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [localRecoveryAvailable, setLocalRecoveryAvailable] = useState<any>(null);

  const [status, setStatus] = useState<'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'FAILED'>('DRAFT');
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [lastPublicationError, setLastPublicationError] = useState<string | null>(null);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const modLabel = getModifierKeyLabel();
  const modSymbol = getModifierSymbol();

  const [formData, setFormData] = useState({
    title: '',
    metaTitle: '',
    slug: '',
    excerpt: '',
    coverImage: '',
    content: '',
  });

  // D2 Strict Prompt Privacy: Store ONLY safe readiness metadata (never raw prompt or details)
  const [hasImagePrompt, setHasImagePrompt] = useState<boolean>(false);
  const [imagePromptUpdatedAt, setImagePromptUpdatedAt] = useState<string | null>(null);
  const [coverImageUpdatedAt, setCoverImageUpdatedAt] = useState<string | null>(null);
  const coverImageDirtyRef = React.useRef<boolean>(false);

  const syncMetadataFromServer = React.useCallback((serverBlog: any) => {
    if (!serverBlog || typeof serverBlog !== 'object') return;
    if (typeof serverBlog.hasImagePrompt === 'boolean') {
      setHasImagePrompt(serverBlog.hasImagePrompt);
    }
    if (typeof serverBlog.imagePromptUpdatedAt === 'string' && serverBlog.imagePromptUpdatedAt) {
      setImagePromptUpdatedAt(serverBlog.imagePromptUpdatedAt);
    } else if (serverBlog.hasImagePrompt === false) {
      setImagePromptUpdatedAt(null);
    }
    if (typeof serverBlog.coverImageUpdatedAt === 'string' && serverBlog.coverImageUpdatedAt) {
      setCoverImageUpdatedAt(serverBlog.coverImageUpdatedAt);
    }
    if (
      !coverImageDirtyRef.current &&
      typeof serverBlog.coverImage === 'string' &&
      serverBlog.coverImage
    ) {
      setFormData((prev) =>
        prev.coverImage === serverBlog.coverImage ? prev : { ...prev, coverImage: serverBlog.coverImage }
      );
    }
  }, []);

  // Autosave Hook for Blog Editor
  const {
    status: autosaveStatus,
    lastSavedAt,
    saveNow,
    syncServerCoverImage,
    markRecovered,
  } = useBlogAutosave({
    initialDraftId: id,
    userId: user?.id,
    formData,
    coverImageUpdatedAt,
    debounceMs: 1200,
    enabled: !loading,
    onServerResponse: syncMetadataFromServer,
  });

  const handleCoverImageDelivered = React.useCallback(
    (deliveredUrl: string, deliveredUpdatedAt: string | null) => {
      coverImageDirtyRef.current = false;
      setFormData((prev) => ({ ...prev, coverImage: deliveredUrl }));
      if (deliveredUpdatedAt) {
        setCoverImageUpdatedAt(deliveredUpdatedAt);
      }
      syncServerCoverImage(deliveredUrl, deliveredUpdatedAt);
      setUploadSuccess('AI cover image delivered from Studio and applied as WebP!');
    },
    [syncServerCoverImage]
  );

  useEffect(() => {
    // Reset per-blog state immediately when switching between Blog A and Blog B (D3)
    coverImageDirtyRef.current = false;
    setHasImagePrompt(false);
    setImagePromptUpdatedAt(null);
    setCoverImageUpdatedAt(null);
    if (user?.id) {
      scrubLegacyPromptStorage(user.id);
    }

    const fetchBlog = async () => {
      try {
        const data = await apiClient<any>(`/api/v1/blog/${id}`, { method: 'GET' });
        const serverTitle = data.title || '';
        const serverMetaTitle = data.metaTitle || '';
        const serverSlug = data.slug || '';
        const serverExcerpt = data.excerpt || '';
        const serverCoverImage = data.coverImage || '';
        const serverContent = formatMarkdownToHtml(data.content || '');

        setFormData({
          title: serverTitle,
          metaTitle: serverMetaTitle,
          slug: serverSlug,
          excerpt: serverExcerpt,
          coverImage: serverCoverImage,
          content: serverContent,
        });
        setHasImagePrompt(Boolean(data.hasImagePrompt));
        setImagePromptUpdatedAt(data.hasImagePrompt ? (data.imagePromptUpdatedAt || null) : null);
        setCoverImageUpdatedAt(data.coverImageUpdatedAt || null);
        syncServerCoverImage(serverCoverImage, data.coverImageUpdatedAt || null);
        setStatus(data.status);
        setScheduledAt(data.scheduledAt || null);
        setLastPublicationError(data.lastPublicationError || null);

        // Check if there is a newer unpersisted local draft from an unexpected crash/close
        if (user?.id && id && hasNewerLocalDraft(user.id, id, data.updatedAt)) {
          const local = getLocalDraft(user.id, id);
          if (local && (local.title !== serverTitle || local.content !== serverContent)) {
            setLocalRecoveryAvailable(local);
          }
        }
      } catch (err: any) {
        setError('Failed to load blog post');
      } finally {
        setLoading(false);
      }
    };
    fetchBlog();
  }, [id, user?.id, syncServerCoverImage]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.target.name === 'coverImage') {
      coverImageDirtyRef.current = true;
    }
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const executeSave = async (options?: { redirect?: boolean }) => {
    if (saving || loading) return false;
    try {
      setSaving(true);
      setError(null);
      const titleToSave = formData.title?.trim() || (status === 'DRAFT' ? 'Untitled Draft' : '');
      if (!titleToSave) {
        setError('Please enter a post title before saving.');
        return false;
      }
      let finalSlug = formData.slug?.trim();
      if (!finalSlug) {
        finalSlug = generateSlug(titleToSave) || (id ? `draft-${id.slice(0, 8)}` : 'draft');
      }

      // Build PATCH payload safely: only include coverImage if manually modified,
      // and include clientCoverImageUpdatedAt so a freshly delivered Studio image is never clobbered.
      const patchPayload: Record<string, any> = {
        title: titleToSave,
        metaTitle: formData.metaTitle?.trim() || null,
        slug: finalSlug,
        excerpt: formData.excerpt,
        content: formData.content,
      };
      if (coverImageDirtyRef.current) {
        if (!formData.coverImage?.trim()) {
          patchPayload.clearCoverImage = true;
        } else {
          patchPayload.coverImage = formData.coverImage;
        }
        if (coverImageUpdatedAt) {
          patchPayload.clientCoverImageUpdatedAt = coverImageUpdatedAt;
        }
      }

      const patched: any = await apiClient(`/api/v1/blog/${id}`, {
        method: 'PATCH',
        data: patchPayload,
      });
      coverImageDirtyRef.current = false;
      if (patched) {
        syncMetadataFromServer(patched);
        if (typeof patched.coverImage === 'string') {
          syncServerCoverImage(patched.coverImage, patched.coverImageUpdatedAt || null);
        }
      }
      if (user?.id && id) {
        clearLocalDraft(user.id, id);
        markSessionCleanlySaved(user.id, id);
      }
      if (options?.redirect) {
        alert({
          title: 'Changes Saved',
          message: 'Blog post updated successfully.',
          variant: 'success',
        });
        navigate('/staff/blog', { replace: true });
      }
      return true;
    } catch (err: any) {
      setError(err.message || err.details?.detail || 'Failed to save changes');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handlePublishNow = async () => {
    if (publishing || saving) return;
    if (!formData.title?.trim() || formData.title.trim() === 'Untitled Draft') {
      alert({ title: 'Validation Error', message: 'Please provide a valid blog title before publishing.', variant: 'danger' });
      return;
    }
    if (isHtmlContentEmpty(formData.content)) {
      alert({ title: 'Validation Error', message: 'Blog content cannot be empty.', variant: 'danger' });
      return;
    }

    const ok = await confirm({
      title: 'Publish Blog Now',
      message: 'Are you sure you want to publish this blog post immediately? It will become visible on the public website right away.',
      confirmText: 'Publish Now',
      variant: 'info',
    });
    if (!ok) return;

    try {
      setPublishing(true);
      setError(null);
      const saved = await executeSave();
      if (!saved) return;
      await apiClient(`/api/v1/blog/${id}/publish`, { method: 'POST' });
      setStatus('PUBLISHED');
      setScheduledAt(null);
      setLastPublicationError(null);
      alert({
        title: 'Published',
        message: 'Blog post published successfully!',
        variant: 'success',
      });
      navigate('/staff/blog', { replace: true });
    } catch (err: any) {
      alert({
        title: 'Publication Failed',
        message: err?.details?.detail || err?.message || 'Failed to publish blog post',
        variant: 'danger',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleOpenSchedule = () => {
    if (saving || publishing) return;
    if (!formData.title?.trim() || formData.title.trim() === 'Untitled Draft') {
      alert({ title: 'Validation Error', message: 'Please provide a valid blog title before scheduling.', variant: 'danger' });
      return;
    }
    if (isHtmlContentEmpty(formData.content)) {
      alert({ title: 'Validation Error', message: 'Blog content cannot be empty.', variant: 'danger' });
      return;
    }
    setIsScheduleModalOpen(true);
  };

  const handleUnpublish = async () => {
    if (saving || publishing) return;
    const ok = await confirm({
      title: 'Unpublish Blog Post',
      message: 'Are you sure you want to unpublish this post? It will be hidden from the public website and reverted to a draft.',
      confirmText: 'Unpublish',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      setSaving(true);
      await apiClient(`/api/v1/blog/${id}/unpublish`, { method: 'POST' });
      setStatus('DRAFT');
      alert({
        title: 'Unpublished',
        message: 'Post has been unpublished and reverted to draft status.',
        variant: 'info',
      });
    } catch (err: any) {
      alert({
        title: 'Error',
        message: err?.details?.detail || err?.message || 'Failed to unpublish blog post',
        variant: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (saving || publishing) return;
    const ok = await confirm({
      title: 'Cancel Scheduled Publication',
      message: 'Are you sure you want to cancel the scheduled publication? The post will be reverted to a draft.',
      confirmText: 'Cancel Schedule',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      setSaving(true);
      await apiClient(`/api/v1/blog/${id}/cancel-schedule`, { method: 'POST' });
      setStatus('DRAFT');
      setScheduledAt(null);
      alert({
        title: 'Schedule Cancelled',
        message: 'Publication schedule has been cancelled.',
        variant: 'info',
      });
    } catch (err: any) {
      alert({
        title: 'Error',
        message: err?.details?.detail || err?.message || 'Failed to cancel schedule',
        variant: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRetryPublish = async () => {
    if (saving || publishing) return;
    try {
      setPublishing(true);
      await apiClient(`/api/v1/blog/${id}/retry-publish`, { method: 'POST' });
      setStatus('PUBLISHED');
      setScheduledAt(null);
      setLastPublicationError(null);
      alert({
        title: 'Published',
        message: 'Post has been retried and published successfully!',
        variant: 'success',
      });
      navigate('/staff/blog', { replace: true });
    } catch (err: any) {
      alert({
        title: 'Retry Failed',
        message: err?.details?.detail || err?.message || 'Failed to publish post',
        variant: 'danger',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleConfirmSchedule = async (scheduledAtUtcIso: string) => {
    if (saving || publishing) return;
    try {
      setPublishing(true);
      setError(null);
      const saved = await executeSave();
      if (!saved) return;
      await apiClient(`/api/v1/blog/${id}/schedule`, {
        method: 'POST',
        data: { scheduledAt: scheduledAtUtcIso }
      });
      setStatus('SCHEDULED');
      setScheduledAt(scheduledAtUtcIso);
      setLastPublicationError(null);
      setIsScheduleModalOpen(false);
      alert({
        title: 'Schedule Confirmed',
        message: 'Blog post publication has been scheduled successfully.',
        variant: 'success',
      });
      navigate('/staff/blog', { replace: true });
    } catch (err: any) {
      alert({
        title: 'Scheduling Failed',
        message: err?.details?.detail || err?.message || 'Failed to schedule publication',
        variant: 'danger',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSave({ redirect: true });
  };

  // Register contextual keyboard shortcuts for Blog Editor (Edit Mode)
  useKeyboardShortcuts([
    {
      key: 's',
      ctrlOrCmd: true,
      allowInInputs: true,
      handler: () => {
        executeSave({ redirect: true });
      },
    },
    {
      key: 'Enter',
      ctrlOrCmd: true,
      allowInInputs: true,
      handler: () => {
        executeSave({ redirect: true });
      },
    },
    {
      key: 'p',
      ctrlOrCmd: true,
      shift: true,
      allowInInputs: true,
      handler: () => {
        setIsPreviewOpen((prev) => !prev);
      },
    },
    {
      key: 'Escape',
      allowInInputs: true,
      handler: () => {
        if (isShortcutsHelpOpen) {
          setIsShortcutsHelpOpen(false);
        } else if (isPreviewOpen) {
          setIsPreviewOpen(false);
        } else if (isAIModalOpen) {
          setIsAIModalOpen(false);
        }
      },
    },
    {
      key: '?',
      allowInInputs: false,
      handler: () => {
        setIsShortcutsHelpOpen((prev) => !prev);
      },
    },
  ]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const validExtensions = /\.(jpe?g|png|webp)$/i;
    if (!validTypes.includes(file.type) && !validExtensions.test(file.name)) {
      setError('Unsupported file type. Please select a JPG, JPEG, PNG, or WebP image.');
      setUploadSuccess(null);
      e.target.value = '';
      return;
    }

    const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(`Image file exceeds the 10MB limit (selected: ${(file.size / (1024 * 1024)).toFixed(1)}MB). Please choose a smaller image.`);
      setUploadSuccess(null);
      e.target.value = '';
      return;
    }

    try {
      setUploadingImage(true);
      setError(null);
      setUploadSuccess(null);
      const res = await uploadMediaImage(file, 'blog');
      if (res && res.url) {
        coverImageDirtyRef.current = true;
        setFormData((prev) => ({ ...prev, coverImage: res.url }));
        setUploadSuccess(`Cover image uploaded and converted to WebP successfully (${(res.sizeBytes / 1024).toFixed(1)} KB)!`);
        await saveNow({ coverImage: res.url, coverImageModified: true });
        coverImageDirtyRef.current = false;
      } else {
        throw new Error('Upload completed but no image URL was returned.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to upload and convert image to WebP');
      setUploadSuccess(null);
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  /**
   * CRITICAL REQUIREMENT 3:
   * Immediate persistence for AI-generated text directly to this draft.
   * Raw image prompts remain strictly backend-only (D2).
   */
  const handlePersistGenerated = async (data: {
    id?: string;
    title?: string;
    excerpt?: string;
    content?: string;
    coverImage?: string;
    hasImagePrompt?: boolean;
    imagePromptUpdatedAt?: string | null;
  }) => {
    if (typeof data.hasImagePrompt === 'boolean') {
      setHasImagePrompt(data.hasImagePrompt);
    }
    if (data.imagePromptUpdatedAt !== undefined) {
      setImagePromptUpdatedAt(data.imagePromptUpdatedAt);
    }

    setFormData((prev) => ({
      ...prev,
      title: data.title !== undefined ? data.title : prev.title,
      excerpt: data.excerpt !== undefined ? data.excerpt : prev.excerpt,
      content: data.content !== undefined ? data.content : prev.content,
      coverImage: data.coverImage !== undefined ? data.coverImage : prev.coverImage,
    }));
    const saveOverride: Record<string, any> = {};
    if (data.title !== undefined) saveOverride.title = data.title;
    if (data.excerpt !== undefined) saveOverride.excerpt = data.excerpt;
    if (data.content !== undefined) saveOverride.content = data.content;
    if (data.coverImage !== undefined) saveOverride.coverImage = data.coverImage;
    return await saveNow(saveOverride);
  };

  const handleAIGenerate = async (contentData: any) => {
    if (formData.title || formData.content) {
      const ok = await confirm({
        title: 'Replace Current Content',
        message: 'Are you sure you want to replace your current article content with AI-generated content?',
        confirmText: 'Replace Content',
        variant: 'warning',
      });
      if (!ok) {
        return;
      }
    }
    const formattedHtml = formatMarkdownToHtml(contentData.body || '');
    const newTitle = contentData.title || formData.title;
    const newMetaTitle = contentData.metaTitle || newTitle;
    const newExcerpt = contentData.metaDescription || formData.excerpt;
    const newImage = contentData.imageUrl || contentData.image?.url || formData.coverImage;

    if (typeof contentData.hasImagePrompt === 'boolean') {
      setHasImagePrompt(contentData.hasImagePrompt);
    }
    if (contentData.imagePromptUpdatedAt !== undefined) {
      setImagePromptUpdatedAt(contentData.imagePromptUpdatedAt);
    }

    setFormData((prev) => ({
      ...prev,
      title: newTitle,
      metaTitle: newMetaTitle,
      excerpt: newExcerpt,
      content: formattedHtml || prev.content,
      coverImage: newImage,
    }));

    await saveNow({
      title: newTitle,
      metaTitle: newMetaTitle,
      excerpt: newExcerpt,
      content: formattedHtml,
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 size={32} className="animate-spin text-[#DCA51B]" />
        <span className="ml-3 text-sm text-zinc-500">Loading blog post...</span>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center space-x-4">
        <Link to="/staff/blog" className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 hover:bg-[#FAF7F2] transition-colors">
          <ArrowLeft size={20} />
        </Link>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-zinc-900 tracking-tight">Edit Blog Post</h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${status === 'PUBLISHED'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : status === 'SCHEDULED'
                  ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                  : status === 'FAILED'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-[#FAF3E0] text-[#8C6B14] border border-[#DCA51B]/30'
                }`}
            >
              {status}
            </span>
          </div>
          <p className="text-sm text-zinc-500">Update clinical insights and patient education articles</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {isDoctor && (
            <>
              {status === 'SCHEDULED' && (
                <button
                  type="button"
                  onClick={handleOpenSchedule}
                  disabled={saving || publishing}
                  className="inline-flex items-center px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <Calendar size={14} className="mr-1.5" /> Reschedule
                </button>
              )}
              {status !== 'PUBLISHED' ? (
                <button
                  type="button"
                  onClick={handlePublishNow}
                  disabled={saving || publishing}
                  className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-emerald-600 text-white hover:bg-emerald-700 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <Send size={14} className="mr-1.5" /> {publishing ? 'Publishing...' : 'Publish Now'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleUnpublish}
                  disabled={saving || publishing}
                  className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <XCircle size={14} className="mr-1.5" /> Unpublish
                </button>
              )}
            </>
          )}
          {isDoctor && (
            <button
              type="button"
              onClick={() => setIsAIModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-[#FAF3E0] text-[#8C6B14] border border-[#DCA51B]/40 hover:bg-[#F5EACB] transition-all shadow-xs cursor-pointer"
            >
              <Sparkles size={15} className="text-[#DCA51B]" />
              Generate with AI
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsShortcutsHelpOpen(true)}
            className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 hover:bg-[#FAF7F2] border border-[#E8E2D5] transition-all shadow-xs cursor-pointer"
            title="Keyboard Shortcuts (?)"
            aria-label="View blog editor keyboard shortcuts"
          >
            <Keyboard size={18} className="text-[#8C6B14]" />
          </button>
        </div>
      </div>

      {/* Scheduled Publication Banner */}
      {status === 'SCHEDULED' && scheduledAt && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 bg-indigo-50/90 border border-indigo-200 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-indigo-100 text-indigo-700 rounded-xl shrink-0">
              <Clock size={18} />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-indigo-950">
                Publication Scheduled
              </h4>
              <p className="text-xs text-indigo-800 mt-0.5">
                This post will automatically publish on <strong>{formatDateTime(scheduledAt)} (IST)</strong> without needing an open browser.
              </p>
            </div>
          </div>
          {isDoctor && (
            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              <button
                type="button"
                onClick={handleOpenSchedule}
                disabled={saving || publishing}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
              >
                Reschedule
              </button>
              <button
                type="button"
                onClick={handleCancelSchedule}
                disabled={saving || publishing}
                className="px-3 py-1.5 text-xs text-indigo-700 hover:text-indigo-900 border border-indigo-200 hover:bg-white rounded-xl transition-colors cursor-pointer"
              >
                Cancel Schedule
              </button>
            </div>
          )}
        </div>
      )}

      {/* Failed Publication Banner */}
      {status === 'FAILED' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 bg-rose-50/90 border border-rose-200 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-rose-100 text-rose-700 rounded-xl shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-rose-950">
                Scheduled Publication Failed
              </h4>
              <p className="text-xs text-rose-800 mt-0.5">
                {lastPublicationError || 'An error occurred during scheduled publication. You can retry immediately or choose a new schedule.'}
              </p>
            </div>
          </div>
          {isDoctor && (
            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              <button
                type="button"
                onClick={handleRetryPublish}
                disabled={saving || publishing}
                className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
              >
                <RotateCw size={13} />
                <span>Retry Publish</span>
              </button>
              <button
                type="button"
                onClick={handleOpenSchedule}
                disabled={saving || publishing}
                className="px-3 py-1.5 text-xs text-rose-700 hover:text-rose-900 border border-rose-200 hover:bg-white rounded-xl transition-colors cursor-pointer"
              >
                Reschedule
              </button>
            </div>
          )}
        </div>
      )}

      {/* Local Recovery Notification for Newer Unsaved Changes */}
      {localRecoveryAvailable && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-100 text-blue-700 rounded-xl shrink-0">
              <History size={18} />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-zinc-900">
                Unsaved Local Changes Detected
              </h4>
              <p className="text-xs text-zinc-600 mt-0.5">
                We found local changes from a previous session that were not saved to the server.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setFormData((prev) => ({
                  ...prev,
                  title: localRecoveryAvailable.title || prev.title,
                  metaTitle: localRecoveryAvailable.metaTitle || prev.metaTitle,
                  excerpt: localRecoveryAvailable.excerpt || prev.excerpt,
                  coverImage: localRecoveryAvailable.coverImage || prev.coverImage,
                  content: formatMarkdownToHtml(localRecoveryAvailable.content || prev.content),
                }));
                markRecovered();
                setLocalRecoveryAvailable(null);
              }}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
            >
              Restore Changes
            </button>
            <button
              type="button"
              onClick={() => {
                if (user?.id && id) {
                  clearLocalDraft(user.id, id);
                }
                setLocalRecoveryAvailable(null);
              }}
              className="px-3 py-1.5 text-xs text-zinc-600 hover:text-zinc-900 transition-colors cursor-pointer"
            >
              Keep Server Version
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-50 text-red-700 p-4 rounded-xl text-sm border border-red-200 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <XCircle size={16} className="text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-500 hover:text-red-700 p-1 transition-colors"
            aria-label="Dismiss error message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {uploadSuccess && (
        <div className="bg-emerald-50 text-emerald-800 p-4 rounded-xl text-sm border border-emerald-200 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle size={16} className="text-emerald-600 shrink-0" />
            <span>{uploadSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadSuccess(null)}
            className="text-emerald-600 hover:text-emerald-800 p-1 transition-colors"
            aria-label="Dismiss success message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white rounded-2xl shadow-xs border border-[#E8E2D5] p-6 sm:p-8 space-y-6">
        <div>
          <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-2">Title</label>
          <input
            type="text"
            name="title"
            required
            maxLength={255}
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            className="w-full px-4 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
            placeholder="Enter post title"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider">
              SEO Meta Title <span className="text-zinc-400 font-normal lowercase">(optional override)</span>
            </label>
            <span className={`text-xs ${(formData.metaTitle?.length || 0) > 60 ? 'text-amber-600 font-medium' : 'text-zinc-400'
              }`}>
              {formData.metaTitle?.length || 0}/60 chars (max 255)
            </span>
          </div>
          <input
            type="text"
            name="metaTitle"
            maxLength={255}
            value={formData.metaTitle || ''}
            onChange={handleChange}
            className="w-full px-4 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all text-sm"
            placeholder="Search engine title (defaults to article title if blank)"
          />
          <p className="text-xs text-zinc-500 mt-1.5">
            Recommended length: 50–60 characters. Appears as the title tag in search engine results and social previews.
          </p>
        </div>

        <div>
          <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-2">Excerpt</label>
          <textarea
            name="excerpt"
            value={formData.excerpt}
            onChange={handleChange}
            maxLength={1000}
            rows={3}
            className="w-full px-4 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
            placeholder="Brief summary of the post"
          />
        </div>

        <div
          data-testid="blog-cover-image-section"
          data-has-image-prompt={hasImagePrompt ? 'true' : 'false'}
          data-image-prompt-ready={id && hasImagePrompt ? 'true' : 'false'}
          data-image-prompt-updated-at={imagePromptUpdatedAt || ''}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-xs font-bold text-zinc-700 uppercase tracking-wider">Cover Image</label>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <CoverImageGenerationControl
                blogId={id || null}
                canGenerate={isDoctor}
                hasImagePrompt={hasImagePrompt}
                onCoverImageDelivered={handleCoverImageDelivered}
                onMetadataSync={(meta) => {
                  setHasImagePrompt(meta.hasImagePrompt);
                  setImagePromptUpdatedAt(meta.imagePromptUpdatedAt);
                }}
              />
              <label
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-zinc-700 bg-[#FAF7F2] hover:bg-[#F2ECE0] border border-[#E2DACB] rounded-xl transition-all shadow-xs cursor-pointer ${uploadingImage ? 'opacity-50 pointer-events-none' : ''
                  }`}
              >
                {uploadingImage ? (
                  <>
                    <Loader2 size={13} className="animate-spin text-[#DCA51B]" />
                    <span>Converting to WebP...</span>
                  </>
                ) : (
                  <>
                    <Upload size={13} className="text-zinc-600" />
                    <span>Upload Image (WebP)</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileUpload}
                  disabled={uploadingImage}
                  className="hidden"
                />
              </label>
            </div>
          </div>
          <input
            type="text"
            name="coverImage"
            value={formData.coverImage}
            onChange={handleChange}
            className="w-full px-4 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
            placeholder="https://example.com/image.jpg"
          />
          {formData.coverImage && (
            <div className="mt-3 relative w-full h-44 sm:h-52 rounded-2xl overflow-hidden border border-[#E2DACB] bg-zinc-900 group shadow-xs">
              <img
                src={formData.coverImage}
                alt={`Cover image preview for ${formData.title || 'blog post'}`}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
              <button
                type="button"
                onClick={() => {
                  coverImageDirtyRef.current = true;
                  setFormData((prev) => ({ ...prev, coverImage: '' }));
                  saveNow({ coverImage: '', clearCoverImage: true, coverImageModified: true });
                  coverImageDirtyRef.current = false;
                }}
                className="absolute top-2.5 right-2.5 p-1.5 bg-black/70 hover:bg-black text-white rounded-lg transition-colors shadow-md cursor-pointer"
                title="Remove image"
              >
                <X size={14} />
              </button>
              <div className="absolute bottom-2.5 left-2.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg text-[11px] font-medium text-white flex items-center gap-1.5">
                <Sparkles size={11} className="text-[#DCA51B]" />
                <span>Cover Image</span>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-2">Content</label>
          <React.Suspense
            fallback={
              <div
                data-testid="editor-loading-fallback"
                className="w-full min-h-[360px] border border-[#E8E2D5] rounded-xl bg-white/50 p-6 flex flex-col items-center justify-center gap-3 text-neutral"
              >
                <Loader2 className="w-6 h-6 animate-spin text-[#DCA51B]" />
                <span className="text-sm font-sans">Loading editor...</span>
              </div>
            }
          >
            <RichTextEditor
              content={formData.content}
              onChange={(content) => setFormData({ ...formData, content })}
            />
          </React.Suspense>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-[#E8E2D5]">
          <button
            type="button"
            onClick={() => setIsPreviewOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-zinc-700 bg-[#FAF7F2] hover:bg-[#F2ECE0] border border-[#E2DACB] rounded-xl shadow-xs transition-all cursor-pointer"
            title={`Preview Article (${modLabel}+Shift+P)`}
          >
            <Eye size={16} className="text-[#8C6B14]" />
            <span>Preview</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-bold text-zinc-500 bg-white border border-[#DDD5C5] rounded">
              {modSymbol}+Shift+P
            </kbd>
          </button>

          <div className="flex flex-wrap items-center gap-2.5 self-end sm:self-center">
            <AutosaveStatusBadge
              status={autosaveStatus}
              lastSavedAt={lastSavedAt}
              onRetry={() => saveNow()}
            />

            <button
              type="submit"
              disabled={saving || publishing || autosaveStatus === 'saving'}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] font-bold rounded-xl shadow-md hover:shadow-lg transition-all disabled:opacity-50 cursor-pointer text-xs sm:text-sm"
              title={`Save Changes (${modLabel}+S or ${modLabel}+Enter)`}
            >
              <Save size={16} />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-bold text-black/70 bg-white/40 border border-black/10 rounded">
                {modSymbol}+S
              </kbd>
            </button>

            {isDoctor && (
              <>
                {status !== 'PUBLISHED' && (
                  <button
                    type="button"
                    onClick={handleOpenSchedule}
                    disabled={saving || publishing || autosaveStatus === 'saving'}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer text-xs sm:text-sm"
                    title={status === 'SCHEDULED' ? 'Edit Publication Schedule' : 'Schedule Publication'}
                  >
                    <Calendar size={16} />
                    <span>{status === 'SCHEDULED' ? 'Reschedule' : 'Schedule'}</span>
                  </button>
                )}

                {status !== 'PUBLISHED' ? (
                  <button
                    type="button"
                    onClick={handlePublishNow}
                    disabled={saving || publishing || autosaveStatus === 'saving'}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer text-xs sm:text-sm"
                    title="Publish Immediately"
                  >
                    <Send size={16} />
                    <span>{publishing ? 'Publishing...' : 'Publish Now'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleUnpublish}
                    disabled={saving || publishing || autosaveStatus === 'saving'}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer text-xs sm:text-sm"
                    title="Unpublish (Revert to Draft)"
                  >
                    <XCircle size={16} />
                    <span>Unpublish</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </form>

      <BlogPreviewModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        title={formData.title}
        excerpt={formData.excerpt}
        coverImage={formData.coverImage}
        content={formData.content}
        status={status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT'}
      />

      <ShortcutsHelpModal
        isOpen={isShortcutsHelpOpen}
        onClose={() => setIsShortcutsHelpOpen(false)}
        context="editor"
      />

      <AIGenerationModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        onTransfer={handleAIGenerate}
        draftId={id}
        onPersistGenerated={handlePersistGenerated}
      />

      <SchedulePublishModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        onConfirm={handleConfirmSchedule}
        currentScheduledAt={scheduledAt}
        blogTitle={formData.title}
      />
    </div>
  );
};
