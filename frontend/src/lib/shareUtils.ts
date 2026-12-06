import { buildCanonicalUrl } from '../seo/metadataConfig.ts';

/**
 * Builds the absolute canonical URL for a blog article.
 * Falls back to the /blog root if no valid slug is provided.
 */
export const buildArticleCanonicalUrl = (slug?: string): string => {
  if (!slug || slug.trim() === '') {
    return buildCanonicalUrl('/blog');
  }
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, '');
  return buildCanonicalUrl(`/blog/${cleanSlug}`);
};

/**
 * Constructs the official Twitter / X share intent URL.
 * Parameters are strictly encoded with encodeURIComponent to ensure
 * punctuation, ampersands, and quotes in titles do not break the URL structure.
 * Conceptual format: https://twitter.com/intent/tweet?text=ENCODED_TITLE&url=ENCODED_CANONICAL_URL
 */
export const buildXShareIntentUrl = (title: string, canonicalUrl: string): string => {
  const cleanTitle = (title || 'Kush Dental Clinic').trim();
  const cleanUrl = canonicalUrl.trim();
  const encodedTitle = encodeURIComponent(cleanTitle);
  const encodedUrl = encodeURIComponent(cleanUrl);
  return `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`;
};

/**
 * Constructs the official WhatsApp share intent URL.
 * Opens WhatsApp Web or native app with pre-filled text and article URL.
 */
export const buildWhatsAppShareIntentUrl = (title: string, canonicalUrl: string): string => {
  const cleanTitle = (title || 'Kush Dental Clinic Article').trim();
  const cleanUrl = canonicalUrl.trim();
  const shareText = `${cleanTitle} — ${cleanUrl}`;
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
};

/**
 * Constructs the official Facebook share dialog URL.
 */
export const buildFacebookShareIntentUrl = (canonicalUrl: string): string => {
  const cleanUrl = canonicalUrl.trim();
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(cleanUrl)}`;
};

/**
 * Constructs the official LinkedIn share intent URL.
 */
export const buildLinkedInShareIntentUrl = (canonicalUrl: string): string => {
  const cleanUrl = canonicalUrl.trim();
  return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(cleanUrl)}`;
};

/**
 * Constructs a pre-filled mailto: link for sharing via email.
 */
export const buildEmailShareIntentUrl = (title: string, canonicalUrl: string): string => {
  const cleanTitle = (title || 'Clinical Article from Kush Dental Clinic').trim();
  const cleanUrl = canonicalUrl.trim();
  const subject = encodeURIComponent(cleanTitle);
  const body = encodeURIComponent(
    `Read this article from Kush Dental:\n\n${cleanTitle}\n\n${cleanUrl}`
  );
  return `mailto:?subject=${subject}&body=${body}`;
};

/**
 * Checks whether the browser and environment support the Web Share API.
 * Requires navigator.share and a secure context (HTTPS / localhost).
 */
export const canUseNativeShare = (data?: ShareData): boolean => {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  // Web Share API requires a secure context
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return false;
  }
  if (data && typeof navigator.canShare === 'function') {
    try {
      return navigator.canShare(data);
    } catch {
      return false;
    }
  }
  return true;
};

export interface NativeShareResult {
  success: boolean;
  aborted: boolean;
  error?: string;
}

/**
 * Invokes the native Web Share API with safe error handling.
 * Gracefully silences user cancellations (AbortError).
 */
export const invokeNativeShare = async (data: ShareData): Promise<NativeShareResult> => {
  if (!canUseNativeShare(data)) {
    return { success: false, aborted: false, error: 'Web Share API not supported' };
  }
  try {
    await navigator.share(data);
    return { success: true, aborted: false };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      // User cancelled native share sheet; not an application failure
      return { success: false, aborted: true };
    }
    return { success: false, aborted: false, error: err?.message || 'Native share failed' };
  }
};

/**
 * Reliably copies text to the system clipboard.
 * Uses navigator.clipboard.writeText when available,
 * with graceful fallback to document.execCommand('copy').
 * Returns true if successful, false otherwise.
 */
export const copyToClipboard = async (text: string): Promise<boolean> => {
  if (!text) return false;

  // 1. Try modern async Clipboard API if available
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to fallback
    }
  }

  // 2. Fallback using document.execCommand('copy')
  if (typeof document !== 'undefined') {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.top = '0';
      textArea.style.left = '0';
      textArea.style.opacity = '0';
      textArea.style.pointerEvents = 'none';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      const successful = document.execCommand('copy');
      document.body.removeChild(textArea);
      if (successful) return true;
    } catch {
      // Fall through
    }
  }

  return false;
};

