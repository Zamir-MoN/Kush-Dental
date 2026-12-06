import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AppointmentForm } from '../AppointmentForm';
import * as apiClientModule from '../../../../lib/apiClient';

vi.mock('../../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
  setAccessToken: vi.fn(),
  refreshSession: vi.fn(),
}));

describe('AppointmentForm - Custom Start & End Time Removal and Slot-Only Selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (apiClientModule.apiClient as any).mockImplementation((url: string) => {
      if (url.includes('/api/v1/appointments/doctors')) {
        return Promise.resolve([{ id: 'doc-1', name: 'Dr. Faheem' }]);
      }
      if (url.includes('/api/v1/appointments?')) {
        return Promise.resolve({ data: [] });
      }
      if (url.includes('/api/v1/patients/search')) {
        return Promise.resolve({
          data: [{ id: 'p1', fullName: 'Jaggu Dental', phone: '916005121251' }]
        });
      }
      return Promise.resolve({});
    });
  });

  const renderForm = (props: { isDoctor?: boolean; appointment?: any } = {}) => {
    return render(
      <MemoryRouter initialEntries={['/staff/appointments/new']}>
        <Routes>
          <Route
            path="/staff/appointments/new"
            element={<AppointmentForm isDoctor={props.isDoctor ?? true} appointment={props.appointment} />}
          />
        </Routes>
      </MemoryRouter>
    );
  };

  it('1. Confirms Custom Start Time and Custom End Time are completely absent from UI', () => {
    renderForm();

    // Verify Custom Start Time is strictly absent
    expect(screen.queryByText(/Custom Start Time/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Custom Start Time/i)).not.toBeInTheDocument();
    
    // Verify Custom End Time is strictly absent
    expect(screen.queryByText(/Custom End Time/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Custom End Time/i)).not.toBeInTheDocument();

    // Zero datetime-local inputs should exist
    const datetimeInputs = document.querySelectorAll('input[type="datetime-local"]');
    expect(datetimeInputs.length).toBe(0);

    // Available Time Slots section must be present
    expect(screen.getByText('Available Time Slots')).toBeInTheDocument();
  });

  it('2. Selecting an Available Time Slot sets start time, auto-calculates end time (+30 min), and submits successfully', async () => {
    (apiClientModule.apiClient as any).mockImplementation((url: string, opts?: any) => {
      if (opts?.method === 'POST') {
        return Promise.resolve({ id: 'apt-new-1', ...opts.data });
      }
      if (url.includes('/api/v1/appointments/doctors')) return Promise.resolve([{ id: 'doc-1', name: 'Dr. Faheem' }]);
      if (url.includes('/api/v1/appointments?')) return Promise.resolve({ data: [] });
      if (url.includes('/api/v1/patients/search')) {
        return Promise.resolve({ data: [{ id: 'p1', fullName: 'Jaggu', phone: '916005121251' }] });
      }
      return Promise.resolve({});
    });

    renderForm();

    // Select existing patient
    const phoneInput = screen.getByPlaceholderText('Search by Name or Phone Number');
    fireEvent.change(phoneInput, { target: { value: '916005121251' } });
    await waitFor(() => expect(screen.getByText('Jaggu')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Jaggu'));

    // Set appointment date to Wednesday to ensure open clinic hours
    const dateInput = document.querySelector('input[type="date"]')!;
    fireEvent.change(dateInput, { target: { value: '2026-11-25' } });

    // Select an available slot button
    await waitFor(() => {
      expect(screen.getByText('10:00 AM')).toBeInTheDocument();
    });
    const slotBtn = screen.getByText('10:00 AM');
    fireEvent.click(slotBtn);

    // Treatment
    const treatmentInput = screen.getByPlaceholderText('e.g. Checkup');
    fireEvent.change(treatmentInput, { target: { value: 'General Consultation' } });

    // Submit
    const submitBtn = screen.getByText('Save Appointment');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith('/api/v1/appointments', expect.objectContaining({
        method: 'POST',
        data: expect.objectContaining({
          patientId: 'p1',
          category: 'GENERAL',
          treatment: 'General Consultation',
          startsAt: expect.stringMatching(/^2026-11-25T/),
          endsAt: expect.stringMatching(/^2026-11-25T/),
        })
      }));
    });

    // Verify endsAt is 30 minutes after startsAt
    const callArgs = (apiClientModule.apiClient as any).mock.calls.find((c: any) => c[0] === '/api/v1/appointments');
    const sentData = callArgs[1].data;
    const sTime = new Date(sentData.startsAt).getTime();
    const eTime = new Date(sentData.endsAt).getTime();
    expect(eTime - sTime).toBe(30 * 60 * 1000);
  });

  it('3. Auto-calculates 60-minute duration for teeth whitening treatment upon slot selection', async () => {
    (apiClientModule.apiClient as any).mockImplementation((url: string, opts?: any) => {
      if (opts?.method === 'POST') {
        return Promise.resolve({ id: 'apt-new-2', ...opts.data });
      }
      if (url.includes('/api/v1/appointments/doctors')) return Promise.resolve([{ id: 'doc-1', name: 'Dr. Faheem' }]);
      if (url.includes('/api/v1/appointments?')) return Promise.resolve({ data: [] });
      if (url.includes('/api/v1/patients/search')) {
        return Promise.resolve({ data: [{ id: 'p1', fullName: 'Jaggu', phone: '916005121251' }] });
      }
      return Promise.resolve({});
    });

    renderForm();

    const phoneInput = screen.getByPlaceholderText('Search by Name or Phone Number');
    fireEvent.change(phoneInput, { target: { value: '916005121251' } });
    await waitFor(() => expect(screen.getByText('Jaggu')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Jaggu'));

    const dateInput = document.querySelector('input[type="date"]')!;
    fireEvent.change(dateInput, { target: { value: '2026-11-25' } });

    await waitFor(() => {
      expect(screen.getByText('11:00 AM')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('11:00 AM'));

    const treatmentInput = screen.getByPlaceholderText('e.g. Checkup');
    fireEvent.change(treatmentInput, { target: { value: 'Laser Teeth Whitening' } });

    fireEvent.click(screen.getByText('Save Appointment'));

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith('/api/v1/appointments', expect.anything());
    });

    const callArgs = (apiClientModule.apiClient as any).mock.calls.find((c: any) => c[0] === '/api/v1/appointments');
    const sentData = callArgs[1].data;
    const sTime = new Date(sentData.startsAt).getTime();
    const eTime = new Date(sentData.endsAt).getTime();
    expect(eTime - sTime).toBe(60 * 60 * 1000);
  });

  it('4. Preserves pre-existing appointment duration in Edit Mode upon slot selection', async () => {
    const existingApt = {
      id: 'apt-edit-1',
      patientId: 'p1',
      category: 'GENERAL',
      treatment: 'Orthodontics Review',
      startsAt: '2026-11-25T09:00:00.000Z',
      endsAt: '2026-11-25T10:15:00.000Z', // 75 minutes duration
      patient: { id: 'p1', fullName: 'Existing Jaggu', phone: '916005121251' }
    };

    (apiClientModule.apiClient as any).mockImplementation((url: string, opts?: any) => {
      if (opts?.method === 'PATCH') {
        return Promise.resolve({ ...existingApt, ...opts.data });
      }
      if (url.includes('/api/v1/appointments/doctors')) return Promise.resolve([{ id: 'doc-1', name: 'Dr. Faheem' }]);
      if (url.includes('/api/v1/appointments?')) return Promise.resolve({ data: [] });
      return Promise.resolve({});
    });

    renderForm({ appointment: existingApt });

    // Verify Custom Start Time and Custom End Time are NOT rendered in Edit mode
    expect(screen.queryByText(/Custom Start Time/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Custom End Time/i)).not.toBeInTheDocument();

    // Select a different available slot
    await waitFor(() => {
      expect(screen.getByText('11:00 AM')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('11:00 AM'));

    fireEvent.click(screen.getByText('Save Appointment'));

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith('/api/v1/appointments/apt-edit-1', expect.objectContaining({
        method: 'PATCH',
        data: expect.objectContaining({
          startsAt: expect.any(String),
          endsAt: expect.any(String),
        })
      }));
    });

    const callArgs = (apiClientModule.apiClient as any).mock.calls.find((c: any) => c[0] === '/api/v1/appointments/apt-edit-1');
    const sentData = callArgs[1].data;
    const sTime = new Date(sentData.startsAt).getTime();
    const eTime = new Date(sentData.endsAt).getTime();
    // Should preserve the original 75-minute duration
    expect(eTime - sTime).toBe(75 * 60 * 1000);
  });

  it('5. Changing the date refreshes availability and clears an invalid previous selection', async () => {
    renderForm();

    const dateInput = document.querySelector('input[type="date"]')!;
    fireEvent.change(dateInput, { target: { value: '2026-11-25' } });

    await waitFor(() => {
      expect(screen.getByText('10:00 AM')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('10:00 AM'));

    // Confirmation text should reflect selected slot
    expect(screen.getByText(/Selected:/i)).toBeInTheDocument();

    // Change date to a different day
    fireEvent.change(dateInput, { target: { value: '2026-11-26' } });

    // Previous selection must be cleared
    expect(screen.queryByText(/Selected:/i)).not.toBeInTheDocument();
    expect(screen.getByText('Select a time slot to schedule the appointment.')).toBeInTheDocument();
  });

  it('6. Booked and pending slots are disabled and cannot be selected', async () => {
    // Return appointments that create booked & pending overlaps
    (apiClientModule.apiClient as any).mockImplementation((url: string) => {
      if (url.includes('/api/v1/appointments/doctors')) return Promise.resolve([{ id: 'doc-1', name: 'Dr. Faheem' }]);
      if (url.includes('/api/v1/appointments?')) {
        return Promise.resolve({
          data: [
            {
              id: 'apt-booked-1',
              doctorId: 'doc-1',
              status: 'CONFIRMED',
              startsAt: '2026-11-25T04:30:00.000Z', // 10:00 AM IST
              endsAt: '2026-11-25T05:00:00.000Z',
              patient: { fullName: 'Booked Patient' }
            },
            {
              id: 'apt-pending-1',
              doctorId: 'doc-1',
              status: 'REQUESTED',
              startsAt: '2026-11-25T05:30:00.000Z', // 11:00 AM IST
              endsAt: '2026-11-25T06:00:00.000Z',
              patient: { fullName: 'Pending Patient' }
            }
          ]
        });
      }
      return Promise.resolve({});
    });

    renderForm();

    const dateInput = document.querySelector('input[type="date"]')!;
    fireEvent.change(dateInput, { target: { value: '2026-11-25' } });

    await waitFor(() => {
      const bookedBtns = screen.getAllByRole('button').filter(b => b.textContent?.includes('BOOKED'));
      const pendingBtns = screen.getAllByRole('button').filter(b => b.textContent?.includes('PENDING'));
      
      // Both booked and pending buttons should be disabled
      bookedBtns.forEach(btn => expect(btn).toBeDisabled());
      pendingBtns.forEach(btn => expect(btn).toBeDisabled());
    });
  });

  it('7. Missing slot selection prevents submission and displays validation error', async () => {
    renderForm();

    // Select existing patient
    const phoneInput = screen.getByPlaceholderText('Search by Name or Phone Number');
    fireEvent.change(phoneInput, { target: { value: '916005121251' } });
    await waitFor(() => expect(screen.getByText('Jaggu Dental')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Jaggu Dental'));

    // Fill treatment so form can submit
    const treatmentInput = screen.getByPlaceholderText('e.g. Checkup');
    fireEvent.change(treatmentInput, { target: { value: 'General Consultation' } });

    // Submit form without selecting any slot
    const form = document.querySelector('form')!;
    fireEvent.submit(form);

    // Validation error should appear
    await waitFor(() => {
      expect(screen.getByText('Please provide an appointment start time.')).toBeInTheDocument();
    });

    // API should not have been called to create appointment
    expect(apiClientModule.apiClient).not.toHaveBeenCalledWith('/api/v1/appointments', expect.anything());
  });
});
