import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ServiceDetail } from '../ServiceDetail';
import { ServicesGrid } from '../../components/services/ServicesGrid';
import { Footer } from '../../components/layout/Footer';
import { services } from '../../data';
// @ts-ignore
import * as fs from 'fs';
// @ts-ignore
import * as path from 'path';

// Mock matchMedia and GSAP hooks for jsdom environment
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

vi.mock('../../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
  useGsapStagger: vi.fn(),
}));

// Mock scrollTo
beforeEach(() => {
  window.scrollTo = vi.fn();
});

describe('ServiceDetail Page Component', () => {
  it('renders all 12 service slugs correctly with matching titles and data', () => {
    expect(services).toHaveLength(12);

    for (const service of services) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[`/services/${service.slug}`]}>
          <Routes>
            <Route path="/services/:slug" element={<ServiceDetail />} />
          </Routes>
        </MemoryRouter>
      );

      // Verify page heading
      const heading = screen.getByRole('heading', { level: 1, name: service.title });
      expect(heading).toBeInTheDocument();

      // Verify breadcrumb
      expect(screen.getByRole('navigation', { name: /breadcrumb/i })).toBeInTheDocument();
      expect(screen.getByText(service.title, { selector: 'li[aria-current="page"]' })).toBeInTheDocument();

      // Verify description
      expect(screen.getByText(service.description)).toBeInTheDocument();

      // Verify key advantages
      for (const benefit of service.benefits) {
        expect(screen.getByText(benefit)).toBeInTheDocument();
      }

      // Verify duration
      expect(screen.getByText(service.duration, { selector: 'dd' })).toBeInTheDocument();

      // Verify booking CTAs exist and link to Send Inquiry (/#contact) for unauthenticated visitors
      const inquiryButtons = screen.getAllByRole('link', { name: /send( an)? inquiry/i });
      expect(inquiryButtons.length).toBeGreaterThan(0);
      expect(inquiryButtons[0]).toHaveAttribute('href', '/#contact');

      unmount();
    }
  }, 15000);

  it('renders "Treatment Not Found" view for invalid service slugs', () => {
    render(
      <MemoryRouter initialEntries={['/services/invalid-treatment-slug']}>
        <Routes>
          <Route path="/services/:slug" element={<ServiceDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { level: 1, name: /Treatment Not Found/i })).toBeInTheDocument();
    expect(screen.getByText(/The requested dental treatment page could not be found/i)).toBeInTheDocument();

    const returnLink = screen.getByRole('link', { name: /All Treatments/i });
    expect(returnLink).toBeInTheDocument();
    expect(returnLink).toHaveAttribute('href', '/services');
  });

  it('renders related treatments that link to valid service slugs', () => {
    render(
      <MemoryRouter initialEntries={['/services/dental-implants']}>
        <Routes>
          <Route path="/services/:slug" element={<ServiceDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { level: 2, name: /Related Dental Treatments/i })).toBeInTheDocument();
    const detailLinks = screen.getAllByRole('link', { name: /Details/i });
    expect(detailLinks.length).toBe(3);

    for (const link of detailLinks) {
      expect(link.getAttribute('href')).toMatch(/^\/services\/[a-z0-9-]+$/);
      const slug = link.getAttribute('href')?.replace('/services/', '');
      expect(services.some((s) => s.slug === slug)).toBe(true);
    }
  });
});

describe('Services Navigation Integration', () => {
  it('renders ServicesGrid with dedicated treatment detail links and functional modal preview', () => {
    render(
      <MemoryRouter initialEntries={['/services']}>
        <ServicesGrid />
      </MemoryRouter>
    );

    // Verify all 12 services are present in the grid
    for (const service of services) {
      expect(screen.getByRole('heading', { name: service.title })).toBeInTheDocument();

      // Verify dedicated treatment page link
      const viewDetailsLink = screen.getByLabelText(`View treatment details for ${service.title}`);
      expect(viewDetailsLink).toBeInTheDocument();
      expect(viewDetailsLink).toHaveAttribute('href', `/services/${service.slug}`);
    }

    // Test quick modal preview by clicking anywhere on the service card
    const serviceCard = screen.getByLabelText(`${services[0].title} - Click or press Enter to preview`);
    fireEvent.click(serviceCard);

    // Modal should now be open
    const modalTitle = screen.getByRole('dialog');
    expect(modalTitle).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: services[0].title })).toBeInTheDocument();

    // Modal action footer contains treatment page link
    const modalTreatmentLink = screen.getByRole('link', { name: /Treatment Page/i });
    expect(modalTreatmentLink).toHaveAttribute('href', `/services/${services[0].slug}`);
  });

  it('renders Footer with links pointing to valid treatment slugs', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Footer />
      </MemoryRouter>
    );

    const expectedTreatmentLinks = [
      { name: 'Dental Implants', href: '/services/dental-implants' },
      { name: 'Smile Design', href: '/services/smile-design' },
      { name: 'Clear Aligners', href: '/services/clear-aligners' },
      { name: 'Root Canal Care', href: '/services/root-canal-treatment' },
      { name: 'Crown & Bridge', href: '/services/crown-and-bridge' },
    ];

    for (const item of expectedTreatmentLinks) {
      const link = screen.getByRole('link', { name: item.name });
      expect(link).toBeInTheDocument();
      expect(link).toHaveAttribute('href', item.href);
      const slug = item.href.replace('/services/', '');
      expect(services.some((s) => s.slug === slug)).toBe(true);
    }
  });
});

describe('Static Sitemap Validation', () => {
  it('validates sitemap.xml contains 19 unique canonical URLs matching existing public routes and services (excluding /book)', () => {
    // @ts-ignore
    const sitemapPath = path.resolve(__dirname, '../../../../frontend/public/sitemap.xml');
    expect(fs.existsSync(sitemapPath)).toBe(true);

    const content = fs.readFileSync(sitemapPath, 'utf-8');
    expect(content).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(content).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');

    // Extract all <loc> URLs
    const locMatches = [...content.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    expect(locMatches).toHaveLength(19);

    // Check uniqueness
    const uniqueLocs = new Set(locMatches);
    expect(uniqueLocs.size).toBe(19);

    // Check canonical origin
    for (const url of locMatches) {
      expect(url.startsWith('https://kushdental.in')).toBe(true);
      expect(url).not.toContain('localhost');
      expect(url).not.toContain('www.');
    }

    // Verify 7 public baseline routes (excluding private /book)
    const baselineRoutes = [
      'https://kushdental.in/',
      'https://kushdental.in/about',
      'https://kushdental.in/services',
      'https://kushdental.in/blog',
      'https://kushdental.in/urgent-visit',
      'https://kushdental.in/privacy-policy',
      'https://kushdental.in/terms-of-service',
    ];

    for (const base of baselineRoutes) {
      expect(uniqueLocs.has(base)).toBe(true);
    }

    // Verify /book is excluded
    expect(uniqueLocs.has('https://kushdental.in/book')).toBe(false);
    expect(locMatches.some((url) => url.includes('/book'))).toBe(false);

    // Verify all 12 services are present with their exact slugs
    for (const service of services) {
      const expectedUrl = `https://kushdental.in/services/${service.slug}`;
      expect(uniqueLocs.has(expectedUrl)).toBe(true);
    }

    // Confirm no individual blog URLs or nonexistent service URLs
    expect(locMatches.some((url) => url.startsWith('https://kushdental.in/blog/'))).toBe(false);
    expect(locMatches.some((url) => url.includes('/staff/'))).toBe(false);
    expect(locMatches.some((url) => url.includes('/api/'))).toBe(false);
  });
});
