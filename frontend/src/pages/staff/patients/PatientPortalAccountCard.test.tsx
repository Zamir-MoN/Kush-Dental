import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PatientDetail } from './PatientDetail';
import { apiClient } from '../../../lib/apiClient';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
  default: vi.fn(),
}));

describe('PatientPortalAccountCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = (patientId = 'pat-101') => {
    return render(
      <MemoryRouter initialEntries={[`/staff/patients/${patientId}`]}>
        <Routes>
          <Route path="/staff/patients/:id" element={<PatientDetail />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('displays Not Activated state and enables Activate Account button', async () => {
    const mockPatient = {
      id: 'pat-101',
      fullName: 'Danish Ali',
      phone: '+91 73108 89252',
      email: 'danish@example.com',
      isFamilyHead: true,
      familyId: 'fam-1',
    };

    const mockAccountStatus = {
      status: 'NOT_ACTIVATED',
      accountExists: false,
      accountId: null,
      loginEmail: null,
      isActive: false,
      canActivate: true,
      reason: null,
      familyHeadName: null,
      familyMemberCount: 1,
    };

    vi.mocked(apiClient).mockImplementation(async (url, options) => {
      if (url === '/api/v1/patients/pat-101/account') {
        return mockAccountStatus;
      }
      if (url === '/api/v1/patients/pat-101/activate-account' && options?.method === 'POST') {
        return {
          success: true,
          status: 'ACTIVE',
          accountExists: true,
          accountId: 'fa-1',
          email: 'danish@example.com',
          isActive: true,
          canActivate: false,
          reason: null,
          familyMemberCount: 1,
        };
      }
      if (url === '/api/v1/patients/pat-101/family') return null;
      if (url === '/api/v1/patients/pat-101') return mockPatient;
      if (url.includes('/appointments')) return { data: [], total: 0, skip: 0, limit: 5 };
      return {};
    });

    renderComponent('pat-101');

    await waitFor(() => {
      expect(screen.getByText('Danish Ali')).toBeInTheDocument();
    });

    // Check account card rendered with Not Activated badge
    expect(screen.getByTestId('patient-portal-account-card')).toBeInTheDocument();
    expect(screen.getByText('Not Activated')).toBeInTheDocument();

    const activateBtn = screen.getByTestId('activate-account-btn');
    expect(activateBtn).toBeInTheDocument();
    expect(activateBtn).not.toBeDisabled();

    // Click Activate Account
    fireEvent.click(activateBtn);

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/patients/pat-101/activate-account', {
        method: 'POST',
      });
      expect(screen.getByText(/portal account activated/i)).toBeInTheDocument();
    });

    // Status should now be Active
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('displays Attention Required state when email or phone is missing', async () => {
    const mockPatient = {
      id: 'pat-102',
      fullName: 'Incomplete Patient',
      phone: '+91 73108 00000',
      email: null,
    };

    const mockAccountStatus = {
      status: 'ATTENTION_REQUIRED',
      accountExists: false,
      accountId: null,
      loginEmail: null,
      isActive: false,
      canActivate: false,
      reason: 'Patient does not have an email address configured. An email is required for login.',
      familyMemberCount: 1,
    };

    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url === '/api/v1/patients/pat-102/account') {
        return mockAccountStatus;
      }
      if (url === '/api/v1/patients/pat-102/family') return null;
      if (url === '/api/v1/patients/pat-102') return mockPatient;
      if (url.includes('/appointments')) return { data: [], total: 0, skip: 0, limit: 5 };
      return {};
    });

    renderComponent('pat-102');

    await waitFor(() => {
      expect(screen.getByText('Incomplete Patient')).toBeInTheDocument();
    });

    expect(screen.getByText('Attention Required')).toBeInTheDocument();
    expect(screen.getByText(/email address configured/i)).toBeInTheDocument();
  });
});
