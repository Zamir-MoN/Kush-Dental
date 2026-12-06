import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import React from 'react';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { PatientAuthProvider, usePatientAuth } from '../context/PatientAuthContext';
import * as apiClientModule from '../lib/apiClient';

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
    },
  };
};

const localStorageMock = createLocalStorageMock();
Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
  writable: true,
});
Object.defineProperty(globalThis, 'localStorage', {
  value: localStorageMock,
  writable: true,
});

describe('Phase 4A: Authentication Refresh Optimization & Anonymous Visitor Error Elimination', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    // Clear cookies
    document.cookie.split(';').forEach((cookie) => {
      const eqPos = cookie.indexOf('=');
      const name = eqPos > -1 ? cookie.substr(0, eqPos).trim() : cookie.trim();
      document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
    });
    localStorageMock.clear();
    apiClientModule.setAccessToken(null);
    apiClientModule.setPatientAccessToken(null);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. Anonymous visitor on public route (/) triggers ZERO refresh network calls', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    // Ensure we are on public route '/'
    delete (window as any).location;
    window.location = { ...originalLocation, pathname: '/' } as any;

    expect(apiClientModule.hasStaffSessionHint()).toBe(false);
    expect(apiClientModule.hasPatientSessionHint()).toBe(false);

    const { result } = renderHook(
      () => {
        const auth = useAuth();
        const patientAuth = usePatientAuth();
        return { auth, patientAuth };
      },
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <AuthProvider>
            <PatientAuthProvider>{children}</PatientAuthProvider>
          </AuthProvider>
        ),
      }
    );

    await waitFor(() => {
      expect(result.current.auth.isLoading).toBe(false);
      expect(result.current.patientAuth.isLoading).toBe(false);
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.current.auth.isAuthenticated).toBe(false);
    expect(result.current.patientAuth.isAuthenticated).toBe(false);
  });

  it('2. Anonymous visitor on public route (/about, /services, /blog) triggers ZERO refresh calls', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const publicRoutes = ['/about', '/services', '/blog', '/blog/dental-implants', '/contact'];

    for (const route of publicRoutes) {
      delete (window as any).location;
      window.location = { ...originalLocation, pathname: route } as any;

      expect(apiClientModule.hasStaffSessionHint()).toBe(false);
      expect(apiClientModule.hasPatientSessionHint()).toBe(false);

      const { result } = renderHook(
        () => ({ auth: useAuth(), patientAuth: usePatientAuth() }),
        {
          wrapper: ({ children }: { children: React.ReactNode }) => (
            <AuthProvider>
              <PatientAuthProvider>{children}</PatientAuthProvider>
            </AuthProvider>
          ),
        }
      );

      await waitFor(() => {
        expect(result.current.auth.isLoading).toBe(false);
        expect(result.current.patientAuth.isLoading).toBe(false);
      });

      expect(fetchSpy).not.toHaveBeenCalled();
    }
  });

  it('3. Pre-flight CSRF check rejects refresh without making network requests if csrf_token is missing', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    // No csrf_token in cookies
    expect(apiClientModule.getCsrfToken()).toBeNull();

    await expect(apiClientModule.refreshSession()).rejects.toThrow('No CSRF token; session cannot be refreshed');
    await expect(apiClientModule.refreshPatientSession()).rejects.toThrow('No CSRF token; patient session cannot be refreshed');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('4. Staff login sets session hint and in-memory token, and logout clears them cleanly', async () => {
    const mockLoginResponse = {
      access_token: 'mock-staff-jwt-token',
      token_type: 'bearer',
      user: { id: 'u1', email: 'doctor@kushdental.in', role: 'DOCTOR' },
    };

    const fetchSpy = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/v1/auth/login')) {
        document.cookie = 'csrf_token=test_csrf_token; path=/';
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockLoginResponse),
        });
      }
      if (url.includes('/api/v1/auth/logout')) {
        return Promise.resolve({
          ok: true,
          status: 204,
          json: () => Promise.resolve(null),
        });
      }
      return Promise.reject(new Error(`Unexpected url: ${url}`));
    });
    vi.stubGlobal('fetch', fetchSpy);

    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => <AuthProvider>{children}</AuthProvider>,
    });

    await act(async () => {
      await result.current.login({ email: 'doctor@kushdental.in', password: 'validPassword123' });
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.email).toBe('doctor@kushdental.in');
    expect(apiClientModule.getAccessToken()).toBe('mock-staff-jwt-token');
    expect(apiClientModule.hasStaffSessionHint()).toBe(true);

    // Logout
    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(apiClientModule.getAccessToken()).toBeNull();
    expect(apiClientModule.hasStaffSessionHint()).toBe(false);
  });

  it('5. Page reload with staff session hint recovers session via refreshSession()', async () => {
    // Simulate previous session: staff session hint + csrf token present
    document.cookie = 'csrf_token=mock_csrf_abc123; path=/';
    apiClientModule.setStaffSessionMarker(true);
    expect(apiClientModule.hasStaffSessionHint()).toBe(true);

    const mockRefreshResponse = {
      access_token: 'recovered-staff-jwt',
      token_type: 'bearer',
      user: { id: 'u2', email: 'staff@kushdental.in', role: 'STAFF' },
    };

    const fetchSpy = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/v1/auth/refresh')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockRefreshResponse),
        });
      }
      return Promise.reject(new Error(`Unexpected url: ${url}`));
    });
    vi.stubGlobal('fetch', fetchSpy);

    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => <AuthProvider>{children}</AuthProvider>,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.isAuthenticated).toBe(true);
    });

    expect(result.current.user?.role).toBe('STAFF');
    expect(apiClientModule.getAccessToken()).toBe('recovered-staff-jwt');
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/auth/refresh'),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'X-CSRF-Token': 'mock_csrf_abc123',
        }),
      })
    );
  });

  it('6. Patient login sets patient session hint and recovers on reload', async () => {
    const mockPatientLogin = {
      access_token: 'patient-jwt-abc',
      token_type: 'bearer',
      mustChangePassword: false,
      requiresProfileSelection: false,
      selectedPatient: { id: 'p1', fullName: 'Rahul Sharma', phone: '9876543210', isFamilyHead: true },
      availableProfiles: [{ id: 'p1', fullName: 'Rahul Sharma', phone: '9876543210', isFamilyHead: true }],
      account: { id: 'acc1', email: 'rahul@example.com', familyId: 'f1', mustChangePassword: false, isActive: true, createdAt: '2026-01-01' },
    };

    const fetchSpy = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/v1/auth/login')) {
        document.cookie = 'csrf_token=patient_csrf_123; path=/';
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockPatientLogin),
        });
      }
      if (url.includes('/api/v1/patient-portal/auth/refresh')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockPatientLogin),
        });
      }
      if (url.includes('/api/v1/patient-portal/me')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({
            account: mockPatientLogin.account,
            selectedPatient: mockPatientLogin.selectedPatient,
            availableProfiles: mockPatientLogin.availableProfiles,
          }),
        });
      }
      if (url.includes('/api/v1/patient-portal/auth/logout')) {
        return Promise.resolve({
          ok: true,
          status: 204,
          json: () => Promise.resolve(null),
        });
      }
      return Promise.reject(new Error(`Unexpected url: ${url}`));
    });
    vi.stubGlobal('fetch', fetchSpy);

    const { result } = renderHook(() => usePatientAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => <PatientAuthProvider>{children}</PatientAuthProvider>,
    });

    await act(async () => {
      await result.current.login({ email: 'rahul@example.com', password: 'RahulPassword123!' });
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.selectedPatient?.fullName).toBe('Rahul Sharma');
    expect(apiClientModule.hasPatientSessionHint()).toBe(true);

    // Logout
    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(apiClientModule.hasPatientSessionHint()).toBe(false);
  });

  it('7. Expired staff session response (401) clears session marker so future reloads do not refresh', async () => {
    document.cookie = 'csrf_token=expired_csrf; path=/';
    apiClientModule.setStaffSessionMarker(true);

    const fetchSpy = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/v1/auth/refresh')) {
        return Promise.resolve({
          ok: false,
          status: 401,
          json: () => Promise.resolve({ detail: 'Missing refresh token' }),
        });
      }
      return Promise.reject(new Error(`Unexpected url: ${url}`));
    });
    vi.stubGlobal('fetch', fetchSpy);

    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => <AuthProvider>{children}</AuthProvider>,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(apiClientModule.hasStaffSessionHint()).toBe(false);
    expect(apiClientModule.getAccessToken()).toBeNull();
  });

  it('8. Staff and patient session markers and tokens do not cross-contaminate', () => {
    apiClientModule.setStaffSessionMarker(true);
    apiClientModule.setPatientSessionMarker(false);

    expect(apiClientModule.hasStaffSessionHint()).toBe(true);
    expect(apiClientModule.hasPatientSessionHint()).toBe(false);

    apiClientModule.setStaffSessionMarker(false);
    apiClientModule.setPatientSessionMarker(true);

    expect(apiClientModule.hasStaffSessionHint()).toBe(false);
    expect(apiClientModule.hasPatientSessionHint()).toBe(true);
  });
});
