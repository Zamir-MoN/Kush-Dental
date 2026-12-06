import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../Dashboard';
import { apiClient } from '../../../lib/apiClient';
import { AuthProvider } from '../../../context/AuthContext';
import { getClinicTodayDateStr } from '../../../lib/formatters';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
  setAccessToken: vi.fn()
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const mockDashboardData = {
  summary: {
    todayAppointments: 8,
    requestedAppointments: 4,
    confirmedToday: 5,
    newLeads: 6,
    openFollowUps: 10,
    inProgressFollowUps: 5,
    completedFollowUps: 12,
    todayAppointmentsTrend: { current: 8, previous: 6, percentage: 33, direction: 'up', formatted: '+33%' },
    confirmedTodayTrend: { current: 5, previous: 5, percentage: 0, direction: 'neutral', formatted: '0%' },
    requestedAppointmentsTrend: { current: 4, previous: 2, percentage: 100, direction: 'up', formatted: '+100%' },
    newLeadsTrend: { current: 6, previous: 3, percentage: 100, direction: 'up', formatted: '+100%' }
  },
  todayAppointments: [],
  requestedAppointments: [],
  upcomingAppointments: [],
  recentLeads: []
};

describe('Dashboard Metric Card Simplified UI (No Three-Dot Ellipsis Menus)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockNavigate.mockClear();
    vi.mocked(apiClient).mockResolvedValue(mockDashboardData);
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

  it('verifies all four metric cards render with NO three-dot action buttons or menus', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
    });

    // Verify all four metric card headers exist
    expect(screen.getByText("Today's Appts", { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Confirmed Today', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Pending Requests', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('New Leads', { selector: 'p' })).toBeInTheDocument();

    // Verify that NO three-dot / options buttons exist anywhere on the cards
    expect(screen.queryByRole('button', { name: /Options for Today's Appointments/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Options for Confirmed Today/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Options for Pending Requests/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Options for New Leads/i })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Options')).not.toBeInTheDocument();

    // Verify that NO popup menus exist
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Today's Schedule/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Review Requests/i })).not.toBeInTheDocument();
  });

  it('clicking Today Appointments card navigates directly to Today schedule in Appointments', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
    });

    const todayCard = screen.getByText("Today's Appts", { selector: 'p' }).closest('.group');
    expect(todayCard).toBeInTheDocument();
    fireEvent.click(todayCard!);

    const todayStr = getClinicTodayDateStr();
    expect(mockNavigate).toHaveBeenCalledWith(`/staff/appointments?startDate=${todayStr}&endDate=${todayStr}`);
  });

  it('clicking Confirmed Today card navigates directly to Confirmed appointments', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
    });

    const confirmedCard = screen.getByText('Confirmed Today', { selector: 'p' }).closest('.group');
    expect(confirmedCard).toBeInTheDocument();
    fireEvent.click(confirmedCard!);

    const todayStr = getClinicTodayDateStr();
    expect(mockNavigate).toHaveBeenCalledWith(`/staff/appointments?status=CONFIRMED&startDate=${todayStr}&endDate=${todayStr}`);
  });

  it('clicking Pending Requests card navigates directly to Requested appointments', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
    });

    const pendingCard = screen.getByText('Pending Requests', { selector: 'p' }).closest('.group');
    expect(pendingCard).toBeInTheDocument();
    fireEvent.click(pendingCard!);

    expect(mockNavigate).toHaveBeenCalledWith('/staff/appointments?status=REQUESTED');
  });

  it('clicking New Leads card navigates directly to Leads page', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
    });

    const leadsCard = screen.getByText('New Leads', { selector: 'p' }).closest('.group');
    expect(leadsCard).toBeInTheDocument();
    fireEvent.click(leadsCard!);

    expect(mockNavigate).toHaveBeenCalledWith('/staff/leads');
  });

  it('displays accurate counts and trend badges across all 4 cards', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Operational Dashboard')).toBeInTheDocument();
    });

    // Check counts inside metric cards
    const todayCard = screen.getByText("Today's Appts", { selector: 'p' }).closest('.group');
    const confirmedCard = screen.getByText('Confirmed Today', { selector: 'p' }).closest('.group');
    const pendingCard = screen.getByText('Pending Requests', { selector: 'p' }).closest('.group');
    const leadsCard = screen.getByText('New Leads', { selector: 'p' }).closest('.group');

    expect(todayCard?.querySelector('h2')?.textContent?.trim()).toBe('8');
    expect(confirmedCard?.querySelector('h2')?.textContent?.trim()).toBe('5');
    expect(pendingCard?.querySelector('h2')?.textContent?.trim()).toBe('4');
    expect(leadsCard?.querySelector('h2')?.textContent?.trim()).toBe('6');

    // Check trend badges
    expect(todayCard?.textContent).toContain('+33%');
    expect(confirmedCard?.textContent).toContain('0%');
    expect(pendingCard?.textContent).toContain('+100%');
    expect(leadsCard?.textContent).toContain('+100%');
    expect(screen.getAllByText('vs. yesterday')).toHaveLength(4);
  });
});
