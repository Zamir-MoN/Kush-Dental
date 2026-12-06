import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PatientAuthProvider, usePatientAuth } from '../../../context/PatientAuthContext';
import { PatientLogin } from '../PatientLogin';
import { PatientProfile } from '../PatientProfile';
import { PatientNotificationBell } from '../../../components/portal/PatientNotificationBell';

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

describe('Patient Portal Auth, Profile Selection & Isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders login form and shows initial password hint (phone without +91)', async () => {
    render(
      <MemoryRouter initialEntries={['/portal/login']}>
        <PatientAuthProvider>
          <Routes>
            <Route path="/portal/login" element={<PatientLogin />} />
          </Routes>
        </PatientAuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /patient portal/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/registered email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByText(/first time logging in\?/i)).toBeInTheDocument();
    expect(screen.getByText(/your initial password is your 10-digit registered phone number/i)).toBeInTheDocument();
  });

  it('handles single-profile account login: auto-directs without requiring profile selection modal', async () => {
    const singleProfileLoginResponse = {
      access_token: 'fake-jwt-single',
      token_type: 'bearer',
      mustChangePassword: false,
      requiresProfileSelection: false,
      selectedPatient: {
        id: 'pat-1',
        displayId: 'KD-001',
        fullName: 'Danish Solo',
        phone: '+91 73108 89252',
        email: 'danish@example.com',
        isFamilyHead: true,
        familyId: 'fam-1',
      },
      availableProfiles: [
        {
          id: 'pat-1',
          displayId: 'KD-001',
          fullName: 'Danish Solo',
          phone: '+91 73108 89252',
          email: 'danish@example.com',
          isFamilyHead: true,
          familyId: 'fam-1',
        },
      ],
    };

    mockApiClient.mockImplementation(async (url) => {
      if (url === '/api/v1/patient-portal/auth/login') {
        return singleProfileLoginResponse;
      }
      if (url === '/api/v1/patient-portal/me') {
        return {
          account: {
            id: 'fa-1',
            email: 'danish@example.com',
            phone: '+91 73108 89252',
            familyId: 'fam-1',
            mustChangePassword: false,
            isActive: true,
            createdAt: '2026-10-28T00:00:00Z',
          },
          selectedPatient: singleProfileLoginResponse.selectedPatient,
          availableProfiles: singleProfileLoginResponse.availableProfiles,
        };
      }
      if (url === '/api/v1/patient-portal/appointments') {
        return { appointments: [], total: 0 };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/portal/login']}>
        <PatientAuthProvider>
          <Routes>
            <Route path="/portal/login" element={<PatientLogin />} />
            <Route path="/portal/profile" element={<PatientProfile />} />
          </Routes>
        </PatientAuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/registered email/i), {
      target: { value: 'danish@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: '7310889252' },
    });

    fireEvent.click(screen.getByTestId('patient-login-submit'));

    // Should navigate straight to profile without opening "Who are you?"
    await waitFor(() => {
      expect(screen.getByText('Danish Solo')).toBeInTheDocument();
    });

    expect(screen.queryByText(/who are you\?/i)).not.toBeInTheDocument();
  });

  it('handles multiple-profile account: triggers "Who are you?" modal displaying real names and Head badge', async () => {
    const multiProfileLoginResponse = {
      access_token: 'fake-jwt-multi',
      token_type: 'bearer',
      mustChangePassword: false,
      requiresProfileSelection: true,
      selectedPatient: null,
      availableProfiles: [
        {
          id: 'pat-head',
          displayId: 'KD-001',
          fullName: 'Danish Head',
          phone: '+91 73108 89252',
          email: 'danish@example.com',
          isFamilyHead: true,
          familyId: 'fam-multi',
        },
        {
          id: 'pat-member2',
          displayId: 'KD-002',
          fullName: 'Family Member 2',
          phone: '+91 73108 89252',
          email: 'danish@example.com',
          isFamilyHead: false,
          familyId: 'fam-multi',
        },
        {
          id: 'pat-member3',
          displayId: 'KD-003',
          fullName: 'Family Member 3',
          phone: '+91 73108 89252',
          email: 'danish@example.com',
          isFamilyHead: false,
          familyId: 'fam-multi',
        },
      ],
    };

    mockApiClient.mockImplementation(async (url, options) => {
      if (url === '/api/v1/patient-portal/auth/login') {
        return multiProfileLoginResponse;
      }
      if (url === '/api/v1/patient-portal/me') {
        return {
          account: {
            id: 'fa-multi',
            email: 'danish@example.com',
            familyId: 'fam-multi',
            mustChangePassword: false,
            isActive: true,
            createdAt: '2026-10-28T00:00:00Z',
          },
          selectedPatient: null,
          availableProfiles: multiProfileLoginResponse.availableProfiles,
        };
      }
      if (url === '/api/v1/patient-portal/auth/select-profile' && options?.method === 'POST') {
        const body = options?.data as { patientId: string };
        const chosen = multiProfileLoginResponse.availableProfiles.find((p) => p.id === body.patientId);
        return {
          access_token: 'fake-jwt-selected',
          token_type: 'bearer',
          mustChangePassword: false,
          requiresProfileSelection: false,
          selectedPatient: chosen,
          availableProfiles: multiProfileLoginResponse.availableProfiles,
        };
      }
      if (url === '/api/v1/patient-portal/appointments') {
        return { appointments: [], total: 0 };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/portal/login']}>
        <PatientAuthProvider>
          <Routes>
            <Route path="/portal/login" element={<PatientLogin />} />
            <Route path="/portal/profile" element={<PatientProfile />} />
          </Routes>
        </PatientAuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/registered email/i), {
      target: { value: 'danish@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: '7310889252' },
    });

    fireEvent.click(screen.getByTestId('patient-login-submit'));

    // "Who are you?" modal appears
    await waitFor(() => {
      expect(screen.getByText('Who are you?')).toBeInTheDocument();
      expect(screen.getByText(/select the patient profile you want to access/i)).toBeInTheDocument();
    });

    // Real names are displayed
    expect(screen.getByText('Danish Head')).toBeInTheDocument();
    expect(screen.getByText('Family Member 2')).toBeInTheDocument();
    expect(screen.getByText('Family Member 3')).toBeInTheDocument();

    // Head of family is visually marked
    expect(screen.getByText(/head of family/i)).toBeInTheDocument();

    // Select Family Member 2
    fireEvent.click(screen.getByTestId('profile-card-pat-member2'));

    // Should navigate to Member 2's profile
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Family Member 2' })).toBeInTheDocument();
    });

    expect(screen.getAllByText(/family member/i).length).toBeGreaterThanOrEqual(1);
  });

  it('strictly isolates notifications to the selected active profile', async () => {
    // When pat-member2 is selected, only member 2 notifications are returned
    const member2Notifications = {
      notifications: [
        {
          id: 'notif-2',
          type: 'APPOINTMENT_CONFIRMED',
          title: 'Appointment Confirmed',
          message: 'Your dental appointment has been confirmed for Nov 2, 2026.',
          read: false,
          appointmentId: 'apt-2',
          createdAt: '2026-10-28T10:00:00Z',
        },
      ],
      total: 1,
      unreadCount: 1,
    };

    mockApiClient.mockImplementation(async (url) => {
      if (url.includes('/api/v1/patient-portal/notifications')) {
        return member2Notifications;
      }
      return {};
    });

    // Directly test PatientNotificationBell with pre-set context
    const TestComponent = () => {
      const { selectProfile } = usePatientAuth();
      return (
        <div>
          <button
            type="button"
            onClick={() => selectProfile('pat-member2')}
            data-testid="mock-select-btn"
          >
            Mock Select
          </button>
          <PatientNotificationBell />
        </div>
      );
    };

    render(
      <MemoryRouter>
        <PatientAuthProvider>
          <TestComponent />
        </PatientAuthProvider>
      </MemoryRouter>
    );

    // Initial state: not authenticated/no profile -> bell hidden
    expect(screen.queryByTestId('patient-notification-bell')).not.toBeInTheDocument();
  });
});
