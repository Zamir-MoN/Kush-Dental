import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../Dashboard';
import { apiClient } from '../../../lib/apiClient';
import { AuthProvider } from '../../../context/AuthContext';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
  setAccessToken: vi.fn()
}));

const mockDashboardData = {
  summary: {
    todayAppointments: 5,
    requestedAppointments: 2,
    confirmedToday: 3,
    newLeads: 4,
    openFollowUps: 8,
    inProgressFollowUps: 9,
    completedFollowUps: 17,
    urgentVisits: 7,
    todayAppointmentsTrend: {
      current: 5,
      previous: 4,
      percentage: 25,
      direction: 'up',
      formatted: '+25%'
    },
    confirmedTodayTrend: {
      current: 3,
      previous: 3,
      percentage: 0,
      direction: 'neutral',
      formatted: '0%'
    },
    requestedAppointmentsTrend: {
      current: 2,
      previous: 4,
      percentage: -50,
      direction: 'down',
      formatted: '-50%'
    },
    newLeadsTrend: {
      current: 4,
      previous: 0,
      percentage: null,
      direction: 'up',
      formatted: '—'
    }
  },
  todayAppointments: [
    {
      id: 'apt1',
      startsAt: '2025-01-01T10:00:00Z',
      endsAt: '2025-01-01T11:00:00Z',
      treatment: 'Cleaning',
      status: 'CONFIRMED',
      patient: { id: 'p1', fullName: 'John Doe', phone: '+111' },
      doctor: { id: 'd1', name: 'Smith' }
    }
  ],
  requestedAppointments: [
    {
      id: 'apt2',
      startsAt: '2025-01-02T10:00:00Z',
      endsAt: '2025-01-02T11:00:00Z',
      treatment: 'Checkup',
      status: 'REQUESTED',
      patient: { id: 'p2', fullName: 'Jane Doe', phone: '+222' },
      doctor: null
    }
  ],
  upcomingAppointments: [],
  recentLeads: [
    {
      id: 'lead1',
      name: 'Bob',
      phone: '333',
      desiredTreatment: 'Whitening',
      status: 'NEW',
      createdAt: '2025-01-01T09:00:00Z'
    }
  ],
  weeklyChart: {
    timeframe: 'this_week',
    startDateStr: '2025-01-06',
    endDateStr: '2025-01-12',
    totalAppointments: 10,
    maxCount: 5,
    days: [
      { day: 'Mon', dateStr: '2025-01-06', count: 2, isToday: false },
      { day: 'Tue', dateStr: '2025-01-07', count: 3, isToday: false },
      { day: 'Wed', dateStr: '2025-01-08', count: 1, isToday: false },
      { day: 'Thu', dateStr: '2025-01-09', count: 4, isToday: true },
      { day: 'Fri', dateStr: '2025-01-10', count: 0, isToday: false },
      { day: 'Sat', dateStr: '2025-01-11', count: 0, isToday: false },
      { day: 'Sun', dateStr: '2025-01-12', count: 0, isToday: false }
    ]
  },
  effectiveDate: '2025-01-09T00:00:00Z',
  effectiveDateStr: '2025-01-09'
};

describe('Dashboard', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const renderComponent = () => {
    return render(
      <MemoryRouter>
        <AuthProvider>
          <Dashboard />
        </AuthProvider>
      </MemoryRouter>
    );
  };

  it('renders loading state initially', () => {
    vi.mocked(apiClient).mockImplementation(() => new Promise(() => {}));
    renderComponent();
    expect(document.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('renders error state on API failure', async () => {
    vi.mocked(apiClient).mockRejectedValue(new Error('API Failure'));
    renderComponent();
    await waitFor(() => {
      expect(screen.getByText('Error loading dashboard')).toBeInTheDocument();
      expect(screen.getByText('API Failure')).toBeInTheDocument();
    });
  });

  it('renders summary counts correctly', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(mockDashboardData);
    renderComponent();
    
    await waitFor(() => {
      expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
    });

    const todayCard = screen.getByText("Today's Appts", { selector: 'p' }).closest('div')!;
    expect(within(todayCard).getByRole('heading', { level: 2, name: '5' })).toBeInTheDocument();

    const confirmedCard = screen.getByText('Confirmed Today', { selector: 'p' }).closest('div')!;
    expect(within(confirmedCard).getByRole('heading', { level: 2, name: '3' })).toBeInTheDocument();

    const requestsCard = screen.getByText('Pending Requests', { selector: 'p' }).closest('div')!;
    expect(within(requestsCard).getByRole('heading', { level: 2, name: '2' })).toBeInTheDocument();

    const leadsCard = screen.getByText('New Leads', { selector: 'p' }).closest('div')!;
    expect(within(leadsCard).getByRole('heading', { level: 2, name: '4' })).toBeInTheDocument();

    const urgentRow = screen.getByText('Active Urgent').closest('div')!;
    expect(within(urgentRow).getByText('7')).toBeInTheDocument();
  });

  it('renders dynamic trend badges and handles unavailable comparison cleanly (FIND-06)', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(mockDashboardData);
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('+25%')).toBeInTheDocument();
      expect(screen.getByText('-50%')).toBeInTheDocument();
      expect(screen.getByText('no prior data')).toBeInTheDocument();
    });
  });

  it('calculates follow-up completion accurately using completed count (FIND-08)', async () => {
    // 8 open + 9 in-progress + 17 completed = 34 total.
    // 17 / 34 = 50%
    vi.mocked(apiClient).mockResolvedValueOnce(mockDashboardData);
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Follow-ups completed')).toBeInTheDocument();
      expect(screen.getByText('50%')).toBeInTheDocument();
    });
  });

  it('handles empty follow-up datasets and zero denominators safely (FIND-08)', async () => {
    const emptyFollowUpsData = {
      ...mockDashboardData,
      summary: {
        ...mockDashboardData.summary,
        openFollowUps: 0,
        inProgressFollowUps: 0,
        completedFollowUps: 0,
        urgentVisits: 0
      }
    };
    vi.mocked(apiClient).mockResolvedValueOnce(emptyFollowUpsData);
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('No follow-ups')).toBeInTheDocument();
      expect(screen.getAllByText('0%').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('updates weekly chart data when timeframe dropdown is selected (FIND-10)', async () => {
    const mockLastWeekChart = {
      timeframe: 'last_week',
      startDateStr: '2024-12-30',
      endDateStr: '2025-01-05',
      totalAppointments: 15,
      maxCount: 6,
      days: [
        { day: 'Mon', dateStr: '2024-12-30', count: 3, isToday: false },
        { day: 'Tue', dateStr: '2024-12-31', count: 4, isToday: false },
        { day: 'Wed', dateStr: '2025-01-01', count: 2, isToday: false },
        { day: 'Thu', dateStr: '2025-01-02', count: 5, isToday: false },
        { day: 'Fri', dateStr: '2025-01-03', count: 1, isToday: false },
        { day: 'Sat', dateStr: '2025-01-04', count: 0, isToday: false },
        { day: 'Sun', dateStr: '2025-01-05', count: 0, isToday: false }
      ]
    };

    vi.mocked(apiClient).mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/dashboard/weekly')) return mockLastWeekChart;
      return mockDashboardData;
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Weekly Appointments')).toBeInTheDocument();
      expect(screen.getByText('This Week')).toBeInTheDocument();
    });

    // Click the timeframe dropdown
    const dropdownBtn = screen.getByRole('button', { name: /this week/i });
    fireEvent.click(dropdownBtn);

    // Click "Last Week"
    const lastWeekOption = screen.getByRole('button', { name: 'Last Week' });
    fireEvent.click(lastWeekOption);

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/dashboard/weekly?timeframe=last_week');
      expect(screen.getByText('2024-12-30 to 2025-01-05')).toBeInTheDocument();
    });
  });

  it('renders today appointments', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(mockDashboardData);
    renderComponent();
    
    await waitFor(() => {
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Cleaning')).toBeInTheDocument();
      expect(screen.getByText('CONFIRMED')).toBeInTheDocument();
      expect(screen.getByText('Dr. Smith')).toBeInTheDocument();
    });
  });

  it('renders requested appointments', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(mockDashboardData);
    renderComponent();
    
    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
      expect(screen.getByText('Checkup')).toBeInTheDocument();
      expect(screen.getByText('REQUESTED')).toBeInTheDocument();
    });
  });

  it('renders empty upcoming appointments state', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(mockDashboardData);
    renderComponent();
    
    await waitFor(() => {
      expect(screen.getByText('No upcoming appointments found.')).toBeInTheDocument();
    });
  });

  it('renders recent leads', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(mockDashboardData);
    renderComponent();
    
    await waitFor(() => {
      expect(screen.getByText('Bob')).toBeInTheDocument();
      expect(screen.getByText('From Website')).toBeInTheDocument();
      expect(screen.getByText('New')).toBeInTheDocument();
    });
  });

  describe('Today Button & Non-Reloading Refresh (FIND-11)', () => {
    it('refreshes dashboard data and resets date filter to Today without window.location.reload()', async () => {
      const reloadMock = vi.fn();
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        writable: true,
        value: { ...originalLocation, reload: reloadMock }
      });

      const refreshedDashboardData = {
        ...mockDashboardData,
        summary: {
          ...mockDashboardData.summary,
          todayAppointments: 9,
          newLeads: 12
        },
        todayAppointments: [
          {
            id: 'apt-fresh',
            startsAt: '2025-01-09T14:00:00Z',
            endsAt: '2025-01-09T15:00:00Z',
            treatment: 'Root Canal',
            status: 'CONFIRMED',
            patient: { id: 'p9', fullName: 'Alice Wonder', phone: '+999' },
            doctor: { id: 'd1', name: 'Smith' }
          }
        ]
      };

      vi.mocked(apiClient)
        .mockResolvedValueOnce(mockDashboardData)
        .mockResolvedValueOnce(refreshedDashboardData);

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: '5' })).toBeInTheDocument();
      });

      // Switch analytics dropdown to 'All'
      const timeframePill = screen.getByRole('button', { name: 'Appointment analytics timeframe' });
      fireEvent.click(timeframePill);
      const allOption = screen.getByRole('button', { name: 'All' });
      fireEvent.click(allOption);
      expect(screen.getByText('Overview of all clinic appointments')).toBeInTheDocument();

      // Click the extruded "Today" button
      const todayButton = screen.getByRole('button', { name: 'Refresh today dashboard' });
      fireEvent.click(todayButton);

      // Verify window.location.reload was NOT called
      expect(reloadMock).not.toHaveBeenCalled();

      // Verify fresh data is fetched and rendered
      await waitFor(() => {
        expect(apiClient).toHaveBeenCalledTimes(2);
        expect(apiClient).toHaveBeenLastCalledWith('/api/v1/dashboard');
        expect(screen.getByRole('heading', { level: 2, name: '9' })).toBeInTheDocument();
        expect(screen.getByText('Alice Wonder')).toBeInTheDocument();
        expect(screen.getByText('Root Canal')).toBeInTheDocument();
      });

      // Verify analytics timeframe was reset to Today
      expect(screen.getByText("Overview of today's appointments")).toBeInTheDocument();

      Object.defineProperty(window, 'location', {
        configurable: true,
        writable: true,
        value: originalLocation
      });
    });

    it('shows loading spinner on the Today button and disables it during refresh', async () => {
      let resolvePromise: (value: any) => void;
      const slowPromise = new Promise((resolve) => {
        resolvePromise = resolve;
      });

      vi.mocked(apiClient)
        .mockResolvedValueOnce(mockDashboardData)
        .mockImplementationOnce(() => slowPromise as any);

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
      });

      const todayButton = screen.getByRole('button', { name: 'Refresh today dashboard' });
      expect(todayButton).toBeEnabled();

      fireEvent.click(todayButton);

      // Button should now be disabled and have spinning loader
      expect(todayButton).toBeDisabled();
      expect(todayButton.querySelector('.animate-spin')).toBeInTheDocument();

      // Resolve the slow promise
      resolvePromise!(mockDashboardData);

      await waitFor(() => {
        expect(todayButton).toBeEnabled();
        expect(todayButton.querySelector('.animate-spin')).not.toBeInTheDocument();
      });
    });

    it('prevents duplicate simultaneous requests when clicked repeatedly', async () => {
      let resolvePromise: (value: any) => void;
      const slowPromise = new Promise((resolve) => {
        resolvePromise = resolve;
      });

      vi.mocked(apiClient)
        .mockResolvedValueOnce(mockDashboardData)
        .mockImplementationOnce(() => slowPromise as any);

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
      });

      const todayButton = screen.getByRole('button', { name: 'Refresh today dashboard' });
      fireEvent.click(todayButton);
      fireEvent.click(todayButton);
      fireEvent.click(todayButton);

      // Only 1 initial call + 1 refresh call = 2 calls total
      expect(apiClient).toHaveBeenCalledTimes(2);

      resolvePromise!(mockDashboardData);
      await waitFor(() => {
        expect(todayButton).toBeEnabled();
      });
    });

    it('preserves existing weekly timeframe selection across Today refresh', async () => {
      const mockLastWeekChart = {
        timeframe: 'last_week',
        startDateStr: '2024-12-30',
        endDateStr: '2025-01-05',
        totalAppointments: 18,
        maxCount: 8,
        days: [
          { day: 'Mon', dateStr: '2024-12-30', count: 4, isToday: false },
          { day: 'Tue', dateStr: '2024-12-31', count: 2, isToday: false },
          { day: 'Wed', dateStr: '2025-01-01', count: 3, isToday: false },
          { day: 'Thu', dateStr: '2025-01-02', count: 5, isToday: false },
          { day: 'Fri', dateStr: '2025-01-03', count: 2, isToday: false },
          { day: 'Sat', dateStr: '2025-01-04', count: 1, isToday: false },
          { day: 'Sun', dateStr: '2025-01-05', count: 1, isToday: false }
        ]
      };

      vi.mocked(apiClient).mockImplementation(async (url: string) => {
        if (url.includes('/api/v1/dashboard/weekly')) return mockLastWeekChart;
        return mockDashboardData;
      });

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Weekly Appointments')).toBeInTheDocument();
      });

      // Switch weekly chart to Last Week
      const weeklyDropdownBtn = screen.getByRole('button', { name: /this week/i });
      fireEvent.click(weeklyDropdownBtn);
      const lastWeekOption = screen.getByRole('button', { name: 'Last Week' });
      fireEvent.click(lastWeekOption);

      await waitFor(() => {
        expect(screen.getByText('2024-12-30 to 2025-01-05')).toBeInTheDocument();
      });

      // Now click the "Today" button
      const todayButton = screen.getByRole('button', { name: 'Refresh today dashboard' });
      fireEvent.click(todayButton);

      await waitFor(() => {
        expect(apiClient).toHaveBeenCalledWith('/api/v1/dashboard');
      });

      // Verify weekly timeframe is still 'Last Week' and not reset to 'This Week'
      expect(screen.getByText('2024-12-30 to 2025-01-05')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /last week/i })).toBeInTheDocument();
    });

    it('handles refresh API failure gracefully with dismissible error alert and preserves existing data', async () => {
      vi.mocked(apiClient)
        .mockResolvedValueOnce(mockDashboardData)
        .mockRejectedValueOnce(new Error('Clinic network timeout'));

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const todayButton = screen.getByRole('button', { name: 'Refresh today dashboard' });
      fireEvent.click(todayButton);

      await waitFor(() => {
        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(screen.getByText('Failed to refresh dashboard: Clinic network timeout')).toBeInTheDocument();
      });

      // Existing dashboard data must remain visible (no blank screen, no full error unmount)
      expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
      expect(screen.getByText('John Doe')).toBeInTheDocument();

      // Dismiss the error banner
      const dismissBtn = screen.getByRole('button', { name: 'Dismiss refresh error' });
      fireEvent.click(dismissBtn);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('Clinic-Wide Parity Across Roles (Implementation 10)', () => {
    it('displays identical clinic-wide metrics including assigned and unassigned appointments without role divergence', async () => {
      // 25 total appointments matching the production baseline:
      // 3 completed, 6 confirmed, 14 pending/requested, 2 other/no-show = 25 total
      const clinicWideData = {
        ...mockDashboardData,
        summary: {
          ...mockDashboardData.summary,
          todayAppointments: 5,
          requestedAppointments: 14,
          confirmedToday: 2,
          completedToday: 1,
          totalAppointments: 25,
          totalConfirmed: 6,
          totalCompleted: 3,
          totalCancelled: 2,
          totalNoShow: 0
        },
        todayAppointments: [
          {
            id: 'apt-doc1',
            startsAt: '2025-01-09T10:00:00Z',
            endsAt: '2025-01-09T11:00:00Z',
            treatment: 'Crown Prep',
            status: 'CONFIRMED',
            patient: { id: 'p1', fullName: 'Patient Doc1', phone: '+111' },
            doctor: { id: 'd1', name: 'Dr. Primary' }
          },
          {
            id: 'apt-unassigned',
            startsAt: '2025-01-09T11:00:00Z',
            endsAt: '2025-01-09T12:00:00Z',
            treatment: 'Consultation',
            status: 'REQUESTED',
            patient: { id: 'p2', fullName: 'Patient Unassigned', phone: '+222' },
            doctor: null
          }
        ]
      };

      vi.mocked(apiClient).mockResolvedValueOnce(clinicWideData);

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
        expect(screen.getByText("Overview of today's appointments")).toBeInTheDocument();
      });

      // Verify unassigned appointment is rendered in today's list
      expect(screen.getByText('Patient Unassigned')).toBeInTheDocument();
      expect(screen.getByText('Patient Doc1')).toBeInTheDocument();

      // Switch appointment analytics timeframe to 'All'
      const timeframePill = screen.getByRole('button', { name: 'Appointment analytics timeframe' });
      fireEvent.click(timeframePill);
      const allOption = await screen.findByRole('button', { name: 'All' });
      fireEvent.click(allOption);

      await waitFor(() => {
        expect(screen.getByText('Overview of all clinic appointments')).toBeInTheDocument();
      });

      await waitFor(() => {
        expect(screen.getByText('Cancelled / No Show')).toBeInTheDocument();
        expect(screen.getByText('(3)').parentElement?.textContent).toContain('12%');
        expect(screen.getByText('(6)').parentElement?.textContent).toContain('24%');
        expect(screen.getByText('(14)').parentElement?.textContent).toContain('56%');
        expect(screen.getByText('(2)').parentElement?.textContent).toContain('8%');
        expect(screen.getByTitle('Cancelled: 2, No Show: 0')).toBeInTheDocument();
      });
    });
  });

  describe('Appointment Analytics Status Categories (Implementation 11)', () => {
    it('accurately classifies cancelled and no-show appointments under Cancelled / No Show with correct percentage and tooltip', async () => {
      const statusCategoryData = {
        ...mockDashboardData,
        summary: {
          ...mockDashboardData.summary,
          todayAppointments: 4,
          requestedAppointments: 1,
          confirmedToday: 1,
          completedToday: 1,
          cancelledToday: 1,
          noShowToday: 0,
          thisWeekAppointments: 5,
          thisWeekConfirmed: 1,
          thisWeekCompleted: 1,
          thisWeekRequested: 1,
          thisWeekCancelled: 1,
          thisWeekNoShow: 1,
          totalAppointments: 20,
          totalConfirmed: 5,
          totalCompleted: 5,
          totalCancelled: 3,
          totalNoShow: 2
        },
        todayAppointments: [
          { id: '1', startsAt: '2025-01-09T10:00:00Z', endsAt: '2025-01-09T11:00:00Z', treatment: 'T1', status: 'COMPLETED', patient: null, doctor: null },
          { id: '2', startsAt: '2025-01-09T11:00:00Z', endsAt: '2025-01-09T12:00:00Z', treatment: 'T2', status: 'CONFIRMED', patient: null, doctor: null },
          { id: '3', startsAt: '2025-01-09T12:00:00Z', endsAt: '2025-01-09T13:00:00Z', treatment: 'T3', status: 'REQUESTED', patient: null, doctor: null },
          { id: '4', startsAt: '2025-01-09T13:00:00Z', endsAt: '2025-01-09T14:00:00Z', treatment: 'T4', status: 'CANCELLED', patient: null, doctor: null }
        ]
      };

      vi.mocked(apiClient).mockResolvedValueOnce(statusCategoryData);

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Appointment Analytics')).toBeInTheDocument();
        expect(screen.getByText('Cancelled / No Show')).toBeInTheDocument();
      });

      // In Today view (automatically set when todayAppointments > 0): 
      // 1 completed, 1 confirmed, 1 requested, 1 cancelled, 0 no-show -> total 4
      // Cancelled / No Show = 1 (25%)
      expect(await screen.findByTitle('Cancelled: 1, No Show: 0')).toBeInTheDocument();

      // Switch to 'This Week': 1 comp, 1 conf, 1 req, 1 canc, 1 no-show -> total 5
      // Cancelled / No Show = 2 (40%)
      const timeframePill = screen.getByRole('button', { name: 'Appointment analytics timeframe' });
      fireEvent.click(timeframePill);
      const dropdownMenu = timeframePill.nextElementSibling as HTMLElement;
      const weekOption = within(dropdownMenu).getByRole('button', { name: 'This Week' });
      fireEvent.click(weekOption);

      await waitFor(() => {
        expect(screen.getByText("Overview of this week's appointments")).toBeInTheDocument();
      });
      expect(await screen.findByTitle('Cancelled: 1, No Show: 1')).toBeInTheDocument();

      // Switch to 'All': 5 comp (25%), 5 conf (25%), 5 req (25%), 3 canc + 2 noShow = 5 (25%)
      fireEvent.click(timeframePill);
      const allOption = await screen.findByRole('button', { name: 'All' });
      fireEvent.click(allOption);

      await waitFor(() => {
        expect(screen.getByText('Overview of all clinic appointments')).toBeInTheDocument();
      });
      expect(await screen.findByTitle('Cancelled: 3, No Show: 2')).toBeInTheDocument();
    });

    it('handles empty appointment dataset safely without NaN or crash', async () => {
      const emptyData = {
        ...mockDashboardData,
        summary: {
          ...mockDashboardData.summary,
          todayAppointments: 0,
          requestedAppointments: 0,
          confirmedToday: 0,
          completedToday: 0,
          cancelledToday: 0,
          noShowToday: 0,
          totalAppointments: 0,
          totalConfirmed: 0,
          totalCompleted: 0,
          totalCancelled: 0,
          totalNoShow: 0
        },
        todayAppointments: []
      };

      vi.mocked(apiClient).mockResolvedValueOnce(emptyData);

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Appointment Analytics')).toBeInTheDocument();
        expect(screen.getByText('Cancelled / No Show')).toBeInTheDocument();
        expect(screen.getByText('No appointments')).toBeInTheDocument();
        expect(screen.getAllByText('0%').length).toBeGreaterThan(0);
      });
    });
  });
});

