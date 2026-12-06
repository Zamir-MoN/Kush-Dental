import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Save, Sparkles, X, Upload, Loader2, CheckCircle, XCircle, Eye, Keyboard, History, Calendar, Send } from 'lucide-react';
import { SchedulePublishModal } from '../../components/journal/SchedulePublishModal';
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
import { uploadMediaImage } from '../../lib/media';
import { useConfirm } from '../../context/DialogContext';
import { apiClient } from '../../lib/apiClient';
import { isHtmlContentEmpty } from '../../lib/formatters';
import {
  getActiveInterruptedSession,
  markSessionCleanlySaved,
  dismissActiveSession,
  scrubLegacyPromptStorage,
} from '../../lib/draftStorage';

export const BlogCreate: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const { confirm, alert } = useConfirm();
  const isDoctor = user?.role === 'DOCTOR' || (user?.role as string) === 'ADMIN';
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [isAIModalOpen, setIsAIModalOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [activeDraftFound, setActiveDraftFound] = useState<any>(null);

  const modLabel = getModifierKeyLabel();
  const modSymbol = getModifierSymbol();

  const [formData, setFormData] = useState({
    title: '',
    metaTitle: '',
    excerpt: '',
    coverImage: '',
    content: '',
  });

  // D2 Strict Prompt Privacy: Store ONLY safe readiness metadata (never raw prompt or details)
  const [hasImagePrompt, setHasImagePrompt] = useState<boolean>(false);
  const [imagePromptUpdatedAt, setImagePromptUpdatedAt] = useState<string | null>(null);
  const [coverImageUpdatedAt, setCoverImageUpdatedAt] = useState<string | null>(null);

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
    if (typeof serverBlog.coverImage === 'string' && serverBlog.coverImage) {
      setFormData((prev) => (prev.coverImage ? prev : { ...prev, coverImage: serverBlog.coverImage }));
    }
  }, []);

  // Blog Autosave Engine Hook
  const {
    draftId,
    setDraftId,
    status: autosaveStatus,
    lastSavedAt,
    saveNow,
    syncServerCoverImage,
    markRecovered,
  } = useBlogAutosave({
    initialDraftId: null,
    userId: user?.id,
    formData,
    coverImageUpdatedAt,
    debounceMs: 1200,
    onDraftCreated: (newId: string) => {
      setDraftId(newId);
      if (user?.id) {
        markSessionCleanlySaved(user.id, newId);
      }
    },
    onServerResponse: syncMetadataFromServer,
  });

  const handleCoverImageDelivered = React.useCallback(
    (deliveredUrl: string, deliveredUpdatedAt: string | null) => {
      setFormData((prev) => ({ ...prev, coverImage: deliveredUrl }));
      if (deliveredUpdatedAt) {
        setCoverImageUpdatedAt(deliveredUpdatedAt);
      }
      syncServerCoverImage(deliveredUrl, deliveredUpdatedAt);
      setUploadSuccess('AI cover image delivered from Studio and applied as WebP!');
    },
    [syncServerCoverImage]
  );

  // Check for genuine unfinished active editing session on mount & scrub legacy cached prompts
  useEffect(() => {
    const checkActiveDraft = async () => {
      if (!user?.id) return;
      scrubLegacyPromptStorage(user.id);

      // Check if the user has an active interrupted session from an unexpected close/crash
      const interrupted = getActiveInterruptedSession(user.id);
      // Strictly ignore any draft that has already received a canonical server draftId (persisted to PostgreSQL)
      if (
        interrupted &&
        (!interrupted.draftId || interrupted.draftId === 'new') &&
        (interrupted.title?.trim() || interrupted.content?.trim())
      ) {
        setActiveDraftFound({
          id: undefined,
          title: interrupted.title || '',
          excerpt: interrupted.excerpt || '',
          content: interrupted.content || '',
          coverImage: interrupted.coverImage || '',
          updatedAt: interrupted.lastActiveAt,
        });
        return;
      }

      // If no genuinely unpersisted active session exists, do NOT show the recovery banner.
      // Existing saved drafts are normal drafts that live in PostgreSQL and the Blog Drafts table.
      setActiveDraftFound(null);
    };

    checkActiveDraft();
  }, [user?.id]);

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value;
    setFormData((prev) => ({
      ...prev,
      title: newTitle,
    }));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const executeSaveDraft = async () => {
    if (loading || autosaveStatus === 'saving') return;
    try {
      setLoading(true);
      setError(null);
      const titleToSave = formData.title?.trim() || 'Untitled Draft';
      const saveRes: any = await saveNow({
        title: titleToSave,
        metaTitle: formData.metaTitle?.trim() || undefined,
        excerpt: formData.excerpt,
        content: formData.content,
      });
      const savedId = typeof saveRes === 'string' ? saveRes : (saveRes?.id || draftId);
      if (savedId) {
        setDraftId(savedId);
      }
      if (user?.id) {
        markSessionCleanlySaved(user.id, savedId);
      }
      navigate('/staff/blog');
    } catch (err: any) {
      setError(err.message || 'Failed to save draft');
    } finally {
      setLoading(false);
    }
  };

  const executePublishNow = async () => {
    if (publishing) return;
    if (!formData.title.trim() || formData.title.trim() === 'Untitled Draft') {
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
      let currentId = draftId;
      const saveRes: any = await saveNow({
        title: formData.title,
        metaTitle: formData.metaTitle,
        excerpt: formData.excerpt,
        content: formData.content,
      });
      const resolvedId = typeof saveRes === 'string' ? saveRes : (saveRes?.id || draftId);
      if (resolvedId) {
        currentId = resolvedId;
        setDraftId(resolvedId);
      }
      if (!currentId) {
        throw new Error('Unable to determine blog ID for publishing.');
      }

      await apiClient(`/api/v1/blog/${currentId}/publish`, { method: 'POST' });
      if (user?.id) {
        markSessionCleanlySaved(user.id, currentId);
      }
      navigate('/staff/blog');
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

  const handleOpenSchedule = async () => {
    if (loading || publishing) return;
    if (!formData.title.trim() || formData.title.trim() === 'Untitled Draft') {
      alert({ title: 'Validation Error', message: 'Please provide a valid blog title before scheduling.', variant: 'danger' });
      return;
    }
    if (isHtmlContentEmpty(formData.content)) {
      alert({ title: 'Validation Error', message: 'Blog content cannot be empty.', variant: 'danger' });
      return;
    }

    try {
      setLoading(true);
      const res: any = await saveNow({
        title: formData.title,
        metaTitle: formData.metaTitle,
        excerpt: formData.excerpt,
        content: formData.content,
      });
      const savedId = typeof res === 'string' ? res : (res?.id || draftId);
      if (savedId) {
        setDraftId(savedId);
      }
      setIsScheduleModalOpen(true);
    } catch (err: any) {
      alert({ title: 'Save Failed', message: err?.message || 'Failed to save draft before scheduling', variant: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmSchedule = async (scheduledAtUtcIso: string) => {
    if (!draftId) {
      throw new Error('Draft ID is missing. Please save draft before scheduling.');
    }
    await apiClient(`/api/v1/blog/${draftId}/schedule`, {
      method: 'POST',
      data: { scheduledAt: scheduledAtUtcIso }
    });
    if (user?.id) {
      markSessionCleanlySaved(user.id, draftId);
    }
    navigate('/staff/blog');
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSaveDraft();
  };

  // Register contextual keyboard shortcuts for Blog Editor
  useKeyboardShortcuts([
    {
      key: 's',
      ctrlOrCmd: true,
      allowInInputs: true,
      handler: () => {
        executeSaveDraft();
      },
    },
    {
      key: 'Enter',
      ctrlOrCmd: true,
      allowInInputs: true,
      handler: () => {
        // Ctrl/Cmd + Enter explicitly saves as draft, NEVER publishes
        executeSaveDraft();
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
        setFormData((prev) => ({ ...prev, coverImage: res.url }));
        setUploadSuccess(`Cover image uploaded and converted to WebP successfully (${(res.sizeBytes / 1024).toFixed(1)} KB)!`);
        // Immediately persist image upload to active draft
        await saveNow({ coverImage: res.url });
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
   * Immediately persist AI generated text as soon as returned by AI,
   * associating with the persistent draft ID. Raw image prompts remain strictly
   * backend-only (D2); frontend stores ONLY safe boolean/timestamp metadata.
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
    const baseDraftFields = {
      title: data.title !== undefined ? data.title : formData.title,
      excerpt: data.excerpt !== undefined ? data.excerpt : formData.excerpt,
      content: data.content !== undefined ? data.content : formData.content,
    };

    setFormData((prev) => ({
      ...prev,
      ...baseDraftFields,
      ...(data.coverImage !== undefined ? { coverImage: data.coverImage } : {}),
    }));

    if (typeof data.hasImagePrompt === 'boolean') {
      setHasImagePrompt(data.hasImagePrompt);
    }
    if (data.imagePromptUpdatedAt !== undefined) {
      setImagePromptUpdatedAt(data.imagePromptUpdatedAt);
    }

    const existingCanonicalId = data.id || draftId;
    if (existingCanonicalId) {
      setDraftId(existingCanonicalId);
      if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', `/staff/blog/${existingCanonicalId}/edit`);
      }
      if (user?.id) {
        markSessionCleanlySaved(user.id, existingCanonicalId);
      }
      return await saveNow({
        ...baseDraftFields,
        ...(data.coverImage !== undefined ? { coverImage: data.coverImage } : {}),
      });
    }

    return await saveNow({
      ...baseDraftFields,
      ...(data.coverImage !== undefined ? { coverImage: data.coverImage } : {}),
    });
  };

  const handleAIGenerate = async (contentData: any) => {
    if (formData.title || formData.content) {
      const ok = await confirm({
        title: 'Replace Current Draft',
        message: 'Are you sure you want to replace your current draft content with AI-generated content?',
        confirmText: 'Replace Draft',
        variant: 'warning',
      });
      if (!ok) {
        return;
      }
    }
    const canonicalId = contentData.id || contentData.contentId || draftId;
    const formattedHtml = formatMarkdownToHtml(contentData.body || '');
    const newTitle = contentData.title || formData.title;
    const newMetaTitle = contentData.metaTitle || newTitle;
    const newExcerpt = contentData.metaDescription || formData.excerpt;
    const newImage = contentData.imageUrl || contentData.image?.url || formData.coverImage;

    setFormData((prev) => ({
      ...prev,
      title: newTitle,
      metaTitle: newMetaTitle,
      excerpt: newExcerpt,
      content: formattedHtml || prev.content,
      coverImage: newImage,
    }));

    if (typeof contentData.hasImagePrompt === 'boolean') {
      setHasImagePrompt(contentData.hasImagePrompt);
    }
    if (contentData.imagePromptUpdatedAt !== undefined) {
      setImagePromptUpdatedAt(contentData.imagePromptUpdatedAt);
    }

    const savePayload = {
      title: newTitle,
      metaTitle: newMetaTitle,
      excerpt: newExcerpt,
      content: formattedHtml,
    };

    if (canonicalId) {
      setDraftId(canonicalId);
      if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', `/staff/blog/${canonicalId}/edit`);
      }
      if (user?.id) {
        markSessionCleanlySaved(user.id, canonicalId);
      }
    }

    await saveNow(savePayload);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center space-x-4">
        <Link to="/staff/blog" className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 hover:bg-[#FAF7F2] transition-colors">
          <ArrowLeft size={20} />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 tracking-tight">Create Blog Post</h1>
          <p className="text-sm text-zinc-500">Draft clinical insights and patient education articles</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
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

      {/* Unfinished Draft Recovery Notification */}
      {activeDraftFound && (
        <div className="bg-[#FAF3E0] border border-[#DCA51B]/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#FAF0D7] text-[#8C6B14] rounded-xl shrink-0">
              <History size={18} />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-zinc-900">
                Unfinished Draft Found
              </h4>
              <p className="text-xs text-zinc-600 mt-0.5">
                "{activeDraftFound.title || 'Untitled Draft'}" was automatically saved. Would you like to resume it?
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setFormData({
                  title: activeDraftFound.title || '',
                  metaTitle: activeDraftFound.metaTitle || '',
                  excerpt: activeDraftFound.excerpt || '',
                  coverImage: activeDraftFound.coverImage || '',
                  content: formatMarkdownToHtml(activeDraftFound.content || ''),
                });
                if (activeDraftFound.id) {
                  setDraftId(activeDraftFound.id);
                  if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
                    window.history.replaceState(null, '', `/staff/blog/${activeDraftFound.id}/edit`);
                  }
                }
                markRecovered();
                setActiveDraftFound(null);
              }}
              className="px-3.5 py-1.5 bg-[#8C6B14] hover:bg-[#735810] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
            >
              Resume Draft
            </button>
            <button
              type="button"
              onClick={() => {
                if (user?.id) {
                  dismissActiveSession(user.id, activeDraftFound?.id);
                }
                setActiveDraftFound(null);
              }}
              className="px-3 py-1.5 text-xs text-zinc-600 hover:text-zinc-900 transition-colors cursor-pointer"
            >
              Start Fresh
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

      <form onSubmit={handleCreateDraft} className="bg-white rounded-2xl shadow-xs border border-[#E8E2D5] p-6 sm:p-8 space-y-6">
        <div>
          <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-2">Title</label>
          <input
            type="text"
            name="title"
            required
            maxLength={255}
            value={formData.title}
            onChange={handleTitleChange}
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
          data-image-prompt-ready={draftId && hasImagePrompt ? 'true' : 'false'}
          data-image-prompt-updated-at={imagePromptUpdatedAt || ''}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-xs font-bold text-zinc-700 uppercase tracking-wider">Cover Image</label>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <CoverImageGenerationControl
                blogId={draftId}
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
                alt={`Cover image preview for ${formData.title || 'new blog post'}`}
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
                  setFormData((prev) => ({ ...prev, coverImage: '' }));
                  saveNow({ coverImage: '', clearCoverImage: true });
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
              disabled={loading || publishing || autosaveStatus === 'saving'}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] font-bold rounded-xl shadow-md hover:shadow-lg transition-all disabled:opacity-50 cursor-pointer text-xs sm:text-sm"
              title={`Save Draft (${modLabel}+S or ${modLabel}+Enter)`}
            >
              <Save size={16} />
              <span>{loading ? 'Saving...' : 'Save Draft'}</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-bold text-black/70 bg-white/40 border border-black/10 rounded">
                {modSymbol}+S
              </kbd>
            </button>

            {isDoctor && (
              <>
                <button
                  type="button"
                  onClick={handleOpenSchedule}
                  disabled={loading || publishing || autosaveStatus === 'saving'}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer text-xs sm:text-sm"
                  title="Schedule Publication"
                >
                  <Calendar size={16} />
                  <span>Schedule</span>
                </button>

                <button
                  type="button"
                  onClick={executePublishNow}
                  disabled={loading || publishing || autosaveStatus === 'saving'}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer text-xs sm:text-sm"
                  title="Publish Immediately"
                >
                  <Send size={16} />
                  <span>{publishing ? 'Publishing...' : 'Publish Now'}</span>
                </button>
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
        status="DRAFT"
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
        draftId={draftId}
        onPersistGenerated={handlePersistGenerated}
      />

      <SchedulePublishModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        onConfirm={handleConfirmSchedule}
        blogTitle={formData.title}
      />
    </div>
  );
};
