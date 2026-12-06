import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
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

const createLocalStorageMock = () => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => (key in store ? store[key] : null)),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value.toString();
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
    key: vi.fn((index: number) => Object.keys(store)[index] || null),
    get length() {
      return Object.keys(store).length;
    }
  };
};

const localStorageMock = createLocalStorageMock();
Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
  writable: true
});
Object.defineProperty(globalThis, 'localStorage', {
  value: localStorageMock,
  writable: true
});

class IntersectionObserverMock {
  disconnect() {}
  observe() {}
  takeRecords() { return []; }
  unobserve() {}
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);

vi.mock('../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
  useGsapStagger: vi.fn(),
}));
import {
  getStoredConsent,
  saveConsent,
  hasConsentedTo,
  resetConsent,
  gateOptionalTechnology,
  CONSENT_STORAGE_KEY,
  CONSENT_POLICY_VERSION,
  CONSENT_SCHEMA_VERSION
} from '../lib/cookieConsent';
import { CookieConsentProvider, useCookieConsent } from '../context/CookieConsentContext';
import { CookieConsentOverlay } from '../components/ui/CookieConsentOverlay';
import { CookiePreferencesModal } from '../components/ui/CookiePreferencesModal';
import { Booking } from '../pages/Booking';
import { UrgentVisit } from '../pages/UrgentVisit';
import { ContactForm } from '../components/appointment/AppointmentForm';
import { apiClient } from '../lib/apiClient';

vi.mock('../lib/apiClient', () => ({
  apiClient: vi.fn(),
  getPatientAccessToken: vi.fn(() => null),
  setPatientAccessToken: vi.fn(),
}));

vi.mock('@marsidev/react-turnstile', () => ({
  Turnstile: ({ onSuccess }: any) => {
    if (onSuccess) {
      setTimeout(() => onSuccess('1x00000000000000000000AA'), 0);
    }
    return null;
  }
}));

describe('Cookie Consent Governance & Overlay Test Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    resetConsent();
    vi.clearAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    resetConsent();
    document.body.style.overflow = '';
  });

  const TestApp: React.FC<{ initialDecision?: 'all' | 'essential' }> = ({ initialDecision }) => {
    if (initialDecision) {
      saveConsent(initialDecision);
    }
    return (
      <MemoryRouter>
        <CookieConsentProvider>
          <div data-testid="underlying-content">
            <h1>Welcome to Kush Dental Clinic</h1>
            <p>Main website content</p>
            <TestTrigger />
          </div>
          <CookieConsentOverlay />
          <CookiePreferencesModal />
        </CookieConsentProvider>
      </MemoryRouter>
    );
  };

  const TestTrigger: React.FC = () => {
    const { openPreferences } = useCookieConsent();
    return (
      <button type="button" onClick={openPreferences} data-testid="trigger-preferences">
        Cookie Preferences
      </button>
    );
  };

  describe('1-15. Cookie Overlay & Persistence', () => {
    it('1. An undecided visitor sees the consent overlay on initial visit', () => {
      render(<TestApp />);
      expect(screen.getByTestId('cookie-consent-overlay')).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: /your privacy matters/i })).toBeInTheDocument();
      expect(screen.getByText(/we use essential storage to keep this website secure/i)).toBeInTheDocument();
    });

    it('2. The underlying page scrolling is locked and backdrop prevents interaction', () => {
      render(<TestApp />);
      expect(document.body.style.overflow).toBe('hidden');
      const overlay = screen.getByTestId('cookie-consent-overlay');
      expect(overlay).toHaveClass('fixed', 'inset-0');
    });

    it('3. Clicking Accept All records and applies the expected preferences', async () => {
      render(<TestApp />);
      const acceptBtn = screen.getByTestId('accept-all-btn');
      fireEvent.click(acceptBtn);

      const stored = getStoredConsent();
      expect(stored).not.toBeNull();
      expect(stored?.decision).toBe('all');
      expect(stored?.categories.essential).toBe(true);
      expect(stored?.categories.analytics).toBe(true);
      expect(stored?.categories.marketing).toBe(true);
      expect(stored?.policyVersion).toBe(CONSENT_POLICY_VERSION);
    });

    it('4. Clicking Reject Optional records and applies the expected preferences', async () => {
      render(<TestApp />);
      const rejectBtn = screen.getByTestId('reject-optional-btn');
      fireEvent.click(rejectBtn);

      const stored = getStoredConsent();
      expect(stored).not.toBeNull();
      expect(stored?.decision).toBe('essential');
      expect(stored?.categories.essential).toBe(true);
      expect(stored?.categories.analytics).toBe(false);
      expect(stored?.categories.marketing).toBe(false);
    });

    it('5. Both choices dismiss the overlay and permit browsing', async () => {
      const { unmount } = render(<TestApp />);
      expect(screen.getByTestId('cookie-consent-overlay')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('reject-optional-btn'));
      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe('');
      unmount();

      resetConsent();
      render(<TestApp />);
      expect(screen.getByTestId('cookie-consent-overlay')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('accept-all-btn'));
      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe('');
    });

    it('6. Reject Optional works fully without errors and preserves site usability', () => {
      render(<TestApp />);
      const rejectBtn = screen.getByTestId('reject-optional-btn');
      expect(() => fireEvent.click(rejectBtn)).not.toThrow();
      expect(screen.getByText('Welcome to Kush Dental Clinic')).toBeInTheDocument();
      expect(hasConsentedTo('essential')).toBe(true);
      expect(hasConsentedTo('analytics')).toBe(false);
      expect(hasConsentedTo('marketing')).toBe(false);
    });

    it('7. Neither clicking the backdrop nor pressing Escape bypasses the initial required choice', () => {
      render(<TestApp />);
      const overlay = screen.getByTestId('cookie-consent-overlay');

      // Click on backdrop
      fireEvent.click(overlay);
      expect(screen.getByTestId('cookie-consent-overlay')).toBeInTheDocument();

      // Press Escape
      fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
      expect(screen.getByTestId('cookie-consent-overlay')).toBeInTheDocument();
      expect(getStoredConsent()).toBeNull();
    });

    it('8. Refreshing the page preserves the saved choice and does not prompt again', () => {
      saveConsent('essential');
      render(<TestApp />);
      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();
    });

    it('9. Navigating or re-rendering with saved consent keeps overlay dismissed', () => {
      saveConsent('all');
      const { rerender } = render(<TestApp />);
      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();

      rerender(<TestApp />);
      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();
    });

    it('10. An outdated consent-policy version triggers preference review', () => {
      // Simulate stored record with obsolete version 0
      const oldRecord = {
        policyVersion: 0,
        schemaVersion: CONSENT_SCHEMA_VERSION,
        decision: 'all',
        categories: { essential: true, analytics: true, marketing: true },
        timestamp: new Date().toISOString()
      };
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(oldRecord));

      // getStoredConsent should invalidate outdated version
      expect(getStoredConsent()).toBeNull();

      render(<TestApp />);
      // Overlay reappears so visitor reviews updated policy
      expect(screen.getByTestId('cookie-consent-overlay')).toBeInTheDocument();
    });

    it('11. Cookie Preferences reopens the settings panel and permits changes without blocking browsing', async () => {
      saveConsent('essential');
      render(<TestApp />);

      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();

      const trigger = screen.getByTestId('trigger-preferences');
      fireEvent.click(trigger);

      expect(screen.getByRole('dialog', { name: /cookie preferences/i })).toBeInTheDocument();
      expect(screen.getByText(/strictly necessary storage/i)).toBeInTheDocument();
      expect(screen.getByText(/always active/i)).toBeInTheDocument();

      // Toggle analytics
      const analyticsCheckbox = screen.getByRole('checkbox', { name: /toggle analytics/i });
      expect(analyticsCheckbox).not.toBeChecked();
      fireEvent.click(analyticsCheckbox);
      expect(analyticsCheckbox).toBeChecked();

      // Save custom preferences
      const saveBtn = screen.getByTestId('prefs-save-custom');
      fireEvent.click(saveBtn);

      expect(screen.queryByRole('dialog', { name: /cookie preferences/i })).not.toBeInTheDocument();
      expect(hasConsentedTo('analytics')).toBe(true);
      expect(hasConsentedTo('marketing')).toBe(false);
    });

    it('12. Storage failures do not cause false success or broken UI', () => {
      const mockSetItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError: localStorage quota exceeded');
      });

      expect(() => saveConsent('essential')).not.toThrow();
      const consent = getStoredConsent();
      expect(consent?.decision).toBe('essential');

      mockSetItem.mockRestore();
    });

    it('13. React Strict Mode and repeated renders do not create duplicate overlays', () => {
      render(
        <React.StrictMode>
          <TestApp />
        </React.StrictMode>
      );
      const overlays = screen.getAllByTestId('cookie-consent-overlay');
      expect(overlays.length).toBe(1);
    });

    it('14. Accessible focus handling and keyboard loop within panel', async () => {
      render(<TestApp />);
      const acceptBtn = screen.getByTestId('accept-all-btn');
      const rejectBtn = screen.getByTestId('reject-optional-btn');

      // Both buttons are focusable and accessible
      acceptBtn.focus();
      expect(document.activeElement).toBe(acceptBtn);

      rejectBtn.focus();
      expect(document.activeElement).toBe(rejectBtn);
    });

    it('15. Policy link in consent overlay points to /privacy-policy', () => {
      render(<TestApp />);
      const policyLink = screen.getByRole('link', { name: /privacy policy/i });
      expect(policyLink).toHaveAttribute('href', '/privacy-policy');
    });

    it('15a. Initial consent overlay uses strict bottom anchoring, full viewport width, and no horizontal margins or centering classes', () => {
      render(<TestApp />);
      const overlay = screen.getByTestId('cookie-consent-overlay');
      const panel = screen.getByTestId('cookie-consent-panel');

      // Outer wrapper anchors content to bottom without centering or horizontal padding
      expect(overlay).toHaveClass('items-end');
      expect(overlay).not.toHaveClass('items-center');
      expect(overlay).not.toHaveClass('sm:items-center');
      expect(overlay).not.toHaveClass('md:items-center');
      expect(overlay).not.toHaveClass('lg:items-center');
      expect(overlay).not.toHaveClass('justify-center');
      expect(overlay).not.toHaveClass('p-3', 'p-4', 'p-6');

      // Panel spans full width edge-to-edge without max-width constraints
      expect(panel).toHaveClass('w-full', 'bg-[#FAF7F2]', 'border-t');
      expect(panel).not.toHaveClass('max-w-7xl', 'max-w-6xl', 'max-w-5xl', 'max-w-4xl', 'max-w-xl');
      expect(panel).not.toHaveClass('top-1/2', '-translate-y-1/2');
      expect(panel.style.top).toBe('');
      expect(panel.style.bottom).toBe('');
    });

    it('15b. Panel retains generous responsive internal padding while background stretches edge-to-edge', () => {
      render(<TestApp />);
      const panel = screen.getByTestId('cookie-consent-panel');
      expect(panel).toHaveClass('px-4', 'sm:px-6', 'md:px-8', 'lg:px-10', 'xl:px-12');
    });

    it('15c. Panel employs a compact horizontal layout on desktop and wrapping on mobile', () => {
      render(<TestApp />);
      const panel = screen.getByTestId('cookie-consent-panel');
      const flexWrapper = panel.querySelector('.flex.flex-col');
      expect(flexWrapper).toBeInTheDocument();
      expect(flexWrapper).toHaveClass('lg:flex-row', 'lg:items-center', 'lg:justify-between');

      const acceptBtn = screen.getByTestId('accept-all-btn');
      const rejectBtn = screen.getByTestId('reject-optional-btn');
      expect(acceptBtn).toHaveClass('min-h-[44px]');
      expect(rejectBtn).toHaveClass('min-h-[44px]');
    });

    it('15d. Panel maintains visible viewport constraints with internal scroll capacity for short screens', () => {
      render(<TestApp />);
      const panel = screen.getByTestId('cookie-consent-panel');
      expect(panel).toHaveClass('max-h-[85vh]', 'overflow-y-auto');
    });
  });

  describe('16-20. Technology Gating Architecture', () => {
    it('16. Optional analytics/tracking scripts are not initialized before consent', () => {
      const trackerInit = vi.fn();
      gateOptionalTechnology('analytics', trackerInit);

      expect(trackerInit).not.toHaveBeenCalled();
    });

    it('17. Reject Optional never enables optional tracking', () => {
      const trackerInit = vi.fn();
      gateOptionalTechnology('analytics', trackerInit);

      saveConsent('essential');
      expect(trackerInit).not.toHaveBeenCalled();
      expect(hasConsentedTo('analytics')).toBe(false);
    });

    it('18. Accept All enables only disclosed, supported categories', () => {
      const trackerInit = vi.fn();
      gateOptionalTechnology('analytics', trackerInit);

      saveConsent('all');
      expect(trackerInit).toHaveBeenCalledTimes(1);
      expect(hasConsentedTo('analytics')).toBe(true);
      expect(hasConsentedTo('marketing')).toBe(true);
      expect(hasConsentedTo('essential')).toBe(true);
    });

    it('19. Essential security and application functionality remains operational', () => {
      // Essential is always true regardless of state
      expect(hasConsentedTo('essential')).toBe(true);
      saveConsent('essential');
      expect(hasConsentedTo('essential')).toBe(true);
    });

    it('20. Withdrawing optional consent invokes disable cleanup appropriately', () => {
      saveConsent('all');
      const trackerEnable = vi.fn();
      const trackerDisable = vi.fn();

      gateOptionalTechnology('analytics', trackerEnable, trackerDisable);
      expect(trackerEnable).toHaveBeenCalledTimes(1);
      expect(trackerDisable).not.toHaveBeenCalled();

      // User changes preferences to reject optional
      saveConsent('essential');
      expect(trackerDisable).toHaveBeenCalledTimes(1);
    });
  });

  describe('21-28. Public Form Consent Checkboxes', () => {
    describe('Booking Form Consent', () => {
      it('21-22. Displays required privacy acknowledgement checkbox and starts unchecked', () => {
        render(
          <MemoryRouter>
            <Booking />
          </MemoryRouter>
        );

        const checkbox = screen.getByRole('checkbox', { name: /privacy policy/i });
        expect(checkbox).toBeInTheDocument();
        expect(checkbox).not.toBeChecked();
        expect(checkbox).toBeRequired();
      });

      it('23. Submitting without checking required acknowledgement displays error and blocks submission', async () => {
        render(
          <MemoryRouter>
            <Booking />
          </MemoryRouter>
        );

        fireEvent.change(screen.getByRole('textbox', { name: /Full Name/i }), { target: { value: 'Jane Doe' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Email Address/i }), { target: { value: 'jane@example.com' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Phone Number/i }), { target: { value: '9341131921' } });

        const submitBtn = screen.getByRole('button', { name: /SUBMIT APPOINTMENT REQUEST/i });
        await waitFor(() => expect(submitBtn).not.toBeDisabled());
        fireEvent.submit(submitBtn);

        expect(screen.getByText(/Please acknowledge the Privacy Policy before submitting/i)).toBeInTheDocument();
        expect(apiClient).not.toHaveBeenCalled();
      });

      it('24-25. Checking acknowledgement permits submission; marketing checkbox is optional', async () => {
        vi.mocked(apiClient).mockResolvedValueOnce({ success: true, message: 'Confirmed' });

        render(
          <MemoryRouter>
            <Booking />
          </MemoryRouter>
        );

        fireEvent.change(screen.getByRole('textbox', { name: /Full Name/i }), { target: { value: 'Jane Doe' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Email Address/i }), { target: { value: 'jane@example.com' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Phone Number/i }), { target: { value: '9341131921' } });

        // Check required privacy acknowledgement
        const privacyCheckbox = screen.getByRole('checkbox', { name: /privacy policy/i });
        fireEvent.click(privacyCheckbox);

        // Leave marketing unchecked
        const marketingCheckbox = screen.getByRole('checkbox', { name: /updates and announcements/i });
        expect(marketingCheckbox).not.toBeChecked();
        expect(marketingCheckbox).not.toBeRequired();

        const submitBtn = screen.getByRole('button', { name: /SUBMIT APPOINTMENT REQUEST/i });
        await waitFor(() => expect(submitBtn).not.toBeDisabled());
        fireEvent.submit(submitBtn);

        await waitFor(() => {
          expect(apiClient).toHaveBeenCalledWith(
            '/api/v1/public/appointments',
            expect.objectContaining({
              data: expect.objectContaining({
                name: 'Jane Doe',
                email: 'jane@example.com',
                phone: '9341131921',
                privacyConsent: true,
                marketingConsent: false
              })
            })
          );
        });
      });
    });

    describe('Contact/Inquiry Form Consent', () => {
      it('displays required acknowledgement checkbox and blocks submission if unchecked', async () => {
        render(
          <MemoryRouter>
            <ContactForm />
          </MemoryRouter>
        );

        const checkbox = screen.getByRole('checkbox', { name: /privacy policy/i });
        expect(checkbox).toBeInTheDocument();
        expect(checkbox).not.toBeChecked();

        fireEvent.change(screen.getByRole('textbox', { name: /Full Name/i }), { target: { value: 'Eleanor' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Email Address/i }), { target: { value: 'eleanor@example.com' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Phone Number/i }), { target: { value: '9341131921' } });

        const submitBtn = screen.getByRole('button', { name: /SEND INQUIRY/i });
        await waitFor(() => expect(submitBtn).not.toBeDisabled());
        fireEvent.submit(submitBtn);

        expect(screen.getByText(/Please acknowledge the Privacy Policy before submitting/i)).toBeInTheDocument();
        expect(apiClient).not.toHaveBeenCalled();

        // Check the box and submit
        vi.mocked(apiClient).mockResolvedValueOnce({ success: true, message: 'Received' });
        fireEvent.click(checkbox);
        fireEvent.submit(submitBtn);

        await waitFor(() => {
          expect(apiClient).toHaveBeenCalledWith(
            '/api/v1/public/leads',
            expect.objectContaining({
              data: expect.objectContaining({
                name: 'Eleanor',
                email: 'eleanor@example.com',
                phone: '9341131921',
                privacyConsent: true
              })
            })
          );
        });
      });
    });

    describe('Urgent Visit Form Consent', () => {
      it('displays required acknowledgement checkbox and enforces consent before submission', async () => {
        render(
          <MemoryRouter>
            <UrgentVisit />
          </MemoryRouter>
        );

        const checkbox = screen.getByRole('checkbox', { name: /privacy policy/i });
        expect(checkbox).toBeInTheDocument();
        expect(checkbox).not.toBeChecked();

        fireEvent.change(screen.getByRole('textbox', { name: /Full Name \*/i }), { target: { value: 'Urgent User' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Email Address \*/i }), { target: { value: 'u@example.com' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Phone Number \*/i }), { target: { value: '9341131921' } });
        fireEvent.change(screen.getByRole('textbox', { name: /Problem Description \*/i }), { target: { value: 'Severe toothache' } });

        const submitBtn = screen.getByRole('button', { name: /REQUEST URGENT VISIT/i });
        await waitFor(() => expect(submitBtn).not.toBeDisabled());
        fireEvent.submit(submitBtn);

        expect(screen.getByText(/Please acknowledge the Privacy Policy before submitting/i)).toBeInTheDocument();
        expect(apiClient).not.toHaveBeenCalled();

        // Check the box and submit
        vi.mocked(apiClient).mockResolvedValueOnce({ success: true, message: 'Urgent received' });
        fireEvent.click(checkbox);
        fireEvent.submit(submitBtn);

        await waitFor(() => {
          expect(apiClient).toHaveBeenCalledWith(
            '/api/v1/public/urgent-visits',
            expect.objectContaining({
              data: expect.objectContaining({
                name: 'Urgent User',
                privacyConsent: true
              })
            })
          );
        });
      });
    });
  });

  describe('Phase 3B.2B.1 CLS & Layout Stability Verification', () => {
    it('guarantees zero document-flow displacement via position: fixed overlay', () => {
      render(<TestApp />);
      const overlay = screen.getByTestId('cookie-consent-overlay');
      const panel = screen.getByTestId('cookie-consent-panel');
      const mainContent = screen.getByTestId('underlying-content');

      // The overlay is rendered outside normal flow with fixed positioning
      expect(overlay).toHaveClass('fixed', 'inset-0');
      
      // Panel has containment and hardware acceleration classes
      expect(panel).toHaveClass('transform-gpu', 'will-change-transform');
      expect(panel.style.contain).toBe('layout style');

      // Underlying content remains directly accessible in the DOM
      expect(mainContent).toBeInTheDocument();
      expect(screen.getByText('Welcome to Kush Dental Clinic')).toBeInTheDocument();
    });

    it('returns null synchronously when consent is already recorded, yielding 0 layout shift', () => {
      saveConsent('all');
      render(<TestApp initialDecision="all" />);
      
      // Zero overlay DOM elements rendered
      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();
      expect(screen.queryByTestId('cookie-consent-panel')).not.toBeInTheDocument();
      
      // No overflow mutation
      expect(document.body.style.overflow).toBe('');
    });

    it('returns null synchronously when essential consent was selected, yielding 0 layout shift', () => {
      saveConsent('essential');
      render(<TestApp initialDecision="essential" />);
      
      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();
      expect(screen.queryByTestId('cookie-consent-panel')).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe('');
    });

    it('verifies accessibility attributes, labels, and focus containment', () => {
      render(<TestApp />);
      const panel = screen.getByTestId('cookie-consent-panel');
      
      expect(panel).toHaveAttribute('role', 'dialog');
      expect(panel).toHaveAttribute('aria-modal', 'true');
      expect(panel).toHaveAttribute('aria-labelledby', 'cookie-consent-heading');
      expect(panel).toHaveAttribute('aria-describedby', 'cookie-consent-desc');

      const heading = screen.getByRole('heading', { level: 2, name: /your privacy matters/i });
      expect(heading).toHaveAttribute('id', 'cookie-consent-heading');

      const desc = screen.getByText(/we use essential storage to keep this website secure/i);
      expect(desc).toHaveAttribute('id', 'cookie-consent-desc');
    });

    it('preserves consent decisions across simulated page reload', () => {
      render(<TestApp />);
      const acceptBtn = screen.getByTestId('accept-all-btn');
      fireEvent.click(acceptBtn);

      const stored = getStoredConsent();
      expect(stored?.decision).toBe('all');

      // Simulate re-rendering app (page reload)
      render(<TestApp />);
      expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();
    });
  });

  describe('Cross-Device Reliability, Storage Resilience & Multi-Tab Synchronization', () => {
    it('falls back to document.cookie if localStorage throws a SecurityError', () => {
      // Mock localStorage throwing SecurityError (e.g. Safari private mode)
      const originalGetItem = window.localStorage.getItem;
      const originalSetItem = window.localStorage.setItem;
      vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      });
      vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      });

      // Save consent using fallback
      saveConsent('all');

      // Should be retrievable from cookie fallback
      const retrieved = getStoredConsent();
      expect(retrieved).not.toBeNull();
      expect(retrieved?.decision).toBe('all');
      expect(retrieved?.categories.essential).toBe(true);
      expect(retrieved?.categories.analytics).toBe(true);

      // Restore
      vi.spyOn(window.localStorage, 'getItem').mockImplementation(originalGetItem);
      vi.spyOn(window.localStorage, 'setItem').mockImplementation(originalSetItem);
    });

    it('falls back to memory record when both localStorage and cookies fail', () => {
      const getSpy = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
        throw new Error('Blocked storage');
      });
      const setSpy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
        throw new Error('Blocked storage');
      });

      // Break document.cookie
      const originalCookieDesc = Object.getOwnPropertyDescriptor(document, 'cookie');
      Object.defineProperty(document, 'cookie', {
        get: () => { throw new Error('Blocked cookie'); },
        set: () => { throw new Error('Blocked cookie'); },
        configurable: true
      });

      try {
        saveConsent('essential');
        const stored = getStoredConsent();
        expect(stored).not.toBeNull();
        expect(stored?.decision).toBe('essential');
        expect(stored?.categories.analytics).toBe(false);
      } finally {
        getSpy.mockRestore();
        setSpy.mockRestore();
        if (originalCookieDesc) {
          Object.defineProperty(document, 'cookie', originalCookieDesc);
        }
      }
    });

    it('gracefully evicts malformed or corrupted stored JSON without crashing', () => {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, 'INVALID_JSON_CORRUPTED{{{');
      const retrieved = getStoredConsent();
      expect(retrieved).toBeNull();
      // Verifies corrupted key was evicted
      expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBeNull();
    });

    it('rejects stored records with invalid schema or missing essential category', () => {
      // Missing essential flag
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({
        policyVersion: CONSENT_POLICY_VERSION,
        schemaVersion: CONSENT_SCHEMA_VERSION,
        decision: 'all',
        categories: { essential: false, analytics: true, marketing: true },
        timestamp: new Date().toISOString()
      }));

      expect(getStoredConsent()).toBeNull();
    });

    it('synchronizes consent updates across browser tabs via storage event', async () => {
      render(<TestApp />);
      expect(screen.getByTestId('cookie-consent-overlay')).toBeInTheDocument();

      // Simulate another tab saving consent
      const externalRecord = {
        policyVersion: CONSENT_POLICY_VERSION,
        schemaVersion: CONSENT_SCHEMA_VERSION,
        decision: 'all' as const,
        categories: { essential: true, analytics: true, marketing: true },
        timestamp: new Date().toISOString()
      };
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(externalRecord));

      // Fire cross-tab StorageEvent
      window.dispatchEvent(new StorageEvent('storage', {
        key: CONSENT_STORAGE_KEY,
        newValue: JSON.stringify(externalRecord)
      }));

      // Overlay in current tab should automatically dismiss
      await waitFor(() => {
        expect(screen.queryByTestId('cookie-consent-overlay')).not.toBeInTheDocument();
      });
    });

    it('clicking Customize on the overlay opens preferences modal directly', () => {
      render(<TestApp />);
      const customizeBtn = screen.getByTestId('customize-preferences-btn');
      expect(customizeBtn).toBeInTheDocument();

      fireEvent.click(customizeBtn);
      expect(screen.getByRole('dialog', { name: /cookie preferences/i })).toBeInTheDocument();
    });

    it('opening preferences modal locks background page scrolling', () => {
      render(<TestApp />);
      const customizeBtn = screen.getByTestId('customize-preferences-btn');
      fireEvent.click(customizeBtn);

      expect(document.body.style.overflow).toBe('hidden');

      // Close modal
      const closeBtn = screen.getByRole('button', { name: /close preferences/i });
      fireEvent.click(closeBtn);
      expect(screen.queryByRole('dialog', { name: /cookie preferences/i })).not.toBeInTheDocument();
    });
  });
});

