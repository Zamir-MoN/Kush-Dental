import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { AppointmentList } from '../AppointmentList';
import { apiClient } from '../../../../lib/apiClient';
import { getClinicTodayDateStr } from '../../../../lib/formatters';

vi.mock('../../../../lib/apiClient', () => ({
  apiClient: vi.fn()
}));

describe('AppointmentList Single Date Filter & History Deep Linking', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const renderComponent = (initialUrl = '/staff/appointments') => {
    return render(
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/staff/appointments" element={<AppointmentList isDoctor={false} />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('renders exactly one visible date input with label APPOINTMENT DATE', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });
    const { container } = renderComponent('/staff/appointments');

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('/api/v1/appointments'));
    });

    // 1. Only one visible date input is rendered
    const dateInputs = container.querySelectorAll('input[type="date"]');
    expect(dateInputs).toHaveLength(1);

    // 2. The field label is APPOINTMENT DATE
    const dateLabel = screen.getByText(/appointment date/i);
    expect(dateLabel).toBeInTheDocument();
    expect(dateLabel.tagName.toLowerCase()).toBe('label');
  });

  it('defaults to current clinic date in Asia/Kolkata and remains stable when data loads without moving backward', async () => {
    const todayStr = getClinicTodayDateStr();
    expect(todayStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      // Even if backend sends back an effectiveStartDateStr (e.g. UTC formatted prior date),
      // the client must NOT overwrite or decrement its clinic date!
      return { data: [], total: 0, skip: 0, limit: 20, effectiveStartDateStr: '2026-08-19' };
    });
    const { container } = renderComponent('/staff/appointments');

    const dateInputs = container.querySelectorAll('input[type="date"]');
    expect(dateInputs).toHaveLength(1);
    const dateInput = dateInputs[0] as HTMLInputElement;

    // Must be today's date in Asia/Kolkata initially
    expect(dateInput.value).toBe(todayStr);

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('/api/v1/appointments'));
    });

    // Must REMAIN today's date in Asia/Kolkata after data loads - never degraded to 2026-08-19!
    expect(dateInput.value).toBe(todayStr);
  });

  it('initializes filters from ?date=YYYY-MM-DD URL parameter with exact Asia/Kolkata day boundaries', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });
    const { container } = renderComponent('/staff/appointments?date=2026-10-17');

    await waitFor(() => {
      // Oct 17 IST starts at 2026-10-16T18:30:00.000Z and ends at 2026-10-17T18:30:00.000Z
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('startDate=2026-10-16T18%3A30%3A00.000Z'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('endDate=2026-10-17T18%3A30%3A00.000Z'));
    });

    const dateInputs = container.querySelectorAll('input[type="date"]');
    expect(dateInputs).toHaveLength(1);
    expect((dateInputs[0] as HTMLInputElement).value).toBe('2026-10-17');
  });

  it('supports legacy ?startDate= and ?endDate= URL parameters for backward compatibility', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });
    const { container } = renderComponent('/staff/appointments?startDate=2026-10-17&endDate=2026-10-17');

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('startDate=2026-10-16T18%3A30%3A00.000Z'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('endDate=2026-10-17T18%3A30%3A00.000Z'));
    });

    const dateInputs = container.querySelectorAll('input[type="date"]');
    expect((dateInputs[0] as HTMLInputElement).value).toBe('2026-10-17');
  });

  it('fetches appointments for full clinic day when changing date filter', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });
    const { container } = renderComponent('/staff/appointments?date=2026-10-16');

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('startDate=2026-10-15T18%3A30%3A00.000Z'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('endDate=2026-10-16T18%3A30%3A00.000Z'));
    });

    vi.mocked(apiClient).mockClear();

    const dateInputs = container.querySelectorAll('input[type="date"]');
    fireEvent.change(dateInputs[0], { target: { value: '2026-10-17' } });

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('startDate=2026-10-16T18%3A30%3A00.000Z'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('endDate=2026-10-17T18%3A30%3A00.000Z'));
    });
  });

  it('renders appointments scheduled throughout the selected day and preserves Doctor & Status filters', async () => {
    const mockAppointments = [
      {
        id: 'apt-1',
        treatment: 'Cosmetic Veneers',
        status: 'CONFIRMED',
        startsAt: '2026-10-17T05:00:00.000Z', // 10:30 AM IST
        endsAt: '2026-10-17T06:00:00.000Z',
        patient: { id: 'p1', fullName: 'Alice Wonder', displayId: 'P-101' },
        doctor: { id: 'd1', name: 'Dr. Jane' }
      },
      {
        id: 'apt-2',
        treatment: 'Emergency Toothache',
        status: 'REQUESTED',
        startsAt: '2026-10-17T11:00:00.000Z', // 4:30 PM IST
        endsAt: '2026-10-17T11:30:00.000Z',
        guestName: 'Bob Guest',
        guestPhone: '9876543210'
      }
    ];

    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [{ id: 'd1', name: 'Dr. Jane' }];
      return { data: mockAppointments, total: 2, skip: 0, limit: 20 };
    });

    renderComponent('/staff/appointments?date=2026-10-17&status=ALL&doctorId=d1');

    await waitFor(() => {
      expect(screen.getAllByText('Alice Wonder').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Cosmetic Veneers').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Emergency Toothache').length).toBeGreaterThan(0);
    });

    // Doctor filter is active
    const doctorSelect = screen.getByLabelText(/doctor filter/i) as HTMLSelectElement;
    expect(doctorSelect.value).toBe('d1');

    // Status filter is active
    const statusSelect = screen.getByLabelText(/status filter/i) as HTMLSelectElement;
    expect(statusSelect.value).toBe('ALL');
  });

  it('displays empty state UI when no appointments are scheduled for selected date', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });

    renderComponent('/staff/appointments?date=2026-12-25');

    await waitFor(() => {
      expect(screen.getByText('No appointments found')).toBeInTheDocument();
      expect(screen.getByText('Adjust your filters or create a new appointment.')).toBeInTheDocument();
    });
  });

  it('preserves existing doctor filter and status filter selections when changing date', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [{ id: 'd1', name: 'Dr. Jane' }];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });

    const { container } = renderComponent('/staff/appointments?date=2026-10-16&doctorId=d1&status=CONFIRMED');

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('doctorId=d1'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('status=CONFIRMED'));
    });

    vi.mocked(apiClient).mockClear();

    const dateInputs = container.querySelectorAll('input[type="date"]');
    fireEvent.change(dateInputs[0], { target: { value: '2026-10-17' } });

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('startDate=2026-10-16T18%3A30%3A00.000Z'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('endDate=2026-10-17T18%3A30%3A00.000Z'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('doctorId=d1'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('status=CONFIRMED'));
    });
  });

  it('does not make duplicate API requests if date has not changed', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });

    const { container } = renderComponent('/staff/appointments?date=2026-10-17');

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledTimes(2); // 1 for doctors, 1 for appointments
    });

    // Triggering change with the SAME date must not trigger a duplicate API request
    const dateInputs = container.querySelectorAll('input[type="date"]');
    fireEvent.change(dateInputs[0], { target: { value: '2026-10-17' } });

    expect(apiClient).toHaveBeenCalledTimes(2);
  });

  it('navigates through date history entries when browser Back and Forward are triggered', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });

    const HistoryTestWrapper = () => {
      const navigate = useNavigate();
      return (
        <div>
          <button onClick={() => navigate(-1)} data-testid="back-btn">Back</button>
          <button onClick={() => navigate(1)} data-testid="fwd-btn">Forward</button>
          <AppointmentList isDoctor={false} />
        </div>
      );
    };

    const { container } = render(
      <MemoryRouter initialEntries={['/staff/appointments?date=2026-10-16']}>
        <Routes>
          <Route path="/staff/appointments" element={<HistoryTestWrapper />} />
        </Routes>
      </MemoryRouter>
    );

    const dateInputs = container.querySelectorAll('input[type="date"]');
    expect((dateInputs[0] as HTMLInputElement).value).toBe('2026-10-16');

    // Select date 2026-10-17 (pushes history entry)
    fireEvent.change(dateInputs[0], { target: { value: '2026-10-17' } });
    await waitFor(() => {
      expect((dateInputs[0] as HTMLInputElement).value).toBe('2026-10-17');
    });

    // Select date 2026-10-18 (pushes another history entry)
    fireEvent.change(dateInputs[0], { target: { value: '2026-10-18' } });
    await waitFor(() => {
      expect((dateInputs[0] as HTMLInputElement).value).toBe('2026-10-18');
    });

    // Click Back -> restores 2026-10-17
    fireEvent.click(screen.getByTestId('back-btn'));
    await waitFor(() => {
      expect((dateInputs[0] as HTMLInputElement).value).toBe('2026-10-17');
    });

    // Click Back again -> restores 2026-10-16
    fireEvent.click(screen.getByTestId('back-btn'));
    await waitFor(() => {
      expect((dateInputs[0] as HTMLInputElement).value).toBe('2026-10-16');
    });

    // Click Forward -> advances to 2026-10-17
    fireEvent.click(screen.getByTestId('fwd-btn'));
    await waitFor(() => {
      expect((dateInputs[0] as HTMLInputElement).value).toBe('2026-10-17');
    });
  });

  it('keeps explicitly selected date (2026-08-20) stable after appointments finish loading', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      // Backend may return UTC-formatted start string
      return { data: [], total: 0, skip: 0, limit: 20, effectiveStartDateStr: '2026-08-19' };
    });

    const { container } = renderComponent('/staff/appointments?date=2026-08-20');
    const dateInput = container.querySelector('input[type="date"]') as HTMLInputElement;

    expect(dateInput.value).toBe('2026-08-20');

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('startDate=2026-08-19T18%3A30%3A00.000Z'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('endDate=2026-08-20T18%3A30%3A00.000Z'));
    });

    // Verify it stays 2026-08-20 and never changes to 2026-08-19
    expect(dateInput.value).toBe('2026-08-20');
  });

  it('does not decrement selected date across repeated re-renders or StrictMode mounts', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20, effectiveStartDateStr: '2026-08-19' };
    });

    const { container, rerender } = render(
      <React.StrictMode>
        <MemoryRouter initialEntries={['/staff/appointments?date=2026-08-20']}>
          <Routes>
            <Route path="/staff/appointments" element={<AppointmentList isDoctor={false} />} />
          </Routes>
        </MemoryRouter>
      </React.StrictMode>
    );

    const dateInput = container.querySelector('input[type="date"]') as HTMLInputElement;
    expect(dateInput.value).toBe('2026-08-20');

    // Re-render multiple times to simulate parent re-renders or state updates
    for (let i = 0; i < 5; i++) {
      rerender(
        <React.StrictMode>
          <MemoryRouter initialEntries={['/staff/appointments?date=2026-08-20']}>
            <Routes>
              <Route path="/staff/appointments" element={<AppointmentList isDoctor={false} />} />
            </Routes>
          </MemoryRouter>
        </React.StrictMode>
      );
    }

    // Must still be August 20, 2026 - never decremented to 19, 18, 17, etc.
    expect(dateInput.value).toBe('2026-08-20');
  });

  it('handles legacy UTC ISO timestamps in startDate query parameter without date drift', async () => {
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/doctors')) return [];
      return { data: [], total: 0, skip: 0, limit: 20 };
    });

    // 2026-08-19T18:30:00.000Z is 00:00:00 IST on August 20, 2026
    const { container } = renderComponent('/staff/appointments?startDate=2026-08-19T18%3A30%3A00.000Z');
    const dateInput = container.querySelector('input[type="date"]') as HTMLInputElement;

    // Must resolve to the clinic calendar date 2026-08-20
    expect(dateInput.value).toBe('2026-08-20');

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('startDate=2026-08-19T18%3A30%3A00.000Z'));
      expect(apiClient).toHaveBeenCalledWith(expect.stringContaining('endDate=2026-08-20T18%3A30%3A00.000Z'));
    });
  });
});
