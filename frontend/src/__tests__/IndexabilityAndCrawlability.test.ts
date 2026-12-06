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
  getRouteMetadata,
  buildCanonicalUrl
} from '../seo/metadataConfig';

describe('Technical SEO Indexability & Crawlability Suite', () => {
  describe('1. Public Canonical Routes Indexability', () => {
    it('ensures all 19 public sitemap routes declare index, follow', () => {
      expect(SITEMAP_PUBLIC_ROUTES).toHaveLength(19);

      for (const route of SITEMAP_PUBLIC_ROUTES) {
        const metadata = getRouteMetadata(route);
        expect(metadata, `Missing metadata for ${route}`).toBeDefined();
        expect(metadata?.robots).toBe('index, follow');
      }
    });

    it('ensures NO public canonical route accidentally receives a noindex or nofollow directive', () => {
      for (const route of SITEMAP_PUBLIC_ROUTES) {
        const metadata = getRouteMetadata(route);
        const robots = (metadata?.robots || '').toLowerCase();
        expect(robots).not.toContain('noindex');
        expect(robots).not.toContain('nofollow');
      }
    });

    it('ensures all 12 dental service pages are explicitly indexable with valid canonicals', () => {
      const treatmentSlugs = [
        'dental-implants',
        'smile-design',
        'clear-aligners',
        'root-canal-treatment',
        'crown-and-bridge',
        'wisdom-tooth-removal',
        'minor-oral-surgery',
        'teeth-whitening',
        'dental-cavity-restoration',
        'laser-soft-tissue-treatment',
        'diagnostic-opg-and-cbct',
        'geriatric-dental-care'
      ];

      for (const slug of treatmentSlugs) {
        const route = `/services/${slug}`;
        const metadata = getRouteMetadata(route);
        expect(metadata?.robots).toBe('index, follow');
        expect(metadata?.canonicalPath).toBe(route);
        expect(buildCanonicalUrl(route)).toBe(`${CANONICAL_ORIGIN}${route}`);
      }
    });
  });

  describe('2. Private & Gated Routes Protection', () => {
    it('strictly enforces noindex, nofollow on gated /book route', () => {
      const bookMeta = getRouteMetadata('/book');
      expect(bookMeta?.robots).toBe('noindex, nofollow');
    });

    it('strictly excludes /book from the public XML sitemap', () => {
      expect(SITEMAP_PUBLIC_ROUTES).not.toContain('/book');
      expect(STATIC_CANONICAL_ROUTES).toContain('/book');
    });

    it('verifies Staff Portal and Login components declare noindex, nofollow', () => {
      const portalLayoutPath = path.resolve(__dirname, '../components/layout/PortalLayout.tsx');
      const loginPath = path.resolve(__dirname, '../pages/Login.tsx');

      const portalContent = fs.readFileSync(portalLayoutPath, 'utf-8');
      const loginContent = fs.readFileSync(loginPath, 'utf-8');

      expect(portalContent).toContain("robots: 'noindex, nofollow'");
      expect(loginContent).toContain("robots: 'noindex, nofollow'");
    });

    it('verifies that no private route is present in SITEMAP_PUBLIC_ROUTES', () => {
      const forbiddenPrivate = ['/staff', '/staff/login', '/portal', '/portal/login', '/api', '/health', '/book'];
      for (const priv of forbiddenPrivate) {
        expect(SITEMAP_PUBLIC_ROUTES).not.toContain(priv);
      }
    });
  });

  describe('3. XML Sitemap & Hostname Consistency', () => {
    it('ensures every sitemap URL uses HTTPS and the canonical apex hostname', () => {
      for (const route of SITEMAP_PUBLIC_ROUTES) {
        const canonical = buildCanonicalUrl(route);
        expect(canonical.startsWith('https://kushdental.in')).toBe(true);
        expect(canonical).not.toContain('http://');
        expect(canonical).not.toContain('www.kushdental.in');
      }
    });

    it('ensures only root / has a trailing slash, and all subpages are slashless', () => {
      for (const route of SITEMAP_PUBLIC_ROUTES) {
        const canonical = buildCanonicalUrl(route);
        if (route === '/') {
          expect(canonical).toBe('https://kushdental.in/');
        } else {
          expect(canonical.endsWith('/')).toBe(false);
        }
      }
    });
  });

  describe('4. Internal Linking Architecture Verification', () => {
    it('verifies critical primary routes are represented in the global Footer', () => {
      const footerPath = path.resolve(__dirname, '../components/layout/Footer.tsx');
      const footerContent = fs.readFileSync(footerPath, 'utf-8');

      const expectedLinks = [
        'to="/about"',
        'to="/services"',
        'to="/blog"',
        'to="/urgent-visit"',
        'to="/privacy-policy"',
        'to="/terms-of-service"'
      ];

      for (const link of expectedLinks) {
        expect(footerContent).toContain(link);
      }
    });

    it('verifies primary treatments and brand navigation exist in Header and Layout', () => {
      const headerPath = path.resolve(__dirname, '../components/layout/Header.tsx');
      const emergencyBannerPath = path.resolve(__dirname, '../components/services/EmergencyBanner.tsx');

      const headerContent = fs.readFileSync(headerPath, 'utf-8');
      const emergencyContent = fs.readFileSync(emergencyBannerPath, 'utf-8');

      expect(headerContent).toContain('to="/book"');
      expect(emergencyContent).toContain('to="/urgent-visit"');
    });

    it('verifies all 12 services are dynamically linked in ServicesGrid and ClinicalSolutions', () => {
      const gridPath = path.resolve(__dirname, '../components/services/ServicesGrid.tsx');
      const solutionsPath = path.resolve(__dirname, '../components/solutions/ClinicalSolutions.tsx');

      const gridContent = fs.readFileSync(gridPath, 'utf-8');
      const solutionsContent = fs.readFileSync(solutionsPath, 'utf-8');

      expect(gridContent).toContain('/services/${selectedService.slug}');
      expect(solutionsContent).toContain('/services/${service.slug}');
    });
  });

  describe('5. Duplicate URL & Redirect Logic', () => {
    it('verifies query parameters are stripped from canonical URLs', () => {
      expect(buildCanonicalUrl('/?utm_source=google')).toBe('https://kushdental.in/');
      expect(buildCanonicalUrl('/about?ref=social')).toBe('https://kushdental.in/about');
      expect(buildCanonicalUrl('/services/dental-implants?camp=123')).toBe('https://kushdental.in/services/dental-implants');
    });

    it('verifies obsolete /portal routes redirect to apex in App.tsx', () => {
      const appPath = path.resolve(__dirname, '../App.tsx');
      const appContent = fs.readFileSync(appPath, 'utf-8');

      expect(appContent).toContain('path="/portal/login" element={<Navigate to="/?login=true" replace />}');
      expect(appContent).toContain('path="/portal" element={<Navigate to="/" replace />}');
    });
  });

  describe('6. Mixed-Content Security Verification', () => {
    it('verifies frontend/index.html contains zero insecure http:// resource references', () => {
      const indexHtmlPath = path.resolve(__dirname, '../../index.html');
      const indexContent = fs.readFileSync(indexHtmlPath, 'utf-8');

      // Check for http:// links or assets (excluding standard XML namespaces)
      const matches = indexContent.match(/http:\/\/[^\s"'<>]+/g) || [];
      const insecureAssets = matches.filter((url: string) => !url.includes('w3.org') && !url.includes('schema.org'));
      expect(insecureAssets).toHaveLength(0);
    });
  });
});
