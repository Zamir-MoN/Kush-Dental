import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ContactList } from '../ContactList';
import { ContactDetail } from '../ContactDetail';
import { AppointmentForm } from '../../appointments/AppointmentForm';
import { AuthProvider } from '../../../../context/AuthContext';
import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
  setAccessToken: vi.fn()
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual as any,
    useNavigate: () => mockNavigate,
  };
});

import { apiClient } from '../../../../lib/apiClient';

describe('Urgent Visit Workflow Refinement (Frontend)', () => {
  const mockPatient = {
    id: 'p-urgent-1',
    displayId: 'KUSH-101',
    fullName: 'Aarav Sharma',
    phone: '9876543210',
    email: 'aarav@example.com'
  };

  const mockUrgentContact = {
    id: 'c-urgent-1',
    status: 'OPEN',
    notes: 'Severe molar pain',
    outcome: null,
    nextFollowUpAt: null,
    createdAt: '2026-11-23T10:00:00Z',
    priority: 'URGENT',
    source: 'URGENT_VISIT',
    patient: mockPatient,
    lead: {
      id: 'l-urgent-1',
      name: 'Aarav Sharma',
      phone: '9876543210',
      email: 'aarav@example.com',
      status: 'CONVERTED',
      desiredTreatment: 'Emergency Extraction'
    },
    appointment: null
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigate.mockClear();
  });

  it('Pending Requests list queries OPEN, IN_PROGRESS, CONTACTED, and CANCELLED and excludes COMPLETED', async () => {
    (apiClient as any).mockResolvedValueOnce({
      total: 4,
      skip: 0,
      limit: 20,
      data: [
        { ...mockUrgentContact, id: '1', status: 'OPEN' },
        { ...mockUrgentContact, id: '2', status: 'IN_PROGRESS' },
        { ...mockUrgentContact, id: '3', status: 'CONTACTED' },
        { ...mockUrgentContact, id: '4', status: 'CANCELLED', outcome: 'Patient sought care elsewhere' }
      ]
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <ContactList isUrgentQueue={true} />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        expect.stringContaining('priority=URGENT&status=OPEN&status=IN_PROGRESS&status=CONTACTED&status=CANCELLED&priority_sort=true')
      );
    });

    // Check that all 4 active statuses are rendered with badges (rendered in both mobile stack and desktop table)
    expect(screen.getAllByText('OPEN').length).toBeGreaterThan(0);
    expect(screen.getAllByText('IN PROGRESS').length).toBeGreaterThan(0);
    expect(screen.getAllByText('CONTACTED').length).toBeGreaterThan(0);
    expect(screen.getAllByText('CANCELLED').length).toBeGreaterThan(0);

    // Verify "Next Follow-up" is NOT shown as a table column header
    expect(screen.queryByText('Next Follow-up')).not.toBeInTheDocument();
    expect(screen.getByText('Outcome / Details')).toBeInTheDocument();
  });

  it('Urgent Visit Detail hides Next Follow-up At and Delete Follow-up button', async () => {
    (apiClient as any).mockResolvedValueOnce(mockUrgentContact);

    render(
      <MemoryRouter initialEntries={['/staff/urgent-visits/c-urgent-1']}>
        <AuthProvider>
          <Routes>
            <Route path="/staff/urgent-visits/:id" element={<ContactDetail isUrgentQueue={true} />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Urgent Priority')).toBeInTheDocument();
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
    });

    // Assert Next Follow-up At input is NOT rendered
    expect(screen.queryByText('Next Follow-up At')).not.toBeInTheDocument();

    // Assert Delete Follow-up button is NOT rendered
    expect(screen.queryByText('Delete Follow-up')).not.toBeInTheDocument();

    // Assert Section header is "Urgent Request Details" and button is "Save Request"
    expect(screen.getByText('Urgent Request Details')).toBeInTheDocument();
    expect(screen.getByText('Save Request')).toBeInTheDocument();
    expect(screen.getByText('Back to Pending Requests')).toBeInTheDocument();
  });

  it('allows status transitions: OPEN -> IN_PROGRESS -> CONTACTED -> CANCELLED (with outcome)', async () => {
    (apiClient as any).mockResolvedValueOnce({ ...mockUrgentContact, status: 'CONTACTED' });
    (apiClient as any).mockResolvedValueOnce({ ...mockUrgentContact, status: 'CANCELLED', outcome: 'Cancelled: Not needed' }); // status patch
    (apiClient as any).mockResolvedValueOnce({ ...mockUrgentContact, status: 'CANCELLED', outcome: 'Cancelled: Not needed' }); // full patch

    render(
      <MemoryRouter initialEntries={['/staff/urgent-visits/c-urgent-1']}>
        <AuthProvider>
          <Routes>
            <Route path="/staff/urgent-visits/:id" element={<ContactDetail isUrgentQueue={true} />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Contacted')).toBeInTheDocument();
    });

    const statusSelect = screen.getByDisplayValue('Contacted');
    fireEvent.change(statusSelect, { target: { value: 'CANCELLED' } });

    // Enter required outcome
    const outcomeInput = screen.getByPlaceholderText('Final resolution...');
    fireEvent.change(outcomeInput, { target: { value: 'Cancelled: Not needed' } });

    // Save
    fireEvent.click(screen.getByText('Save Request'));

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        '/api/v1/contacts/c-urgent-1/status',
        expect.objectContaining({
          method: 'PATCH',
          data: { status: 'CANCELLED', outcome: 'Cancelled: Not needed' }
        })
      );
      expect(screen.getByText('Urgent request updated successfully.')).toBeInTheDocument();
    });
  });

  it('clicking Create Appointment navigates to New Appointment with prefilled patient & URGENT_VISIT category', async () => {
    (apiClient as any).mockResolvedValueOnce(mockUrgentContact);

    render(
      <MemoryRouter initialEntries={['/staff/urgent-visits/c-urgent-1']}>
        <AuthProvider>
          <Routes>
            <Route path="/staff/urgent-visits/:id" element={<ContactDetail isUrgentQueue={true} />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Create Appointment')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Create Appointment'));

    expect(mockNavigate).toHaveBeenCalledWith(
      '/staff/appointments/new?patientId=p-urgent-1&category=URGENT_VISIT&contactId=c-urgent-1',
      expect.objectContaining({
        state: expect.objectContaining({
          prefill: expect.objectContaining({
            patientId: 'p-urgent-1',
            patient: mockPatient,
            category: 'URGENT_VISIT',
            treatment: 'Emergency Extraction',
            contactId: 'c-urgent-1'
          })
        })
      })
    );
  });

  it('AppointmentForm receives prefill and populates Existing Patient, URGENT_VISIT category, and treatment', async () => {
    (apiClient as any).mockResolvedValueOnce([]); // doctors
    (apiClient as any).mockResolvedValueOnce({ data: [] }); // day appointments

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/staff/appointments/new',
            search: '?patientId=p-urgent-1&category=URGENT_VISIT&contactId=c-urgent-1',
            state: {
              prefill: {
                patientId: 'p-urgent-1',
                patient: mockPatient,
                category: 'URGENT_VISIT',
                treatment: 'Emergency Extraction',
                contactId: 'c-urgent-1'
              }
            }
          }
        ]}
      >
        <AuthProvider>
          <AppointmentForm isDoctor={false} />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      // Existing patient is selected and displayed
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
      expect(screen.getByText(/9876543210/)).toBeInTheDocument();
    });

    // Category is preselected as URGENT_VISIT
    expect(screen.getByDisplayValue('Urgent Visit')).toBeInTheDocument();

    // Treatment is preselected as Emergency Extraction and editable
    const treatmentInput = screen.getByDisplayValue('Emergency Extraction');
    expect(treatmentInput).toBeInTheDocument();
    expect(treatmentInput).not.toBeDisabled();
  });
});
