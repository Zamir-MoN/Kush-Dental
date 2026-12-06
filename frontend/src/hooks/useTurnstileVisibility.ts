import { useCallback, useEffect, useRef, useState } from 'react';

const PRELOAD_MARGIN_PX = 160;
const MAX_SETTLE_WAIT_MS = 1200;

const hasSettledVisualAncestors = (element: HTMLElement): boolean => {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return true;
  }

  let current: HTMLElement | null = element;
  while (current && current.nodeType === 1) {
    const style = window.getComputedStyle(current);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }

    const opacity = style.opacity === '' ? 1 : Number.parseFloat(style.opacity);
    if (Number.isFinite(opacity) && opacity < 0.99) {
      return false;
    }

    const filter = style.filter;
    if (filter && filter !== 'none' && !/^blur\(0(?:px)?\)$/i.test(filter.trim())) {
      return false;
    }

    current = current.parentElement;
  }

  return true;
};

/**
 * Defers Turnstile widget initialization until its container enters or
 * approaches the visible viewport (or receives user interaction) AND ancestor
 * route/motion wrappers have settled to full opacity without active blur.
 * Prevents Cloudflare Turnstile 600010 failures caused by off-screen or
 * opacity:0 animated mounts.
 */
export const useTurnstileVisibility = () => {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const [inViewportOrInteracted, setInViewportOrInteracted] = useState(false);
  const [turnstileReady, setTurnstileReady] = useState(false);

  const triggerTurnstile = useCallback(() => {
    setInViewportOrInteracted(true);
  }, []);

  useEffect(() => {
    if (inViewportOrInteracted) return;
    const el = sectionRef.current;
    if (!el || typeof window === 'undefined') return;

    const rect = el.getBoundingClientRect();
    const hasRealLayout = rect.width > 0 || rect.height > 0;

    // In headless DOM environments without layout geometry (0x0 rects),
    // mount immediately so unit/integration tests are not stalled by no-op observers.
    if (!hasRealLayout || typeof IntersectionObserver === 'undefined') {
      setInViewportOrInteracted(true);
      return;
    }

    if (rect.top <= window.innerHeight + PRELOAD_MARGIN_PX && rect.bottom >= -PRELOAD_MARGIN_PX) {
      setInViewportOrInteracted(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some(
            (entry) =>
              entry.isIntersecting ||
              entry.boundingClientRect.top <= window.innerHeight + PRELOAD_MARGIN_PX
          )
        ) {
          setInViewportOrInteracted(true);
          observer.disconnect();
        }
      },
      { rootMargin: `${PRELOAD_MARGIN_PX}px 0px`, threshold: 0.01 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [inViewportOrInteracted]);

  useEffect(() => {
    if (!inViewportOrInteracted || turnstileReady) return;
    const el = sectionRef.current;
    if (!el || typeof window === 'undefined') {
      setTurnstileReady(true);
      return;
    }

    if (hasSettledVisualAncestors(el)) {
      setTurnstileReady(true);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    const deadline = performance.now() + MAX_SETTLE_WAIT_MS;

    const checkSettled = () => {
      if (cancelled) return;
      if (hasSettledVisualAncestors(el) || performance.now() >= deadline) {
        setTurnstileReady(true);
        return;
      }
      rafId = window.requestAnimationFrame(checkSettled);
    };

    rafId = window.requestAnimationFrame(checkSettled);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [inViewportOrInteracted, turnstileReady]);

  return { sectionRef, turnstileReady, triggerTurnstile };
};
