import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppointmentList } from '../AppointmentList';
import { AppointmentDetail } from '../AppointmentDetail';
import { ScheduleFollowUp } from '../ScheduleFollowUp';
import * as apiClientModule from '../../../../lib/apiClient';
import * as authContextModule from '../../../../context/AuthContext';

vi.mock('../../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

vi.mock('../../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

describe('Appointment Categories, Tabs, and Follow-up Flow', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // @ts-ignore
    authContextModule.useAuth.mockReturnValue({
      user: { role: 'DOCTOR', id: 'doc-1', name: 'Dr. Test' }
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders Category column in desktop table in correct position (Date & Time, Patient & Doctor, Category, Treatment, Status, Actions)', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [{ id: 'doc-1', name: 'Dr. Test' }];
      if (url.includes('/appointments')) {
        return {
          data: [
            {
              id: 'apt-1',
              patientId: 'pat-1',
              category: 'FOLLOW_UP',
              treatment: 'Post-Root Canal Check',
              status: 'CONFIRMED',
              startsAt: '2026-11-05T10:00:00Z',
              endsAt: '2026-11-05T10:30:00Z',
              patient: { id: 'pat-1', fullName: 'Alice Wonderland', displayId: 'PAT-001' }
            },
            {
              id: 'apt-2',
              patientId: 'pat-2',
              category: 'URGENT_VISIT',
              treatment: 'Severe Toothache Emergency',
              status: 'COMPLETED',
              startsAt: '2026-11-05T11:00:00Z',
              endsAt: '2026-11-05T11:30:00Z',
              patient: { id: 'pat-2', fullName: 'Bob Builder', displayId: 'PAT-002' }
            }
          ],
          total: 2,
          skip: 0,
          limit: 20
        };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/appointments']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      const table = document.querySelector('table');
      expect(table).toBeInTheDocument();
    });

    const table = document.querySelector('table')!;
    const headers = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent?.trim());
    expect(headers).toEqual([
      'Date & Time',
      'Patient & Doctor',
      'Category',
      'Treatment',
      'Status',
      'Actions'
    ]);

    // Check rows render category badges
    expect(within(table).getByText('Follow-up')).toBeInTheDocument();
    expect(within(table).getByText('Urgent Visit')).toBeInTheDocument();
  });

  it('renders only All Appointments and Pending Requests tabs and removes category tabs from the tab row', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [];
      if (url.includes('/appointments')) {
        return { data: [], total: 0, skip: 0, limit: 20 };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/appointments']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalled();
    });

    // 1. Only All Appointments and Pending Requests tabs are displayed
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(screen.getByRole('tab', { name: 'All Appointments' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pending Requests' })).toBeInTheDocument();

    // 2. Category tabs (General, Follow-ups, Urgent Visits) are removed from the tab row
    expect(screen.queryByRole('tab', { name: 'General' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Follow-ups' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Urgent Visits' })).not.toBeInTheDocument();
  });

  it('renders Category Filter dropdown in the filter panel with all four supported options', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [];
      if (url.includes('/appointments')) {
        return { data: [], total: 0, skip: 0, limit: 20 };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/appointments']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalled();
    });

    // 3. Category Filter dropdown is visible
    const categoryLabel = screen.getByText(/category filter/i);
    expect(categoryLabel).toBeInTheDocument();

    const categorySelect = screen.getByLabelText(/category filter/i) as HTMLSelectElement;
    expect(categorySelect).toBeInTheDocument();

    // 4. All four options are available
    const optionLabels = Array.from(categorySelect.options).map(opt => opt.label);
    const optionValues = Array.from(categorySelect.options).map(opt => opt.value);
    expect(optionLabels).toEqual(['All Categories', 'General', 'Follow-up', 'Urgent Visit']);
    expect(optionValues).toEqual(['ALL', 'GENERAL', 'FOLLOW_UP', 'URGENT_VISIT']);
  });

  it('filters appointments when category is selected and restores unrestricted view on All Categories', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [];
      if (url.includes('/appointments')) {
        return { data: [], total: 0, skip: 0, limit: 20 };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/appointments']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalled();
    });

    const categorySelect = screen.getByLabelText(/category filter/i);

    // Select General
    vi.mocked(apiClientModule.apiClient).mockClear();
    fireEvent.change(categorySelect, { target: { value: 'GENERAL' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=GENERAL')
      );
    });

    // Select Follow-up
    vi.mocked(apiClientModule.apiClient).mockClear();
    fireEvent.change(categorySelect, { target: { value: 'FOLLOW_UP' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=FOLLOW_UP')
      );
    });

    // Select Urgent Visit
    vi.mocked(apiClientModule.apiClient).mockClear();
    fireEvent.change(categorySelect, { target: { value: 'URGENT_VISIT' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=URGENT_VISIT')
      );
    });

    // Select All Categories (removes category restriction)
    vi.mocked(apiClientModule.apiClient).mockClear();
    fireEvent.change(categorySelect, { target: { value: 'ALL' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalled();
      const lastCall = vi.mocked(apiClientModule.apiClient).mock.calls[0][0];
      expect(lastCall).not.toContain('category=');
    });
  });

  it('combines Category filter with Doctor, Status, and Date filters simultaneously', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [{ id: 'doc-1', name: 'Dr. Amit Kumar' }];
      if (url.includes('/appointments')) {
        return { data: [], total: 0, skip: 0, limit: 20 };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/appointments']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalled();
    });

    // 1. Select All Time date filter
    fireEvent.click(screen.getByTestId('filter-all-time'));
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalled();
    });

    // 2. Select Doctor
    const doctorSelect = screen.getByLabelText(/doctor filter/i);
    fireEvent.change(doctorSelect, { target: { value: 'doc-1' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('doctorId=doc-1')
      );
    });

    // 3. Select Category: Follow-up
    const categorySelect = screen.getByLabelText(/category filter/i);
    fireEvent.change(categorySelect, { target: { value: 'FOLLOW_UP' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('doctorId=doc-1')
      );
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=FOLLOW_UP')
      );
    });

    // 4. Select Status: REQUESTED
    const statusSelect = screen.getByLabelText(/status filter/i);
    fireEvent.change(statusSelect, { target: { value: 'REQUESTED' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('doctorId=doc-1')
      );
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=FOLLOW_UP')
      );
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('status=REQUESTED')
      );
    });

    // 5. Changing category does not reset Doctor, Date or Status
    fireEvent.change(categorySelect, { target: { value: 'URGENT_VISIT' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('doctorId=doc-1')
      );
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=URGENT_VISIT')
      );
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('status=REQUESTED')
      );
    });

    // 6. Changing Status does not reset Category
    fireEvent.change(statusSelect, { target: { value: 'CONFIRMED' } });
    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('doctorId=doc-1')
      );
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=URGENT_VISIT')
      );
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('status=CONFIRMED')
      );
    });
  });

  it('supports legacy URL query parameters for category tabs (?tab=follow-ups and ?category=URGENT_VISIT)', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [];
      if (url.includes('/appointments')) {
        return { data: [], total: 0, skip: 0, limit: 20 };
      }
      return {};
    });

    // Deep-link using legacy ?tab=follow-ups
    const { unmount } = render(
      <MemoryRouter initialEntries={['/staff/appointments?tab=follow-ups']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=FOLLOW_UP')
      );
    });

    const categorySelect = screen.getByLabelText(/category filter/i) as HTMLSelectElement;
    expect(categorySelect.value).toBe('FOLLOW_UP');
    unmount();

    // Deep-link using modern ?category=URGENT_VISIT
    render(
      <MemoryRouter initialEntries={['/staff/appointments?category=URGENT_VISIT']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=URGENT_VISIT')
      );
    });

    const categorySelect2 = screen.getByLabelText(/category filter/i) as HTMLSelectElement;
    expect(categorySelect2.value).toBe('URGENT_VISIT');
  });

  it('preserves Pending Requests tab behavior and switches cleanly between tabs', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [];
      if (url.includes('/appointments')) {
        return { data: [], total: 0, skip: 0, limit: 20 };
      }
      if (url.includes('/contacts')) {
        return { data: [], total: 0, skip: 0, limit: 20 };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/appointments?category=FOLLOW_UP']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=FOLLOW_UP')
      );
    });

    // Switch to Pending Requests tab
    fireEvent.click(screen.getByRole('tab', { name: 'Pending Requests' }));

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/contacts')
      );
    });

    // Switch back to All Appointments tab
    fireEvent.click(screen.getByRole('tab', { name: 'All Appointments' }));

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith(
        expect.stringContaining('category=FOLLOW_UP')
      );
    });
  });

  it('renders responsive grid layout classes for desktop (4 cols), tablet (2 cols), and mobile (1 col)', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [];
      if (url.includes('/appointments')) {
        return { data: [], total: 0, skip: 0, limit: 20 };
      }
      return {};
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/staff/appointments']}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalled();
    });

    // Check filter container responsive grid classes
    const filterContainer = container.querySelector('.grid.grid-cols-1.sm\\:grid-cols-2.lg\\:grid-cols-4');
    expect(filterContainer).toBeInTheDocument();
  });

  it('renders Schedule Follow-up button on completed appointments in AppointmentDetail', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [{ id: 'doc-1', name: 'Dr. Test' }];
      if (url.includes('/appointments/apt-completed')) {
        return {
          id: 'apt-completed',
          patientId: 'pat-1',
          doctorId: 'doc-1',
          treatment: 'Root Canal Treatment',
          status: 'COMPLETED',
          category: 'GENERAL',
          startsAt: '2026-11-01T10:00:00Z',
          endsAt: '2026-11-01T11:00:00Z',
          patient: { id: 'pat-1', fullName: 'Alice Wonderland', displayId: 'PAT-001', phone: '9876543210' },
          doctor: { id: 'doc-1', name: 'Dr. Test' },
          notes: [],
          followUps: []
        };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/appointments/apt-completed']}>
        <Routes>
          <Route path="/staff/appointments/:id" element={<AppointmentDetail isDoctor={true} />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Schedule Follow-up')).toBeInTheDocument();
    });

    const followUpBtn = screen.getByRole('link', { name: /schedule follow-up/i });
    expect(followUpBtn).toHaveAttribute('href', '/staff/appointments/apt-completed/follow-up');
  });

  it('renders ScheduleFollowUp with previous visit details, follow-up notes, and scheduling form', async () => {
    // @ts-ignore
    apiClientModule.apiClient.mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [{ id: 'doc-1', name: 'Dr. Test' }];
      if (url.includes('/appointments/apt-parent')) {
        return {
          id: 'apt-parent',
          patientId: 'pat-1',
          doctorId: 'doc-1',
          treatment: 'Tooth Extraction',
          status: 'COMPLETED',
          category: 'GENERAL',
          startsAt: '2026-11-01T10:00:00Z',
          endsAt: '2026-11-01T11:00:00Z',
          patient: { id: 'pat-1', fullName: 'Alice Wonderland', displayId: 'PAT-001', phone: '9876543210' },
          doctor: { id: 'doc-1', name: 'Dr. Test' },
        };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/appointments/apt-parent/follow-up']}>
        <Routes>
          <Route path="/staff/appointments/:id/follow-up" element={<ScheduleFollowUp />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Schedule Follow-up Appointment')).toBeInTheDocument();
    });

    // Section A: Previous Visit Details
    expect(screen.getByText(/Section A: Previous Appointment Details/i)).toBeInTheDocument();
    expect(screen.getByText('Alice Wonderland')).toBeInTheDocument();
    expect(screen.getByText('Tooth Extraction')).toBeInTheDocument();

    // Section B: Clinical Follow-up Notes
    expect(screen.getByText(/Section B: Follow-up Clinical Notes/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/record patient progress/i)).toBeInTheDocument();

    // Section C: Follow-up Appointment Schedule
    expect(screen.getByText(/Section C: Follow-up Scheduling/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /schedule follow-up/i })).toBeInTheDocument();
  });
});
