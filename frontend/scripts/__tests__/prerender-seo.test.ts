import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import {
  escapeHtml,
  injectMetadataIntoHtml,
  prerenderRoutes,
  buildSitemapXml
} from '../prerender-seo.ts';
import {
  STATIC_CANONICAL_ROUTES,
  SITEMAP_PUBLIC_ROUTES,
  SERVICE_SEO_DATA,
  getRouteMetadata,
  type BlogPostInput
} from '../../src/seo/metadataConfig.ts';
import { services } from '../../src/data/index.ts';

const SAMPLE_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <title>Kush Dental Clinic | Dentist &amp; Dental Clinic in Marathahalli, Bengaluru</title>
  <meta name="description" content="Precision dentistry, dental implants, root canals, and gentle family dental care at Kush Dental Clinic in Marathahalli, Bengaluru. Experienced dentists and modern care." />
  <meta name="robots" content="index, follow" />
  <meta property="og:title" content="Kush Dental Clinic | Dentist &amp; Dental Clinic in Marathahalli, Bengaluru" />
  <meta property="og:description" content="Precision dentistry, dental implants, root canals, and gentle family dental care at Kush Dental Clinic in Marathahalli, Bengaluru. Experienced dentists and modern care." />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Kush Dental Clinic" />
  <meta property="og:image" content="https://kushdental.in/images/doctor-hero.webp" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="Kush Dental Clinic | Dentist &amp; Dental Clinic in Marathahalli, Bengaluru" />
  <meta name="twitter:description" content="Precision dentistry, dental implants, root canals, and gentle family dental care at Kush Dental Clinic in Marathahalli, Bengaluru. Experienced dentists and modern care." />
  <meta name="twitter:image" content="https://kushdental.in/images/doctor-hero.webp" />
  <script type="module" crossorigin src="/assets/index-main.js"></script>
  <link rel="stylesheet" crossorigin href="/assets/index-style.css">
  <link rel="preload" href="/fonts/outfit-latin-variable.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/fonts/playfair-latin-variable.woff2" as="font" type="font/woff2" crossorigin>
  <!-- Preload Critical LCP Hero Clinic Background Asset (Responsive) -->
  <link rel="preload" as="image" type="image/webp" href="/images/hero-clinic-bg.webp" imagesrcset="/images/hero-clinic-bg-mobile.webp 640w, /images/hero-clinic-bg.webp 1200w" imagesizes="(max-width: 768px) 100vw, 60vw" fetchpriority="high">
</head>
<body>
  <div id="root"></div>
</body>
</html>`;

describe('Build-Time SEO Metadata Prerendering Engine', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prerender-test-'));
    fs.writeFileSync(path.join(tempDir, 'index.html'), SAMPLE_TEMPLATE, 'utf-8');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  // 1. All 20 existing canonical static routes + 404.html are generated
  it('1. Generates snapshots for all 20 existing canonical static routes', async () => {
    const result = await prerenderRoutes(tempDir, { fetchRemoteBlog: false });
    expect(result.errors).toEqual([]);
    expect(result.generatedRoutes).toHaveLength(21);
    expect(STATIC_CANONICAL_ROUTES).toHaveLength(20);

    for (const route of STATIC_CANONICAL_ROUTES) {
      expect(result.generatedRoutes).toContain(route);
      const filePath =
        route === '/'
          ? path.join(tempDir, 'index.html')
          : path.join(tempDir, route.slice(1), 'index.html');
      expect(fs.existsSync(filePath)).toBe(true);
    }
  });

  // 2. Each page has exactly one appropriate title, description and canonical
  it('2. Ensures each generated page has exactly one title, description, and canonical link', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });

    for (const route of STATIC_CANONICAL_ROUTES) {
      const filePath =
        route === '/'
          ? path.join(tempDir, 'index.html')
          : path.join(tempDir, route.slice(1), 'index.html');
      const html = fs.readFileSync(filePath, 'utf-8');

      const titleMatches = html.match(/<title>[\s\S]*?<\/title>/gi) || [];
      expect(titleMatches, `Route ${route} should have exactly 1 title tag`).toHaveLength(1);

      const descMatches = html.match(/<meta\s+[^>]*name=["']description["'][^>]*\/?>/gi) || [];
      expect(descMatches, `Route ${route} should have exactly 1 description meta tag`).toHaveLength(1);

      const canonicalMatches = html.match(/<link\s+[^>]*rel=["']canonical["'][^>]*\/?>/gi) || [];
      expect(canonicalMatches, `Route ${route} should have exactly 1 canonical link tag`).toHaveLength(1);
    }
  });

  // 3. Canonical URLs match the expected route and existing sitemap convention
  it('3. Canonical URLs adhere strictly to the sitemap convention (trailing slash only on apex)', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });

    // Apex root
    const rootHtml = fs.readFileSync(path.join(tempDir, 'index.html'), 'utf-8');
    expect(rootHtml).toContain('<link rel="canonical" href="https://kushdental.in/" />');

    // Subpages have NO trailing slash
    const subpages = STATIC_CANONICAL_ROUTES.filter((r) => r !== '/');
    for (const route of subpages) {
      const filePath = path.join(tempDir, route.slice(1), 'index.html');
      const html = fs.readFileSync(filePath, 'utf-8');
      const expectedCanonical = `https://kushdental.in${route}`;
      expect(html).toContain(`<link rel="canonical" href="${expectedCanonical}" />`);
      expect(html).not.toContain(`<link rel="canonical" href="${expectedCanonical}/" />`);
    }
  });

  // 4. Open Graph and Twitter metadata are present and correctly route-specific
  it('4. Open Graph and Twitter metadata are present and correctly route-specific', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });

    // Check /about
    const aboutHtml = fs.readFileSync(path.join(tempDir, 'about', 'index.html'), 'utf-8');
    expect(aboutHtml).toContain('<meta property="og:title" content="About Us | Kush Dental Clinic Marathahalli, Bengaluru" />');
    expect(aboutHtml).toContain('<meta property="og:url" content="https://kushdental.in/about" />');
    expect(aboutHtml).toContain('<meta property="og:image" content="https://kushdental.in/images/og/og-about.jpg" />');
    expect(aboutHtml).toContain('<meta property="og:image:secure_url" content="https://kushdental.in/images/og/og-about.jpg" />');
    expect(aboutHtml).toContain('<meta property="og:image:type" content="image/jpeg" />');
    expect(aboutHtml).toContain('<meta property="og:image:width" content="1200" />');
    expect(aboutHtml).toContain('<meta property="og:image:height" content="630" />');
    expect(aboutHtml).toContain('<meta name="robots" content="index, follow" />');
    expect(aboutHtml).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(aboutHtml).toContain('<meta name="twitter:title" content="About Us | Kush Dental Clinic Marathahalli, Bengaluru" />');

    // Check /book
    const bookHtml = fs.readFileSync(path.join(tempDir, 'book', 'index.html'), 'utf-8');
    expect(bookHtml).toContain('<meta property="og:title" content="Book an Appointment | Kush Dental Clinic" />');
    expect(bookHtml).toContain('<meta property="og:url" content="https://kushdental.in/book" />');
    expect(bookHtml).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(bookHtml).toContain('<meta name="twitter:title" content="Book an Appointment | Kush Dental Clinic" />');
  });

  // 5. The homepage canonical is not present on subpage snapshots
  it('5. The homepage canonical is not present on any subpage snapshots', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });

    const subpages = STATIC_CANONICAL_ROUTES.filter((r) => r !== '/');
    for (const route of subpages) {
      const filePath = path.join(tempDir, route.slice(1), 'index.html');
      const html = fs.readFileSync(filePath, 'utf-8');
      expect(html).not.toContain('<link rel="canonical" href="https://kushdental.in/" />');
      expect(html).not.toContain('<meta property="og:url" content="https://kushdental.in/" />');
    }
  });

  // 6. Service metadata and treatment schema are taken from the verified service registry
  it('6. Service metadata and treatment schema match the 12 verified service items in data registry', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });
    expect(services).toHaveLength(12);

    for (const service of services) {
      const filePath = path.join(tempDir, 'services', service.slug, 'index.html');
      expect(fs.existsSync(filePath), `Service file for ${service.slug} should exist`).toBe(true);
      const html = fs.readFileSync(filePath, 'utf-8');

      // Title & canonical
      const expectedTitle = SERVICE_SEO_DATA[service.slug]?.title || `${service.title} in Bengaluru | Kush Dental Clinic`;
      expect(html).toContain(`<title>${escapeHtml(expectedTitle)}</title>`);
      expect(html).toContain(`<link rel="canonical" href="https://kushdental.in/services/${service.slug}" />`);
      expect(html).toContain('<meta name="robots" content="index, follow" />');

      // Extract JSON-LD
      const jsonMatch = html.match(/<script\s+[^>]*id=["']kush-schema-jsonld["'][^>]*>([\s\S]*?)<\/script>/i);
      expect(jsonMatch).not.toBeNull();
      const parsed = JSON.parse(jsonMatch![1]);
      const schema = Array.isArray(parsed) ? parsed[0] : parsed;

      expect(schema['@context']).toBe('https://schema.org');
      expect(schema['@type']).toBe('MedicalProcedure');
      expect(schema.name).toBe(service.title);
      expect(schema.url).toBe(`https://kushdental.in/services/${service.slug}`);
      expect(schema.howPerformed).toBe(service.categoryLabel);
      expect(schema.performer['@type']).toBe('Dentist');
      expect(schema.performer['@id']).toBe('https://kushdental.in/#clinic');
      if (Array.isArray(parsed)) {
        expect(parsed[1]['@type']).toBe('BreadcrumbList');
      }
    }
  });

  // 7. Blog-post metadata is generated only for eligible published records
  it('7. Generates route snapshots only for eligible published blog posts (using fixtures)', async () => {
    const fixtures: BlogPostInput[] = [
      {
        title: 'Guide to Dental Implants in Bangalore',
        slug: 'guide-to-dental-implants',
        excerpt: 'Complete guide to permanent tooth replacement with titanium implants.',
        coverImage: '/images/doctor-hero.webp',
        publishedAt: '2026-03-01T10:00:00Z',
        updatedAt: '2026-03-02T10:00:00Z',
        status: 'published'
      },
      {
        title: 'Draft Article Not For Public',
        slug: 'draft-internal-note',
        excerpt: 'Internal draft notes',
        status: 'draft'
      },
      {
        title: 'Archived Post',
        slug: 'archived-post',
        status: 'archived'
      }
    ];

    const result = await prerenderRoutes(tempDir, {
      blogPosts: fixtures,
      fetchRemoteBlog: false
    });

    expect(result.generatedRoutes).toContain('/blog/guide-to-dental-implants');
    expect(result.generatedRoutes).not.toContain('/blog/draft-internal-note');
    expect(result.generatedRoutes).not.toContain('/blog/archived-post');

    const publishedFilePath = path.join(tempDir, 'blog', 'guide-to-dental-implants', 'index.html');
    expect(fs.existsSync(publishedFilePath)).toBe(true);

    const draftFilePath = path.join(tempDir, 'blog', 'draft-internal-note', 'index.html');
    expect(fs.existsSync(draftFilePath)).toBe(false);

    const publishedHtml = fs.readFileSync(publishedFilePath, 'utf-8');
    expect(publishedHtml).toContain('<title>Guide to Dental Implants in Bangalore | Kush Dental Clinic</title>');
    expect(publishedHtml).toContain('<link rel="canonical" href="https://kushdental.in/blog/guide-to-dental-implants" />');

    const jsonMatch = publishedHtml.match(/<script\s+[^>]*id=["']kush-schema-jsonld["'][^>]*>([\s\S]*?)<\/script>/i);
    expect(jsonMatch).not.toBeNull();
    const parsed = JSON.parse(jsonMatch![1]);
    const schema = Array.isArray(parsed) ? parsed[0] : parsed;
    expect(schema['@type']).toBe('BlogPosting');
    expect(schema.headline).toBe('Guide to Dental Implants in Bangalore');
    expect(schema.datePublished).toBe('2026-03-01T10:00:00Z');
    if (Array.isArray(parsed)) {
      expect(parsed[1]['@type']).toBe('BreadcrumbList');
    }
  });

  // 8. Empty article lists and optional API failures do not fabricate articles or break static-page generation
  it('8. Empty article lists or API failures do not fabricate articles or break static-page generation', async () => {
    // Test with empty array
    const emptyResult = await prerenderRoutes(tempDir, {
      blogPosts: [],
      fetchRemoteBlog: false
    });
    expect(emptyResult.generatedRoutes).toHaveLength(21);
    expect(emptyResult.errors).toHaveLength(0);

    // Test with API pointing to non-existent endpoint
    const failedApiResult = await prerenderRoutes(tempDir, {
      fetchRemoteBlog: true,
      apiBaseUrl: 'http://127.0.0.1:54321', // Unreachable port
      logger: { log: () => {}, warn: () => {}, error: () => {} }
    });
    expect(failedApiResult.generatedRoutes).toHaveLength(21);
    expect(failedApiResult.errors).toHaveLength(0);
  });

  // 9. JSON-LD parses as valid JSON and contains no unsafe script-breaking sequence
  it('9. All generated JSON-LD scripts are valid JSON and safely escape closing tags', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });

    for (const route of STATIC_CANONICAL_ROUTES) {
      const filePath =
        route === '/'
          ? path.join(tempDir, 'index.html')
          : path.join(tempDir, route.slice(1), 'index.html');
      const html = fs.readFileSync(filePath, 'utf-8');
      const jsonMatch = html.match(/<script\s+[^>]*id=["']kush-schema-jsonld["'][^>]*>([\s\S]*?)<\/script>/i);

      if (jsonMatch) {
        // Raw content must not have unescaped '</script'
        expect(jsonMatch[1]).not.toContain('</script>');
        // Must parse as valid JSON
        expect(() => JSON.parse(jsonMatch[1])).not.toThrow();
      }
    }

    // Explicit test for XSS / script escaping in JSON-LD
    const dangerousMeta = {
      title: 'Harmless Title',
      canonicalPath: '/test-xss',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: '</script><script>alert("XSS")</script>'
      }
    };
    const injected = injectMetadataIntoHtml(SAMPLE_TEMPLATE, dangerousMeta);
    expect(injected).not.toContain('</script><script>alert("XSS")</script>');
    expect(injected).toContain('\\u003c/script>\\u003cscript>alert(\\"XSS\\")\\u003c/script>');
    const match = injected.match(/<script\s+[^>]*id=["']kush-schema-jsonld["'][^>]*>([\s\S]*?)<\/script>/i);
    expect(match).not.toBeNull();
    const parsed = JSON.parse(match![1]);
    expect(parsed.name).toBe('</script><script>alert("XSS")</script>');
  });

  // 10. HTML attribute values and metadata containing special characters are escaped correctly
  it('10. HTML attribute values containing special characters are escaped correctly', () => {
    const escaped = escapeHtml(`"Dentistry" & 'Implants' <Bangalore>`);
    expect(escaped).toBe('&quot;Dentistry&quot; &amp; &#39;Implants&#39; &lt;Bangalore&gt;');

    const specialMeta = {
      title: `Kush Dental Clinic | "Precision" & 'Care'`,
      description: `Treatments < 100% painless > & safe "guaranteed"`,
      canonicalPath: '/services/smile-design'
    };
    const rendered = injectMetadataIntoHtml(SAMPLE_TEMPLATE, specialMeta);
    expect(rendered).toContain('<title>Kush Dental Clinic | &quot;Precision&quot; &amp; &#39;Care&#39;</title>');
    expect(rendered).toContain('<meta name="description" content="Treatments &lt; 100% painless &gt; &amp; safe &quot;guaranteed&quot;" />');
  });

  // 11. Image URLs use the canonical HTTPS host and existing assets
  it('11. Image URLs use canonical HTTPS origin and properly encode special characters/spaces', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });

    // Treatment with space in image filename
    const implantsHtml = fs.readFileSync(path.join(tempDir, 'services', 'dental-implants', 'index.html'), 'utf-8');
    expect(implantsHtml).toContain('https://kushdental.in/images/services/dental%20implants.webp');
    expect(implantsHtml).not.toContain('https://kushdental.in/images/services/dental implants.webp');

    // Homepage image
    const homeHtml = fs.readFileSync(path.join(tempDir, 'index.html'), 'utf-8');
    expect(homeHtml).toContain('https://kushdental.in/images/doctor-hero.webp');
  });

  // 12. The build does not create duplicate route outputs or stale pages after a second run
  it('12. Prerender operation is idempotent and produces deterministic output without duplicate tags', async () => {
    // Run 1
    const run1 = await prerenderRoutes(tempDir, { fetchRemoteBlog: false });
    expect(run1.generatedRoutes).toHaveLength(21);

    const aboutHtmlRun1 = fs.readFileSync(path.join(tempDir, 'about', 'index.html'), 'utf-8');
    const rootHtmlRun1 = fs.readFileSync(path.join(tempDir, 'index.html'), 'utf-8');

    // Run 2 immediately on the same directory
    const run2 = await prerenderRoutes(tempDir, { fetchRemoteBlog: false });
    expect(run2.generatedRoutes).toHaveLength(21);

    const aboutHtmlRun2 = fs.readFileSync(path.join(tempDir, 'about', 'index.html'), 'utf-8');
    const rootHtmlRun2 = fs.readFileSync(path.join(tempDir, 'index.html'), 'utf-8');

    expect(aboutHtmlRun2).toBe(aboutHtmlRun1);
    expect(rootHtmlRun2).toBe(rootHtmlRun1);

    // Verify tag counts still exactly 1
    const canonicalMatches = aboutHtmlRun2.match(/<link\s+[^>]*rel=["']canonical["'][^>]*\/?>/gi) || [];
    expect(canonicalMatches).toHaveLength(1);
    const titleMatches = aboutHtmlRun2.match(/<title>[\s\S]*?<\/title>/gi) || [];
    expect(titleMatches).toHaveLength(1);
  });

  // 13. JavaScript and CSS asset references resolve correctly from nested route paths
  it('13. Asset references resolve via absolute root paths (/assets/...) in all nested route snapshots', async () => {
    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });

    const nestedPaths = [
      path.join(tempDir, 'index.html'),
      path.join(tempDir, 'about', 'index.html'),
      path.join(tempDir, 'services', 'dental-implants', 'index.html')
    ];

    for (const p of nestedPaths) {
      const html = fs.readFileSync(p, 'utf-8');
      expect(html).toContain('src="/assets/index-main.js"');
      expect(html).toContain('href="/assets/index-style.css"');
      expect(html).not.toContain('src="./assets/');
      expect(html).not.toContain('href="../assets/');
    }
  });

  // 14. Unsupported routes do not accidentally receive incorrect route-specific canonicals
  it('14. Unsupported and invalid routes return undefined and do not receive bogus canonicals', () => {
    expect(getRouteMetadata('/non-existent-page')).toBeUndefined();
    expect(getRouteMetadata('/staff/appointments')).toBeUndefined();
    expect(getRouteMetadata('/services/unknown-dental-procedure')).toBeUndefined();
    expect(getRouteMetadata('/api/v1/public/sitemap.xml')).toBeUndefined();
  });

  // 15. Generates dist/sitemap.xml containing public canonical static routes (excluding /book) by default
  it('15. Generates dist/sitemap.xml containing public canonical static routes (excluding /book) by default', async () => {
    const directXml = buildSitemapXml();
    expect(directXml).toContain('<loc>https://kushdental.in/</loc>');

    await prerenderRoutes(tempDir, { fetchRemoteBlog: false });
    const sitemapPath = path.join(tempDir, 'sitemap.xml');
    expect(fs.existsSync(sitemapPath)).toBe(true);

    const sitemapContent = fs.readFileSync(sitemapPath, 'utf-8');
    expect(sitemapContent).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(sitemapContent).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');

    for (const route of SITEMAP_PUBLIC_ROUTES) {
      const loc = route === '/' ? 'https://kushdental.in/' : `https://kushdental.in${route}`;
      expect(sitemapContent).toContain(`<loc>${loc}</loc>`);
    }

    // Gated/authenticated booking route must be excluded from sitemap
    expect(sitemapContent).not.toContain('<loc>https://kushdental.in/book</loc>');
  });

  // 16. Includes published blog articles in dist/sitemap.xml with canonical URLs and valid ISO <lastmod>
  it('16. Automatically includes published blog articles in dist/sitemap.xml with canonical URLs and valid lastmod', async () => {
    const samplePosts: BlogPostInput[] = [
      {
        title: 'Complete Guide to Dental Implants',
        slug: 'complete-guide-to-dental-implants',
        excerpt: 'Everything you need to know about dental implants in Bangalore.',
        status: 'PUBLISHED',
        publishedAt: '2026-10-10T12:00:00Z',
        updatedAt: '2026-10-15T08:30:00Z'
      },
      {
        title: 'Draft Post That Should Not Appear',
        slug: 'draft-post-not-in-sitemap',
        status: 'DRAFT',
      }
    ];

    await prerenderRoutes(tempDir, { fetchRemoteBlog: false, blogPosts: samplePosts });
    const sitemapPath = path.join(tempDir, 'sitemap.xml');
    const sitemapContent = fs.readFileSync(sitemapPath, 'utf-8');

    // Published post must appear
    expect(sitemapContent).toContain('<loc>https://kushdental.in/blog/complete-guide-to-dental-implants</loc>');
    expect(sitemapContent).toContain('<lastmod>2026-10-15T08:30:00Z</lastmod>');

    // Draft post must NOT appear
    expect(sitemapContent).not.toContain('draft-post-not-in-sitemap');
  });

  // 17. Phase 4B: Route-Specific LCP Hero Image Discovery & Erroneous Preload Stripping
  it('17. Injects route-specific LCP hero image preload and strips default homepage preload on subpages', async () => {
    const samplePosts: BlogPostInput[] = [
      {
        title: 'Guide to Dental Implants',
        slug: 'guide-to-dental-implants',
        coverImage: 'https://images.unsplash.com/photo-custom?w=800',
        status: 'published'
      }
    ];

    await prerenderRoutes(tempDir, { fetchRemoteBlog: false, blogPosts: samplePosts });

    // 1. Homepage keeps the responsive hero-clinic-bg preload
    const rootHtml = fs.readFileSync(path.join(tempDir, 'index.html'), 'utf-8');
    expect(rootHtml).toContain('href="/images/hero-clinic-bg.webp"');
    expect(rootHtml).toContain('imagesrcset="/images/hero-clinic-bg-mobile.webp 640w, /images/hero-clinic-bg.webp 1200w"');
    expect(rootHtml).toContain('imagesizes="(max-width: 768px) 100vw, 60vw"');
    expect(rootHtml).toContain('fetchpriority="high"');

    // 2. /about injects doctor-amit-kumar.webp and strips hero-clinic-bg.webp
    const aboutHtml = fs.readFileSync(path.join(tempDir, 'about', 'index.html'), 'utf-8');
    expect(aboutHtml).toContain('<link rel="preload" as="image" href="/images/doctor-amit-kumar.webp" type="image/webp" fetchpriority="high">');
    expect(aboutHtml).not.toContain('hero-clinic-bg');

    // 3. /services injects unsplash hero image and strips hero-clinic-bg.webp
    const servicesHtml = fs.readFileSync(path.join(tempDir, 'services', 'index.html'), 'utf-8');
    expect(servicesHtml).toContain('<link rel="preload" as="image" href="https://images.unsplash.com/photo-1629909613654-28e377c37b09?q=80&amp;w=1400&amp;auto=format&amp;fit=crop" fetchpriority="high">');
    expect(servicesHtml).not.toContain('hero-clinic-bg');

    // 4. /blog has text LCP: strips hero-clinic-bg.webp and has NO image preload
    const blogHtml = fs.readFileSync(path.join(tempDir, 'blog', 'index.html'), 'utf-8');
    expect(blogHtml).not.toContain('hero-clinic-bg');
    expect(blogHtml).not.toMatch(/<link\s+[^>]*as=["']image["']/i);

    // 5. /services/dental-implants has text LCP on mobile: strips hero-clinic-bg.webp and has NO image preload
    const serviceDetailHtml = fs.readFileSync(path.join(tempDir, 'services', 'dental-implants', 'index.html'), 'utf-8');
    expect(serviceDetailHtml).not.toContain('hero-clinic-bg');
    expect(serviceDetailHtml).not.toMatch(/<link\s+[^>]*as=["']image["']/i);

    // 6. /blog/:slug injects article cover image preload and strips hero-clinic-bg.webp
    const blogDetailHtml = fs.readFileSync(path.join(tempDir, 'blog', 'guide-to-dental-implants', 'index.html'), 'utf-8');
    expect(blogDetailHtml).toContain('<link rel="preload" as="image" href="https://images.unsplash.com/photo-custom?w=800" fetchpriority="high">');
    expect(blogDetailHtml).not.toContain('hero-clinic-bg');
  });

  // 18. Phase 2 Semantic HTML Body Prerendering into <div id="root">
  it('18. Injects rich semantic body HTML, page-specific H1, and crawlable links into #root for all routes', async () => {
    const samplePost: BlogPostInput = {
      title: 'Guide to Dental Implants in 2026',
      slug: 'guide-to-dental-implants',
      excerpt: 'Comprehensive clinical guide to modern titanium implant placement.',
      content: '## Understanding Dental Implants\nDental implants provide permanent tooth restoration.\n- Sub-millimeter guided surgery\n- Prevents bone loss',
      status: 'PUBLISHED'
    };

    await prerenderRoutes(tempDir, { fetchRemoteBlog: false, blogPosts: [samplePost] });

    // Check homepage
    const homeHtml = fs.readFileSync(path.join(tempDir, 'index.html'), 'utf-8');
    const homeRootMatch = homeHtml.match(/<div id=["']root["']>([\s\S]*?)<\/div>\s*(?:<script|<\/body)/i);
    expect(homeRootMatch).not.toBeNull();
    const homeRoot = homeRootMatch![1];
    expect(homeRoot).toContain('<h1');
    expect(homeRoot).toContain('Excellence in Every');
    expect(homeRoot).toContain('<header');
    expect(homeRoot).toContain('<footer');
    expect(homeRoot).toContain('href="/about"');
    expect(homeRoot).toContain('href="/services"');
    expect(homeRoot).toContain('href="/services/dental-implants"');
    expect(homeRoot.length).toBeGreaterThan(1500);

    // Check /about
    const aboutHtml = fs.readFileSync(path.join(tempDir, 'about', 'index.html'), 'utf-8');
    const aboutRoot = aboutHtml.match(/<div id=["']root["']>([\s\S]*?)<\/div>\s*(?:<script|<\/body)/i)![1];
    expect(aboutRoot).toContain('<h1');
    expect(aboutRoot).toContain('Modern Dentistry,');
    expect(aboutRoot).toContain('Dr. Amit Kumar');
    expect(aboutRoot.length).toBeGreaterThan(1500);

    // Check /services
    const servicesHtml = fs.readFileSync(path.join(tempDir, 'services', 'index.html'), 'utf-8');
    const servicesRoot = servicesHtml.match(/<div id=["']root["']>([\s\S]*?)<\/div>\s*(?:<script|<\/body)/i)![1];
    expect(servicesRoot).toContain('<h1');
    expect(servicesRoot).toContain('Artistry in Dentistry.');
    expect(servicesRoot).toContain('href="/services/dental-implants"');
    expect(servicesRoot).toContain('href="/services/geriatric-dental-care"');
    expect(servicesRoot.length).toBeGreaterThan(2500);

    // Check /services/dental-implants
    const implantHtml = fs.readFileSync(path.join(tempDir, 'services', 'dental-implants', 'index.html'), 'utf-8');
    const implantRoot = implantHtml.match(/<div id=["']root["']>([\s\S]*?)<\/div>\s*(?:<script|<\/body)/i)![1];
    expect(implantRoot).toContain('<h1');
    expect(implantRoot).toContain('Dental Implants');
    expect(implantRoot).toContain('Clinical Benefits');
    expect(implantRoot.length).toBeGreaterThan(1500);

    // Check blog post snapshot
    const blogPostHtml = fs.readFileSync(path.join(tempDir, 'blog', 'guide-to-dental-implants', 'index.html'), 'utf-8');
    const blogPostRoot = blogPostHtml.match(/<div id=["']root["']>([\s\S]*?)<\/div>\s*(?:<script|<\/body)/i)![1];
    expect(blogPostRoot).toContain('<h1');
    expect(blogPostRoot).toContain('Guide to Dental Implants in 2026');
    expect(blogPostRoot).toContain('<h2>Understanding Dental Implants</h2>');
    expect(blogPostRoot).toContain('<li>Sub-millimeter guided surgery</li>');
    expect(blogPostRoot.length).toBeGreaterThan(1500);
  });

  // 19. Exclusion of permanently redirected blog slugs
  it('19. Strictly excludes permanently redirected blog slugs from sitemap.xml and prerender routes', async () => {
    const postsWithRedirected: BlogPostInput[] = [
      {
        title: 'Dental Implants Strategic Playbook',
        slug: 'dental-implants-the-ultimate-strategic-playbook-for-2026',
        status: 'PUBLISHED'
      },
      {
        title: 'Live Test Cleaning',
        slug: 'live-test-cleaning-783483',
        status: 'PUBLISHED'
      },
      {
        title: 'Valid Published Post',
        slug: 'valid-published-post',
        status: 'PUBLISHED'
      }
    ];

    const sitemapXml = buildSitemapXml(postsWithRedirected);
    expect(sitemapXml).not.toContain('dental-implants-the-ultimate-strategic-playbook-for-2026');
    expect(sitemapXml).not.toContain('live-test-cleaning-783483');
    expect(sitemapXml).toContain('valid-published-post');

    const result = await prerenderRoutes(tempDir, { fetchRemoteBlog: false, blogPosts: postsWithRedirected });
    expect(result.generatedRoutes).not.toContain('/blog/dental-implants-the-ultimate-strategic-playbook-for-2026');
    expect(result.generatedRoutes).not.toContain('/blog/live-test-cleaning-783483');
    expect(result.generatedRoutes).toContain('/blog/valid-published-post');
  });
});

