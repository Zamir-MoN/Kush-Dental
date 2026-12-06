import React, { useEffect, useRef, useState } from 'react';
import {
  Mail,
  Copy,
  Check,
  X
} from 'lucide-react';
import {
  buildWhatsAppShareIntentUrl,
  buildFacebookShareIntentUrl,
  buildXShareIntentUrl,
  buildLinkedInShareIntentUrl,
  buildEmailShareIntentUrl,
  copyToClipboard
} from '../../lib/shareUtils';

export interface SharePopoverProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  url: string;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export const SharePopover: React.FC<SharePopoverProps> = ({
  isOpen,
  onClose,
  title,
  url,
  triggerRef
}) => {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        triggerRef?.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, triggerRef]);

  // Focus popover on open
  useEffect(() => {
    if (isOpen) {
      popoverRef.current?.focus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const whatsAppUrl = buildWhatsAppShareIntentUrl(title, url);
  const facebookUrl = buildFacebookShareIntentUrl(url);
  const xUrl = buildXShareIntentUrl(title, url);
  const linkedInUrl = buildLinkedInShareIntentUrl(url);
  const emailUrl = buildEmailShareIntentUrl(title, url);

  const handleCopyLink = async () => {
    const success = await copyToClipboard(url);
    if (success) {
      setCopied(true);
      setCopyError(false);
      setTimeout(() => setCopied(false), 2500);
    } else {
      setCopied(false);
      setCopyError(true);
      if (urlInputRef.current) {
        urlInputRef.current.focus();
        urlInputRef.current.select();
      }
      setTimeout(() => setCopyError(false), 3000);
    }
  };

  return (
    <>
      {/* Backdrop for outside click dismissal and viewport containment */}
      <div
        className="fixed inset-0 z-40 bg-black/20 sm:bg-transparent backdrop-blur-[1px] sm:backdrop-blur-none"
        onClick={onClose}
        aria-hidden="true"
        data-testid="share-popover-backdrop"
      />

      {/* Popover / Modal Container */}
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="true"
        aria-label="Share this article"
        tabIndex={-1}
        className="fixed bottom-4 inset-x-4 max-w-sm mx-auto sm:max-w-none sm:inset-x-auto sm:bottom-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-80 z-50 bg-[#FCFBF8] border border-[#E8E2D5] rounded-2xl shadow-2xl p-4 sm:p-5 outline-none animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E8E2D5] mb-3">
          <div className="min-w-0">
            <h3 className="font-serif font-bold text-base text-[#141518] leading-tight">Share Article</h3>
            <p className="font-sans text-[11px] text-zinc-500 truncate mt-0.5" title={title}>
              {title}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              triggerRef?.current?.focus();
            }}
            className="w-7 h-7 rounded-lg hover:bg-[#FAF7F2] text-zinc-400 hover:text-zinc-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Close share options"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Share Destinations Grid */}
        <div className="grid grid-cols-2 gap-2">
          {/* 1. WhatsApp */}
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[#E8E2D5] bg-[#FAF7F2] hover:bg-white hover:border-[#DCA51B] transition-all group cursor-pointer text-left"
            aria-label="Share on WhatsApp"
          >
            <div className="w-7 h-7 rounded-lg bg-[#25D366]/15 flex items-center justify-center shrink-0">
              <svg className="w-4 h-4 fill-[#25D366]" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12.031 0C5.396 0 .012 5.385.012 12.02c0 2.122.553 4.195 1.603 6.01L0 24l6.115-1.604c1.764.954 3.756 1.458 5.916 1.458 6.635 0 12.02-5.385 12.02-12.02S18.666 0 12.031 0zm0 21.84c-1.785 0-3.535-.48-5.07-1.39l-.364-.216-3.77.99.99-3.676-.237-.378c-.997-1.59-1.524-3.427-1.524-5.312 0-5.518 4.492-10.01 10.01-10.01 5.517 0 10.009 4.492 10.009 10.01s-4.492 10.01-10.009 10.01zm5.495-7.514c-.301-.151-1.785-.882-2.062-.983-.277-.1-.478-.15-.679.151-.2.302-.779.983-.955 1.184-.176.202-.352.227-.653.076-1.566-.788-2.684-1.427-3.69-2.909-.258-.379.258-.352.846-1.53.076-.151.038-.277-.038-.428-.075-.15-.679-1.637-.93-2.241-.244-.59-.492-.51-.679-.52h-.578c-.201 0-.527.076-.804.378-.276.302-1.055 1.032-1.055 2.518 0 1.486 1.08 2.922 1.231 3.123.15.2 2.13 3.254 5.161 4.561 2.052.883 2.825.955 3.864.793 1.155-.181 2.228-.912 2.535-1.794.306-.882.306-1.637.214-1.794-.092-.151-.343-.227-.644-.378z"/>
              </svg>
            </div>
            <span className="font-sans text-xs font-semibold text-zinc-800 group-hover:text-[#8C5D00]">WhatsApp</span>
          </a>

          {/* 2. Facebook */}
          <a
            href={facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[#E8E2D5] bg-[#FAF7F2] hover:bg-white hover:border-[#DCA51B] transition-all group cursor-pointer text-left"
            aria-label="Share on Facebook"
          >
            <div className="w-7 h-7 rounded-lg bg-[#1877F2]/15 flex items-center justify-center shrink-0">
              <svg className="w-4 h-4 fill-[#1877F2]" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
              </svg>
            </div>
            <span className="font-sans text-xs font-semibold text-zinc-800 group-hover:text-[#8C5D00]">Facebook</span>
          </a>

          {/* 3. X (Twitter) */}
          <a
            href={xUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[#E8E2D5] bg-[#FAF7F2] hover:bg-white hover:border-[#DCA51B] transition-all group cursor-pointer text-left"
            aria-label="Share on X (Twitter)"
            title="Share on X (Twitter)"
          >
            <div className="w-7 h-7 rounded-lg bg-zinc-900/10 flex items-center justify-center shrink-0">
              <svg className="w-3.5 h-3.5 fill-[#141518]" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
              </svg>
            </div>
            <span className="font-sans text-xs font-semibold text-zinc-800 group-hover:text-[#8C5D00]">X (Twitter)</span>
          </a>

          {/* 4. LinkedIn */}
          <a
            href={linkedInUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[#E8E2D5] bg-[#FAF7F2] hover:bg-white hover:border-[#DCA51B] transition-all group cursor-pointer text-left"
            aria-label="Share on LinkedIn"
          >
            <div className="w-7 h-7 rounded-lg bg-[#0A66C2]/15 flex items-center justify-center shrink-0">
              <svg className="w-3.5 h-3.5 fill-[#0A66C2]" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>
              </svg>
            </div>
            <span className="font-sans text-xs font-semibold text-zinc-800 group-hover:text-[#8C5D00]">LinkedIn</span>
          </a>

          {/* 5. Email */}
          <a
            href={emailUrl}
            className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[#E8E2D5] bg-[#FAF7F2] hover:bg-white hover:border-[#DCA51B] transition-all group cursor-pointer text-left"
            aria-label="Share via Email"
          >
            <div className="w-7 h-7 rounded-lg bg-[#DCA51B]/15 flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4 text-[#8C5D00]" />
            </div>
            <span className="font-sans text-xs font-semibold text-zinc-800 group-hover:text-[#8C5D00]">Email</span>
          </a>

          {/* 6. Copy Link */}
          <button
            type="button"
            onClick={handleCopyLink}
            className={`flex items-center gap-2.5 p-2.5 rounded-xl border transition-all group cursor-pointer text-left ${
              copied
                ? 'border-green-300 bg-green-50/70'
                : copyError
                ? 'border-red-300 bg-red-50/70'
                : 'border-[#E8E2D5] bg-[#FAF7F2] hover:bg-white hover:border-[#DCA51B]'
            }`}
            aria-label={copied ? 'Link copied' : copyError ? 'Copy failed' : 'Copy link'}
          >
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              copied ? 'bg-green-100' : copyError ? 'bg-red-100' : 'bg-[#DCA51B]/15'
            }`}>
              {copied ? (
                <Check className="w-4 h-4 text-green-600" />
              ) : (
                <Copy className="w-4 h-4 text-[#8C5D00]" />
              )}
            </div>
            <span className={`font-sans text-xs font-semibold ${
              copied ? 'text-green-700' : copyError ? 'text-red-700' : 'text-zinc-800 group-hover:text-[#8C5D00]'
            }`}>
              {copied ? 'Copied!' : copyError ? 'Failed' : 'Copy Link'}
            </span>
          </button>
        </div>

        {/* Fallback Selectable URL Box */}
        <div className="mt-3.5 pt-3 border-t border-[#E8E2D5]">
          <label htmlFor="share-direct-url" className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 block mb-1 font-sans">
            Article Link
          </label>
          <div className="flex items-center gap-2">
            <input
              id="share-direct-url"
              ref={urlInputRef}
              type="text"
              readOnly
              value={url}
              aria-label="Direct article link"
              onFocus={(e) => e.target.select()}
              className="w-full bg-[#FAF7F2] border border-[#E8E2D5] rounded-xl px-3 py-1.5 text-xs text-zinc-700 font-sans truncate select-all focus:outline-none focus:border-[#DCA51B] transition-colors"
            />
            <button
              type="button"
              onClick={handleCopyLink}
              className="btn-gold-solid py-1.5 px-3 text-[11px] font-bold tracking-wider rounded-xl cursor-pointer shrink-0 shadow-sm"
            >
              {copied ? 'COPIED' : 'COPY'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

