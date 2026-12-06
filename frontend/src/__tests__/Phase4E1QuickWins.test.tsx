import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';

vi.mock('../components/ui/SmoothScroll', () => ({
  SmoothScroll: ({ children }: any) => <div>{children}</div>,
  useLenis: () => ({ scrollTo: vi.fn() }),
}));

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ContactForm } from '../components/appointment/AppointmentForm';
import { ServicesGrid } from '../components/services/ServicesGrid';
import { ServicesApproach } from '../components/services/ServicesApproach';
import { AboutHero } from '../components/about/AboutHero';
import { AboutStandard } from '../components/about/AboutStandard';
import { AboutGallery } from '../components/about/AboutGallery';
import App from '../App';

// Mock apiClient
vi.mock('../lib/apiClient', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    apiClient: vi.fn(),
  };
});

// Mock GSAP scroll reveal
vi.mock('../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
}));

// Mock Turnstile to track mounting and callbacks
let turnstileMountCount = 0;
let lastOnSuccess: ((token: string) => void) | null = null;
let lastOnError: (() => void) | null = null;
let lastOnExpire: (() => void) | null = null;

vi.mock('@marsidev/react-turnstile', () => ({
  Turnstile: ({ onSuccess, onError, onExpire }: any) => {
    turnstileMountCount++;
    lastOnSuccess = onSuccess;
    lastOnError = onError;
    lastOnExpire = onExpire;
    return <div data-testid="turnstile-widget" />;
  },
}));

describe('Phase 4E.1 Client Quick Wins (P1–P4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    turnstileMountCount = 0;
    lastOnSuccess = null;
    lastOnError = null;
    lastOnExpire = null;
    window.location.hash = '';
  });

  describe('P1 & P4: App Route Code Splitting and Initial Render Bypass', () => {
    it('renders App successfully with lazy Home route', async () => {
      const { container } = render(<App />);
      expect(container).toBeInTheDocument();
      // Wait for lazy route resolution
      await waitFor(() => {
        expect(document.querySelector('main')).toBeInTheDocument();
      });
    });

    it('renders top landmarks and header without initial opacity collapse', async () => {
      render(<App />);
      await waitFor(() => {
        const main = document.getElementById('main-content');
        expect(main).toBeInTheDocument();
      });
    });
  });

  describe('P2: Defer Turnstile in AppointmentForm until viewport intersection or interaction', () => {
    it('defers Turnstile mounting until IntersectionObserver triggers or user interacts', async () => {
      let observerCallback: ((entries: any[]) => void) | null = null;
      let observedTarget: Element | null = null;

      // Mock IntersectionObserver using standard class constructor
      const originalIO = window.IntersectionObserver;
      class MockObserver {
        observe = vi.fn().mockImplementation((el: Element) => {
          observedTarget = el;
        });
        unobserve = vi.fn();
        disconnect = vi.fn();
        constructor(callback: any) {
          observerCallback = callback;
        }
      }
      window.IntersectionObserver = MockObserver as any;

      try {
        render(
          <MemoryRouter>
            <ContactForm />
          </MemoryRouter>
        );

        // Before intersection, Turnstile should NOT be mounted
        expect(screen.queryByTestId('turnstile-widget')).not.toBeInTheDocument();
        expect(turnstileMountCount).toBe(0);

        // Submit button must be disabled because no captcha token exists
        const submitBtn = screen.getByRole('button', { name: /SEND INQUIRY/i });
        expect(submitBtn).toBeDisabled();

        // Simulate IntersectionObserver triggering intersection
        expect(observerCallback).not.toBeNull();
        observerCallback!([{ isIntersecting: true }]);

        // Now Turnstile should be mounted
        await waitFor(() => {
          expect(screen.getByTestId('turnstile-widget')).toBeInTheDocument();
        });
        expect(turnstileMountCount).toBe(1);
        expect(observedTarget).not.toBeNull();

        // Simulate error callback clears token and disables submit
        expect(lastOnError).not.toBeNull();
        lastOnError!();
        expect(submitBtn).toBeDisabled();

        // Simulate successful captcha verification
        expect(lastOnSuccess).not.toBeNull();
        lastOnSuccess!('valid-turnstile-token');

        // Privacy policy consent checkbox
        const privacyCheckbox = screen.getByRole('checkbox', { name: /privacy policy/i });
        fireEvent.click(privacyCheckbox);

        // Now submit button should become enabled
        await waitFor(() => {
          expect(submitBtn).not.toBeDisabled();
        });

        // Test token expiration clears token and re-disables button
        expect(lastOnExpire).not.toBeNull();
        lastOnExpire!();
        await waitFor(() => {
          expect(submitBtn).toBeDisabled();
        });
      } finally {
        window.IntersectionObserver = originalIO;
      }
    });

    it('mounts Turnstile immediately when deep-linked via #contact or #inquiry', async () => {
      window.location.hash = '#contact';

      render(
        <MemoryRouter>
          <ContactForm />
        </MemoryRouter>
      );

      // Deep link to #contact must mount Turnstile immediately
      expect(screen.getByTestId('turnstile-widget')).toBeInTheDocument();
      expect(turnstileMountCount).toBe(1);
    });

    it('mounts Turnstile immediately on form interaction before intersection', async () => {
      // Mock IntersectionObserver that does not trigger intersection
      const originalIO = window.IntersectionObserver;
      class InactiveMockObserver {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
        constructor() {}
      }
      window.IntersectionObserver = InactiveMockObserver as any;

      try {
        render(
          <MemoryRouter>
            <ContactForm />
          </MemoryRouter>
        );

        // Initially not mounted
        expect(screen.queryByTestId('turnstile-widget')).not.toBeInTheDocument();

        // User focuses full name input field
        const nameInput = screen.getByRole('textbox', { name: /Full Name/i });
        fireEvent.focus(nameInput);

        // Turnstile mounts immediately on interaction
        await waitFor(() => {
          expect(screen.getByTestId('turnstile-widget')).toBeInTheDocument();
        });
        expect(turnstileMountCount).toBe(1);
      } finally {
        window.IntersectionObserver = originalIO;
      }
    });
  });

  describe('P3: Image Loading Attributes Verification', () => {
    it('sets loading="lazy" on all cards in ServicesGrid', () => {
      const { container } = render(
        <MemoryRouter>
          <ServicesGrid />
        </MemoryRouter>
      );

      const images = container.querySelectorAll('img');
      expect(images.length).toBeGreaterThan(0);
      images.forEach((img) => {
        expect(img.getAttribute('loading')).toBe('lazy');
        expect(img.getAttribute('decoding')).toBe('async');
      });
    });

    it('preserves loading="eager" and fetchPriority="high" on ServicesApproach hero image', () => {
      const { container } = render(
        <MemoryRouter>
          <ServicesApproach />
        </MemoryRouter>
      );

      const heroImg = container.querySelector('img[alt="Kush Dental Clinic Luxury Operatory Suite"]');
      expect(heroImg).toBeInTheDocument();
      expect(heroImg?.getAttribute('loading')).toBe('eager');
      expect(heroImg?.getAttribute('fetchpriority')).toBe('high');
      expect(heroImg?.getAttribute('decoding')).toBe('async');
    });

    it('preserves loading="eager" and fetchPriority="high" on AboutHero Dr. Amit Kumar LCP image', () => {
      const { container } = render(
        <MemoryRouter>
          <AboutHero />
        </MemoryRouter>
      );

      const doctorImgs = container.querySelectorAll('img[alt*="Dr. Amit Kumar"]');
      expect(doctorImgs.length).toBeGreaterThan(0);
      doctorImgs.forEach((img) => {
        expect(img.getAttribute('loading')).toBe('eager');
        expect(img.getAttribute('fetchpriority')).toBe('high');
        expect(img.getAttribute('decoding')).toBe('async');
      });
    });

    it('preserves loading="lazy" and decoding="async" on AboutStandard certificate images', () => {
      const { container } = render(
        <MemoryRouter>
          <AboutStandard />
        </MemoryRouter>
      );

      const certImgs = container.querySelectorAll('img');
      expect(certImgs.length).toBeGreaterThan(0);
      certImgs.forEach((img) => {
        expect(img.getAttribute('loading')).toBe('lazy');
        expect(img.getAttribute('decoding')).toBe('async');
      });
    });

    it('preserves loading="lazy" and decoding="async" on AboutGallery images', () => {
      const { container } = render(
        <MemoryRouter>
          <AboutGallery />
        </MemoryRouter>
      );

      const galleryImgs = container.querySelectorAll('img');
      expect(galleryImgs.length).toBeGreaterThan(0);
      galleryImgs.forEach((img) => {
        expect(img.getAttribute('loading')).toBe('lazy');
        expect(img.getAttribute('decoding')).toBe('async');
      });
    });
  });
});
