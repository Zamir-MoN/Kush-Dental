import { useEffect } from 'react';
import {
  CANONICAL_ORIGIN,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  buildCanonicalUrl,
  buildAbsoluteImageUrl,
  type DocumentHeadOptions
} from '../seo/metadataConfig.ts';

export {
  CANONICAL_ORIGIN,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  buildCanonicalUrl,
  buildAbsoluteImageUrl,
  type DocumentHeadOptions
};

const JSON_LD_ID = 'kush-schema-jsonld';

/**
 * Reusable, dependency-free React hook for managing document head metadata,
 * robots directives, Open Graph, Twitter cards, canonical links, and Schema.org JSON-LD structured data.
 */
export const useDocumentHead = (options: DocumentHeadOptions) => {
  const {
    title,
    description,
    canonicalPath,
    robots,
    ogTitle,
    ogDescription,
    ogType = 'website',
    ogImage,
    ogImageSecureUrl,
    ogImageType,
    ogImageWidth,
    ogImageHeight,
    ogImageAlt,
    twitterCard = 'summary_large_image',
    twitterTitle,
    twitterDescription,
    twitterImage,
    twitterImageAlt,
    jsonLd
  } = options;

  const jsonLdSerialized = jsonLd ? JSON.stringify(jsonLd) : null;

  useEffect(() => {
    // 1. Document Title
    if (title) {
      document.title = title;
    }

    // Helper: set or update meta tag by name
    const setMetaByName = (name: string, content?: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
      if (content !== undefined && content !== null && content !== '') {
        if (!el) {
          el = document.createElement('meta');
          el.setAttribute('name', name);
          document.head.appendChild(el);
        }
        el.setAttribute('content', content);
      } else if (el) {
        el.remove();
      }
    };

    // Helper: set or update meta tag by property (Open Graph)
    const setMetaByProperty = (property: string, content?: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
      if (content !== undefined && content !== null && content !== '') {
        if (!el) {
          el = document.createElement('meta');
          el.setAttribute('property', property);
          document.head.appendChild(el);
        }
        el.setAttribute('content', content);
      } else if (el) {
        el.remove();
      }
    };

    // 2. Meta Description
    setMetaByName('description', description);

    // 3. Robots directive (defaults to 'index, follow' unless specified, e.g. 'noindex, nofollow')
    setMetaByName('robots', robots !== undefined ? robots : 'index, follow');

    // 4. Canonical Link (ensure at most one in document.head)
    let canonicalLink = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalPath !== undefined && canonicalPath !== null) {
      const canonicalUrl = buildCanonicalUrl(canonicalPath);
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.setAttribute('href', canonicalUrl);
    } else if (canonicalLink) {
      canonicalLink.remove();
    }

    // 5. Open Graph Tags
    const canonicalUrlForOg = canonicalPath ? buildCanonicalUrl(canonicalPath) : undefined;
    const absoluteOgImage = buildAbsoluteImageUrl(ogImage);
    const secureOgImageUrl = ogImageSecureUrl || (absoluteOgImage?.startsWith('https://') ? absoluteOgImage : undefined);

    setMetaByProperty('og:title', ogTitle || title);
    setMetaByProperty('og:description', ogDescription || description);
    setMetaByProperty('og:type', ogType);
    setMetaByProperty('og:url', canonicalUrlForOg);
    setMetaByProperty('og:site_name', 'Kush Dental Clinic');
    setMetaByProperty('og:image', absoluteOgImage);
    setMetaByProperty('og:image:secure_url', secureOgImageUrl);
    setMetaByProperty('og:image:type', ogImageType);
    setMetaByProperty('og:image:width', ogImageWidth !== undefined ? String(ogImageWidth) : undefined);
    setMetaByProperty('og:image:height', ogImageHeight !== undefined ? String(ogImageHeight) : undefined);
    setMetaByProperty('og:image:alt', ogImageAlt);

    // 6. Twitter Card Tags
    setMetaByName('twitter:card', twitterCard);
    setMetaByName('twitter:title', twitterTitle || ogTitle || title);
    setMetaByName('twitter:description', twitterDescription || ogDescription || description);
    const absoluteTwitterImage = buildAbsoluteImageUrl(twitterImage || ogImage);
    setMetaByName('twitter:image', absoluteTwitterImage);
    setMetaByName('twitter:image:alt', twitterImageAlt || ogImageAlt);

    // 7. Schema.org JSON-LD Structured Data
    let scriptEl = document.head.querySelector<HTMLScriptElement>(`#${JSON_LD_ID}`);
    if (jsonLd) {
      if (!scriptEl) {
        scriptEl = document.createElement('script');
        scriptEl.setAttribute('type', 'application/ld+json');
        scriptEl.setAttribute('id', JSON_LD_ID);
        document.head.appendChild(scriptEl);
      }
      // Safe serialization escaping closing script tags to avoid XSS injection
      const safeJson = JSON.stringify(jsonLd, null, 2).replace(/</g, '\\u003c');
      scriptEl.textContent = safeJson;
    } else if (scriptEl) {
      scriptEl.remove();
    }

    return () => {
      // Clean up canonical link and JSON-LD script if unmounting without immediate superseding
      const oldCanonical = document.head.querySelector('link[rel="canonical"]');
      if (oldCanonical) oldCanonical.remove();
      const oldScript = document.head.querySelector(`#${JSON_LD_ID}`);
      if (oldScript) oldScript.remove();
    };
  }, [
    title,
    description,
    canonicalPath,
    robots,
    ogTitle,
    ogDescription,
    ogType,
    ogImage,
    ogImageSecureUrl,
    ogImageType,
    ogImageWidth,
    ogImageHeight,
    ogImageAlt,
    twitterCard,
    twitterTitle,
    twitterDescription,
    twitterImage,
    twitterImageAlt,
    jsonLdSerialized
  ]);
};
