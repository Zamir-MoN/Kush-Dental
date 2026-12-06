import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, renderHook, cleanup } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { 
  useDocumentHead, 
  buildCanonicalUrl, 
  buildAbsoluteImageUrl, 
  CANONICAL_ORIGIN,
  type DocumentHeadOptions 
} from '../useDocumentHead';
import { Home } from '../../pages/Home';
import { About } from '../../pages/About';
import { Services } from '../../pages/Services';
import { ServiceDetail } from '../../pages/ServiceDetail';
import { Blog } from '../../pages/Blog';
import { BlogPostDetail } from '../../pages/BlogPostDetail';
import { PrivacyPolicy } from '../../pages/PrivacyPolicy';
import { TermsOfService } from '../../pages/TermsOfService';
import { Booking } from '../../pages/Booking';
import { UrgentVisit } from '../../pages/UrgentVisit';
import * as apiClientModule from '../../lib/apiClient';

vi.hoisted(() => {
  class MockIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  Object.defineProperty(window, 'IntersectionObserver', {
    writable: true,
    configurable: true,
    value: MockIntersectionObserver,
  });

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

vi.mock('../useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
  useGsapStagger: vi.fn(),
  useCounter: vi.fn(),
}));

vi.mock('../../components/ui/SmoothScroll', () => ({
  useLenis: () => ({
    scrollTo: vi.fn(),
  }),
  SmoothScroll: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe('useDocumentHead Utility Functions', () => {
  it('buildCanonicalUrl enforces HTTPS apex domain and normalizes paths', () => {
    expect(CANONICAL_ORIGIN).toBe('https://kushdental.in');

    // Root paths must have trailing slash
    expect(buildCanonicalUrl('/')).toBe('https://kushdental.in/');
    expect(buildCanonicalUrl('')).toBe('https://kushdental.in/');
    expect(buildCanonicalUrl(undefined)).toBe('https://kushdental.in/');

    // Subpaths must not have trailing slash (conforming to 20 sitemap URLs)
    expect(buildCanonicalUrl('/about')).toBe('https://kushdental.in/about');
    expect(buildCanonicalUrl('about')).toBe('https://kushdental.in/about');
    expect(buildCanonicalUrl('/about/')).toBe('https://kushdental.in/about');
    expect(buildCanonicalUrl('/services/dental-implants')).toBe('https://kushdental.in/services/dental-implants');
    expect(buildCanonicalUrl('/services/dental-implants/')).toBe('https://kushdental.in/services/dental-implants');

    // Strips query parameters and hashes
    expect(buildCanonicalUrl('/services/dental-implants?utm_source=google&gclid=xyz')).toBe('https://kushdental.in/services/dental-implants');
    expect(buildCanonicalUrl('/blog/smile-design#faq')).toBe('https://kushdental.in/blog/smile-design');
    expect(buildCanonicalUrl('/book?step=2#section')).toBe('https://kushdental.in/book');
  });

  it('buildAbsoluteImageUrl generates valid canonical HTTPS URLs and encodes special characters', () => {
    expect(buildAbsoluteImageUrl(undefined)).toBeUndefined();
    expect(buildAbsoluteImageUrl('/images/doctor-hero.webp')).toBe('https://kushdental.in/images/doctor-hero.webp');
    expect(buildAbsoluteImageUrl('images/doctor-amit-kumar.webp')).toBe('https://kushdental.in/images/doctor-amit-kumar.webp');
    
    // Spaces encoded properly
    expect(buildAbsoluteImageUrl('/images/services/dental implants.webp')).toBe('https://kushdental.in/images/services/dental%20implants.webp');
    
    // Existing absolute HTTPS URLs preserved
    expect(buildAbsoluteImageUrl('https://external.cdn/image.jpg')).toBe('https://external.cdn/image.jpg');
  });
});

describe('useDocumentHead React Hook', () => {
  beforeEach(() => {
    document.title = '';
    // Clear head elements created in tests
    document.head.querySelectorAll('meta, link[rel="canonical"], script#kush-schema-jsonld').forEach(el => el.remove());
  });

  afterEach(() => {
    cleanup();
  });

  it('sets and updates document.title and meta description', () => {
    const { rerender } = renderHook((props) => useDocumentHead(props), {
      initialProps: {
        title: 'Initial Title',
        description: 'Initial Description'
      }
    });

    expect(document.title).toBe('Initial Title');
    const descMeta = document.head.querySelector('meta[name="description"]');
    expect(descMeta).not.toBeNull();
    expect(descMeta?.getAttribute('content')).toBe('Initial Description');

    rerender({
      title: 'Updated Title',
      description: 'Updated Description'
    });

    expect(document.title).toBe('Updated Title');
    expect(descMeta?.getAttribute('content')).toBe('Updated Description');
  });

  it('creates exactly one canonical link element and updates it on route change', () => {
    const { rerender } = renderHook((props) => useDocumentHead(props), {
      initialProps: {
        canonicalPath: '/about'
      }
    });

    const canonicalLinks = document.head.querySelectorAll('link[rel="canonical"]');
    expect(canonicalLinks.length).toBe(1);
    expect(canonicalLinks[0].getAttribute('href')).toBe('https://kushdental.in/about');

    // Rerender with a new path
    rerender({ canonicalPath: '/services/smile-design' });

    const updatedLinks = document.head.querySelectorAll('link[rel="canonical"]');
    expect(updatedLinks.length).toBe(1);
    expect(updatedLinks[0].getAttribute('href')).toBe('https://kushdental.in/services/smile-design');
  });

  it('manages Open Graph and Twitter Card tags without creating duplicates', () => {
    const initialProps: DocumentHeadOptions = {
      title: 'OG Test Title',
      description: 'OG Test Description',
      canonicalPath: '/services',
      ogImage: '/images/services/dental implants.webp',
      ogType: 'website',
      twitterCard: 'summary_large_image'
    };

    const { rerender } = renderHook<void, DocumentHeadOptions>((props) => useDocumentHead(props), {
      initialProps
    });

    expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe('OG Test Title');
    expect(document.head.querySelector('meta[property="og:description"]')?.getAttribute('content')).toBe('OG Test Description');
    expect(document.head.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe('website');
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://kushdental.in/services');
    expect(document.head.querySelector('meta[property="og:site_name"]')?.getAttribute('content')).toBe('Kush Dental Clinic');
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://kushdental.in/images/services/dental%20implants.webp');

    expect(document.head.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe('summary_large_image');
    expect(document.head.querySelector('meta[name="twitter:title"]')?.getAttribute('content')).toBe('OG Test Title');
    expect(document.head.querySelector('meta[name="twitter:image"]')?.getAttribute('content')).toBe('https://kushdental.in/images/services/dental%20implants.webp');

    // Verify there are no duplicate meta tags
    expect(document.head.querySelectorAll('meta[property="og:title"]').length).toBe(1);
    expect(document.head.querySelectorAll('meta[name="twitter:card"]').length).toBe(1);

    // Rerender with ogImage cleared
    rerender({
      title: 'OG Test Title',
      description: 'OG Test Description',
      canonicalPath: '/services',
      ogImage: undefined,
      ogType: 'website',
      twitterCard: 'summary_large_image'
    });

    // og:image must be removed
    expect(document.head.querySelector('meta[property="og:image"]')).toBeNull();
  });

  it('injects, updates, and cleans up JSON-LD structured data with safe escaping', () => {
    const testSchema = {
      '@context': 'https://schema.org',
      '@type': 'Dentist',
      name: 'Kush Dental Clinic <test script injection>'
    };

    const initialSchemaProps: DocumentHeadOptions = {
      jsonLd: testSchema
    };

    const { rerender, unmount } = renderHook<void, DocumentHeadOptions>((props) => useDocumentHead(props), {
      initialProps: initialSchemaProps
    });

    const scriptEl = document.head.querySelector('script#kush-schema-jsonld') as HTMLScriptElement;
    expect(scriptEl).not.toBeNull();
    expect(scriptEl.getAttribute('type')).toBe('application/ld+json');
    // Escaped < to \u003c for XSS security
    expect(scriptEl.textContent).toContain('\\u003ctest script injection>');

    // Rerender with null schema removes script
    rerender({ jsonLd: null });
    expect(document.head.querySelector('script#kush-schema-jsonld')).toBeNull();

    // Rerender with schema and then unmount
    rerender({ jsonLd: testSchema });
    expect(document.head.querySelector('script#kush-schema-jsonld')).not.toBeNull();
    unmount();
    expect(document.head.querySelector('script#kush-schema-jsonld')).toBeNull();
  });

  it('cleans up canonical link on unmount', () => {
    const { unmount } = renderHook(() => useDocumentHead({
      canonicalPath: '/urgent-visit'
    }));

    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/urgent-visit');
    unmount();
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
  });
});

describe('Page-Level Metadata Integration', () => {
  beforeEach(() => {
    document.title = '';
    document.head.querySelectorAll('meta, link[rel="canonical"], script#kush-schema-jsonld').forEach(el => el.remove());
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders correct metadata and LocalBusiness Dentist schema on Home page', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Home />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Dentist in Marathahalli, Bengaluru | Kush Dental Clinic');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://kushdental.in/');
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://kushdental.in/images/og/og-home.jpg');
    expect(document.head.querySelector('meta[property="og:image:secure_url"]')?.getAttribute('content')).toBe('https://kushdental.in/images/og/og-home.jpg');
    expect(document.head.querySelector('meta[property="og:image:width"]')?.getAttribute('content')).toBe('1200');
    expect(document.head.querySelector('meta[property="og:image:height"]')?.getAttribute('content')).toBe('630');

    const schemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(schemaEl).not.toBeNull();
    const schema = JSON.parse(schemaEl!.textContent!);
    expect(schema['@type']).toBe('Dentist');
    expect(schema['@id']).toBe('https://kushdental.in/#clinic');
    expect(schema.telephone).toBe('+919341131921');
    expect(schema.address.streetAddress).toBe('1st Floor, 522, near Ironhill Restaurant, Kaveri Layout, Marathahalli Village');
    expect(schema.address.addressLocality).toBe('Bengaluru');
    expect(schema.address.addressRegion).toBe('Karnataka');
    expect(schema.address.postalCode).toBe('560037');
    // Verified: No fake ratings or fake reviews
    expect(schema.aggregateRating).toBeUndefined();
    expect(schema.review).toBeUndefined();
  });

  it('renders correct metadata and AboutPage schema on About page', () => {
    render(
      <MemoryRouter initialEntries={['/about']}>
        <Routes>
          <Route path="/about" element={<About />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('About Us | Kush Dental Clinic Marathahalli, Bengaluru');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/about');
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://kushdental.in/images/og/og-about.jpg');
    expect(document.head.querySelector('meta[property="og:image:secure_url"]')?.getAttribute('content')).toBe('https://kushdental.in/images/og/og-about.jpg');
    expect(document.head.querySelector('meta[property="og:image:width"]')?.getAttribute('content')).toBe('1200');
    expect(document.head.querySelector('meta[property="og:image:height"]')?.getAttribute('content')).toBe('630');

    const schemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(schemaEl).not.toBeNull();
    const parsed = JSON.parse(schemaEl!.textContent!);
    const schema = Array.isArray(parsed) ? parsed[0] : parsed;
    expect(schema['@type']).toBe('AboutPage');
    expect(schema.mainEntity['@type']).toBe('Dentist');
  });

  it('renders correct metadata and MedicalWebPage schema on Services page', () => {
    render(
      <MemoryRouter initialEntries={['/services']}>
        <Routes>
          <Route path="/services" element={<Services />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Dental Services & Treatments in Bengaluru | Kush Dental Clinic');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/services');
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://kushdental.in/images/og/og-services.jpg');
    expect(document.head.querySelector('meta[property="og:image:secure_url"]')?.getAttribute('content')).toBe('https://kushdental.in/images/og/og-services.jpg');
    expect(document.head.querySelector('meta[property="og:image:width"]')?.getAttribute('content')).toBe('1200');
    expect(document.head.querySelector('meta[property="og:image:height"]')?.getAttribute('content')).toBe('630');

    const schemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(schemaEl).not.toBeNull();
    const parsed = JSON.parse(schemaEl!.textContent!);
    const schema = Array.isArray(parsed) ? parsed[0] : parsed;
    expect(schema['@type']).toBe('MedicalWebPage');
  });

  it('renders treatment metadata and MedicalProcedure schema on valid ServiceDetail page', () => {
    render(
      <MemoryRouter initialEntries={['/services/dental-implants']}>
        <Routes>
          <Route path="/services/:slug" element={<ServiceDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Dental Implants in Marathahalli | Kush Dental Clinic');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/services/dental-implants');
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://kushdental.in/images/og/og-dental-implants.jpg');

    const schemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(schemaEl).not.toBeNull();
    const parsed = JSON.parse(schemaEl!.textContent!);
    const schema = Array.isArray(parsed) ? parsed[0] : parsed;
    expect(schema['@type']).toBe('MedicalProcedure');
    expect(schema.name).toBe('Dental Implants');
    expect(schema.performer['@type']).toBe('Dentist');
  });

  it('renders Treatment Not Found metadata and no canonical/schema on invalid ServiceDetail page', () => {
    render(
      <MemoryRouter initialEntries={['/services/unknown-slug']}>
        <Routes>
          <Route path="/services/:slug" element={<ServiceDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Treatment Not Found | Kush Dental Clinic');
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.querySelector('script#kush-schema-jsonld')).toBeNull();
  });

  it('renders correct metadata and CollectionPage schema on Blog catalog page', () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/blog']}>
        <Routes>
          <Route path="/blog" element={<Blog />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Dental Journal & Oral Health Insights | Kush Dental Clinic');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/blog');
    const schemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(schemaEl).not.toBeNull();
    const parsed = JSON.parse(schemaEl!.textContent!);
    const schema = Array.isArray(parsed) ? parsed[0] : parsed;
    expect(schema['@type']).toBe('CollectionPage');
  });

  it('renders BlogPosting schema when article successfully loads on BlogPostDetail', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce({
      id: '123e4567-e89b-12d3-a456-426614174000',
      title: 'Precision Dental Implants Guide',
      slug: 'precision-dental-implants-guide',
      excerpt: 'Everything you need to know about guided titanium implants.',
      content: 'Clinical body content',
      coverImage: 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95',
      publishedAt: '2026-10-01T10:00:00Z',
      updatedAt: '2026-10-02T10:00:00Z',
      status: 'PUBLISHED'
    });

    render(
      <MemoryRouter initialEntries={['/blog/precision-dental-implants-guide']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    // After resolving
    await vi.waitFor(() => {
      expect(document.title).toBe('Precision Dental Implants Guide | Kush Dental Clinic');
    });

    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/blog/precision-dental-implants-guide');
    expect(document.head.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe('article');

    const schemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(schemaEl).not.toBeNull();
    const parsed = JSON.parse(schemaEl!.textContent!);
    const schema = Array.isArray(parsed) ? parsed[0] : parsed;
    expect(schema['@type']).toBe('BlogPosting');
    expect(schema.headline).toBe('Precision Dental Implants Guide');
    expect(schema.datePublished).toBe('2026-10-01T10:00:00Z');
  });

  it('renders Post Not Found and clears canonical/schema when blog article fails to load', async () => {
    const notFoundError = new Error('404 Not Found') as any;
    notFoundError.status = 404;
    vi.spyOn(apiClientModule, 'apiClient').mockRejectedValueOnce(notFoundError);

    render(
      <MemoryRouter initialEntries={['/blog/non-existent-article']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await vi.waitFor(() => {
      expect(document.title).toBe('Post Not Found | Kush Dental Clinic');
    });

    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.querySelector('script#kush-schema-jsonld')).toBeNull();
  });

  it('renders correct legal metadata on PrivacyPolicy and TermsOfService', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/privacy-policy']}>
        <Routes>
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Patient Privacy Policy | Kush Dental Clinic Bengaluru');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/privacy-policy');
    const privacySchemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(privacySchemaEl).not.toBeNull();
    const parsedPrivacy = JSON.parse(privacySchemaEl!.textContent!);
    const privacySchema = Array.isArray(parsedPrivacy) ? parsedPrivacy[0] : parsedPrivacy;
    expect(privacySchema['@type']).toBe('WebPage');

    unmount();

    render(
      <MemoryRouter initialEntries={['/terms-of-service']}>
        <Routes>
          <Route path="/terms-of-service" element={<TermsOfService />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Website Terms of Service | Kush Dental Clinic Bengaluru');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/terms-of-service');
  });

  it('renders correct ContactPage metadata and schema on Booking and UrgentVisit', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/book']}>
        <Routes>
          <Route path="/book" element={<Booking />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Book an Appointment | Kush Dental Clinic');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/book');
    const bookingSchemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(bookingSchemaEl).not.toBeNull();
    const bookingSchema = JSON.parse(bookingSchemaEl!.textContent!);
    expect(bookingSchema['@type']).toBe('ContactPage');
    expect(bookingSchema.mainEntity['@type']).toBe('Dentist');

    unmount();

    render(
      <MemoryRouter initialEntries={['/urgent-visit']}>
        <Routes>
          <Route path="/urgent-visit" element={<UrgentVisit />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.title).toBe('Emergency Dentist in Marathahalli | Kush Dental Clinic');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kushdental.in/urgent-visit');
    const urgentSchemaEl = document.head.querySelector('script#kush-schema-jsonld');
    expect(urgentSchemaEl).not.toBeNull();
    const parsedUrgent = JSON.parse(urgentSchemaEl!.textContent!);
    const urgentSchema = Array.isArray(parsedUrgent) ? parsedUrgent[0] : parsedUrgent;
    expect(urgentSchema['@type']).toBe('ContactPage');
    expect(urgentSchema.mainEntity['@type']).toBe('Dentist');
  });
});
