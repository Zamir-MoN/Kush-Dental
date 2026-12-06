import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Bot, RefreshCw, Sparkles, Clock, ChevronDown, CheckCircle2 } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { formatMarkdownToHtml } from '../../lib/markdown';
import { PortalSelect } from '../ui/PortalSelect';

import { useLenis } from '../ui/SmoothScroll';

interface AIGenerationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTransfer: (data: any) => void;
  draftId?: string | null;
  onPersistGenerated?: (data: {
    id?: string;
    title?: string;
    excerpt?: string;
    content?: string;
    coverImage?: string;
    hasImagePrompt?: boolean;
    imagePromptUpdatedAt?: string | null;
  }) => Promise<string | null>;
}

const GENERATION_PHASES = [
  { label: 'Initializing prompt & clinic brand voice...', minPct: 8 },
  { label: 'Connecting to Google Gemini AI engine...', minPct: 24 },
  { label: 'Structuring clinical outline & headings...', minPct: 45 },
  { label: 'Drafting high-authority dental care copy...', minPct: 65 },
  { label: 'Synthesizing FAQ schema & clinical metadata...', minPct: 82 },
  { label: 'Formatting headings, bold terms & layout...', minPct: 94 },
  { label: 'Article ready for clinical review!', minPct: 100 },
];

export const AIGenerationModal: React.FC<AIGenerationModalProps> = ({
  isOpen,
  onClose,
  onTransfer,
  draftId,
  onPersistGenerated,
}) => {
  const { lenis } = useLenis();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedContent, setGeneratedContent] = useState<any>(null);
  const generationIdempotencyKeyRef = React.useRef<string | null>(null);

  // Real-time progress bar state
  const [progress, setProgress] = useState(0);
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [keywordInput, setKeywordInput] = useState('');
  const [keywordsList, setKeywordsList] = useState<string[]>([]);

  const includeImage = false;
  const imageStyle = 'Commercial Photography';
  const imageAspectRatio = '16:9';
  const [generatedImage, setGeneratedImage] = useState<any>(null);

  const [formData, setFormData] = useState({
    topic: '',
    platform: 'website',
    language: 'English',
    tone: 'professional',
    length: '1000',
    businessProfile: 'Kush Dental Clinic',
  });

  // Stop background scroll and pause Lenis smooth scroll while modal is open
  useEffect(() => {
    if (!isOpen) return;

    // Prevent background scrolling via native overflow lock
    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const originalPaddingRight = document.body.style.paddingRight;

    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    // Stop Lenis smooth scroll engine from capturing mouse wheel and scrolling background
    if (lenis) {
      lenis.stop();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      document.body.style.paddingRight = originalPaddingRight;
      window.removeEventListener('keydown', handleKeyDown);
      if (lenis) {
        lenis.start();
      }
    };
  }, [isOpen, lenis, loading, onClose]);

  // Simulated smooth generation progress with realistic phases and timer
  useEffect(() => {
    let timer: any;
    let secondsTimer: any;

    if (loading) {
      setProgress(8);
      setPhaseIndex(0);
      setElapsedSeconds(0);

      secondsTimer = setInterval(() => {
        setElapsedSeconds((s) => s + 1);
      }, 1000);

      timer = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 94) return 94;
          const next = prev + Math.floor(Math.random() * 4) + 1;
          const matchedPhase = GENERATION_PHASES.reduce((acc, p, idx) => {
            if (next >= p.minPct) return idx;
            return acc;
          }, 0);
          setPhaseIndex(matchedPhase);
          return next;
        });
      }, 350);
    } else {
      if (progress > 0) {
        setProgress(100);
        setPhaseIndex(GENERATION_PHASES.length - 1);
      }
    }

    return () => {
      clearInterval(timer);
      clearInterval(secondsTimer);
    };
  }, [loading]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleKeywordKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const trimmed = keywordInput.trim().replace(/^,+|,+$/g, '');
      if (trimmed && !keywordsList.includes(trimmed)) {
        setKeywordsList([...keywordsList, trimmed]);
      }
      setKeywordInput('');
    }
  };

  const removeKeyword = (kwToRemove: string) => {
    setKeywordsList(keywordsList.filter((k) => k !== kwToRemove));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.topic.trim()) {
      setError('Please provide a Topic or Headline.');
      return;
    }

    setLoading(true);
    setError(null);
    setGeneratedContent(null);

    try {
      const finalKeywords = [...keywordsList];
      if (keywordInput.trim()) {
        const extra = keywordInput.split(',').map((k) => k.trim()).filter(Boolean);
        extra.forEach((k) => {
          if (!finalKeywords.includes(k)) finalKeywords.push(k);
        });
      }

      // Maintain stable idempotency key for this generation session if creating a new draft
      if (!draftId && !generationIdempotencyKeyRef.current) {
        generationIdempotencyKeyRef.current = typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `ai-gen-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      }

      const payload: any = {
        topic: formData.topic.trim(),
        platform: formData.platform || 'website',
        language: formData.language || 'English',
        tone: formData.tone || 'professional',
        length: Number(formData.length) || 1000,
        includeImage: includeImage,
        imageStyle: imageStyle,
        imageAspectRatio: imageAspectRatio,
        draftId: draftId || undefined,
        idempotencyKey: !draftId ? generationIdempotencyKeyRef.current : undefined,
      };

      if (finalKeywords.length > 0) {
        payload.keywords = finalKeywords;
      }

      if (formData.businessProfile && formData.businessProfile !== 'None') {
        payload.customInstructions = `Brand: ${formData.businessProfile}.`;
      }

      const headers: Record<string, string> = {};
      if (!draftId && generationIdempotencyKeyRef.current) {
        headers['Idempotency-Key'] = generationIdempotencyKeyRef.current;
      }

      const res: any = await apiClient('/api/v1/blog/generate', {
        method: 'POST',
        headers,
        data: payload,
      });

      if (res.content) {
        const canonicalId = res.contentId || res.persisted_blog_id || draftId;
        const safeHasImagePrompt = Boolean(res.hasImagePrompt ?? res.content.hasImagePrompt);
        const safePromptUpdatedAt =
          typeof (res.imagePromptUpdatedAt ?? res.content.imagePromptUpdatedAt) === 'string'
            ? (res.imagePromptUpdatedAt ?? res.content.imagePromptUpdatedAt)
            : null;

        // D2: Strictly strip any raw prompt keys from client state
        const {
          imagePrompt: _dropPrompt,
          imagePromptDetails: _dropDetails,
          ...safeContentFields
        } = res.content;

        const enrichedContent = {
          ...safeContentFields,
          id: canonicalId,
          contentId: canonicalId,
          hasImagePrompt: safeHasImagePrompt,
          imagePromptUpdatedAt: safePromptUpdatedAt,
        };
        setGeneratedContent(enrichedContent);

        // Immediately persist generated text content to server draft (prompt stays strictly backend-only)
        if (onPersistGenerated) {
          try {
            await onPersistGenerated({
              id: canonicalId,
              title: safeContentFields.title,
              excerpt: safeContentFields.metaDescription,
              content: formatMarkdownToHtml(safeContentFields.body || ''),
              hasImagePrompt: safeHasImagePrompt,
              imagePromptUpdatedAt: safePromptUpdatedAt,
            });
          } catch (persistErr) {
            console.warn('[AIGenerationModal] Immediate content draft persistence warning:', persistErr);
          }
        }

        // AI image generation from KushContentGen remains disabled (Cover Image Studio handles image generation)
        setGeneratedImage(null);
        setProgress(100);
        setPhaseIndex(GENERATION_PHASES.length - 1);
      } else {
        throw new Error('Unexpected response format');
      }
    } catch (err: any) {
      setError(err.details?.detail || err.message || 'Failed to generate content');
    } finally {
      setLoading(false);
    }
  };

  const handleTransfer = () => {
    if (generatedContent) {
      const canonicalId = generatedContent.id || (generatedContent as any).contentId || draftId;
      onTransfer({
        ...generatedContent,
        id: canonicalId,
        body: formatMarkdownToHtml(generatedContent.body || ''),
        hasImagePrompt: Boolean(generatedContent.hasImagePrompt),
        imagePromptUpdatedAt: generatedContent.imagePromptUpdatedAt ?? null,
        image: generatedImage,
        imageUrl: generatedImage?.url,
      });
      onClose();
    }
  };

  const modalElement = (
    <div 
      data-lenis-prevent
      className="fixed inset-0 z-[9999] overflow-hidden bg-black/60 backdrop-blur-sm p-4 sm:p-6 flex items-center justify-center overscroll-contain"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onClose();
        }
      }}
    >
      <div 
        data-lenis-prevent
        className="relative w-full max-w-2xl bg-[#FAF7F2] rounded-3xl shadow-[0_24px_64px_rgba(40,30,20,0.3)] flex flex-col max-h-[90vh] my-auto border border-[#DDD5C5] text-slate-800 overflow-hidden overscroll-contain"
      >
        {/* Modal Header */}
        <div className="shrink-0 flex items-center justify-between p-5 sm:p-6 border-b border-[#E8E2D5] bg-[#FAF7F2]">
          <div className="flex items-center space-x-3.5">
            <div className="p-2.5 bg-[#FAF0D7] border border-[#ECD394] text-[#B88714] rounded-2xl shadow-sm">
              <Bot size={22} className="text-[#9E730E]" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">Article &amp; Content Generator</h2>
              <p className="text-xs text-slate-500">Fill out the parameters to generate AI content.</p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            disabled={loading}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-[#EFEAE2] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div 
          data-lenis-prevent
          className="p-5 sm:p-6 overflow-y-auto flex-1 min-h-0 custom-scrollbar overscroll-contain space-y-4 bg-[#FAF7F2]"
        >
          {loading ? (
            /* Real-Time Generation Progress Bar View */
            <div className="py-8 px-4 flex flex-col items-center justify-center text-center space-y-6">
              <div className="relative">
                <div className="w-16 h-16 rounded-2xl bg-[#DCA51B]/15 border border-[#DCA51B]/50 flex items-center justify-center text-[#F5C242] shadow-[0_8px_24px_rgba(220,165,27,0.22)]">
                  <Sparkles size={30} className="animate-pulse text-[#DCA51B]" />
                </div>
                <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-white rounded-full border border-[#DCA51B] flex items-center justify-center text-[#F5C242] shadow-xs">
                  <RefreshCw size={12} className="animate-spin text-[#DCA51B]" />
                </div>
              </div>

              <div className="space-y-1">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-[#FAF0D7] text-[#9E730E] border border-[#ECD394] shadow-xs">
                  AI Generation In Progress
                </span>
                <h3 className="text-xl font-bold text-slate-900 tracking-tight">
                  Drafting Article for &ldquo;{formData.topic}&rdquo;
                </h3>
                <p className="text-xs text-slate-600 max-w-sm mx-auto font-medium">
                  Powered by Google Gemini. Formatting semantic headings, bold key terms, and bullet lists.
                </p>
              </div>

              {/* Progress Bar Card */}
              <div className="w-full max-w-md bg-[#FAF7F2] p-5 rounded-2xl border border-[#DDD5C5] space-y-3.5 text-left shadow-[8px_8px_20px_rgba(195,185,170,0.4),-6px_-6px_16px_rgba(255,255,255,0.9)]">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-800 flex items-center gap-1.5 font-semibold">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#DCA51B] animate-ping" />
                    {GENERATION_PHASES[phaseIndex]?.label || 'Generating article...'}
                  </span>
                  <span className="text-[#9E730E] font-mono text-sm font-black">{progress}%</span>
                </div>

                {/* The Progress Track */}
                <div className="w-full h-3 bg-white rounded-full overflow-hidden p-0.5 border border-[#D6CDBD] shadow-[inset_1px_1px_3px_rgba(0,0,0,0.06)]">
                  <div
                    className="h-full bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] rounded-full transition-all duration-300 ease-out shadow-sm"
                    style={{ width: `${progress}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium pt-1 border-t border-[#E8E2D5]">
                  <span className="flex items-center gap-1">
                    <Clock size={12} className="text-[#DCA51B]" />
                    Elapsed: <span className="font-mono text-slate-800 font-bold">{elapsedSeconds}s</span>
                  </span>
                  <span className="font-semibold text-slate-600">Phase {phaseIndex + 1} of {GENERATION_PHASES.length}</span>
                </div>
              </div>
            </div>
          ) : !generatedContent ? (
            /* Input Form Matching Image 2 */
            <form id="ai-generate-form" onSubmit={handleGenerate} className="space-y-4">
              {error && (
                <div className="bg-rose-950/40 text-rose-300 p-4 rounded-xl text-sm border border-rose-500/30">
                  {error}
                </div>
              )}
              
              {/* TOPIC OR HEADLINE */}
              <div>
                <label className="block text-xs font-bold text-slate-700 tracking-wide mb-1.5 uppercase">
                  Topic or Headline <span className="text-rose-400">*</span>
                </label>
                <textarea
                  name="topic"
                  required
                  rows={2}
                  value={formData.topic}
                  onChange={handleChange}
                  placeholder="e.g. The Ultimate Guide to Tooth Health: Daily Habits for a Radiant Smile"
                  className="w-full px-4 py-2.5 bg-white border border-[#D6CDBD] focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/25 rounded-2xl text-slate-900 placeholder:text-slate-400 text-sm outline-none resize-none transition-all font-medium shadow-[inset_1px_1px_3px_rgba(0,0,0,0.04)]"
                />
              </div>

              {/* PLATFORM & LANGUAGE (2-Column Row) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 tracking-wide mb-1.5 uppercase">
                    Platform
                  </label>
                  <PortalSelect
                    ariaLabel="Platform"
                    value={formData.platform}
                    onChange={(val) => setFormData((prev) => ({ ...prev, platform: val }))}
                    options={[
                      { value: 'website', label: 'Website / Blog' },
                      { value: 'instagram', label: 'Instagram' },
                      { value: 'linkedin', label: 'LinkedIn' },
                      { value: 'twitter', label: 'X / Twitter' },
                      { value: 'facebook', label: 'Facebook' },
                      { value: 'google_business', label: 'Google Business' },
                      { value: 'email', label: 'Email' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 tracking-wide mb-1.5 uppercase">
                    Language
                  </label>
                  <PortalSelect
                    ariaLabel="Language"
                    value={formData.language}
                    onChange={(val) => setFormData((prev) => ({ ...prev, language: val }))}
                    options={[
                      { value: 'English', label: 'English' },
                      { value: 'Hindi', label: 'Hindi' },
                      { value: 'Spanish', label: 'Spanish' },
                      { value: 'French', label: 'French' },
                      { value: 'German', label: 'German' },
                      { value: 'Bengali', label: 'Bengali' },
                    ]}
                  />
                </div>
              </div>

              {/* TONE & LENGTH (2-Column Row) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 tracking-wide mb-1.5 uppercase">
                    Tone
                  </label>
                  <PortalSelect
                    ariaLabel="Tone"
                    value={formData.tone}
                    onChange={(val) => setFormData((prev) => ({ ...prev, tone: val }))}
                    options={[
                      { value: 'professional', label: 'Professional' },
                      { value: 'casual', label: 'Casual' },
                      { value: 'friendly', label: 'Friendly' },
                      { value: 'conversational', label: 'Conversational' },
                      { value: 'educational', label: 'Educational' },
                      { value: 'persuasive', label: 'Persuasive' },
                      { value: 'promotional', label: 'Promotional' },
                      { value: 'luxury', label: 'Luxury' },
                      { value: 'technical', label: 'Technical' },
                      { value: 'empathetic', label: 'Empathetic' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 tracking-wide mb-1.5 uppercase">
                    Length
                  </label>
                  <PortalSelect
                    ariaLabel="Length"
                    value={formData.length}
                    onChange={(val) => setFormData((prev) => ({ ...prev, length: val }))}
                    options={[
                      { value: '1000', label: 'Medium (800–1200w)' },
                      { value: '500', label: 'Short (300–500w)' },
                      { value: '1800', label: 'Long (1500–2000w)' },
                      { value: '2500', label: 'Comprehensive (2500w+)' },
                    ]}
                  />
                </div>
              </div>

              {/* KEYWORDS (TYPE AND PRESS ENTER) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 tracking-wide mb-1.5 uppercase">
                  Keywords (Type and press Enter)
                </label>
                <div className="min-h-[44px] p-2 bg-white border border-[#D6CDBD] focus-within:border-[#DCA51B] focus-within:ring-2 focus-within:ring-[#DCA51B]/25 rounded-2xl flex flex-wrap items-center gap-1.5 transition-all shadow-[inset_1px_1px_3px_rgba(0,0,0,0.04)]">
                  {keywordsList.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center px-2.5 py-0.5 bg-[#FFF4BF] border border-[#DCA51B]/45 text-[#7A5200] text-xs font-semibold rounded-lg"
                    >
                      {kw}
                      <button
                        type="button"
                        onClick={() => removeKeyword(kw)}
                        className="ml-1 text-[#8C5D00] hover:text-zinc-950 cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={keywordInput}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    onKeyDown={handleKeywordKeyDown}
                    placeholder={keywordsList.length === 0 ? 'Add keywords...' : ''}
                    className="flex-1 min-w-[120px] bg-transparent text-slate-900 text-sm outline-none placeholder:text-slate-400 px-1 font-medium"
                  />
                </div>
              </div>

              {/* ATTACHED BUSINESS PROFILE */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-zinc-300 tracking-wide uppercase">
                    Attached Business Profile
                  </label>
                  <span className="text-xs text-slate-500 font-normal">Auto-injects brand voice &amp; USPs</span>
                </div>
                <div className="relative">
                  <select
                    name="businessProfile"
                    value={formData.businessProfile}
                    onChange={handleChange}
                    className="w-full px-4 py-2.5 bg-white border border-[#D6CDBD] focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/25 rounded-2xl text-slate-900 text-sm outline-none appearance-none cursor-pointer pr-10 transition-all font-medium shadow-[inset_1px_1px_3px_rgba(0,0,0,0.04)]"
                  >
                    <option value="Kush Dental Clinic">Kush Dental Clinic</option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3.5 text-zinc-400">
                    <ChevronDown size={16} />
                  </div>
                </div>
              </div>

              {/* EDITORIAL COVER IMAGE POLICY */}
              <div className="p-4 bg-[#F5EFE4] border border-[#DDD5C5] rounded-2xl space-y-1.5">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-[#DCA51B]" />
                  <span className="text-xs font-bold text-slate-800 tracking-wide uppercase">
                    Cover Image Policy: Modern WebP Format
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  In compliance with clinical authority and search quality standards, all blog cover images are human-curated and uploaded directly in high-performance WebP format during editorial review.
                </p>
              </div>
            </form>
          ) : (
            /* Result Preview */
            <div className="space-y-4">
              <div className="bg-emerald-50 text-emerald-800 p-4 rounded-2xl text-sm border border-emerald-200 mb-4 flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <span>Content generated successfully! Review the output below.</span>
              </div>
              
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Title</span>
                <p className="text-slate-900 font-bold mt-1 text-base">{generatedContent.title}</p>
              </div>

              {/* Generated Cover Image Preview */}
              {generatedImage?.url && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Generated AI Cover Image
                    </span>
                    <span className="text-[11px] font-bold text-[#F5C242] bg-[#DCA51B]/20 px-2 py-0.5 rounded-full border border-[#DCA51B]/40 flex items-center gap-1">
                      <Sparkles size={11} className="text-[#DCA51B]" />
                      Auto-transfers to Cover Image URL
                    </span>
                  </div>
                  <div className="relative w-full h-48 sm:h-56 rounded-2xl overflow-hidden border border-[#DDD5C5] bg-slate-100 shadow-sm group">
                    <img
                      src={generatedImage.url}
                      alt="AI Generated Cover"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-2 left-2 bg-black/75 backdrop-blur-md px-2.5 py-1 rounded-lg text-[11px] font-medium text-white flex items-center gap-1.5 border border-white/10">
                      <Sparkles size={12} className="text-[#DCA51B]" />
                      <span>FLUX Schnell &bull; {generatedImage.style || 'Commercial Photography'}</span>
                    </div>
                  </div>
                </div>
              )}
              
              {/* Fully Scrollable Body Preview */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Article Body Preview
                  </span>
                  <span className="text-[11px] text-[#9E730E] font-medium bg-[#FAF0D7] px-2.5 py-0.5 rounded-full border border-[#ECD394]">
                    Scrollable Preview
                  </span>
                </div>
                <div 
                  data-lenis-prevent
                  onWheel={(e) => {
                    e.stopPropagation();
                  }}
                  className="bg-white p-4 sm:p-5 rounded-2xl border border-[#D6CDBD] text-slate-800 max-h-72 sm:max-h-80 min-h-[160px] overflow-y-auto custom-scrollbar overscroll-contain shadow-inner select-text"
                >
                  <div 
                    className="article-content text-sm leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: formatMarkdownToHtml(generatedContent.body || '') }}
                  />
                </div>
              </div>

              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Meta Description</span>
                <p className="text-slate-700 text-sm mt-1 font-medium">{generatedContent.metaDescription}</p>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="shrink-0 p-5 sm:p-6 border-t border-[#E8E2D5] flex justify-end space-x-3 bg-[#FAF7F2]">
          <button
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2.5 border border-[#DDD5C5] rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 bg-white hover:bg-[#F5EFE4] hover:text-slate-900 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
          >
            Cancel
          </button>
          
          {!generatedContent ? (
            <button
              type="submit"
              form="ai-generate-form"
              disabled={loading}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#DCA51B] to-[#C89211] text-[#0D0E12] shadow-md hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="animate-spin text-[#0D0E12]" size={15} />
                  <span>Generating ({progress}%)...</span>
                </>
              ) : (
                <>
                  <Sparkles size={15} className="text-[#0D0E12]" />
                  <span>Generate Content</span>
                </>
              )}
            </button>
          ) : (
            <button
              onClick={handleTransfer}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#DCA51B] to-[#C89211] text-[#0D0E12] shadow-md hover:brightness-110 transition-all cursor-pointer"
            >
              Transfer to Editor
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalElement, document.body) : modalElement;
};
