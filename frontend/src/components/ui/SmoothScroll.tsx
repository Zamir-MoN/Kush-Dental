import { useEffect, useRef, useState, createContext, useContext, useCallback } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useLocation } from 'react-router-dom';

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  gsap.registerPlugin(ScrollTrigger);
}

interface SmoothScrollContextType {
  lenis: Lenis | null;
  scrollTo: (target: string | number | HTMLElement, options?: any) => void;
  scrollToContact: () => void;
}

const SmoothScrollContext = createContext<SmoothScrollContextType>({
  lenis: null,
  scrollTo: () => {},
  scrollToContact: () => {}
});

export const useLenis = () => useContext(SmoothScrollContext);

// Baseline navbar offset for generic section anchors (e.g. #about, #services)
export const NAVBAR_SCROLL_OFFSET = -90;
export const DEFAULT_NAVBAR_OFFSET = -90;

// Refined contact form scroll configuration:
// Desktop: +60 offset in Lenis increases downward scroll by 150px relative to baseline (-90 + 150 = 60).
// This precisely positions:
// - Contact section top at ~140px in viewport
// - Contact heading ("Have Questions? Let's Talk") at ~220px-230px (well clear of 82px floating navbar)
// - Inquiry form card top at ~344px-354px (immediately exposing input fields without FAQ clutter)
export const DESKTOP_CONTACT_SCROLL_OFFSET = 60;
export const DESKTOP_CONTACT_TARGET_TOP = 140;

// Mobile: Native compositor scroll uses 90px viewport margin, placing heading at ~138px
// (70px below the 68px mobile floating header) and inquiry card at ~313px.
export const MOBILE_CONTACT_SCROLL_OFFSET = -90;
export const MOBILE_CONTACT_TARGET_TOP = 90;
export const DEFAULT_TARGET_TOP = 90;

export const SmoothScroll = ({ children }: { children: React.ReactNode }) => {
  const [lenisInstance, setLenisInstance] = useState<Lenis | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const location = useLocation();

  // Determine target-specific Lenis offset
  const getScrollOffset = useCallback((targetElement: HTMLElement) => {
    const isMobile = window.innerWidth < 768;
    const isContact = targetElement.id === 'contact' || targetElement.matches('#contact, #inquiry, [id="contact"]');

    if (isContact) {
      return isMobile ? MOBILE_CONTACT_SCROLL_OFFSET : DESKTOP_CONTACT_SCROLL_OFFSET;
    }
    return DEFAULT_NAVBAR_OFFSET;
  }, []);

  // Determine expected viewport top position for settling verification and native scroll
  const getExpectedTargetTop = useCallback((targetElement: HTMLElement) => {
    const isMobile = window.innerWidth < 768;
    const isContact = targetElement.id === 'contact' || targetElement.matches('#contact, #inquiry, [id="contact"]');

    if (isContact) {
      return isMobile ? MOBILE_CONTACT_TARGET_TOP : DESKTOP_CONTACT_TARGET_TOP;
    }
    return DEFAULT_TARGET_TOP;
  }, []);

  // Core execution helper for scrolling to an element on both desktop (Lenis) and mobile (native)
  const performScrollTo = useCallback((targetElement: HTMLElement, immediate = false) => {
    const isMobile = window.innerWidth < 768;
    const offset = getScrollOffset(targetElement);
    const expectedTop = getExpectedTargetTop(targetElement);

    // Recalculate dimensions so Lenis limit is fresh
    if (lenisRef.current) {
      lenisRef.current.resize();
    }

    if (lenisRef.current && !isMobile) {
      lenisRef.current.scrollTo(targetElement, {
        offset,
        duration: immediate ? 0 : 1.2,
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        immediate,
        force: true,
        onComplete: () => {
          ScrollTrigger.refresh();
        }
      });
    } else {
      const rect = targetElement.getBoundingClientRect();
      const targetScrollY = window.scrollY + rect.top - expectedTop;
      window.scrollTo({
        top: Math.max(0, targetScrollY),
        behavior: immediate ? 'instant' : 'smooth'
      });
    }
  }, [getScrollOffset, getExpectedTargetTop]);

  const scrollToContact = useCallback(() => {
    const contactEl = document.getElementById('contact');
    if (contactEl) {
      performScrollTo(contactEl);
    }
  }, [performScrollTo]);

  // 1. Initialize Lenis Smooth Scroll Engine
  useEffect(() => {
    // Disable native browser scroll restoration so it doesn't fight Lenis or anchor handlers
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    // On mobile screens, bypass Lenis to allow 100% native 120Hz compositor scrolling with zero CPU/RAF penalty
    const isMobile = window.innerWidth < 768;
    if (isMobile) {
      ScrollTrigger.refresh();
      return () => {};
    }

    const lenis = new Lenis({
      duration: 0.8,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1.0,
      touchMultiplier: 0,
      syncTouch: false,
      infinite: false
    });

    lenisRef.current = lenis;
    setLenisInstance(lenis);
    if (typeof window !== 'undefined') {
      (window as any).__lenis = lenis;
    }

    // Synchronize Lenis with GSAP ScrollTrigger
    lenis.on('scroll', ScrollTrigger.update);

    const tickerCallback = (time: number) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(tickerCallback);
    gsap.ticker.lagSmoothing(500, 33);

    // Debounce Lenis/ScrollTrigger resize sync to prevent forced reflow storms during image/section hydration
    let resizeObserver: ResizeObserver | null = null;
    let resizeDebounceTimer: number | null = null;
    let resizeRafId: number | null = null;
    let lastObservedHeight = -1;

    if (typeof ResizeObserver !== 'undefined' && document.body) {
      resizeObserver = new ResizeObserver((entries) => {
        const nextHeight = entries[0]?.contentRect?.height ?? 0;
        if (lastObservedHeight < 0) {
          lastObservedHeight = nextHeight;
          return;
        }
        if (Math.abs(nextHeight - lastObservedHeight) < 2) return;
        lastObservedHeight = nextHeight;

        if (resizeDebounceTimer !== null) {
          window.clearTimeout(resizeDebounceTimer);
        }
        resizeDebounceTimer = window.setTimeout(() => {
          resizeRafId = window.requestAnimationFrame(() => {
            lenis.resize();
            ScrollTrigger.refresh();
          });
        }, 160);
      });
      resizeObserver.observe(document.body);
    }

    // Smooth anchor link interceptor for in-page anchors and /#contact CTAs
    const handleAnchorClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('a');
      if (!target) return;

      const rawHref = target.getAttribute('href');
      if (!rawHref) return;

      let hashTarget: string | null = null;
      if (rawHref.startsWith('#') && rawHref.length > 1) {
        hashTarget = rawHref;
      } else if (rawHref.startsWith('/#') && rawHref.length > 2) {
        // If clicking /#target while already on the homepage (or if target element exists in DOM)
        if (location.pathname === '/' || window.location.pathname === '/') {
          hashTarget = rawHref.substring(1);
        }
      }

      if (hashTarget) {
        const targetElement = document.querySelector(hashTarget) as HTMLElement | null;
        if (targetElement) {
          e.preventDefault();
          // Keep browser URL in sync without triggering full page reload
          if (window.location.hash !== hashTarget) {
            window.history.pushState(null, '', `/${hashTarget}`);
          }
          lenis.resize();
          performScrollTo(targetElement);
        }
      }
    };

    document.addEventListener('click', handleAnchorClick);
    ScrollTrigger.refresh();

    return () => {
      if (resizeDebounceTimer !== null) {
        window.clearTimeout(resizeDebounceTimer);
      }
      if (resizeRafId !== null) {
        window.cancelAnimationFrame(resizeRafId);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      document.removeEventListener('click', handleAnchorClick);
      gsap.ticker.remove(tickerCallback);
      lenis.destroy();
      lenisRef.current = null;
      setLenisInstance(null);
      if (typeof window !== 'undefined') {
        delete (window as any).__lenis;
      }
    };
  }, [location.pathname, performScrollTo]);

  // 2. Synchronize Lenis resize on every route transition
  useEffect(() => {
    if (lenisRef.current) {
      lenisRef.current.resize();
      ScrollTrigger.refresh();
    }
  }, [location.pathname]);

  // 3. Handle route changes & anchor hash navigation with preloader handoff and layout stabilization
  useEffect(() => {
    if (location.hash) {
      let isCancelled = false;
      let rafId: number | null = null;
      const startTime = performance.now();
      const MAX_WAIT_MS = 6000;

      const attemptScroll = () => {
        if (isCancelled) return;

        // Check if full-screen preloader is still actively obscuring the viewport
        const preloader = document.getElementById('kush-preloader');
        const isPreloaderActive = preloader && !preloader.classList.contains('kush-preloader-hidden');

        const targetElement = document.querySelector(location.hash) as HTMLElement | null;

        if (targetElement && !isPreloaderActive && targetElement.offsetHeight > 0) {
          // Preloader is dismissed and target element is mounted with computed height
          if (lenisRef.current) {
            lenisRef.current.resize();
          }

          requestAnimationFrame(() => {
            if (isCancelled) return;
            performScrollTo(targetElement);

            // Secondary stabilization check: verify after scroll animation in case lazy images shifted layout
            setTimeout(() => {
              if (isCancelled) return;
              if (lenisRef.current) lenisRef.current.resize();
              const currentTop = targetElement.getBoundingClientRect().top;
              const expectedTop = getExpectedTargetTop(targetElement);
              // If target drifted away from the desired clearance position
              if (Math.abs(currentTop - expectedTop) > 25) {
                performScrollTo(targetElement);
              }
            }, 600);

            // Tertiary settlement check for slow devices
            setTimeout(() => {
              if (isCancelled) return;
              if (lenisRef.current) lenisRef.current.resize();
              const currentTop = targetElement.getBoundingClientRect().top;
              const expectedTop = getExpectedTargetTop(targetElement);
              if (Math.abs(currentTop - expectedTop) > 25) {
                performScrollTo(targetElement);
              }
            }, 1200);
          });
          return;
        }

        // Retry until target is available and preloader unblocks
        if (performance.now() - startTime < MAX_WAIT_MS) {
          rafId = requestAnimationFrame(attemptScroll);
        } else if (targetElement) {
          // Timeout fallback: execute scroll directly
          if (lenisRef.current) lenisRef.current.resize();
          performScrollTo(targetElement);
        }
      };

      // Coordinate with __kushLoader lifecycle if present
      if (typeof window !== 'undefined' && (window as any).__kushLoader?.onDestroy) {
        (window as any).__kushLoader.onDestroy(() => {
          if (!isCancelled) {
            if (lenisRef.current) lenisRef.current.resize();
            requestAnimationFrame(attemptScroll);
          }
        });
      }

      rafId = requestAnimationFrame(attemptScroll);

      return () => {
        isCancelled = true;
        if (rafId) cancelAnimationFrame(rafId);
      };
    } else {
      // Standard route change without hash -> reset scroll to top
      const resetScroll = () => {
        if (lenisRef.current) {
          lenisRef.current.resize();
          lenisRef.current.scrollTo(0, { immediate: true });
        }
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      };

      resetScroll();
      const t1 = setTimeout(resetScroll, 50);
      const t2 = setTimeout(resetScroll, 150);
      const t3 = setTimeout(() => {
        resetScroll();
        ScrollTrigger.refresh();
      }, 300);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }
  }, [location.pathname, location.hash, performScrollTo, getExpectedTargetTop]);

  const scrollTo = (target: string | number | HTMLElement, options?: any) => {
    if (lenisRef.current) {
      lenisRef.current.resize();
      lenisRef.current.scrollTo(target, options);
    } else if (typeof target === 'number') {
      window.scrollTo({ top: target, behavior: 'smooth' });
    } else if (typeof target === 'string') {
      const el = document.querySelector(target) as HTMLElement | null;
      if (el) performScrollTo(el);
    } else if (target instanceof HTMLElement) {
      performScrollTo(target);
    }
  };

  return (
    <SmoothScrollContext.Provider value={{ lenis: lenisInstance, scrollTo, scrollToContact }}>
      {children}
    </SmoothScrollContext.Provider>
  );
};
