import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  gsap.registerPlugin(ScrollTrigger);
}

export const useScrollReveal = (ref: React.RefObject<HTMLElement | null>) => {
  useEffect(() => {
    if (!ref.current) return;

    // On mobile devices or when reduced motion is preferred, render natively without JS scroll reveals
    if (
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        (typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches))
    ) {
      return;
    }

    let ctx: gsap.Context | null = null;
    const rafId = window.requestAnimationFrame(() => {
      const container = ref.current;
      if (!container) return;

      // Batch all DOM layout reads together BEFORE performing any GSAP DOM writes to prevent forced reflow
      const vh = window.innerHeight;
      const revealThreshold = vh * 0.95;
      const imageThreshold = vh * 0.92;

      const pendingReveal = Array.from(container.querySelectorAll('.reveal-up')).filter(
        (el) => el.getBoundingClientRect().top >= revealThreshold
      );
      const pendingImages = Array.from(container.querySelectorAll('.img-reveal-anim')).filter(
        (el) => el.getBoundingClientRect().top >= imageThreshold
      );
      const pendingLines = Array.from(container.querySelectorAll('.line-draw')).filter(
        (el) => el.getBoundingClientRect().top >= revealThreshold
      );

      if (pendingReveal.length === 0 && pendingImages.length === 0 && pendingLines.length === 0) {
        return;
      }

      ctx = gsap.context(() => {
        if (pendingReveal.length > 0) {
          gsap.set(pendingReveal, { opacity: 0, y: 14 });
          ScrollTrigger.batch(pendingReveal, {
            start: 'top 95%',
            once: true,
            interval: 0.02,
            onEnter: (batch) => {
              gsap.to(batch, {
                opacity: 1,
                y: 0,
                duration: 0.36,
                stagger: 0.025,
                ease: 'power2.out',
                overwrite: 'auto',
                clearProps: 'transform,opacity'
              });
            }
          });
        }

        if (pendingImages.length > 0) {
          gsap.set(pendingImages, { opacity: 0.9, scale: 1.02 });
          ScrollTrigger.batch(pendingImages, {
            start: 'top 92%',
            once: true,
            onEnter: (batch) => {
              gsap.to(batch, {
                opacity: 1,
                scale: 1,
                duration: 0.45,
                ease: 'power2.out',
                overwrite: 'auto',
                clearProps: 'transform,opacity'
              });
            }
          });
        }

        if (pendingLines.length > 0) {
          gsap.set(pendingLines, { width: '0%' });
          ScrollTrigger.batch(pendingLines, {
            start: 'top 95%',
            once: true,
            onEnter: (batch) => {
              gsap.to(batch, {
                width: '100%',
                duration: 0.4,
                ease: 'power2.out',
                overwrite: 'auto'
              });
            }
          });
        }
      }, ref);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      ctx?.revert();
    };
  }, [ref]);
};

export const useCounter = (ref: React.RefObject<HTMLElement | null>) => {
  useEffect(() => {
    if (!ref.current) return;

    const ctx = gsap.context(() => {
      const counters = ref.current?.querySelectorAll('.counter-anim');
      if (!counters || counters.length === 0) return;

      counters.forEach((counter) => {
        const targetValue = parseInt(counter.getAttribute('data-target') || '0', 10);
        const obj = { val: 0 };

        gsap.to(obj, {
          val: targetValue,
          duration: 1.5,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: counter,
            start: 'top 92%',
            once: true
          },
          onUpdate: () => {
            counter.innerHTML = Math.floor(obj.val).toString();
          }
        });
      });
    }, ref);

    return () => ctx.revert();
  }, [ref]);
};
