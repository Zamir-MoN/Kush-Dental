import { describe, it, expect } from 'vitest';
import {
  getRouteMetadata,
  getServiceMetadata,
  getBlogArticleMetadata,
  IMAGE_METADATA_REGISTRY,
  getImageMetadata,
  CANONICAL_ORIGIN,
  STATIC_CANONICAL_ROUTES
} from '../seo/metadataConfig';
import { services } from '../data/index';

describe('Social Sharing, Open Graph & Image Metadata Suite', () => {
  it('enforces 1200x630 JPEG social preview images for maximum WhatsApp and platform compatibility', () => {
    const homeMeta = getRouteMetadata('/');
    expect(homeMeta).toBeDefined();
    expect(homeMeta?.ogImage).toBe('/images/og/og-home.jpg');
    expect(homeMeta?.ogImageSecureUrl).toBe(`${CANONICAL_ORIGIN}/images/og/og-home.jpg`);
    expect(homeMeta?.ogImageType).toBe('image/jpeg');
    expect(homeMeta?.ogImageWidth).toBe(1200);
    expect(homeMeta?.ogImageHeight).toBe(630);
    expect(homeMeta?.ogImageAlt).toContain('reception lounge');
    expect(homeMeta?.twitterCard).toBe('summary_large_image');
    expect(homeMeta?.twitterImage).toBe('/images/og/og-home.jpg');

    const aboutMeta = getRouteMetadata('/about');
    expect(aboutMeta?.ogImage).toBe('/images/og/og-about.jpg');
    expect(aboutMeta?.ogImageWidth).toBe(1200);
    expect(aboutMeta?.ogImageHeight).toBe(630);

    const servicesMeta = getRouteMetadata('/services');
    expect(servicesMeta?.ogImage).toBe('/images/og/og-services.jpg');
    expect(servicesMeta?.ogImageWidth).toBe(1200);
    expect(servicesMeta?.ogImageHeight).toBe(630);

    const blogMeta = getRouteMetadata('/blog');
    expect(blogMeta?.ogImage).toBe('/images/og/og-blog.jpg');
    expect(blogMeta?.ogImageWidth).toBe(1200);
    expect(blogMeta?.ogImageHeight).toBe(630);
  });

  it('ensures all 12 services have complete Open Graph image attributes and descriptive alt tags', () => {
    expect(services.length).toBe(12);

    for (const service of services) {
      const meta = getServiceMetadata(service);
      expect(meta.ogImage).toBeTruthy();
      expect(meta.ogImageSecureUrl).toMatch(/^https:\/\/kushdental\.in\/images\/og\/.+\.jpg$/);
      expect(meta.ogImageType).toBe('image/jpeg');
      expect(meta.ogImageWidth).toBe(1200);
      expect(meta.ogImageHeight).toBe(630);
      expect(meta.ogImageAlt).toBeTruthy();
      expect(meta.twitterCard).toBe('summary_large_image');
      expect(meta.twitterImageAlt).toBeTruthy();
    }
  });

  it('ensures blog articles inherit complete social metadata and secure image URLs', () => {
    const samplePost = {
      id: 'test-1',
      title: 'Guide to Modern Dental Implants',
      slug: 'dental-implants-guide',
      excerpt: 'Learn all about recovery, procedure steps, and longevity of titanium dental implants.',
      coverImage: '/images/blog/blog4.webp',
      publishedAt: '2026-05-01T10:00:00Z',
      updatedAt: '2026-05-01T10:00:00Z',
      status: 'PUBLISHED'
    };

    const meta = getBlogArticleMetadata(samplePost);
    expect(meta.ogType).toBe('article');
    expect(meta.ogImage).toBe('/images/blog/blog4.webp');
    expect(meta.ogImageSecureUrl).toBe(`${CANONICAL_ORIGIN}/images/blog/blog4.webp`);
    expect(meta.ogImageType).toBe('image/webp');
    expect(meta.ogImageWidth).toBe(1376);
    expect(meta.ogImageHeight).toBe(768);
    expect(meta.ogImageAlt).toBeTruthy();
    expect(meta.twitterCard).toBe('summary_large_image');
    expect(meta.twitterTitle).toBe('Guide to Modern Dental Implants | Kush Dental Clinic');
  });

  it('IMAGE_METADATA_REGISTRY maps all standard assets to valid dimensions and descriptions', () => {
    for (const [key, val] of Object.entries(IMAGE_METADATA_REGISTRY)) {
      expect(key.startsWith('/images/')).toBe(true);
      expect(val.width).toBeGreaterThan(0);
      expect(val.height).toBeGreaterThan(0);
      expect(['image/webp', 'image/jpeg']).toContain(val.type);
      expect(val.alt.length).toBeGreaterThan(10);
    }
  });

  it('getImageMetadata safely falls back to standard dimensions for unknown image paths', () => {
    const unknown = getImageMetadata('/images/custom-photo.jpg');
    expect(unknown.width).toBe(1376);
    expect(unknown.height).toBe(768);
    expect(unknown.type).toBe('image/jpeg');
    expect(unknown.alt).toContain('Kush Dental Clinic');
  });

  it('validates all canonical static routes have defined metadata with og:image:secure_url', () => {
    for (const route of STATIC_CANONICAL_ROUTES) {
      const meta = getRouteMetadata(route);
      expect(meta).toBeDefined();
      expect(meta?.ogImageSecureUrl).toMatch(/^https:\/\/kushdental\.in\/images\/og\/.+\.jpg$/);
      expect(meta?.ogImageType).toBe('image/jpeg');
      expect(meta?.ogImageWidth).toBe(1200);
      expect(meta?.ogImageHeight).toBe(630);
    }
  });
});

