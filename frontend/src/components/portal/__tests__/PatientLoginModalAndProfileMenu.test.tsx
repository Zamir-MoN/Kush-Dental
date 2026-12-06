import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { PatientLoginModal } from '../PatientLoginModal';
import { PatientProfileMenu } from '../PatientProfileMenu';
import { PatientAuthProvider, usePatientAuth } from '../../../context/PatientAuthContext';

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

describe('PatientLoginModal & PatientProfileMenu Dropdown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('PatientLoginModal', () => {
    it('does not render when isOpen is false', () => {
      render(
        <MemoryRouter>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={false} onClose={vi.fn()} />
          </PatientAuthProvider>
        </MemoryRouter>
      );

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByText(/patient sign in/i)).not.toBeInTheDocument();
    });

    it('renders cleanly in-place when isOpen is true with luxury styling and phone hint', () => {
      render(
        <MemoryRouter>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={true} onClose={vi.fn()} />
          </PatientAuthProvider>
        </MemoryRouter>
      );

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Patient Sign In')).toBeInTheDocument();
      expect(screen.getByLabelText(/registered email/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
      expect(screen.getByText(/first time logging in\?/i)).toBeInTheDocument();
      expect(screen.getByText(/your initial password is your 10-digit registered phone number/i)).toBeInTheDocument();
      expect(screen.getByTestId('patient-login-submit')).toBeInTheDocument();
      expect(screen.getByTestId('google-patient-signin-section')).toBeInTheDocument();
    });

    it('invokes onClose when clicking close X button', () => {
      const handleClose = vi.fn();
      render(
        <MemoryRouter>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={true} onClose={handleClose} />
          </PatientAuthProvider>
        </MemoryRouter>
      );

      fireEvent.click(screen.getByTestId('patient-login-modal-close'));
      expect(handleClose).toHaveBeenCalledTimes(1);
    });

    it('dismisses on Escape key press', () => {
      const handleClose = vi.fn();
      render(
        <MemoryRouter>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={true} onClose={handleClose} />
          </PatientAuthProvider>
        </MemoryRouter>
      );

      fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
      expect(handleClose).toHaveBeenCalledTimes(1);
    });

    it('performs login and triggers onClose without page redirect', async () => {
      const handleClose = vi.fn();
      const handleSuccess = vi.fn();

      mockApiClient.mockImplementation(async (url) => {
        if (url === '/api/v1/patient-portal/auth/login') {
          return {
            access_token: 'fake-jwt',
            token_type: 'bearer',
            mustChangePassword: false,
            requiresProfileSelection: false,
            selectedPatient: {
              id: 'p-1',
              fullName: 'Aarav Patel',
              phone: '+91 9876543210',
              isFamilyHead: true,
            },
            availableProfiles: [
              {
                id: 'p-1',
                fullName: 'Aarav Patel',
                phone: '+91 9876543210',
                isFamilyHead: true,
              },
            ],
          };
        }
        if (url === '/api/v1/patient-portal/me') {
          return {
            account: {
              id: 'acc-1',
              email: 'aarav@example.com',
              familyId: 'fam-1',
              mustChangePassword: false,
              isActive: true,
              createdAt: '2026-10-31T00:00:00Z',
            },
            selectedPatient: {
              id: 'p-1',
              fullName: 'Aarav Patel',
              phone: '+91 9876543210',
              isFamilyHead: true,
            },
            availableProfiles: [
              {
                id: 'p-1',
                fullName: 'Aarav Patel',
                phone: '+91 9876543210',
                isFamilyHead: true,
              },
            ],
          };
        }
        return {};
      });

      render(
        <MemoryRouter>
          <PatientAuthProvider>
            <PatientLoginModal
              isOpen={true}
              onClose={handleClose}
              onSuccess={handleSuccess}
            />
          </PatientAuthProvider>
        </MemoryRouter>
      );

      fireEvent.change(screen.getByLabelText(/registered email/i), {
        target: { value: 'aarav@example.com' },
      });
      fireEvent.change(screen.getByLabelText(/^password$/i), {
        target: { value: '9876543210' },
      });

      fireEvent.click(screen.getByTestId('patient-login-submit'));

      await waitFor(() => {
        expect(handleSuccess).toHaveBeenCalledTimes(1);
        expect(handleClose).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('PatientProfileMenu', () => {
    it('is hidden when not authenticated', () => {
      render(
        <MemoryRouter>
          <PatientAuthProvider>
            <PatientProfileMenu />
          </PatientAuthProvider>
        </MemoryRouter>
      );

      expect(screen.queryByTestId('patient-profile-menu-trigger')).not.toBeInTheDocument();
    });

    it('displays patient name and dropdown without any dashboard navigation links', async () => {
      // Setup authenticated state with mock
      mockApiClient.mockImplementation(async (url) => {
        if (url === '/api/v1/patient-portal/auth/login') {
          return {
            access_token: 'fake-jwt',
            token_type: 'bearer',
            mustChangePassword: false,
            requiresProfileSelection: false,
            selectedPatient: {
              id: 'p-1',
              fullName: 'Vikram Malhotra',
              phone: '+91 9988776655',
              isFamilyHead: true,
            },
            availableProfiles: [
              {
                id: 'p-1',
                fullName: 'Vikram Malhotra',
                phone: '+91 9988776655',
                isFamilyHead: true,
              },
              {
                id: 'p-2',
                fullName: 'Pooja Malhotra',
                phone: '+91 9988776655',
                isFamilyHead: false,
              },
            ],
          };
        }
        if (url === '/api/v1/patient-portal/me') {
          return {
            account: {
              id: 'acc-1',
              email: 'vikram@example.com',
              familyId: 'fam-vikram',
              mustChangePassword: false,
              isActive: true,
              createdAt: '2026-10-31T00:00:00Z',
            },
            selectedPatient: {
              id: 'p-1',
              fullName: 'Vikram Malhotra',
              phone: '+91 9988776655',
              isFamilyHead: true,
            },
            availableProfiles: [
              {
                id: 'p-1',
                fullName: 'Vikram Malhotra',
                phone: '+91 9988776655',
                isFamilyHead: true,
              },
              {
                id: 'p-2',
                fullName: 'Pooja Malhotra',
                phone: '+91 9988776655',
                isFamilyHead: false,
              },
            ],
          };
        }
        return {};
      });

      const AuthenticateWrapper = () => {
        const { login } = usePatientAuth();
        return (
          <div>
            <button
              type="button"
              data-testid="login-btn"
              onClick={() => login({ email: 'vikram@example.com', password: 'password' })}
            >
              Do Login
            </button>
            <PatientProfileMenu />
          </div>
        );
      };

      render(
        <MemoryRouter>
          <PatientAuthProvider>
            <AuthenticateWrapper />
          </PatientAuthProvider>
        </MemoryRouter>
      );

      // Trigger login to populate context
      fireEvent.click(screen.getByTestId('login-btn'));

      // Wait for profile trigger to appear with Vikram's name
      await waitFor(() => {
        expect(screen.getByTestId('patient-profile-menu-trigger')).toBeInTheDocument();
      });

      expect(screen.getAllByText('Vikram Malhotra').length).toBeGreaterThanOrEqual(1);

      // Open the dropdown
      fireEvent.click(screen.getByTestId('patient-profile-menu-trigger'));

      // Assert dropdown content
      await waitFor(() => {
        expect(screen.getByTestId('switch-profile-action')).toBeInTheDocument();
        expect(screen.getByTestId('patient-logout-action')).toBeInTheDocument();
      });

      // Verify STRICTLY NO links to /portal/profile or "My Profile" dashboard
      expect(screen.queryByText(/my profile/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /profile/i })).not.toBeInTheDocument();

      // Verify Switch Profile button displays profile count
      expect(screen.getByText('2 profiles')).toBeInTheDocument();
    });
  });
});

