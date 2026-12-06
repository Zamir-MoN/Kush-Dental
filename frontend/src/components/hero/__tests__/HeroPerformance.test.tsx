import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { Hero } from '../Hero';

// Mock framer-motion to render simple elements without animation overhead in unit tests
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, className, style, ...props }: any) => (
      <div className={className} style={style} {...props}>
        {children}
      </div>
    ),
    span: ({ children, className, ...props }: any) => (
      <span className={className} {...props}>
        {children}
      </span>
    ),
    p: ({ children, className, ...props }: any) => (
      <p className={className} {...props}>
        {children}
      </p>
    ),
  },
  AnimatePresence: ({ children }: any) => children,
}));

vi.mock('../../context/LoadingContext', () => ({
  useLoading: () => ({ isLoaded: true }),
}));

vi.mock('../../context/PatientAuthContext', () => ({
  usePatientAuth: () => ({ isAuthenticated: false }),
}));

describe('Homepage Hero LCP & Priority Performance Tests (Phase 3B.1)', () => {
  it('1. Hero background image uses local WebP asset with eager loading and high fetchpriority', () => {
    const { container } = render(
      <MemoryRouter>
        <Hero />
      </MemoryRouter>
    );

    // Locate the ambient clinic interior background image
    const bgImg = container.querySelector('img[src*="hero-clinic-bg"]');
    expect(bgImg).toBeInTheDocument();

    // Verify local optimized WebP asset
    expect(bgImg).toHaveAttribute('src', '/images/hero-clinic-bg.webp');

    // Verify responsive srcset for mobile and desktop viewports
    expect(bgImg).toHaveAttribute('srcset', '/images/hero-clinic-bg-mobile.webp 640w, /images/hero-clinic-bg.webp 1200w');
    expect(bgImg).toHaveAttribute('sizes', '(max-width: 768px) 100vw, 60vw');

    // Verify critical LCP attributes: eager loading, high priority, async decoding
    expect(bgImg).toHaveAttribute('loading', 'eager');
    expect(bgImg).toHaveAttribute('fetchpriority', 'high');
    expect(bgImg).toHaveAttribute('decoding', 'async');

    // Verify decorative accessibility attributes
    expect(bgImg).toHaveAttribute('alt', '');
    expect(bgImg).toHaveAttribute('aria-hidden', 'true');

    // Verify explicit width and height to prevent CLS
    expect(bgImg).toHaveAttribute('width', '1200');
    expect(bgImg).toHaveAttribute('height', '800');
  });

  it('2. Doctor portrait image remains present, accessible, and correctly structured alongside hero background', () => {
    render(
      <MemoryRouter>
        <Hero />
      </MemoryRouter>
    );

    const doctorImg = screen.getByAltText('Dr. Amit Kumar - Chief Dental Surgeon');
    expect(doctorImg).toBeInTheDocument();
    expect(doctorImg).toHaveAttribute('src', '/images/doctor-hero.webp');
    expect(doctorImg).toHaveAttribute('loading', 'eager');
  });
});
