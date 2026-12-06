import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Eye, Sparkles } from 'lucide-react';
import { formatMarkdownToHtml } from '../../lib/markdown';
import { useLenis } from '../ui/SmoothScroll';

interface BlogPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  excerpt: string;
  coverImage?: string;
  content: string;
  status?: 'DRAFT' | 'PUBLISHED';
}

export const BlogPreviewModal: React.FC<BlogPreviewModalProps> = ({
  isOpen,
  onClose,
  title,
  excerpt,
  coverImage,
  content,
  status = 'DRAFT'
}) => {
  const { lenis } = useLenis();
  const modalRootRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    // 1. Capture current styles to safely restore on unmount/close
    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    // Prevent layout shift when scrollbar is hidden
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    // Lock background scrolling completely on body and documentElement
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    // Lock any scrollable ancestor/main containers (e.g. PortalLayout <main>)
    const backgroundScrollContainers = Array.from(
      document.querySelectorAll<HTMLElement>('main, .portal-neumorphic main')
    );
    const originalMainOverflows = backgroundScrollContainers.map((el) => ({
      el,
      overflow: el.style.overflow,
      overflowY: el.style.overflowY,
    }));
    backgroundScrollContainers.forEach((el) => {
      el.style.overflow = 'hidden';
      el.style.overflowY = 'hidden';
    });

    // Pause Lenis smooth scroll engine so mouse wheel/touchpad cannot scroll background
    const activeLenis = lenis || (typeof window !== 'undefined' ? (window as any).__lenis : null);
    if (activeLenis && typeof activeLenis.stop === 'function') {
      activeLenis.stop();
    }

    // Keyboard navigation: Escape key closes modal
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    // Auto-focus the preview scroll container so keyboard scrolling (PageUp/PageDown/Arrows) works immediately
    const focusTimer = setTimeout(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.focus({ preventScroll: true });
      }
    }, 50);

    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      document.body.style.paddingRight = originalPaddingRight;
      originalMainOverflows.forEach(({ el, overflow, overflowY }) => {
        el.style.overflow = overflow;
        el.style.overflowY = overflowY;
      });
      if (activeLenis && typeof activeLenis.start === 'function') {
        activeLenis.start();
      }
    };
  }, [isOpen, lenis, onClose]);

  // Intercept wheel and touch gestures on the modal backdrop, header, footer, and scroll boundaries
  useEffect(() => {
    if (!isOpen) return;

    const modalRoot = modalRootRef.current;
    if (!modalRoot) return;

    const handleWheel = (e: WheelEvent) => {
      const scrollEl = scrollContainerRef.current;
      if (!scrollEl) {
        e.preventDefault();
        return;
      }

      // Check if the wheel event occurred inside the scrollable article body
      const isInsideScrollable = scrollEl.contains(e.target as Node);

      if (!isInsideScrollable) {
        // Wheel event occurred on modal backdrop, header, or footer: strictly block propagation
        e.preventDefault();
        return;
      }

      // Wheel event occurred inside scrollable article body:
      // Allow independent preview scrolling, but block propagation when hitting top or bottom boundaries
      const { scrollTop, scrollHeight, clientHeight } = scrollEl;
      const isAtTop = scrollTop <= 0;
      const isAtBottom = scrollTop + clientHeight >= scrollHeight - 1;

      // Scrolling upward while already at the top boundary -> block propagation to background
      if (isAtTop && e.deltaY < 0) {
        e.preventDefault();
        return;
      }

      // Scrolling downward while already at the bottom boundary -> block propagation to background
      if (isAtBottom && e.deltaY > 0) {
        e.preventDefault();
        return;
      }

      // Normal wheel scrolling proceeds cleanly inside scrollEl
    };

    const handleTouchMove = (e: TouchEvent) => {
      const scrollEl = scrollContainerRef.current;
      if (!scrollEl || !scrollEl.contains(e.target as Node)) {
        e.preventDefault();
      }
    };

    modalRoot.addEventListener('wheel', handleWheel, { passive: false });
    modalRoot.addEventListener('touchmove', handleTouchMove, { passive: false });

    return () => {
      modalRoot.removeEventListener('wheel', handleWheel);
      modalRoot.removeEventListener('touchmove', handleTouchMove);
    };
  }, [isOpen]);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const renderedHtml = formatMarkdownToHtml(content || '', { stripDuplicateTitle: title });

  const modalElement = (
    <AnimatePresence>
      <div 
        ref={modalRootRef}
        role="dialog" 
        aria-modal="true" 
        aria-label="Blog Post Preview"
        data-lenis-prevent
        className="fixed inset-0 z-50 overflow-hidden bg-stone-900/60 backdrop-blur-sm p-4 sm:p-6 flex items-center justify-center overscroll-contain"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.2 }}
          data-lenis-prevent
          className="relative w-full max-w-4xl max-h-[90vh] flex flex-col min-h-0 bg-[#FAF7F2] rounded-3xl border border-[#DDD5C5] shadow-2xl overflow-hidden overscroll-contain"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header Bar - Fixed at top of modal */}
          <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-[#E8E2D5] bg-[#FAF7F2]/95 backdrop-blur-md sticky top-0 z-10">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-[#FAF3E0] border border-[#DCA51B]/40 flex items-center justify-center text-[#B88714]">
                <Eye size={16} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-zinc-900 tracking-tight">Article Preview</h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FAF3E0] text-[#8C6B14] border border-[#DCA51B]/40">
                    {status === 'PUBLISHED' ? 'Published' : 'Draft Preview'}
                  </span>
                </div>
                <p className="text-xs text-zinc-500">Live reader layout visualization</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-zinc-400 hidden sm:inline-block">Press Esc to exit</span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close preview"
                className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 hover:bg-[#E8E2D5]/50 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Scrollable Preview Body - Independent internal scroll container */}
          <div 
            ref={scrollContainerRef}
            data-lenis-prevent
            tabIndex={0}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6 sm:p-10 space-y-6 custom-scrollbar bg-white focus:outline-hidden"
          >
            {coverImage && (
              <div className="relative w-full h-64 sm:h-80 rounded-2xl overflow-hidden border border-[#E8E2D5] bg-zinc-900 shadow-xs">
                <img
                  src={coverImage}
                  alt={title || 'Blog Post Preview'}
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-3 left-3 bg-black/60 backdrop-blur-md px-3 py-1 rounded-lg text-xs font-medium text-white flex items-center gap-1.5">
                  <Sparkles size={12} className="text-[#DCA51B]" />
                  <span>Cover Image</span>
                </div>
              </div>
            )}

            <div>
              <h1 className="text-2xl sm:text-4xl font-serif font-bold text-zinc-900 tracking-tight leading-tight">
                {title || 'Untitled Post'}
              </h1>
              {excerpt && (
                <p className="mt-3 text-base sm:text-lg text-zinc-600 leading-relaxed font-sans italic border-l-3 border-[#DCA51B] pl-4">
                  {excerpt}
                </p>
              )}
            </div>

            <hr className="border-[#E8E2D5]" />

            {/* Article Body Content */}
            <div className="prose prose-zinc max-w-none article-content">
              {renderedHtml ? (
                <div dangerouslySetInnerHTML={{ __html: renderedHtml }} />
              ) : (
                <div className="p-8 text-center text-zinc-400 italic bg-[#FAF7F2] rounded-2xl border border-dashed border-[#DDD5C5]">
                  No content written yet.
                </div>
              )}
            </div>
          </div>

          {/* Footer Bar - Fixed at bottom of modal */}
          <div className="shrink-0 flex items-center justify-between px-6 py-3.5 border-t border-[#E8E2D5] bg-[#FAF7F2]">
            <p className="text-xs text-zinc-500">
              Preview is non-destructive. Any edits remain active in the editor.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-700 bg-white hover:bg-zinc-50 border border-[#D5CCBA] rounded-xl shadow-xs transition-all cursor-pointer"
            >
              Back to Editor
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );

  return createPortal(modalElement, document.body);
};
