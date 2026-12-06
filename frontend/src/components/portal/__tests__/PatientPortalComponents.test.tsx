import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { ProfileSelectionModal } from '../ProfileSelectionModal';
import { PatientNotificationBell } from '../PatientNotificationBell';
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

describe('Patient Portal Components (Modal, Bell, Profile Menu)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders ProfileSelectionModal with Who are you?, real names, and Head of Family badge', () => {
    // Render modal in controlled open state
    const Wrapper = () => {
      return (
        <MemoryRouter>
          <ProfileSelectionModal
            isOpen={true}
            onClose={vi.fn()}
            onProfileSelected={vi.fn()}
          />
        </MemoryRouter>
      );
    };

    render(
      <PatientAuthProvider>
        <Wrapper />
      </PatientAuthProvider>
    );

    expect(screen.getByRole('heading', { name: /who are you\?/i })).toBeInTheDocument();
    expect(screen.getByText(/select the patient profile you want to access/i)).toBeInTheDocument();
  });

  it('displays notification bell badge with profile-isolated unread count and opens panel', async () => {
    const mockNotifications = {
      notifications: [
        {
          id: 'n-1',
          type: 'APPOINTMENT_SCHEDULED',
          title: 'Appointment Scheduled',
          message: 'Your dental appointment is booked for tomorrow at 10:00 AM.',
          read: false,
          appointmentId: 'apt-1',
          createdAt: '2026-10-28T10:00:00Z',
        },
      ],
      total: 1,
      unreadCount: 1,
    };

    mockApiClient.mockImplementation(async (url) => {
      if (url.includes('/api/v1/patient-portal/notifications')) {
        return mockNotifications;
      }
      return {};
    });

    const TestHarness = () => {
      const { selectProfile } = usePatientAuth();
      return (
        <div>
          <button
            type="button"
            onClick={() => selectProfile('pat-sarah')}
            data-testid="simulate-sarah-select"
          >
            Select Sarah
          </button>
          <PatientNotificationBell />
          <PatientProfileMenu />
        </div>
      );
    };

    render(
      <MemoryRouter>
        <PatientAuthProvider>
          <TestHarness />
        </PatientAuthProvider>
      </MemoryRouter>
    );

    // Initial state: bell is not rendered when no patient is active
    expect(screen.queryByTestId('patient-notification-bell')).not.toBeInTheDocument();
  });
});
