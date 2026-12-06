import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi } from 'vitest';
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

vi.mock('../../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
  useGsapStagger: vi.fn(),
}));

import { AboutOrigin } from '../about/AboutOrigin';
import { ServicesHero } from '../services/ServicesHero';
import { BeforeAfterSlider } from '../transformations/BeforeAfterSlider';
import { Hero } from '../hero/Hero';
import { AboutHero } from '../about/AboutHero';
import { BlogAuthorFooter } from '../journal/BlogAuthorFooter';
import { AboutSection } from '../about/AboutSection';

describe('Image Accessibility & Alt-Text Test Suite', () => {
  it('1. AboutOrigin renders with truthful descriptive alt text identifying clinical consultation', () => {
    render(<AboutOrigin />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute(
      'alt',
      'Dentist reviewing digital dental x-rays with a patient during a consultation at Kush Dental Clinic'
    );
  });

  it('2. ServicesHero renders with verified treatment room alt text', () => {
    render(
      <MemoryRouter>
        <ServicesHero />
      </MemoryRouter>
    );
    const img = screen.getByAltText('Modern dental treatment room at Kush Dental Clinic');
    expect(img).toBeInTheDocument();
  });

  it('3. BeforeAfterSlider generates dynamic, case-specific alt text for before and after images', () => {
    render(
      <MemoryRouter>
        <BeforeAfterSlider />
      </MemoryRouter>
    );
    // Case 1: Porcelain Veneers
    expect(
      screen.getByAltText('Before treatment clinical view - Porcelain Veneers')
    ).toBeInTheDocument();
    expect(
      screen.getByAltText('After treatment clinical result - Porcelain Veneers')
    ).toBeInTheDocument();

    // Case 2: Laser Whitening
    expect(
      screen.getByAltText('Before treatment clinical view - Laser Whitening')
    ).toBeInTheDocument();
    expect(
      screen.getByAltText('After treatment clinical result - Laser Whitening')
    ).toBeInTheDocument();

    // Case 3: Edge Bonding
    expect(
      screen.getByAltText('Before treatment clinical view - Edge Bonding')
    ).toBeInTheDocument();
    expect(
      screen.getByAltText('After treatment clinical result - Edge Bonding')
    ).toBeInTheDocument();

    // Case 4: Full Restoration
    expect(
      screen.getByAltText('Before treatment clinical view - Full Restoration')
    ).toBeInTheDocument();
    expect(
      screen.getByAltText('After treatment clinical result - Full Restoration')
    ).toBeInTheDocument();
  });

  it('4. Hero ambient background is marked decorative with alt="" and aria-hidden="true", while doctor cutout remains informative', () => {
    const { container } = render(
      <MemoryRouter>
        <Hero />
      </MemoryRouter>
    );
    const ambientImg = container.querySelector('img[src*="hero-clinic-bg"]');
    expect(ambientImg).toHaveAttribute('alt', '');
    expect(ambientImg).toHaveAttribute('aria-hidden', 'true');

    // Doctor portrait is still present and informative
    const doctorImg = screen.getByAltText('Dr. Amit Kumar - Chief Dental Surgeon');
    expect(doctorImg).toBeInTheDocument();
  });

  it('5. AboutHero doctor portraits display full title and credentials', () => {
    render(
      <MemoryRouter>
        <AboutHero />
      </MemoryRouter>
    );
    const portraits = screen.getAllByAltText(
      'Dr. Amit Kumar, Chief Dental Surgeon and Founder at Kush Dental Clinic'
    );
    expect(portraits.length).toBeGreaterThanOrEqual(1);
  });

  it('6. BlogAuthorFooter marks redundant adjacent avatar with alt=""', () => {
    const samplePost = {
      slug: 'test-study',
      author: 'Dr. Amit Kumar',
      authorRole: 'Chief Dental Surgeon',
      authorAvatar: '/images/doctor-amit-kumar.webp'
    };
    render(
      <MemoryRouter>
        <BlogAuthorFooter post={samplePost} />
      </MemoryRouter>
    );
    const avatar = screen.getByTestId('blog-author-avatar');
    expect(avatar).toHaveAttribute('alt', '');
  });

  it('7. AboutSection decorative wing SVGs have aria-hidden="true"', () => {
    const { container } = render(
      <MemoryRouter>
        <AboutSection />
      </MemoryRouter>
    );
    const wingSvgs = container.querySelectorAll('svg[viewBox="0 0 400 800"]');
    expect(wingSvgs.length).toBe(2);
    wingSvgs.forEach((svg) => {
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    });
  });
});
