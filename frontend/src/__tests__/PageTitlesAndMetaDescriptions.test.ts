import { describe, it, expect } from 'vitest';
import {
  STATIC_CANONICAL_ROUTES,
  SERVICE_SEO_DATA,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  getRouteMetadata,
  getServiceMetadata,
  getBlogArticleMetadata,
  type BlogPostInput
} from '../seo/metadataConfig';
import { services } from '../data/index';

describe('Page Title & Meta Description SEO Audit and Optimization Suite', () => {
  it('1. Verifies all 20 canonical public routes have present, non-empty titles and descriptions', () => {
    expect(STATIC_CANONICAL_ROUTES).toHaveLength(20);

    for (const route of STATIC_CANONICAL_ROUTES) {
      const meta = getRouteMetadata(route);
      expect(meta, `Route ${route} must have defined metadata`).toBeDefined();
      expect(meta?.title, `Route ${route} must have non-empty title`).toBeTruthy();
      expect(meta?.description, `Route ${route} must have non-empty description`).toBeTruthy();
      expect(meta?.title?.trim().length).toBeGreaterThan(10);
      expect(meta?.description?.trim().length).toBeGreaterThan(50);
    }
  });

  it('2. Verifies 100% uniqueness of all 20 page titles (no duplicate titles)', () => {
    const titles = STATIC_CANONICAL_ROUTES.map((route) => {
      const meta = getRouteMetadata(route);
      return meta!.title!.trim();
    });

    const uniqueTitles = new Set(titles);
    expect(uniqueTitles.size, 'All 20 route titles must be strictly unique').toBe(20);
  });

  it('3. Verifies 100% uniqueness of all 20 meta descriptions (no duplicate descriptions)', () => {
    const descriptions = STATIC_CANONICAL_ROUTES.map((route) => {
      const meta = getRouteMetadata(route);
      return meta!.description!.trim();
    });

    const uniqueDescriptions = new Set(descriptions);
    expect(uniqueDescriptions.size, 'All 20 route descriptions must be strictly unique').toBe(20);
  });

  it('4. Enforces page title length guidelines (concise, targeted ~50-60 characters)', () => {
    for (const route of STATIC_CANONICAL_ROUTES) {
      const meta = getRouteMetadata(route);
      const title = meta!.title!.trim();
      
      // All titles should be concise and descriptive, targeting approximately 50-62 chars
      expect(title.length, `Title for ${route} (${title}) should be between 40 and 65 chars`).toBeGreaterThanOrEqual(40);
      expect(title.length, `Title for ${route} (${title}) should be between 40 and 65 chars`).toBeLessThanOrEqual(65);

      // Verify brand name is naturally included
      expect(title).toMatch(/Kush Dental/);
    }
  });

  it('5. Enforces meta description length guidelines (concise, targeted ~140-160 characters)', () => {
    for (const route of STATIC_CANONICAL_ROUTES) {
      const meta = getRouteMetadata(route);
      const desc = meta!.description!.trim();

      // All descriptions should target 140-160 characters to prevent SERP truncation
      expect(desc.length, `Description for ${route} (${desc.length} chars) should be >= 140 chars`).toBeGreaterThanOrEqual(140);
      expect(desc.length, `Description for ${route} (${desc.length} chars) should be <= 165 chars`).toBeLessThanOrEqual(165);
    }
  });

  it('6. Ensures meta descriptions avoid misleading clinical outcome promises or guarantees', () => {
    const prohibitedPhrases = [
      /\b100%\s+guaranteed\b/i,
      /\bguaranteed\s+outcomes?\b/i,
      /\bup\s+to\s+8\s+shades\b/i,
      /\bpain-free\s+guarantee\b/i,
      /\bpermanent\s+cure\b/i
    ];

    for (const route of STATIC_CANONICAL_ROUTES) {
      const meta = getRouteMetadata(route);
      const desc = meta!.description!;
      for (const pattern of prohibitedPhrases) {
        expect(desc).not.toMatch(pattern);
      }
    }
  });

  it('7. Verifies all 12 individual dental service pages have curated titles and descriptions', () => {
    expect(services).toHaveLength(12);

    for (const service of services) {
      const seoData = SERVICE_SEO_DATA[service.slug];
      expect(seoData, `Service ${service.slug} must have curated SEO entry`).toBeDefined();
      expect(seoData.title.length).toBeGreaterThanOrEqual(48);
      expect(seoData.title.length).toBeLessThanOrEqual(62);
      expect(seoData.description.length).toBeGreaterThanOrEqual(145);
      expect(seoData.description.length).toBeLessThanOrEqual(162);

      const headMeta = getServiceMetadata(service);
      expect(headMeta.title).toBe(seoData.title);
      expect(headMeta.description).toBe(seoData.description);
      expect(headMeta.canonicalPath).toBe(`/services/${service.slug}`);
      expect(headMeta.robots).toBe('index, follow');
    }
  });

  it('8. Verifies dynamic blog article metadata generation and fallback states', () => {
    const samplePost: BlogPostInput = {
      title: 'Modern Trends in Digital Implantology',
      slug: 'modern-trends-digital-implantology',
      excerpt: 'Explore how computer-guided 3D surgery and intraoral scanners improve accuracy and comfort in modern implant dentistry.',
      coverImage: '/images/blog/blog1.webp',
      publishedAt: '2026-06-01T12:00:00Z',
      status: 'PUBLISHED'
    };

    const articleMeta = getBlogArticleMetadata(samplePost);
    expect(articleMeta.title).toBe('Modern Trends in Digital Implantology | Kush Dental Clinic');
    expect(articleMeta.description).toBe(samplePost.excerpt);
    expect(articleMeta.canonicalPath).toBe('/blog/modern-trends-digital-implantology');
    expect(articleMeta.robots).toBe('index, follow');
    expect(articleMeta.ogType).toBe('article');
    expect(articleMeta.ogTitle).toBe(articleMeta.title);
    expect(articleMeta.ogDescription).toBe(articleMeta.description);
  });

  it('9. Verifies default metadata consistency in metadataConfig', () => {
    expect(DEFAULT_TITLE).toBe('Dentist in Marathahalli, Bengaluru | Kush Dental Clinic');
    expect(DEFAULT_TITLE.length).toBe(55);
    expect(DEFAULT_DESCRIPTION).toContain('Precision dentistry, dental implants');
    expect(DEFAULT_DESCRIPTION.length).toBe(155);

    const homeMeta = getRouteMetadata('/');
    expect(homeMeta?.title).toBe(DEFAULT_TITLE);
    expect(homeMeta?.description).toBe(DEFAULT_DESCRIPTION);
  });
});
