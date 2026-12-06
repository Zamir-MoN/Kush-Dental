import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Appointments } from '../../Appointments';
import * as apiClientModule from '../../../../lib/apiClient';
import * as authContextModule from '../../../../context/AuthContext';

vi.mock('../../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

vi.mock('../../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

describe('AppointmentDetail Theme Harmonization (FIND-17)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  const renderDetail = (appointmentData: any, isDoctor = false) => {
    // @ts-ignore
    authContextModule.useAuth.mockReturnValue({
      user: { role: isDoctor ? 'DOCTOR' : 'STAFF', id: '1' }
    });

    // @ts-ignore
    (apiClientModule.apiClient as any).mockImplementation(async (url: string) => {
      if (url.includes('/doctors')) return [{ id: 'd1', name: 'Dr. Amit Kumar' }];
      if (url.includes('/appointments/')) return appointmentData;
      return {};
    });

    return render(
      <MemoryRouter initialEntries={[`/staff/appointments/${appointmentData.id}`]}>
        <Routes>
          <Route path="/staff/appointments/:id" element={<Appointments />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('renders Requested At, Appointment, and Patient cards with light neumorphic theme and no dark classes', async () => {
    const mockApt = {
      id: 'apt-101',
      patientId: 'pat-202',
      doctorId: 'd1',
      treatment: 'Root Canal Treatment',
      status: 'CONFIRMED',
      startsAt: '2026-10-25T10:00:00Z',
      endsAt: '2026-10-25T11:00:00Z',
      createdAt: '2026-10-20T08:30:00Z',
      patient: {
        id: 'pat-202',
        fullName: 'Sunita Sharma',
        phone: '+919876543210',
        displayId: 'PAT-0042'
      }
    };

    renderDetail(mockApt, true);

    await waitFor(() => {
      expect(screen.getByText('Appointment Details')).toBeInTheDocument();
    });

    // 1. Requested At Container
    const requestedAtLabel = screen.getByText('Requested At');
    expect(requestedAtLabel).toBeInTheDocument();
    expect(requestedAtLabel).toHaveClass('text-slate-500');
    expect(requestedAtLabel).not.toHaveClass('text-zinc-400');

    const requestedAtContainer = requestedAtLabel.closest('div.sm\\:col-span-2');
    expect(requestedAtContainer).toBeInTheDocument();
    expect(requestedAtContainer).toHaveClass('bg-[#FAF7F2]');
    expect(requestedAtContainer).toHaveClass('border-white/90');
    expect(requestedAtContainer).toHaveClass('rounded-2xl');
    expect(requestedAtContainer).not.toHaveClass('bg-[#16181E]');
    expect(requestedAtContainer).not.toHaveClass('border-[#22252E]');

    // 2. Appointment Container
    const appointmentHeading = screen.getByText('Appointment', { selector: 'dt' });
    expect(appointmentHeading).toBeInTheDocument();
    expect(appointmentHeading).toHaveClass('text-slate-500');

    const appointmentContainer = appointmentHeading.closest('div.sm\\:col-span-2');
    expect(appointmentContainer).toBeInTheDocument();
    expect(appointmentContainer).toHaveClass('bg-[#FAF7F2]');
    expect(appointmentContainer).toHaveClass('border-white/90');
    expect(appointmentContainer).toHaveClass('rounded-2xl');
    expect(appointmentContainer).not.toHaveClass('bg-[#16181E]');
    expect(appointmentContainer).not.toHaveClass('border-[#22252E]');

    // Check inner fields in Appointment card
    const treatmentValue = screen.getByText('Root Canal Treatment');
    expect(treatmentValue).toBeInTheDocument();
    expect(treatmentValue).toHaveClass('text-slate-900');
    expect(treatmentValue).not.toHaveClass('text-white');

    // 3. Patient Container
    const patientHeading = screen.getByText('Patient', { selector: 'dt' });
    expect(patientHeading).toBeInTheDocument();
    expect(patientHeading).toHaveClass('text-slate-500');

    const patientContainer = patientHeading.closest('div.sm\\:col-span-1');
    expect(patientContainer).toBeInTheDocument();
    expect(patientContainer).toHaveClass('bg-[#FAF7F2]');
    expect(patientContainer).toHaveClass('border-white/90');
    expect(patientContainer).toHaveClass('rounded-2xl');
    expect(patientContainer).not.toHaveClass('bg-[#16181E]');
    expect(patientContainer).not.toHaveClass('border-[#22252E]');

    const patientName = screen.getByText('Sunita Sharma');
    expect(patientName).toHaveClass('text-slate-900');
    expect(patientName).not.toHaveClass('text-zinc-100');

    const patientId = screen.getByText(/ID: PAT-0042/);
    expect(patientId).toHaveClass('text-slate-500');
    expect(patientId).not.toHaveClass('text-zinc-400');

    // 4. Companion Doctor Container
    const doctorHeading = screen.getByText('Doctor', { selector: 'dt' });
    expect(doctorHeading).toBeInTheDocument();
    const doctorContainer = doctorHeading.closest('div.sm\\:col-span-1');
    expect(doctorContainer).toBeInTheDocument();
    expect(doctorContainer).toHaveClass('bg-[#FAF7F2]');
    expect(doctorContainer).toHaveClass('border-white/90');
    expect(doctorContainer).not.toHaveClass('bg-[#16181E]');
    expect(doctorContainer).not.toHaveClass('border-[#22252E]');
  });

  it('renders guest request container in consistent light amber styling when patientId is absent', async () => {
    const mockGuestApt = {
      id: 'apt-guest-1',
      patientId: null,
      doctorId: null,
      treatment: 'Teeth Whitening',
      status: 'REQUESTED',
      startsAt: '2026-10-26T14:00:00Z',
      endsAt: '2026-10-26T15:00:00Z',
      createdAt: '2026-10-22T09:00:00Z',
      guestName: 'Rahul Verma',
      guestPhone: '+919811122233',
      guestEmail: 'rahul.verma@example.com'
    };

    renderDetail(mockGuestApt, false);

    await waitFor(() => {
      expect(screen.getByText('Appointment Details')).toBeInTheDocument();
    });

    const guestHeading = screen.getByText('Guest Request (No Patient)');
    expect(guestHeading).toBeInTheDocument();
    expect(guestHeading).toHaveClass('text-amber-800');
    expect(guestHeading).not.toHaveClass('text-[#DCA51B]');

    const guestContainer = guestHeading.closest('div.sm\\:col-span-1');
    expect(guestContainer).toBeInTheDocument();
    expect(guestContainer).toHaveClass('bg-[#FFFBEB]');
    expect(guestContainer).toHaveClass('border-amber-300/80');
    expect(guestContainer).not.toHaveClass('bg-[#2A1D0B]');
    expect(guestContainer).not.toHaveClass('bg-[#16181E]');

    const guestName = screen.getByText('Rahul Verma');
    expect(guestName).toHaveClass('text-slate-900');
    expect(guestName).not.toHaveClass('text-zinc-100');

    expect(screen.getByText('Convert to Patient')).toBeInTheDocument();
  });
});
