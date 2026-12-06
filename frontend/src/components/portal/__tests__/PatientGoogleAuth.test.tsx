import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '../../../lib/apiClient';
import { AuthProvider } from '../../../context/AuthContext';
import { PatientAuthProvider, usePatientAuth } from '../../../context/PatientAuthContext';
import { PatientLoginModal } from '../PatientLoginModal';

vi.mock('../../../lib/apiClient', () => ({
  default: vi.fn(),
  apiClient: vi.fn(),
  setAccessToken: vi.fn(),
  refreshSession: vi.fn(),
  setPatientAccessToken: vi.fn(),
  refreshPatientSession: vi.fn(),
}));

vi.mock('../../../lib/sessionHints', () => ({
  hasStaffSessionHint: vi.fn(() => false),
  setStaffSessionMarker: vi.fn(),
  hasPatientSessionHint: vi.fn(() => false),
  setPatientSessionMarker: vi.fn(),
}));

const GoogleHookProbe = ({ onReady }: { onReady: (fn: (cred: string) => Promise<any>) => void }) => {
  const { loginWithGoogle } = usePatientAuth();
  onReady(loginWithGoogle);
  return null;
};

describe('Patient Google Auth & Modal Resilience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '987378285583-testclient.apps.googleusercontent.com');
    delete (window as any).google;
    document.getElementById('google-gsi-client')?.remove();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete (window as any).google;
    document.getElementById('google-gsi-client')?.remove();
  });

  it('does not retry /patient-portal/auth/google on 401, 403, or 503 failures', async () => {
    let triggerGoogle!: (cred: string) => Promise<any>;

    render(
      <PatientAuthProvider>
        <GoogleHookProbe onReady={(fn) => { triggerGoogle = fn; }} />
      </PatientAuthProvider>
    );

    for (const [status, message] of [
      [401, 'Invalid or expired Google identity token'],
      [403, 'Google account is not authorized. Please contact the clinic.'],
      [503, 'Google authentication service is temporarily unavailable. Please try again.'],
    ] as const) {
      vi.mocked(apiClient).mockReset();
      vi.mocked(apiClient).mockRejectedValueOnce({ status, message });

      await expect(triggerGoogle('fake-jwt-credential')).rejects.toMatchObject({ status, message });
      expect(apiClient).toHaveBeenCalledTimes(1);
      expect(apiClient).toHaveBeenCalledWith(
        '/api/v1/auth/google',
        expect.objectContaining({
          method: 'POST',
          data: { credential: 'fake-jwt-credential' },
          skipAuth: true,
        })
      );
    }
  });

  it('renders Google button and surfaces backend 503 message clearly when Google verification is unavailable', async () => {
    let gsiCallback: ((resp: { credential?: string }) => void) | null = null;
    (window as any).google = {
      accounts: {
        id: {
          initialize: vi.fn((cfg: any) => {
            gsiCallback = cfg.callback;
          }),
          renderButton: vi.fn(),
        },
      },
    };

    vi.mocked(apiClient).mockRejectedValueOnce({
      status: 503,
      message: 'Google authentication service is temporarily unavailable. Please try again.',
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={true} onClose={vi.fn()} />
          </PatientAuthProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(gsiCallback).not.toBeNull());

    await act(async () => {
      await gsiCallback!({ credential: 'header.payload.signature' });
    });

    await waitFor(() => {
      expect(
        screen.getByText('Google authentication service is temporarily unavailable. Please try again.')
      ).toBeInTheDocument();
    });
    expect(screen.queryByText(/not configured on this server/i)).not.toBeInTheDocument();
  });

  it('removes failed GSI script tag so reopening modal retries loading Google SDK', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <AuthProvider>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={true} onClose={vi.fn()} />
          </PatientAuthProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    const script1 = document.getElementById('google-gsi-client') as HTMLScriptElement | null;
    expect(script1).not.toBeNull();

    act(() => {
      script1!.onerror!(new Event('error'));
    });

    await waitFor(() => {
      expect(document.getElementById('google-gsi-client')).toBeNull();
    });

    rerender(
      <MemoryRouter>
        <AuthProvider>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={false} onClose={vi.fn()} />
          </PatientAuthProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    rerender(
      <MemoryRouter>
        <AuthProvider>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={true} onClose={vi.fn()} />
          </PatientAuthProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(document.getElementById('google-gsi-client')).not.toBeNull();
  });

  it('preserves standard email and password sign-in alongside Google Sign-In', async () => {
    const onClose = vi.fn();
    vi.mocked(apiClient).mockResolvedValueOnce({
      access_token: 'pat-token',
      role: 'PATIENT',
      mustChangePassword: false,
      requiresProfileSelection: false,
      availableProfiles: [{ id: 'p1', fullName: 'Active Patient', phone: '9876543210', isFamilyHead: true }],
      selectedPatient: { id: 'p1', fullName: 'Active Patient', phone: '9876543210', isFamilyHead: true },
      account: { id: 'acc1', email: 'active@example.com', familyId: 'fam1', mustChangePassword: false, isActive: true, createdAt: '2026-01-01T00:00:00Z' },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <PatientAuthProvider>
            <PatientLoginModal isOpen={true} onClose={onClose} />
          </PatientAuthProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Registered Email/i), { target: { value: 'active@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: '9876543210' } });
    fireEvent.submit(screen.getByRole('button', { name: /SIGN IN/i }));

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        '/api/v1/auth/login',
        expect.objectContaining({
          method: 'POST',
          data: { email: 'active@example.com', password: '9876543210' },
          skipAuth: true,
        })
      );
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
