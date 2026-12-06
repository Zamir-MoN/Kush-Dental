import { describe, it, expect } from 'vitest';
import {
  CLINIC_ENTITY,
  getBlogArticleMetadata,
  type BlogPostInput
} from '../seo/metadataConfig';

describe('Phase 4C: Technical SEO Corrections & Structured Data', () => {
  describe('Task B: BlogPosting Schema & Author Validation', () => {
    it('generates Person author schema when author name is explicitly provided', () => {
      const post: BlogPostInput = {
        title: 'Dental Implants: Complete Clinical Guide',
        slug: 'dental-implants-guide',
        author: 'Dr. Amit Kumar',
        publishedAt: '2026-11-09T12:00:00Z',
        coverImage: '/images/blog/blog1.webp'
      };

      const meta = getBlogArticleMetadata(post);
      expect(meta.jsonLd).toBeDefined();
      const blogPosting = Array.isArray(meta.jsonLd)
        ? meta.jsonLd.find((item: any) => item['@type'] === 'BlogPosting')
        : meta.jsonLd;

      expect(blogPosting).toBeDefined();
      expect(blogPosting.author).toBeDefined();
      expect(blogPosting.author['@type']).toBe('Person');
      expect(blogPosting.author.name).toBe('Dr. Amit Kumar');
      expect(blogPosting.author.url).toBe('https://kushdental.in/about');
    });

    it('generates Person author schema for doctor authorId (43a922eb-9bfb-42c4-96dd-78fda83f72c4)', () => {
      const post: BlogPostInput = {
        title: 'Dental Implants: The Ultimate Strategic Playbook for 2026',
        slug: 'dental-implants-the-ultimate-strategic-playbook-for-2026',
        authorId: '43a922eb-9bfb-42c4-96dd-78fda83f72c4',
        publishedAt: '2026-11-09T12:22:11Z'
      };

      const meta = getBlogArticleMetadata(post);
      const blogPosting = Array.isArray(meta.jsonLd)
        ? meta.jsonLd.find((item: any) => item['@type'] === 'BlogPosting')
        : meta.jsonLd;

      expect(blogPosting.author).toBeDefined();
      expect(blogPosting.author['@type']).toBe('Person');
      expect(blogPosting.author.name).toBe('Dr. Amit Kumar');
      expect(blogPosting.author.url).toBe('https://kushdental.in/about');
    });

    it('generates Organization author schema for staff authorId (718bb0b7-39d2-4626-976c-f4a8aa13e3bc)', () => {
      const post: BlogPostInput = {
        title: 'The Clinical Importance of Professional Teeth Cleaning',
        slug: 'live-test-cleaning-783483',
        authorId: '718bb0b7-39d2-4626-976c-f4a8aa13e3bc',
        publishedAt: '2026-11-11T17:48:00Z'
      };

      const meta = getBlogArticleMetadata(post);
      const blogPosting = Array.isArray(meta.jsonLd)
        ? meta.jsonLd.find((item: any) => item['@type'] === 'BlogPosting')
        : meta.jsonLd;

      expect(blogPosting.author).toBeDefined();
      expect(blogPosting.author['@type']).toBe('Organization');
      expect(blogPosting.author.name).toBe('Kush Dental Editorial Team');
      expect(blogPosting.author.url).toBe('https://kushdental.in/');
    });

    it('omits author property when author information cannot be verified', () => {
      const post: BlogPostInput = {
        title: 'General Oral Hygiene Tips',
        slug: 'oral-hygiene-tips'
      };

      const meta = getBlogArticleMetadata(post);
      const blogPosting = Array.isArray(meta.jsonLd)
        ? meta.jsonLd.find((item: any) => item['@type'] === 'BlogPosting')
        : meta.jsonLd;

      expect(blogPosting).toBeDefined();
      expect(blogPosting.author).toBeUndefined();
    });
  });

  describe('Task C: Clinic Entity Structured Data & Geo Coordinates', () => {
    it('includes verified GeoCoordinates in CLINIC_ENTITY', () => {
      expect(CLINIC_ENTITY.geo).toBeDefined();
      expect(CLINIC_ENTITY.geo['@type']).toBe('GeoCoordinates');
      expect(CLINIC_ENTITY.geo.latitude).toBeCloseTo(12.951433, 4);
      expect(CLINIC_ENTITY.geo.longitude).toBeCloseTo(77.695865, 4);
    });

    it('maintains valid address, contact, and opening hours specification', () => {
      expect(CLINIC_ENTITY.address).toBeDefined();
      expect(CLINIC_ENTITY.telephone).toBe('+919341131921');
      expect(CLINIC_ENTITY.openingHoursSpecification.length).toBeGreaterThan(0);
    });
  });
});

