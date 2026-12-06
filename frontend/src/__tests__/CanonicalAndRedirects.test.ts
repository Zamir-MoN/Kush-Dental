import { describe, it, expect } from 'vitest';
// @ts-ignore
import * as fs from 'fs';
// @ts-ignore
import * as path from 'path';

declare const __dirname: string;

import {
  CANONICAL_ORIGIN,
  STATIC_CANONICAL_ROUTES,
  SITEMAP_PUBLIC_ROUTES,
  buildCanonicalUrl,
  getRouteMetadata
} from '../seo/metadataConfig';

describe('Canonical URLs and Redirect Logic Integration Tests', () => {
  describe('buildCanonicalUrl() edge cases and standard behavior', () => {
    it('preserves trailing slash for the apex homepage root', () => {
      expect(buildCanonicalUrl('/')).toBe('https://kushdental.in/');
      expect(buildCanonicalUrl('')).toBe('https://kushdental.in/');
      expect(buildCanonicalUrl(undefined)).toBe('https://kushdental.in/');
      expect(buildCanonicalUrl('   ')).toBe('https://kushdental.in/');
      expect(buildCanonicalUrl('///')).toBe('https://kushdental.in/');
    });

    it('strips single and multiple trailing slashes from subroutes', () => {
      expect(buildCanonicalUrl('/about')).toBe('https://kushdental.in/about');
      expect(buildCanonicalUrl('/about/')).toBe('https://kushdental.in/about');
      expect(buildCanonicalUrl('/about//')).toBe('https://kushdental.in/about');
      expect(buildCanonicalUrl('/about///')).toBe('https://kushdental.in/about');
      expect(buildCanonicalUrl('about')).toBe('https://kushdental.in/about');
      expect(buildCanonicalUrl('about/')).toBe('https://kushdental.in/about');
    });

    it('strips query parameters and hash fragments while preserving base canonical path', () => {
      expect(buildCanonicalUrl('/about?utm_source=google&utm_medium=cpc')).toBe('https://kushdental.in/about');
      expect(buildCanonicalUrl('/about?gclid=123#reviews')).toBe('https://kushdental.in/about');
      expect(buildCanonicalUrl('/services/dental-implants?ref=facebook#pricing')).toBe(
        'https://kushdental.in/services/dental-implants'
      );
      expect(buildCanonicalUrl('/?utm_campaign=brand')).toBe('https://kushdental.in/');
    });

    it('handles nested deep treatment and blog routes correctly', () => {
      expect(buildCanonicalUrl('/services/dental-implants/')).toBe('https://kushdental.in/services/dental-implants');
      expect(buildCanonicalUrl('/services/smile-design')).toBe('https://kushdental.in/services/smile-design');
      expect(buildCanonicalUrl('/blog/modern-implant-technology/')).toBe(
        'https://kushdental.in/blog/modern-implant-technology'
      );
    });
  });

  describe('Static Canonical Routes Integrity', () => {
    it('contains all 20 required canonical routes', () => {
      expect(STATIC_CANONICAL_ROUTES).toHaveLength(20);
      expect(STATIC_CANONICAL_ROUTES).toContain('/');
      expect(STATIC_CANONICAL_ROUTES).toContain('/about');
      expect(STATIC_CANONICAL_ROUTES).toContain('/services');
      expect(STATIC_CANONICAL_ROUTES).toContain('/blog');
      expect(STATIC_CANONICAL_ROUTES).toContain('/book');
      expect(STATIC_CANONICAL_ROUTES).toContain('/urgent-visit');
      expect(STATIC_CANONICAL_ROUTES).toContain('/privacy-policy');
      expect(STATIC_CANONICAL_ROUTES).toContain('/terms-of-service');
    });

    it('ensures all subroutes in STATIC_CANONICAL_ROUTES are lowercase and slashless', () => {
      for (const route of STATIC_CANONICAL_ROUTES) {
        if (route === '/') continue;
        expect(route).toBe(route.toLowerCase());
        expect(route.endsWith('/')).toBe(false);
        expect(route.startsWith('/')).toBe(true);
      }
    });

    it('ensures every static route has complete metadata and matching canonical URL', () => {
      for (const route of STATIC_CANONICAL_ROUTES) {
        const metadata = getRouteMetadata(route);
        expect(metadata).toBeDefined();
        expect(metadata?.canonicalPath).toBe(route);

        const expectedCanonical = buildCanonicalUrl(route);
        expect(expectedCanonical.startsWith('https://kushdental.in')).toBe(true);
        expect(expectedCanonical).not.toContain('www.');

        if (route === '/') {
          expect(expectedCanonical).toBe('https://kushdental.in/');
        } else {
          expect(expectedCanonical).toBe(`https://kushdental.in${route}`);
        }
      }
    });

    it('marks private /book route as noindex, nofollow and excludes it from public sitemap', () => {
      const bookMeta = getRouteMetadata('/book');
      expect(bookMeta?.robots).toBe('noindex, nofollow');
      expect(SITEMAP_PUBLIC_ROUTES).not.toContain('/book');
      expect(SITEMAP_PUBLIC_ROUTES).toHaveLength(19);
    });
  });

  describe('Nginx Regex Trailing-Slash Redirect Rules Validation', () => {
    // Tests the exact regular expression used in production Nginx: ^/(.*?[^/])/+$
    const nginxTrailingSlashPattern = /^\/(.*?[^/])\/+$/;

    it('matches subpaths with trailing slash and captures clean slashless path', () => {
      const matchAbout = '/about/'.match(nginxTrailingSlashPattern);
      expect(matchAbout).not.toBeNull();
      expect(matchAbout![1]).toBe('about');

      const matchAboutMulti = '/about///'.match(nginxTrailingSlashPattern);
      expect(matchAboutMulti).not.toBeNull();
      expect(matchAboutMulti![1]).toBe('about');

      const matchService = '/services/dental-implants/'.match(nginxTrailingSlashPattern);
      expect(matchService).not.toBeNull();
      expect(matchService![1]).toBe('services/dental-implants');

      const matchBlog = '/blog/'.match(nginxTrailingSlashPattern);
      expect(matchBlog).not.toBeNull();
      expect(matchBlog![1]).toBe('blog');
    });

    it('does NOT match the apex root "/" or clean slashless routes', () => {
      expect('/'.match(nginxTrailingSlashPattern)).toBeNull();
      expect('//'.match(nginxTrailingSlashPattern)).toBeNull();
      expect('/about'.match(nginxTrailingSlashPattern)).toBeNull();
      expect('/services'.match(nginxTrailingSlashPattern)).toBeNull();
      expect('/services/dental-implants'.match(nginxTrailingSlashPattern)).toBeNull();
    });
  });

  describe('Sitemap & Robots.txt Alignment', () => {
    it('verifies robots.txt declares canonical XML sitemap on kushdental.in', () => {
      const robotsPath = path.resolve(__dirname, '../../public/robots.txt');
      expect(fs.existsSync(robotsPath)).toBe(true);
      const robotsContent = fs.readFileSync(robotsPath, 'utf-8');
      expect(robotsContent).toContain('Sitemap: https://kushdental.in/sitemap.xml');
    });

    it('ensures all SITEMAP_PUBLIC_ROUTES resolve to canonical apex URLs', () => {
      for (const route of SITEMAP_PUBLIC_ROUTES) {
        const canonical = buildCanonicalUrl(route);
        expect(canonical.startsWith(CANONICAL_ORIGIN)).toBe(true);
        if (route === '/') {
          expect(canonical).toBe(`${CANONICAL_ORIGIN}/`);
        } else {
          expect(canonical.endsWith('/')).toBe(false);
        }
      }
    });
  });
});
