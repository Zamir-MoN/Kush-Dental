import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { 
  NAVBAR_SCROLL_OFFSET, 
  DESKTOP_CONTACT_SCROLL_OFFSET, 
  MOBILE_CONTACT_SCROLL_OFFSET,
  DESKTOP_CONTACT_TARGET_TOP,
  MOBILE_CONTACT_TARGET_TOP 
} from '../SmoothScroll';
import { Hero } from '../../hero/Hero';
import { AboutHero } from '../../about/AboutHero';
import { ServicesHero } from '../../services/ServicesHero';
import { ServicesApproach } from '../../services/ServicesApproach';
import { FinalCTA } from '../../appointment/FinalCTA';
import { Footer } from '../../layout/Footer';
import { ContactForm } from '../../appointment/AppointmentForm';

class IntersectionObserverMock {
  disconnect() {}
  observe() {}
  takeRecords() { return []; }
  unobserve() {}
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);

if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

// Mock GSAP and animations
vi.mock('../../../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
}));

// Mock PatientAuth to simulate unauthenticated visitor
vi.mock('../../../context/PatientAuthContext', () => ({
  usePatientAuth: () => ({
    isAuthenticated: false,
    selectedPatient: null,
    patients: [],
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    user: null,
    isLoading: false,
  }),
}));

vi.mock('../../../context/LoadingContext', () => ({
  useLoading: () => ({
    isLoaded: true,
    setIsLoaded: vi.fn(),
  }),
}));

describe('Send An Inquiry Navigation & Scroll Target Architecture', () => {
  it('defines refined desktop and mobile contact scroll offsets for optimal form visibility', () => {
    expect(NAVBAR_SCROLL_OFFSET).toBe(-90);
    expect(DESKTOP_CONTACT_SCROLL_OFFSET).toBe(60);
    expect(MOBILE_CONTACT_SCROLL_OFFSET).toBe(-90);
    expect(DESKTOP_CONTACT_TARGET_TOP).toBe(140);
    expect(MOBILE_CONTACT_TARGET_TOP).toBe(90);
  });

  it('renders the stable contact section target id="contact" with scroll-mt styling', () => {
    const { container } = render(
      <MemoryRouter>
        <ContactForm />
      </MemoryRouter>
    );

    const contactSection = container.querySelector('#contact');
    expect(contactSection).not.toBeNull();
    expect(contactSection?.tagName).toBe('SECTION');
    expect(contactSection?.className).toContain('scroll-mt-');

    const heading = screen.getByText(/Have Questions\? Let's Talk/i);
    expect(heading).toBeInTheDocument();
  });

  it('verifies Hero CTA renders "SEND AN INQUIRY" linking to /#contact for unauthenticated visitors', () => {
    render(
      <MemoryRouter>
        <Hero />
      </MemoryRouter>
    );
    const link = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
    expect(link).toHaveAttribute('href', '/#contact');
  });

  it('verifies AboutHero CTA renders "SEND AN INQUIRY" linking to /#contact', () => {
    render(
      <MemoryRouter>
        <AboutHero />
      </MemoryRouter>
    );
    const link = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
    expect(link).toHaveAttribute('href', '/#contact');
  });

  it('verifies ServicesHero CTA renders "SEND AN INQUIRY" linking to /#contact', () => {
    render(
      <MemoryRouter>
        <ServicesHero />
      </MemoryRouter>
    );
    const link = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
    expect(link).toHaveAttribute('href', '/#contact');
  });

  it('verifies ServicesApproach CTA renders "SEND AN INQUIRY" linking to /#contact', () => {
    render(
      <MemoryRouter>
        <ServicesApproach />
      </MemoryRouter>
    );
    const link = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
    expect(link).toHaveAttribute('href', '/#contact');
  });

  it('verifies FinalCTA CTA renders "SEND AN INQUIRY" linking to /#contact', () => {
    render(
      <MemoryRouter>
        <FinalCTA />
      </MemoryRouter>
    );
    const link = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
    expect(link).toHaveAttribute('href', '/#contact');
  });

  it('verifies Footer CTA renders "Send an Inquiry" linking to /#contact', () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    );
    const link = screen.getByRole('link', { name: /Send an Inquiry/i });
    expect(link).toHaveAttribute('href', '/#contact');
  });
});
