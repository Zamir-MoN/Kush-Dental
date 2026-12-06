import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';

// Setup window matchMedia for GSAP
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

class IntersectionObserverMock {
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);

vi.mock('../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
}));

import { services, blogPosts } from '../data';
import { SERVICE_SEO_DATA } from '../seo/metadataConfig';
import { Footer } from '../components/layout/Footer';
import { ServicesGuarantee } from '../components/services/ServicesGuarantee';
import { PrecisionSection } from '../components/precision/PrecisionSection';
import { AboutOrigin } from '../components/about/AboutOrigin';
import { AboutSection } from '../components/about/AboutSection';
import { AboutStandard } from '../components/about/AboutStandard';
import { WhyClinic } from '../components/why/WhyClinic';
import { CookieConsentProvider } from '../context/CookieConsentContext';
import { PatientAuthProvider } from '../context/PatientAuthContext';

describe('Clinical Content Compliance & Medical Claims Safety', () => {
  it('1. Services data does not contain absolute outcome or pain promises', () => {
    services.forEach((s) => {
      const combined = [
        s.description,
        s.desc,
        ...s.benefits,
        ...s.tags
      ].join(' ').toLowerCase();

      expect(combined).not.toMatch(/\b100% painless\b/i);
      expect(combined).not.toMatch(/\bpainless therapy\b/i);
      expect(combined).not.toMatch(/\bpain-free\b/i);
      expect(combined).not.toMatch(/\bzero-pain\b/i);
      expect(combined).not.toMatch(/\bzero tooth sensitivity\b/i);
      expect(combined).not.toMatch(/\bpermanent natural tooth replacement\b/i);
      expect(combined).not.toMatch(/\brestores 100% chew power\b/i);
      expect(combined).not.toMatch(/\bguarantee\b/i);
      expect(combined).not.toMatch(/\bflawless\b/i);
    });
  });

  it('2. Blog articles do not promise permanent medical results or guaranteed outcomes', () => {
    blogPosts.forEach((post) => {
      expect(post.title).not.toMatch(/last a lifetime/i);
      expect(post.title).not.toMatch(/keeping your smile flawless/i);

      post.keyTakeaways.forEach((takeaway) => {
        expect(takeaway).not.toMatch(/guarantee/i);
        expect(takeaway).not.toMatch(/flawless/i);
        expect(takeaway).not.toMatch(/100% relapse prevention/i);
        expect(takeaway).not.toMatch(/100% gag-free/i);
        expect(takeaway).not.toMatch(/virtually painless extractions/i);
      });
    });
  });

  it('3. SEO metadata does not promise painless treatments', () => {
    Object.values(SERVICE_SEO_DATA).forEach((item) => {
      expect(item.description).not.toMatch(/\bpainless\b/i);
      expect(item.description).not.toMatch(/\blifelong durability\b/i);
    });
  });

  it('4. Footer renders a prominent clinical disclaimer', () => {
    render(
      <MemoryRouter>
        <CookieConsentProvider>
          <PatientAuthProvider>
            <Footer />
          </PatientAuthProvider>
        </CookieConsentProvider>
      </MemoryRouter>
    );

    const disclaimer = screen.getByTestId('clinical-disclaimer');
    expect(disclaimer).toBeInTheDocument();
    expect(disclaimer.textContent).toMatch(/Clinical Disclaimer/i);
    expect(disclaimer.textContent).toMatch(/educational and informational purposes only/i);
    expect(disclaimer.textContent).toMatch(/Individual clinical outcomes/i);
  });

  it('5. ServicesGuarantee component displays Quality Assurances without absolute guarantees', () => {
    const { container } = render(<ServicesGuarantee />);
    const text = container.textContent || '';

    expect(text).toMatch(/Quality Assurances/i);
    expect(text).not.toMatch(/Patient Guarantees/i);
    expect(text).not.toMatch(/Zero Needle Sting/i);
    expect(text).not.toMatch(/zero injection pressure sting/i);
    expect(text).toMatch(/Comprehensive Implant Warranty/i);
  });

  it('6. PrecisionSection presents comfort-focused digital imaging without absolute gagging claims', () => {
    const { container } = render(<PrecisionSection />);
    const text = container.textContent || '';

    expect(text).not.toMatch(/Zero Gagging/i);
    expect(text).toMatch(/Minimizes Gagging/i);
  });

  it('7. About components present gentle, comfort-first care without painless or zero-pain claims', () => {
    const origin = render(
      <MemoryRouter>
        <AboutOrigin />
      </MemoryRouter>
    );
    expect(origin.container.textContent).toMatch(/relaxed, comfortable, and welcoming/i);
    expect(origin.container.textContent).not.toMatch(/\bpainless\b/i);

    const section = render(
      <MemoryRouter>
        <AboutSection />
      </MemoryRouter>
    );
    expect(section.container.textContent).toMatch(/Gentle, Comfort-First Care/i);
    expect(section.container.textContent).toMatch(/Profound local numbing/i);
    expect(section.container.textContent).not.toMatch(/\bpainless\b/i);

    const standard = render(
      <MemoryRouter>
        <AboutStandard />
      </MemoryRouter>
    );
    expect(standard.container.textContent).not.toMatch(/Zero-Pain/i);
    expect(standard.container.textContent).not.toMatch(/pain-free/i);
  });

  it('8. WhyClinic pillar displays Comfort-First Visits rather than Pain-Free Visits', () => {
    const { container } = render(
      <MemoryRouter>
        <WhyClinic />
      </MemoryRouter>
    );
    const text = container.textContent || '';

    expect(text).not.toMatch(/Pain-Free Visits/i);
    expect(text).toMatch(/Comfort-First Visits/i);
  });
});
