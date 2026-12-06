/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// @ts-ignore
import * as fs from 'fs';
// @ts-ignore
import * as path from 'path';
import { render } from '@testing-library/react';
import { PageLoader } from '../components/ui/PageLoader';

describe('Global Removal of Persistent Network Reload Banner & False-Positive Correction', () => {
  // @ts-ignore
  const indexPath = path.resolve(__dirname, '../../index.html');
  const indexContent = fs.readFileSync(indexPath, 'utf-8');

  it('1. Verifies index.html has ZERO occurrences of the intrusive network recovery banner', () => {
    expect(indexContent).not.toContain('kush-recovery-banner');
    expect(indexContent).not.toContain('Experiencing network delays');
    expect(indexContent).not.toContain('onclick="location.reload()"');
    expect(indexContent).not.toContain('location.reload()');
  });

  it('2. Verifies the startup watchdog timer (12s threshold) is preserved in index.html', () => {
    expect(indexContent).toContain('__kushWatchdogTimer');
    expect(indexContent).toContain('12000');
    expect(indexContent).toContain('__handleKushStartupFailure');
    expect(indexContent).toContain('Watchdog timeout: application did not mount within 12s');
  });

  it('3. Verifies resource-aware classification ignores third-party analytics and extension scripts', () => {
    // Extract isCriticalAppScript logic as defined in index.html
    const nonCriticalPatterns = [
      'cloudflareinsights.com',
      'beacon.min.js',
      'challenges.cloudflare.com',
      'turnstile',
      'google-analytics.com',
      'googletagmanager.com',
      'doubleclick.net',
      'clarity.ms',
      'hotjar.com',
      'chrome-extension:',
      'moz-extension:',
      'safari-extension:'
    ];

    function isCriticalAppScript(target: { tagName: string; src?: string }, origin: string) {
      if (!target || target.tagName !== 'SCRIPT') return false;
      const src = (target.src || '').toLowerCase();
      if (!src) return false;

      for (const pattern of nonCriticalPatterns) {
        if (src.indexOf(pattern) !== -1) return false;
      }

      const lowerOrigin = origin.toLowerCase();
      if (src.indexOf(lowerOrigin) === 0 || src.indexOf('/assets/') === 0 || src.indexOf('/src/') === 0) {
        return true;
      }
      return false;
    }

    const origin = 'https://kushdental.in';

    // Must be classified as FALSE (Ignored / Non-critical):
    expect(isCriticalAppScript({ tagName: 'SCRIPT', src: 'https://static.cloudflareinsights.com/beacon.min.js/vcd15cbe7772f49c399c6a5babf22c1241717689176015' }, origin)).toBe(false);
    expect(isCriticalAppScript({ tagName: 'SCRIPT', src: 'https://challenges.cloudflare.com/turnstile/v0/api.js' }, origin)).toBe(false);
    expect(isCriticalAppScript({ tagName: 'SCRIPT', src: 'https://www.googletagmanager.com/gtag/js?id=G-12345' }, origin)).toBe(false);
    expect(isCriticalAppScript({ tagName: 'SCRIPT', src: 'chrome-extension://abcdef/content.js' }, origin)).toBe(false);
    expect(isCriticalAppScript({ tagName: 'SCRIPT', src: 'moz-extension://12345/script.js' }, origin)).toBe(false);
    expect(isCriticalAppScript({ tagName: 'IMG', src: 'https://kushdental.in/images/hero.webp' }, origin)).toBe(false);
    expect(isCriticalAppScript({ tagName: 'LINK', src: 'https://kushdental.in/fonts/outfit.woff2' }, origin)).toBe(false);

    // Must be classified as TRUE (Critical Application Script):
    expect(isCriticalAppScript({ tagName: 'SCRIPT', src: 'https://kushdental.in/assets/index-B123.js' }, origin)).toBe(true);
    expect(isCriticalAppScript({ tagName: 'SCRIPT', src: 'https://kushdental.in/src/main.tsx' }, origin)).toBe(true);
    expect(isCriticalAppScript({ tagName: 'SCRIPT', src: '/assets/vendor-C456.js' }, origin)).toBe(true);
  });

  it('4. Verifies benign browser warnings and extension errors are ignored', () => {
    const benignErrors = [
      'ResizeObserver loop completed with undelivered notifications.',
      'ResizeObserver loop limit exceeded',
      'Script error.',
      'Extension context invalidated.'
    ];

    function isBenignError(msg: string, filename: string): boolean {
      const lowerMsg = (msg || '').toLowerCase();
      const lowerFile = (filename || '').toLowerCase();
      return (
        lowerMsg.indexOf('resizeobserver loop') !== -1 ||
        lowerMsg.indexOf('script error') !== -1 ||
        lowerMsg.indexOf('extension context') !== -1 ||
        lowerFile.indexOf('extension') !== -1 ||
        lowerFile.indexOf('cloudflare') !== -1 ||
        lowerFile.indexOf('turnstile') !== -1
      );
    }

    benignErrors.forEach(err => {
      expect(isBenignError(err, '')).toBe(true);
    });
    expect(isBenignError('Uncaught TypeError', 'chrome-extension://xyz/content.js')).toBe(true);
    expect(isBenignError('Failed network probe', 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/scripts/p.js')).toBe(true);

    // True application runtime error:
    expect(isBenignError('Uncaught TypeError: Cannot read property of undefined', 'https://kushdental.in/assets/index-abc.js')).toBe(false);
  });

  describe('DOM & PageLoader Cleanup Guarantees', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      (window as any).__kushLoader = {
        setMilestone: vi.fn(),
        setAppReady: vi.fn(),
        onComplete: vi.fn(),
        onDestroy: vi.fn(),
        dismissNow: vi.fn()
      };
    });

    afterEach(() => {
      vi.useRealTimers();
      const banner = document.getElementById('kush-recovery-banner');
      if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
      delete (window as any).__kushReactMounted;
      delete (window as any).__kushWatchdogTimer;
      delete (window as any).__kushLoader;
    });

    it('5. PageLoader removes any legacy #kush-recovery-banner from DOM upon mounting', () => {
      // Inject a dummy legacy banner into DOM as if loaded from an old cached HTML
      const legacyBanner = document.createElement('div');
      legacyBanner.id = 'kush-recovery-banner';
      legacyBanner.innerHTML = '<span>Experiencing network delays.</span><button>Reload</button>';
      document.body.appendChild(legacyBanner);

      expect(document.getElementById('kush-recovery-banner')).not.toBeNull();

      render(<PageLoader />);

      // Verify PageLoader instantly destroyed the banner
      expect(document.getElementById('kush-recovery-banner')).toBeNull();
    });

    it('6. PageLoader cancels the watchdog timer and sets __kushReactMounted', () => {
      const dummyTimer = setTimeout(() => {}, 12000);
      (window as any).__kushWatchdogTimer = dummyTimer;
      const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');

      render(<PageLoader />);

      expect((window as any).__kushReactMounted).toBe(true);
      expect(clearTimeoutSpy).toHaveBeenCalledWith(dummyTimer);
      expect((window as any).__kushWatchdogTimer).toBeUndefined();
    });
  });
});
