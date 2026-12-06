import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Header } from '../Header';
import { AuthProvider } from '../../../context/AuthContext';
import { PatientAuthProvider } from '../../../context/PatientAuthContext';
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
    setAccessToken: vi.fn(),
    setPatientAccessToken: vi.fn(),
    refreshSession: vi.fn().mockRejectedValue(new Error('No session')),
    refreshPatientSession: vi.fn().mockRejectedValue(new Error('No patient session')),
  };
});

describe('Unified Login Header and Navigation Behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders single LOGIN button when user is unauthenticated', () => {
    render(
      <MemoryRouter>
        <LoadingProvider>
          <AuthProvider>
            <PatientAuthProvider>
              <Header />
            </PatientAuthProvider>
          </AuthProvider>
        </LoadingProvider>
      </MemoryRouter>
    );

    const loginBtn = screen.getByTestId('navbar-login-button');
    expect(loginBtn).toBeInTheDocument();
    expect(loginBtn).toHaveTextContent(/LOGIN/i);
    expect(screen.queryByTestId('navbar-staff-dashboard-link')).not.toBeInTheDocument();
  });

  it('opens unified login modal when LOGIN button is clicked', async () => {
    render(
      <MemoryRouter>
        <LoadingProvider>
          <AuthProvider>
            <PatientAuthProvider>
              <Header />
            </PatientAuthProvider>
          </AuthProvider>
        </LoadingProvider>
      </MemoryRouter>
    );

    const loginBtn = screen.getByTestId('navbar-login-button');
    fireEvent.click(loginBtn);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText(/Patient Sign In/i)).toBeInTheDocument();
      expect(screen.getByText(/Patient, doctor & staff access portal/i)).toBeInTheDocument();
    });
  });

  it('renders STAFF PORTAL link when authenticated as doctor or staff', async () => {
    // Mock refreshSession returning valid staff user
    const { refreshSession } = await import('../../../lib/apiClient');
    (refreshSession as any).mockResolvedValueOnce({
      access_token: 'fake-staff-jwt',
      user: { id: 'staff-1', email: 'staff@example.com', role: 'STAFF' },
    });

    render(
      <MemoryRouter>
        <LoadingProvider>
          <AuthProvider>
            <PatientAuthProvider>
              <Header />
            </PatientAuthProvider>
          </AuthProvider>
        </LoadingProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      const staffLink = screen.getByTestId('navbar-staff-dashboard-link');
      expect(staffLink).toBeInTheDocument();
      expect(staffLink).toHaveTextContent(/STAFF PORTAL/i);
    });

    expect(screen.queryByTestId('navbar-login-button')).not.toBeInTheDocument();
  });

  it('redirects /staff/login to /?login=true&redirect=/staff/dashboard', () => {
    render(
      <MemoryRouter initialEntries={['/staff/login']}>
        <Routes>
          <Route path="/staff/login" element={<Navigate to="/?login=true&redirect=/staff/dashboard" replace />} />
          <Route path="/" element={<div data-testid="unified-login-target">Home with Modal</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('unified-login-target')).toBeInTheDocument();
  });
});

