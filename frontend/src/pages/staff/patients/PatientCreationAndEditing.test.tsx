import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PatientList } from './PatientList';
import { PatientDetail } from './PatientDetail';
import { apiClient } from '../../../lib/apiClient';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

describe('Patient Creation and Demographic Editing (FIND-13)', () => {
  const emptySearchResponse = { total: 0, skip: 0, limit: 50, data: [] };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/api/v1/patients/search')) {
        return emptySearchResponse;
      }
      return { data: [], total: 0, skip: 0, limit: 50 };
    });
  });

  afterEach(() => {
    cleanup();
  });

  const renderPatientList = async () => {
    const view = render(
      <MemoryRouter>
        <PatientList />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search by name/i)).toBeInTheDocument();
      expect(apiClient).toHaveBeenCalledWith('/api/v1/patients/search?q=&skip=0&limit=50');
    });
    return view;
  };

  describe('Patient Creation Flow in PatientList', () => {
    it('opens creation modal when clicking "+ New Patient" button', async () => {
      await renderPatientList();

      const newPatientBtn = screen.getByRole('button', { name: /new patient/i });
      expect(newPatientBtn).toBeInTheDocument();

      fireEvent.click(newPatientBtn);

      expect(screen.getByRole('heading', { name: /new patient registration/i })).toBeInTheDocument();
      expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/phone number/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    });

    it('validates required name field before allowing submission', async () => {
      await renderPatientList();

      fireEvent.click(screen.getByRole('button', { name: /new patient/i }));

      const form = screen.getByRole('dialog').querySelector('form')!;
      fireEvent.submit(form);

      expect(await screen.findByText(/patient full name is required/i)).toBeInTheDocument();
    });

    it('validates phone number digits before allowing submission', async () => {
      await renderPatientList();

      fireEvent.click(screen.getByRole('button', { name: /new patient/i }));

      fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Rajesh Sharma' } });
      fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '123' } });

      const form = screen.getByRole('dialog').querySelector('form')!;
      fireEvent.submit(form);

      expect(await screen.findByText(/phone number with at least 10 digits/i)).toBeInTheDocument();
    });

    it('submits correct payload, closes modal, prepends record to list, and shows banner', async () => {
      vi.mocked(apiClient).mockImplementation(async (url, options) => {
        if (url === '/api/v1/patients' && options?.method === 'POST') {
          return {
            id: 'pat-999',
            displayId: '100999',
            fullName: 'Rajesh Sharma',
            phone: '+91 98765 43210',
            email: 'rajesh@example.com',
            createdAt: '2026-10-21T12:00:00Z',
          };
        }
        if (url.includes('/api/v1/patients/search')) {
          return emptySearchResponse;
        }
        return { data: [], total: 0, skip: 0, limit: 50 };
      });

      await renderPatientList();

      fireEvent.click(screen.getByRole('button', { name: /new patient/i }));

      fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Rajesh Sharma' } });
      fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '+91 98765 43210' } });
      fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'rajesh@example.com' } });

      const submitBtn = screen.getByRole('button', { name: /register patient/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(apiClient).toHaveBeenCalledWith('/api/v1/patients', {
          method: 'POST',
          data: {
            fullName: 'Rajesh Sharma',
            phone: '+91 98765 43210',
            email: 'rajesh@example.com',
          },
        });
      });

      // Modal closed
      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: /new patient registration/i })).not.toBeInTheDocument();
      });

      // Appears in list and success banner is displayed
      expect(screen.getAllByText('Rajesh Sharma').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('+91 98765 43210')).toBeInTheDocument();
      expect(screen.getByText(/registered successfully/i)).toBeInTheDocument();
    });

    it('displays 409 conflict error clearly when duplicate patient is submitted', async () => {
      vi.mocked(apiClient).mockImplementation(async (url, options) => {
        if (url === '/api/v1/patients' && options?.method === 'POST') {
          const conflictErr: any = new Error('A patient with this exact phone number and name already exists.');
          conflictErr.status = 409;
          conflictErr.details = {
            detail: 'A patient with this exact phone number and name already exists.',
          };
          throw conflictErr;
        }
        if (url.includes('/api/v1/patients/search')) {
          return emptySearchResponse;
        }
        return { data: [], total: 0, skip: 0, limit: 50 };
      });

      await renderPatientList();

      fireEvent.click(screen.getByRole('button', { name: /new patient/i }));

      fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Duplicate Person' } });
      fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '9876543210' } });
      const submitBtn = screen.getByRole('button', { name: /register patient/i });
      fireEvent.click(submitBtn);

      expect(await screen.findByText(/a patient with this exact phone number and name already exists/i)).toBeInTheDocument();
      // Modal should remain open so user can fix their inputs
      expect(screen.getByRole('heading', { name: /new patient registration/i })).toBeInTheDocument();
    });

    it('triggers family confirmation modal when phone matches existing family, and links upon confirmation', async () => {
      let createCallCount = 0;
      vi.mocked(apiClient).mockImplementation(async (url, options) => {
        if (url === '/api/v1/patients' && options?.method === 'POST') {
          createCallCount++;
          const data = options.data as any;
          if (!data.confirmExistingFamily) {
            const conflictErr: any = new Error('Existing family found');
            conflictErr.status = 409;
            conflictErr.details = {
              detail: {
                code: 'EXISTING_FAMILY_FOUND',
                message: 'Phone number +919310889252 is already associated with an existing family.',
                familyId: 'fam-mikey-1',
                familyHead: {
                  id: 'pat-mikey-1',
                  fullName: 'MIKEY',
                  phone: '+919310889252',
                  displayId: '014332',
                },
                candidates: [
                  {
                    familyId: 'fam-mikey-1',
                    familyHead: {
                      id: 'pat-mikey-1',
                      fullName: 'MIKEY',
                      phone: '+919310889252',
                      displayId: '014332',
                    },
                    members: [
                      { id: 'pat-sameem-1', fullName: 'sameem', phone: '+919310889252', isFamilyHead: false }
                    ]
                  }
                ],
                newPatient: { fullName: 'Farhan Akhtar', phone: '+919310889252' },
                sharedPhone: '+919310889252',
              }
            };
            throw conflictErr;
          }
          // Confirmed addition
          return {
            id: 'pat-farhan-1',
            displayId: '999888',
            fullName: 'Farhan Akhtar',
            phone: '+919310889252',
            email: 'farhan@example.com',
            familyId: 'fam-mikey-1',
            isFamilyHead: false,
          };
        }
        if (url.includes('/api/v1/patients/check-phone')) {
          return { hasExisting: true, families: [], patients: [{ fullName: 'MIKEY', displayId: '014332' }] };
        }
        if (url.includes('/api/v1/patients/search')) {
          return emptySearchResponse;
        }
        return { data: [], total: 0, skip: 0, limit: 50 };
      });

      await renderPatientList();

      fireEvent.click(screen.getByRole('button', { name: /new patient/i }));

      fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Farhan Akhtar' } });
      fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '+91 93108 89252' } });
      fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'farhan@example.com' } });

      const submitBtn = screen.getByRole('button', { name: /register patient/i });
      fireEvent.click(submitBtn);

      // Confirmation modal appears
      expect(await screen.findByText(/patient details already exist/i)).toBeInTheDocument();
      expect(screen.getAllByText(/MIKEY/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Farhan Akhtar/i).length).toBeGreaterThanOrEqual(1);

      // Click "Yes, Add to Existing Family"
      const confirmAddBtn = screen.getByRole('button', { name: /yes, add to existing family/i });
      fireEvent.click(confirmAddBtn);

      // Verify re-submission with confirmExistingFamily and targetFamilyId
      await waitFor(() => {
        expect(createCallCount).toBe(2);
        expect(apiClient).toHaveBeenCalledWith('/api/v1/patients', {
          method: 'POST',
          data: {
            fullName: 'Farhan Akhtar',
            phone: '+91 93108 89252',
            email: 'farhan@example.com',
            confirmExistingFamily: true,
            targetFamilyId: 'fam-mikey-1',
          }
        });
      });

      // Newly registered patient appears in list and success banner is displayed
      await waitFor(() => {
        expect(screen.getByText(/registered successfully/i)).toBeInTheDocument();
        expect(screen.getByText('Farhan Akhtar')).toBeInTheDocument();
      });
    });

    it('cancelling family confirmation retains form input in new patient modal', async () => {
      vi.mocked(apiClient).mockImplementation(async (url, options) => {
        if (url === '/api/v1/patients' && options?.method === 'POST') {
          const conflictErr: any = new Error('Existing family');
          conflictErr.status = 409;
          conflictErr.details = {
            detail: {
              code: 'EXISTING_FAMILY_FOUND',
              familyId: 'fam-1',
              familyHead: { fullName: 'Existing Head', phone: '9310889252' },
              newPatient: { fullName: 'Preserved Name', phone: '9310889252' },
              sharedPhone: '9310889252',
            }
          };
          throw conflictErr;
        }
        if (url.includes('/api/v1/patients/search')) {
          return emptySearchResponse;
        }
        return { data: [], total: 0, skip: 0, limit: 50 };
      });

      await renderPatientList();

      fireEvent.click(screen.getByRole('button', { name: /new patient/i }));

      fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Preserved Name' } });
      fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '9310889252' } });

      fireEvent.click(screen.getByRole('button', { name: /register patient/i }));

      // Modal appears
      expect(await screen.findByText(/patient details already exist/i)).toBeInTheDocument();

      // Click Cancel
      const cancelBtn = screen.getByRole('button', { name: /cancel \/ review/i });
      fireEvent.click(cancelBtn);

      // Family modal closed, registration modal still open with input preserved
      await waitFor(() => {
        expect(screen.queryByText(/patient details already exist/i)).not.toBeInTheDocument();
      });
      const nameInput = screen.getByLabelText(/full name/i) as HTMLInputElement;
      const phoneInput = screen.getByLabelText(/phone number/i) as HTMLInputElement;
      expect(nameInput.value).toBe('Preserved Name');
      expect(phoneInput.value).toBe('9310889252');
    });
  });

  describe('Patient Demographic Editing Flow in PatientDetail', () => {
    const mockExistingPatient = {
      id: 'pat-123',
      displayId: '100123',
      fullName: 'Anita Verma',
      phone: '+919876500000',
      email: 'anita@example.com',
    };

    const renderDetail = () => {
      return render(
        <MemoryRouter initialEntries={['/staff/patients/pat-123']}>
          <Routes>
            <Route path="/staff/patients/:id" element={<PatientDetail />} />
          </Routes>
        </MemoryRouter>
      );
    };

    it('renders Edit button and opens edit modal with pre-filled demographics and immutable ID badge', async () => {
      vi.mocked(apiClient).mockImplementation(async (url) => {
        if (url.includes('/patients/pat-123/family')) return null;
        if (url.includes('/patients/pat-123')) return mockExistingPatient;
        if (url.includes('/appointments?patientId=pat-123')) return { data: [], total: 0, skip: 0, limit: 5 };
        return { data: [], total: 0, skip: 0, limit: 5 };
      });

      renderDetail();

      await waitFor(() => {
        expect(screen.getByText('Anita Verma')).toBeInTheDocument();
      });

      const editBtn = screen.getByRole('button', { name: /edit/i });
      expect(editBtn).toBeInTheDocument();
      fireEvent.click(editBtn);

      expect(screen.getByRole('heading', { name: /edit demographics/i })).toBeInTheDocument();

      // Immutable ID displayed
      expect(screen.getAllByText('100123').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Immutable')).toBeInTheDocument();

      // Editable inputs prefilled
      const nameInput = screen.getByLabelText(/full name/i) as HTMLInputElement;
      const phoneInput = screen.getByLabelText(/phone number/i) as HTMLInputElement;
      const emailInput = screen.getByLabelText(/email address/i) as HTMLInputElement;

      expect(nameInput.value).toBe('Anita Verma');
      expect(phoneInput.value).toBe('+919876500000');
      expect(emailInput.value).toBe('anita@example.com');
    });

    it('saves demographic edits, updates visible patient profile, and shows success banner', async () => {
      vi.mocked(apiClient).mockImplementation(async (url, options) => {
        if (url.includes('/patients/pat-123/family')) return null;
        if (url === '/api/v1/patients/pat-123' && options?.method === 'PATCH') {
          return {
            id: 'pat-123',
            displayId: '100123',
            fullName: 'Anita Sharma',
            phone: '+919999888877',
            email: 'anita.new@example.com',
          };
        }
        if (url.includes('/patients/pat-123')) return mockExistingPatient;
        if (url.includes('/appointments?patientId=pat-123')) return { data: [], total: 0, skip: 0, limit: 5 };
        return { data: [], total: 0, skip: 0, limit: 5 };
      });

      renderDetail();

      await waitFor(() => {
        expect(screen.getByText('Anita Verma')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /edit/i }));

      fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Anita Sharma' } });
      fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '+919999888877' } });
      fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'anita.new@example.com' } });

      fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

      await waitFor(() => {
        expect(apiClient).toHaveBeenCalledWith('/api/v1/patients/pat-123', {
          method: 'PATCH',
          data: {
            fullName: 'Anita Sharma',
            phone: '+919999888877',
            email: 'anita.new@example.com',
          },
        });
      });

      // Updated data is visible
      await waitFor(() => {
        expect(screen.getByText('Anita Sharma')).toBeInTheDocument();
        expect(screen.getByText('+919999888877')).toBeInTheDocument();
        expect(screen.getByText('anita.new@example.com')).toBeInTheDocument();
      });

      expect(screen.getByText(/patient demographics updated successfully/i)).toBeInTheDocument();
    });

    it('does not overwrite displayed record if PATCH request fails', async () => {
      vi.mocked(apiClient).mockImplementation(async (url, options) => {
        if (url.includes('/patients/pat-123/family')) return null;
        if (url === '/api/v1/patients/pat-123' && options?.method === 'PATCH') {
          const err: any = new Error('Network timeout during update');
          err.status = 500;
          throw err;
        }
        if (url.includes('/patients/pat-123')) return mockExistingPatient;
        if (url.includes('/appointments?patientId=pat-123')) return { data: [], total: 0, skip: 0, limit: 5 };
        return { data: [], total: 0, skip: 0, limit: 5 };
      });

      renderDetail();

      await waitFor(() => {
        expect(screen.getByText('Anita Verma')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /edit/i }));
      fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Failed Name' } });
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

      expect(await screen.findByText(/network timeout during update/i)).toBeInTheDocument();

      // Close modal
      fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

      // Original patient profile remains intact
      expect(screen.getByText('Anita Verma')).toBeInTheDocument();
      expect(screen.queryByText('Failed Name')).not.toBeInTheDocument();
    });
  });
});
