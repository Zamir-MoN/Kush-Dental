import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { PatientProtectedRoute } from '../PatientProtectedRoute';
import { Header } from '../Header';
import { FinalCTA } from '../../appointment/FinalCTA';
import { Hero } from '../../hero/Hero';
import { UrgentVisit } from '../../../pages/UrgentVisit';
import { ContactForm } from '../../appointment/AppointmentForm';
import { Footer } from '../Footer';
import { AboutHero } from '../../about/AboutHero';
import { ServicesHero } from '../../services/ServicesHero';
import { ServicesApproach } from '../../services/ServicesApproach';
import { ServicesGrid } from '../../services/ServicesGrid';
import { ClinicalSolutions } from '../../solutions/ClinicalSolutions';
import { JournalInsights } from '../../journal/JournalInsights';
import * as PatientAuthContextModule from '../../../context/PatientAuthContext';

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

vi.mock('../../ui/SmoothScroll', () => ({
  useLenis: () => ({ scrollTo: vi.fn(), lenis: null }),
  SmoothScroll: ({ children }: any) => <>{children}</>,
}));

vi.mock('../../common/WaterDropRipples', () => ({
  WaterDropRipples: () => <div data-testid="water-drop-ripples" />,
}));

vi.mock('../../common/AnimatedWaveContours', () => ({
  AnimatedWaveContours: () => <div data-testid="wave-contours" />,
}));

vi.mock('@marsidev/react-turnstile', () => ({
  Turnstile: () => null,
}));

vi.mock('../../../lib/apiClient', () => ({
  default: vi.fn(),
  apiClient: vi.fn(),
  setPatientAccessToken: vi.fn(),
  refreshPatientSession: vi.fn().mockRejectedValue(new Error('No session')),
}));

describe('Patient Route Guard & Booking Restriction (/book)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockUsePatientAuth = (overrides: Partial<any> = {}) => {
    const defaultAuth: any = {
      familyAccount: null,
      selectedPatient: null,
      availableProfiles: [],
      requiresProfileSelection: false,
      isLoading: false,
      mustChangePassword: false,
      isAuthenticated: false,
      hasActiveProfile: false,
      login: vi.fn(),
      loginWithGoogle: vi.fn(),
      selectProfile: vi.fn(),
      switchProfile: vi.fn(),
      changePassword: vi.fn(),
      logout: vi.fn(),
      openProfileSelector: vi.fn(),
      closeProfileSelector: vi.fn(),
      isProfileSelectorOpen: false,
      ...overrides,
    };
    vi.spyOn(PatientAuthContextModule, 'usePatientAuth').mockReturnValue(defaultAuth);
    return defaultAuth;
  };

  describe('PatientProtectedRoute', () => {
    it('displays neutral loading spinner and does NOT leak protected children while auth initializes', () => {
      mockUsePatientAuth({ isLoading: true });

      render(
        <MemoryRouter initialEntries={['/book']}>
          <Routes>
            <Route
              path="/book"
              element={
                <PatientProtectedRoute>
                  <div data-testid="protected-booking-content">Secret Booking Content</div>
                </PatientProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByTestId('patient-guard-loader')).toBeInTheDocument();
      expect(screen.getByText(/Verifying session.../i)).toBeInTheDocument();
      expect(screen.queryByTestId('protected-booking-content')).not.toBeInTheDocument();
    });

    it('redirects unauthenticated visitor to /?login=true&redirect=/book', () => {
      mockUsePatientAuth({ isLoading: false, isAuthenticated: false });

      let currentLocation: any = null;
      const LocationTracker = () => {
        currentLocation = useLocation();
        return <div data-testid="home-page">Home with Login Modal</div>;
      };

      render(
        <MemoryRouter initialEntries={['/book']}>
          <Routes>
            <Route path="/" element={<LocationTracker />} />
            <Route
              path="/book"
              element={
                <PatientProtectedRoute>
                  <div data-testid="protected-booking-content">Secret Booking Content</div>
                </PatientProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.queryByTestId('protected-booking-content')).not.toBeInTheDocument();
      expect(screen.getByTestId('home-page')).toBeInTheDocument();
      expect(currentLocation.pathname).toBe('/');
      expect(currentLocation.search).toBe('?login=true&redirect=/book');
      expect(currentLocation.state?.from?.pathname).toBe('/book');
    });

    it('renders protected booking content when patient is authenticated', () => {
      mockUsePatientAuth({
        isLoading: false,
        isAuthenticated: true,
        selectedPatient: { id: 'p1', fullName: 'Jane Doe', isFamilyHead: true },
      });

      render(
        <MemoryRouter initialEntries={['/book']}>
          <Routes>
            <Route
              path="/book"
              element={
                <PatientProtectedRoute>
                  <div data-testid="protected-booking-content">Secret Booking Content</div>
                </PatientProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByTestId('protected-booking-content')).toBeInTheDocument();
      expect(screen.queryByTestId('patient-guard-loader')).not.toBeInTheDocument();
    });
  });

  describe('Public CTAs Redirection and Label Verification', () => {
    it('FinalCTA renders "SEND AN INQUIRY" and links to /#contact when logged out, "BOOK YOUR VISIT" and /book when authenticated', () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <FinalCTA />
        </MemoryRouter>
      );

      const linkLoggedOut = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
      expect(linkLoggedOut).toBeInTheDocument();
      expect(linkLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <FinalCTA />
        </MemoryRouter>
      );
      const linkLoggedIn = screen.getByRole('link', { name: /BOOK YOUR VISIT/i });
      expect(linkLoggedIn).toBeInTheDocument();
      expect(linkLoggedIn).toHaveAttribute('href', '/book');
    });

    it('Hero renders "SEND AN INQUIRY" and links to /#contact when logged out, "BOOK A CONSULTATION" and /book when authenticated', () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <Hero />
        </MemoryRouter>
      );

      const heroLinkLoggedOut = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
      expect(heroLinkLoggedOut).toBeInTheDocument();
      expect(heroLinkLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <Hero />
        </MemoryRouter>
      );
      const heroLinkLoggedIn = screen.getByRole('link', { name: /BOOK A CONSULTATION/i });
      expect(heroLinkLoggedIn).toBeInTheDocument();
      expect(heroLinkLoggedIn).toHaveAttribute('href', '/book');
    });

    it('UrgentVisit renders "SEND AN INQUIRY" and links to /#contact when logged out, "Go to Normal Booking" and /book when authenticated', () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <UrgentVisit />
        </MemoryRouter>
      );

      const urgentLinkLoggedOut = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
      expect(urgentLinkLoggedOut).toBeInTheDocument();
      expect(urgentLinkLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <UrgentVisit />
        </MemoryRouter>
      );
      const urgentLinkLoggedIn = screen.getByRole('link', { name: /Go to Normal Booking/i });
      expect(urgentLinkLoggedIn).toBeInTheDocument();
      expect(urgentLinkLoggedIn).toHaveAttribute('href', '/book');
    });

    it('AboutHero renders "SEND AN INQUIRY" and links to /#contact when logged out, "BOOK A CONSULTATION" and /book when authenticated', () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <AboutHero />
        </MemoryRouter>
      );

      const aboutLinkLoggedOut = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
      expect(aboutLinkLoggedOut).toBeInTheDocument();
      expect(aboutLinkLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <AboutHero />
        </MemoryRouter>
      );
      const aboutLinkLoggedIn = screen.getByRole('link', { name: /BOOK A CONSULTATION/i });
      expect(aboutLinkLoggedIn).toBeInTheDocument();
      expect(aboutLinkLoggedIn).toHaveAttribute('href', '/book');
    });

    it('ServicesHero renders "SEND AN INQUIRY" and links to /#contact when logged out, "Schedule Consultation" and /book when authenticated', () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <ServicesHero />
        </MemoryRouter>
      );

      const servicesHeroLoggedOut = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
      expect(servicesHeroLoggedOut).toBeInTheDocument();
      expect(servicesHeroLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <ServicesHero />
        </MemoryRouter>
      );
      const servicesHeroLoggedIn = screen.getByRole('link', { name: /Schedule Consultation/i });
      expect(servicesHeroLoggedIn).toBeInTheDocument();
      expect(servicesHeroLoggedIn).toHaveAttribute('href', '/book');
    });

    it('ServicesApproach renders "SEND AN INQUIRY" and links to /#contact when logged out, "BOOK A CONSULTATION" and /book when authenticated', () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <ServicesApproach />
        </MemoryRouter>
      );

      const approachLoggedOut = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
      expect(approachLoggedOut).toBeInTheDocument();
      expect(approachLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <ServicesApproach />
        </MemoryRouter>
      );
      const approachLoggedIn = screen.getByRole('link', { name: /BOOK A CONSULTATION/i });
      expect(approachLoggedIn).toBeInTheDocument();
      expect(approachLoggedIn).toHaveAttribute('href', '/book');
    });

    it('ServicesGrid renders "BOOK" and links to /#contact when logged out, /book when authenticated', () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <ServicesGrid />
        </MemoryRouter>
      );

      const gridLoggedOut = screen.getAllByRole('link', { name: /^book appointment/i });
      expect(gridLoggedOut.length).toBeGreaterThan(0);
      expect(gridLoggedOut[0].getAttribute('href')).toContain('#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <ServicesGrid />
        </MemoryRouter>
      );
      const gridLoggedIn = screen.getAllByRole('link', { name: /^book appointment/i });
      expect(gridLoggedIn.length).toBeGreaterThan(0);
      expect(gridLoggedIn[0].getAttribute('href')).toContain('/book');
    });

    it('ClinicalSolutions renders "SEND AN INQUIRY" and links to /#contact when logged out, "Book Appointment" and /book when authenticated', async () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <ClinicalSolutions />
        </MemoryRouter>
      );

      // Click card to open preview modal
      const firstCard = screen.getByText('Dental Implants');
      fireEvent.click(firstCard);

      const solutionsLoggedOut = await screen.findByRole('link', { name: /SEND AN INQUIRY/i });
      expect(solutionsLoggedOut).toBeInTheDocument();
      expect(solutionsLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <ClinicalSolutions />
        </MemoryRouter>
      );
      const firstCardAuth = screen.getByText('Dental Implants');
      fireEvent.click(firstCardAuth);

      const solutionsLoggedIn = await screen.findByRole('link', { name: /Book Appointment/i });
      expect(solutionsLoggedIn).toBeInTheDocument();
      expect(solutionsLoggedIn).toHaveAttribute('href', '/book');
    });

    it('JournalInsights renders "SEND AN INQUIRY" and links to /#contact when logged out, "Book Consultation" and /book when authenticated', async () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <JournalInsights />
        </MemoryRouter>
      );

      const journalLoggedOut = await screen.findByRole('link', { name: /SEND AN INQUIRY/i });
      expect(journalLoggedOut).toBeInTheDocument();
      expect(journalLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <JournalInsights />
        </MemoryRouter>
      );

      const journalLoggedIn = await screen.findByRole('link', { name: /Book Consultation/i });
      expect(journalLoggedIn).toBeInTheDocument();
      expect(journalLoggedIn).toHaveAttribute('href', '/book');
    });

    it('Footer renders "Send an Inquiry" and links to /#contact when logged out, "Book Consultation" and /book when authenticated', () => {
      mockUsePatientAuth({ isAuthenticated: false });
      const { unmount } = render(
        <MemoryRouter>
          <Footer />
        </MemoryRouter>
      );

      const footerLinkLoggedOut = screen.getByRole('link', { name: /Send an Inquiry/i });
      expect(footerLinkLoggedOut).toBeInTheDocument();
      expect(footerLinkLoggedOut).toHaveAttribute('href', '/#contact');
      unmount();

      mockUsePatientAuth({ isAuthenticated: true });
      render(
        <MemoryRouter>
          <Footer />
        </MemoryRouter>
      );
      const footerLinkLoggedIn = screen.getByRole('link', { name: /Book Consultation/i });
      expect(footerLinkLoggedIn).toBeInTheDocument();
      expect(footerLinkLoggedIn).toHaveAttribute('href', '/book');
    });
  });

  describe('Send Inquiry Section Anchor Target', () => {
    it('ContactForm section provides id="contact" and inner anchor id="inquiry"', () => {
      const { container } = render(
        <MemoryRouter>
          <ContactForm />
        </MemoryRouter>
      );

      const contactSection = container.querySelector('#contact');
      expect(contactSection).toBeInTheDocument();

      const inquiryAnchor = container.querySelector('#inquiry');
      expect(inquiryAnchor).toBeInTheDocument();
    });
  });

  describe('Header Post-Login Redirect Handling', () => {
    it('opens PatientLoginModal when ?login=true is in search params and performs post-login redirect', async () => {
      let locationTracker: any = null;
      const AppHarness = () => {
        locationTracker = useLocation();
        return (
          <>
            <Header />
            <div data-testid="current-path">{locationTracker.pathname}{locationTracker.search}</div>
          </>
        );
      };

      const authMock = mockUsePatientAuth({
        isAuthenticated: false,
        login: vi.fn().mockResolvedValue({ access_token: 'valid' }),
      });

      render(
        <MemoryRouter initialEntries={['/?login=true&redirect=/book']}>
          <AppHarness />
        </MemoryRouter>
      );

      // Modal should be open because ?login=true is present
      expect(screen.getByRole('heading', { name: /Patient Sign In/i })).toBeInTheDocument();

      // Submit credentials
      fireEvent.change(screen.getByRole('textbox', { name: /Registered Email/i }), {
        target: { value: 'patient@example.com' },
      });
      fireEvent.change(screen.getByPlaceholderText(/••••••••••••/), {
        target: { value: '9876543210' },
      });

      const submitBtn = screen.getByTestId('patient-login-submit');
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(authMock.login).toHaveBeenCalledWith({
          email: 'patient@example.com',
          password: '9876543210',
        });
      });

      // Verify redirection occurred to /book
      await waitFor(() => {
        expect(locationTracker.pathname).toBe('/book');
      });
    });

    it('cleans up ?login=true&redirect=/book query parameters from URL when closing modal without login', async () => {
      let locationTracker: any = null;
      const AppHarness = () => {
        locationTracker = useLocation();
        return (
          <>
            <Header />
            <div data-testid="current-path">{locationTracker.pathname}{locationTracker.search}</div>
          </>
        );
      };

      mockUsePatientAuth({ isAuthenticated: false });

      render(
        <MemoryRouter initialEntries={['/?login=true&redirect=/book']}>
          <AppHarness />
        </MemoryRouter>
      );

      expect(screen.getByRole('heading', { name: /Patient Sign In/i })).toBeInTheDocument();

      // Close the modal via Close button
      const closeBtn = screen.getByTestId('patient-login-modal-close');
      fireEvent.click(closeBtn);

      // Verify query params are cleaned up and URL becomes /
      await waitFor(() => {
        expect(locationTracker.pathname).toBe('/');
        expect(locationTracker.search).toBe('');
      });
    });
  });
});
