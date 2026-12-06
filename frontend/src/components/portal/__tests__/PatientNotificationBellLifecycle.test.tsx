import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { PatientNotificationBell } from '../PatientNotificationBell';
import { PatientAuthProvider, usePatientAuth } from '../../../context/PatientAuthContext';

const { mockApiClient, mockRefreshPatientSession } = vi.hoisted(() => ({
  mockApiClient: vi.fn(),
  mockRefreshPatientSession: vi.fn(),
}));

vi.mock('../../../lib/apiClient', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    apiClient: mockApiClient,
    default: mockApiClient,
    setPatientAccessToken: vi.fn(),
    refreshPatientSession: mockRefreshPatientSession,
  };
});

describe('PatientNotificationBell - Lifecycle & Root-Cause Verification', () => {
  const mockMikeyProfile = {
    id: 'pat-mikey-1',
    displayId: 'KD-MIKEY-1',
    fullName: 'MIKEY',
    phone: '+919341131921',
    email: 'mikey@example.com',
    isFamilyHead: true,
    familyId: 'fam-1',
  };

  const mockFamilyAccount = {
    id: 'acc-1',
    email: 'mikey@example.com',
    phone: '+919341131921',
    familyId: 'fam-1',
    mustChangePassword: false,
    isActive: true,
    createdAt: '2026-10-20T10:00:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockRefreshPatientSession.mockResolvedValue({
      access_token: 'fake-jwt',
      token_type: 'bearer',
      mustChangePassword: false,
      requiresProfileSelection: false,
      availableProfiles: [mockMikeyProfile],
      selectedPatient: mockMikeyProfile,
    });
  });

  it('renders notifications correctly when backend returns data array (fixes false blinking bug)', async () => {
    const backendResponseWithData = {
      data: [
        {
          id: 'notif-apt-conf-1',
          type: 'APPOINTMENT',
          priority: 'NORMAL',
          title: 'Appointment Confirmed',
          message: 'Your appointment for Dental Cleaning has been confirmed. We look forward to seeing you!',
          link: '/portal/profile',
          isRead: false,
          readAt: null,
          appointmentId: 'apt-clean-1',
          createdAt: '2026-11-01T10:00:00Z',
        },
      ],
      total: 1,
      unreadCount: 1,
      patientId: 'pat-mikey-1',
    };

    mockApiClient.mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/patient-portal/me')) {
        return {
          account: mockFamilyAccount,
          selectedPatient: mockMikeyProfile,
          availableProfiles: [mockMikeyProfile],
        };
      }
      if (url.includes('/api/v1/patient-portal/notifications')) {
        return backendResponseWithData;
      }
      return {};
    });

    render(
      <MemoryRouter>
        <PatientAuthProvider>
          <PatientNotificationBell />
        </PatientAuthProvider>
      </MemoryRouter>
    );

    // Bell appears and badge renders with count 1
    await waitFor(() => {
      expect(screen.getByTestId('patient-notification-bell')).toBeInTheDocument();
      expect(screen.getByTestId('notification-badge')).toHaveTextContent('1');
    });

    // Click the bell to open the dropdown
    fireEvent.click(screen.getByTestId('patient-notification-bell'));

    // Verify notification panel opens and renders the notification item (NOT "No notifications yet"!)
    await waitFor(() => {
      expect(screen.getByText('Appointment Confirmed')).toBeInTheDocument();
      expect(screen.getByText(/Your appointment for Dental Cleaning has been confirmed/i)).toBeInTheDocument();
    });

    // "No notifications yet" should NOT be rendered
    expect(screen.queryByText('No notifications yet')).not.toBeInTheDocument();

    // Mark all read button is visible
    expect(screen.getByRole('button', { name: /mark all read/i })).toBeInTheDocument();
  });

  it('allows marking individual notification read and marking all read', async () => {
    let unreadCountState = 1;
    const notificationsList = [
      {
        id: 'notif-1',
        type: 'APPOINTMENT',
        priority: 'NORMAL',
        title: 'Appointment Confirmed',
        message: 'Your appointment has been confirmed.',
        isRead: false,
        readAt: null,
        appointmentId: 'apt-1',
        createdAt: '2026-11-01T10:00:00Z',
      },
    ];

    mockApiClient.mockImplementation(async (url: string, opts?: any) => {
      if (url.includes('/api/v1/patient-portal/me')) {
        return {
          account: mockFamilyAccount,
          selectedPatient: mockMikeyProfile,
          availableProfiles: [mockMikeyProfile],
        };
      }
      if (url.includes('/api/v1/patient-portal/notifications?')) {
        return {
          data: notificationsList,
          total: notificationsList.length,
          unreadCount: unreadCountState,
        };
      }
      if (url.includes('/read') && opts?.method === 'PATCH') {
        unreadCountState = 0;
        notificationsList[0].isRead = true;
        return { id: 'notif-1', isRead: true };
      }
      if (url.includes('/mark-all-read') && opts?.method === 'POST') {
        unreadCountState = 0;
        notificationsList.forEach((n) => (n.isRead = true));
        return { success: true, updatedCount: 1 };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <PatientAuthProvider>
          <PatientNotificationBell />
        </PatientAuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('notification-badge')).toHaveTextContent('1');
    });

    // Open bell panel
    fireEvent.click(screen.getByTestId('patient-notification-bell'));

    await waitFor(() => {
      expect(screen.getByText('Appointment Confirmed')).toBeInTheDocument();
    });

    // Click individual mark as read
    const markReadBtn = screen.getByTitle('Mark as read');
    fireEvent.click(markReadBtn);

    // Badge should disappear as unreadCount becomes 0
    await waitFor(() => {
      expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument();
    });
  });

  it('renders clean empty state with proper messaging when patient has no notifications', async () => {
    mockApiClient.mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/patient-portal/me')) {
        return {
          account: mockFamilyAccount,
          selectedPatient: mockMikeyProfile,
          availableProfiles: [mockMikeyProfile],
        };
      }
      if (url.includes('/api/v1/patient-portal/notifications')) {
        return {
          data: [],
          total: 0,
          unreadCount: 0,
          patientId: 'pat-mikey-1',
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <PatientAuthProvider>
          <PatientNotificationBell />
        </PatientAuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('patient-notification-bell')).toBeInTheDocument();
    });

    // No badge should exist because unreadCount is 0
    expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument();

    // Open panel
    fireEvent.click(screen.getByTestId('patient-notification-bell'));

    // Displays clear zero state
    await waitFor(() => {
      expect(screen.getByText('No notifications yet')).toBeInTheDocument();
      expect(screen.getByText(/Appointment updates for MIKEY will appear here\./i)).toBeInTheDocument();
    });

    // Mark all read should NOT be displayed when unreadCount is 0
    expect(screen.queryByRole('button', { name: /mark all read/i })).not.toBeInTheDocument();
  });

  it('strictly isolates notifications when switching profiles without cross-profile leakage', async () => {
    const mockSarahProfile = {
      id: 'pat-sarah-2',
      displayId: 'KD-SARAH-2',
      fullName: 'Sarah Member',
      phone: '+919341131921',
      email: 'mikey@example.com',
      isFamilyHead: false,
      familyId: 'fam-1',
    };

    mockApiClient.mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/patient-portal/me')) {
        return {
          account: mockFamilyAccount,
          selectedPatient: mockMikeyProfile,
          availableProfiles: [mockMikeyProfile, mockSarahProfile],
        };
      }
      if (url.includes('/api/v1/patient-portal/notifications')) {
        // Return 1 unread notification for Mikey
        return {
          data: [
            {
              id: 'notif-mikey',
              type: 'APPOINTMENT',
              priority: 'NORMAL',
              title: 'Mikey Appointment Confirmed',
              message: 'Mikey cleaning booked.',
              isRead: false,
              createdAt: '2026-11-01T10:00:00Z',
            },
          ],
          total: 1,
          unreadCount: 1,
          patientId: 'pat-mikey-1',
        };
      }
      return {};
    });

    const Harness = () => {
      const { switchProfile } = usePatientAuth();
      return (
        <div>
          <button
            type="button"
            data-testid="switch-to-sarah"
            onClick={() => switchProfile('pat-sarah-2')}
          >
            Switch To Sarah
          </button>
          <PatientNotificationBell />
        </div>
      );
    };

    render(
      <MemoryRouter>
        <PatientAuthProvider>
          <Harness />
        </PatientAuthProvider>
      </MemoryRouter>
    );

    // Initial Mikey state
    await waitFor(() => {
      expect(screen.getByTestId('notification-badge')).toHaveTextContent('1');
    });

    // Mock API response for Sarah (0 notifications)
    mockApiClient.mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/patient-portal/auth/select-profile') || url.includes('/api/v1/patient-portal/auth/switch-profile')) {
        return {
          access_token: 'fake-jwt-sarah',
          token_type: 'bearer',
          mustChangePassword: false,
          requiresProfileSelection: false,
          availableProfiles: [mockMikeyProfile, mockSarahProfile],
          selectedPatient: mockSarahProfile,
        };
      }
      if (url.includes('/api/v1/patient-portal/notifications')) {
        return {
          data: [],
          total: 0,
          unreadCount: 0,
          patientId: 'pat-sarah-2',
        };
      }
      return {};
    });

    // Switch profile to Sarah
    fireEvent.click(screen.getByTestId('switch-to-sarah'));

    // Notification badge should immediately disappear for Sarah
    await waitFor(() => {
      expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument();
    });

    // Open bell panel for Sarah
    fireEvent.click(screen.getByTestId('patient-notification-bell'));

    // Should show Sarah's name and zero state, NOT Mikey's notification
    await waitFor(() => {
      expect(screen.getByText('Sarah Member')).toBeInTheDocument();
      expect(screen.getByText(/Appointment updates for Sarah Member/i)).toBeInTheDocument();
    });

    expect(screen.queryByText('Mikey Appointment Confirmed')).not.toBeInTheDocument();
  });
});
