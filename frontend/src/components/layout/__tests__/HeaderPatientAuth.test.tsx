import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { Header } from '../Header';
import { PatientAuthProvider, usePatientAuth } from '../../../context/PatientAuthContext';
import { LoadingProvider } from '../../../context/LoadingContext';

const { mockApiClient } = vi.hoisted(() => ({
  mockApiClient: vi.fn(),
}));

vi.mock('../../../lib/apiClient', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    apiClient: mockApiClient,
    default: mockApiClient,
    setPatientAccessToken: vi.fn(),
    refreshPatientSession: vi.fn().mockRejectedValue(new Error('No refresh token')),
  };
});

describe('Header Navbar Logged-Out vs Authenticated States', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders single LOGIN button and NO Book a Visit or Patient Portal links when logged out', async () => {
    render(
      <MemoryRouter>
        <LoadingProvider>
          <PatientAuthProvider>
            <Header />
          </PatientAuthProvider>
        </LoadingProvider>
      </MemoryRouter>
    );

    // 1. Should show LOGIN button in desktop header
    const loginButton = screen.getByTestId('navbar-login-button');
    expect(loginButton).toBeInTheDocument();
    expect(loginButton).toHaveTextContent(/login/i);

    // 2. Should NOT show "Patient Portal" link
    expect(screen.queryByText(/patient portal/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /patient portal/i })).not.toBeInTheDocument();

    // 3. Should NOT show "BOOK A VISIT" link when logged out
    expect(screen.queryByRole('link', { name: /book a visit/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/book a visit/i)).not.toBeInTheDocument();

    // 4. Clicking LOGIN opens PatientLoginModal directly
    fireEvent.click(loginButton);
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Patient Sign In')).toBeInTheDocument();
    });
  });

  it('renders BOOK A VISIT, PatientNotificationBell, and PatientProfileMenu when authenticated', async () => {
    mockApiClient.mockImplementation(async (url) => {
      if (url === '/api/v1/patient-portal/auth/login') {
        return {
          access_token: 'fake-jwt',
          token_type: 'bearer',
          mustChangePassword: false,
          requiresProfileSelection: false,
          selectedPatient: {
            id: 'p-1',
            fullName: 'Ananya Sharma',
            phone: '+91 9123456780',
            isFamilyHead: true,
          },
          availableProfiles: [
            {
              id: 'p-1',
              fullName: 'Ananya Sharma',
              phone: '+91 9123456780',
              isFamilyHead: true,
            },
          ],
        };
      }
      if (url === '/api/v1/patient-portal/me') {
        return {
          account: {
            id: 'acc-1',
            email: 'ananya@example.com',
            familyId: 'fam-ananya',
            mustChangePassword: false,
            isActive: true,
            createdAt: '2026-10-31T00:00:00Z',
          },
          selectedPatient: {
            id: 'p-1',
            fullName: 'Ananya Sharma',
            phone: '+91 9123456780',
            isFamilyHead: true,
          },
          availableProfiles: [
            {
              id: 'p-1',
              fullName: 'Ananya Sharma',
              phone: '+91 9123456780',
              isFamilyHead: true,
            },
          ],
        };
      }
      if (url.includes('/api/v1/patient-portal/notifications')) {
        return {
          notifications: [],
          total: 0,
          unreadCount: 0,
        };
      }
      return {};
    });

    const AuthTestHarness = () => {
      const { login } = usePatientAuth();
      return (
        <div>
          <button
            type="button"
            data-testid="trigger-login"
            onClick={() => login({ email: 'ananya@example.com', password: 'password' })}
          >
            Log In Ananya
          </button>
          <Header />
        </div>
      );
    };

    render(
      <MemoryRouter>
        <LoadingProvider>
          <PatientAuthProvider>
            <AuthTestHarness />
          </PatientAuthProvider>
        </LoadingProvider>
      </MemoryRouter>
    );

    // Initially logged out: shows LOGIN button
    expect(screen.getByTestId('navbar-login-button')).toBeInTheDocument();

    // Perform login
    fireEvent.click(screen.getByTestId('trigger-login'));

    // Authenticated state asserts:
    await waitFor(() => {
      // 1. LOGIN button is removed
      expect(screen.queryByTestId('navbar-login-button')).not.toBeInTheDocument();

      // 2. BOOK A VISIT button is present
      const bookButtons = screen.getAllByRole('link', { name: /book a visit/i });
      expect(bookButtons.length).toBeGreaterThanOrEqual(1);

      // 3. Notification bell is present (desktop & mobile)
      expect(screen.getAllByTestId('patient-notification-bell').length).toBeGreaterThanOrEqual(1);

      // 4. Patient profile menu trigger is present with patient's name
      expect(screen.getAllByTestId('patient-profile-menu-trigger').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Ananya Sharma').length).toBeGreaterThanOrEqual(1);
    });
  });
});
