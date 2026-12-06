import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildArticleCanonicalUrl,
  buildXShareIntentUrl,
  buildWhatsAppShareIntentUrl,
  buildFacebookShareIntentUrl,
  buildLinkedInShareIntentUrl,
  buildEmailShareIntentUrl,
  canUseNativeShare,
  invokeNativeShare,
  copyToClipboard
} from '../shareUtils';

describe('shareUtils', () => {
  describe('buildArticleCanonicalUrl', () => {
    it('builds absolute canonical URL for a standard blog article slug', () => {
      const url = buildArticleCanonicalUrl('daily-habits-for-cleaning-and-maintaining-healthy-teeth');
      expect(url).toBe('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth');
    });

    it('normalizes slashes around slug', () => {
      const url = buildArticleCanonicalUrl('/preventive-dental-care-routine/');
      expect(url).toBe('https://kushdental.in/blog/preventive-dental-care-routine');
    });

    it('falls back to blog home if slug is empty or whitespace', () => {
      expect(buildArticleCanonicalUrl('')).toBe('https://kushdental.in/blog');
      expect(buildArticleCanonicalUrl('   ')).toBe('https://kushdental.in/blog');
      expect(buildArticleCanonicalUrl(undefined)).toBe('https://kushdental.in/blog');
    });

    it('does not produce double slashes or substitute other routes', () => {
      const url = buildArticleCanonicalUrl('cosmetic-dentistry-guide');
      expect(url).not.toContain('//blog');
      expect(url).toBe('https://kushdental.in/blog/cosmetic-dentistry-guide');
    });
  });

  describe('buildXShareIntentUrl', () => {
    it('constructs expected X/Twitter intent endpoint with title and canonical URL', () => {
      const title = 'Daily Habits for Cleaning and Maintaining Healthy Teeth';
      const canonicalUrl = 'https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth';

      const intentUrl = buildXShareIntentUrl(title, canonicalUrl);
      expect(intentUrl.startsWith('https://twitter.com/intent/tweet?')).toBe(true);

      const parsed = new URL(intentUrl);
      expect(parsed.origin).toBe('https://twitter.com');
      expect(parsed.pathname).toBe('/intent/tweet');
      expect(parsed.searchParams.get('text')).toBe(title);
      expect(parsed.searchParams.get('url')).toBe(canonicalUrl);
    });

    it('safely encodes titles containing punctuation, ampersands, apostrophes, and non-ASCII characters', () => {
      const title = "Dr. Amit's Dental Guide: Cavities & Gum Care — 100% Proven!";
      const canonicalUrl = 'https://kushdental.in/blog/dental-guide-gum-care';

      const intentUrl = buildXShareIntentUrl(title, canonicalUrl);
      expect(intentUrl).toContain('Cavities%20%26%20Gum%20Care');

      const parsed = new URL(intentUrl);
      expect(parsed.searchParams.get('text')).toBe(title);
      expect(parsed.searchParams.get('url')).toBe(canonicalUrl);
    });

    it('uses fallback title if title is empty', () => {
      const intentUrl = buildXShareIntentUrl('', 'https://kushdental.in/blog/daily-habits');
      const parsed = new URL(intentUrl);
      expect(parsed.searchParams.get('text')).toBe('Kush Dental Clinic');
      expect(parsed.searchParams.get('url')).toBe('https://kushdental.in/blog/daily-habits');
    });
  });

  describe('buildWhatsAppShareIntentUrl', () => {
    it('constructs official WhatsApp intent URL with message containing title and canonical URL', () => {
      const title = 'Teeth Cleaning Guide';
      const url = 'https://kushdental.in/blog/teeth-cleaning';
      const intentUrl = buildWhatsAppShareIntentUrl(title, url);

      expect(intentUrl.startsWith('https://api.whatsapp.com/send?text=')).toBe(true);
      const parsed = new URL(intentUrl);
      const text = parsed.searchParams.get('text')!;
      expect(text).toContain(title);
      expect(text).toContain(url);
    });

    it('uses fallback title when title is empty', () => {
      const intentUrl = buildWhatsAppShareIntentUrl('', 'https://kushdental.in/blog/teeth-cleaning');
      expect(intentUrl).toContain('Kush%20Dental%20Clinic');
    });
  });

  describe('buildFacebookShareIntentUrl', () => {
    it('constructs official Facebook sharer endpoint with u parameter', () => {
      const url = 'https://kushdental.in/blog/root-canal-therapy';
      const intentUrl = buildFacebookShareIntentUrl(url);

      expect(intentUrl.startsWith('https://www.facebook.com/sharer/sharer.php?u=')).toBe(true);
      const parsed = new URL(intentUrl);
      expect(parsed.searchParams.get('u')).toBe(url);
    });
  });

  describe('buildLinkedInShareIntentUrl', () => {
    it('constructs official LinkedIn sharing endpoint with url parameter', () => {
      const url = 'https://kushdental.in/blog/dental-implants';
      const intentUrl = buildLinkedInShareIntentUrl(url);

      expect(intentUrl.startsWith('https://www.linkedin.com/sharing/share-offsite/?url=')).toBe(true);
      const parsed = new URL(intentUrl);
      expect(parsed.searchParams.get('url')).toBe(url);
    });
  });

  describe('buildEmailShareIntentUrl', () => {
    it('constructs mailto link with encoded subject and body containing article URL', () => {
      const title = 'Oral Hygiene Protocols';
      const url = 'https://kushdental.in/blog/oral-hygiene';
      const intentUrl = buildEmailShareIntentUrl(title, url);

      expect(intentUrl.startsWith('mailto:?subject=')).toBe(true);
      expect(intentUrl).toContain(encodeURIComponent(title));
      expect(intentUrl).toContain(encodeURIComponent(url));
    });
  });

  describe('canUseNativeShare and invokeNativeShare', () => {
    const originalNavigatorShare = navigator.share;
    const originalNavigatorCanShare = navigator.canShare;
    const originalIsSecureContext = window.isSecureContext;

    beforeEach(() => {
      vi.restoreAllMocks();
      Object.defineProperty(window, 'isSecureContext', { value: true, writable: true, configurable: true });
    });

    afterEach(() => {
      Object.defineProperty(navigator, 'share', { value: originalNavigatorShare, writable: true, configurable: true });
      Object.defineProperty(navigator, 'canShare', { value: originalNavigatorCanShare, writable: true, configurable: true });
      Object.defineProperty(window, 'isSecureContext', { value: originalIsSecureContext, writable: true, configurable: true });
    });

    it('returns false when navigator.share is not available', () => {
      Object.defineProperty(navigator, 'share', { value: undefined, writable: true, configurable: true });
      expect(canUseNativeShare()).toBe(false);
    });

    it('returns false when window is not a secure context', () => {
      Object.defineProperty(navigator, 'share', { value: vi.fn(), writable: true, configurable: true });
      Object.defineProperty(window, 'isSecureContext', { value: false, writable: true, configurable: true });
      expect(canUseNativeShare()).toBe(false);
    });

    it('returns true when navigator.share is available in a secure context', () => {
      Object.defineProperty(navigator, 'share', { value: vi.fn(), writable: true, configurable: true });
      expect(canUseNativeShare()).toBe(true);
    });

    it('invokes navigator.share and returns success true on completion', async () => {
      const shareMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', { value: shareMock, writable: true, configurable: true });

      const data = { title: 'Test Article', text: 'Read this', url: 'https://kushdental.in/blog/test' };
      const res = await invokeNativeShare(data);

      expect(shareMock).toHaveBeenCalledWith(data);
      expect(res.success).toBe(true);
      expect(res.aborted).toBe(false);
    });

    it('handles AbortError quietly when user cancels share sheet', async () => {
      const abortError = new Error('Share canceled');
      abortError.name = 'AbortError';
      const shareMock = vi.fn().mockRejectedValue(abortError);
      Object.defineProperty(navigator, 'share', { value: shareMock, writable: true, configurable: true });

      const data = { title: 'Test Article', text: 'Read this', url: 'https://kushdental.in/blog/test' };
      const res = await invokeNativeShare(data);

      expect(res.success).toBe(false);
      expect(res.aborted).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('returns error when share fails with another error', async () => {
      const shareMock = vi.fn().mockRejectedValue(new Error('Permission denied'));
      Object.defineProperty(navigator, 'share', { value: shareMock, writable: true, configurable: true });

      const data = { title: 'Test Article', text: 'Read this', url: 'https://kushdental.in/blog/test' };
      const res = await invokeNativeShare(data);

      expect(res.success).toBe(false);
      expect(res.aborted).toBe(false);
      expect(res.error).toBe('Permission denied');
    });
  });

  describe('copyToClipboard', () => {
    const originalClipboard = navigator.clipboard;

    beforeEach(() => {
      vi.restoreAllMocks();
    });

    afterEach(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        writable: true,
        configurable: true
      });
    });

    it('returns false when text is empty', async () => {
      const result = await copyToClipboard('');
      expect(result).toBe(false);
    });

    it('uses navigator.clipboard.writeText when available and returns true on success', async () => {
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: writeTextMock },
        writable: true,
        configurable: true
      });

      const result = await copyToClipboard('https://kushdental.in/blog/daily-habits');
      expect(result).toBe(true);
      expect(writeTextMock).toHaveBeenCalledWith('https://kushdental.in/blog/daily-habits');
    });

    it('falls back to execCommand copy if navigator.clipboard.writeText rejects', async () => {
      const writeTextMock = vi.fn().mockRejectedValue(new Error('Permission denied'));
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: writeTextMock },
        writable: true,
        configurable: true
      });

      const execCommandMock = vi.fn().mockReturnValue(true);
      document.execCommand = execCommandMock;

      const result = await copyToClipboard('https://kushdental.in/blog/daily-habits');
      expect(result).toBe(true);
      expect(execCommandMock).toHaveBeenCalledWith('copy');
    });

    it('returns false when both clipboard API and execCommand fail', async () => {
      const writeTextMock = vi.fn().mockRejectedValue(new Error('Permission denied'));
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: writeTextMock },
        writable: true,
        configurable: true
      });

      const execCommandMock = vi.fn().mockImplementation(() => {
        throw new Error('execCommand disabled');
      });
      document.execCommand = execCommandMock;

      const result = await copyToClipboard('https://kushdental.in/blog/daily-habits');
      expect(result).toBe(false);
    });
  });
});

