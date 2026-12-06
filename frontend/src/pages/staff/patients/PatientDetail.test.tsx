import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PatientDetail } from './PatientDetail';
import { apiClient } from '../../../lib/apiClient';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

describe('PatientDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = (initialPath = '/staff/patients/123') => {
    return render(
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/staff/patients/:id" element={<PatientDetail />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('loads patient details and appointment history', async () => {
    const mockPatient = { id: '123', fullName: 'John Doe', phone: '+1234567890', email: 'john@example.com' };
    const mockAppointments = [
      { id: 'a1', treatment: 'Checkup', startsAt: '2023-10-10T10:00:00Z', endsAt: '2023-10-10T11:00:00Z', status: 'COMPLETED' },
      { id: 'a2', treatment: 'Cleaning', startsAt: '2023-09-10T10:00:00Z', endsAt: '2023-09-10T11:00:00Z', status: 'COMPLETED' },
    ];

    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url.includes('/patients/123/family')) return null;
      if (url.includes('/patients/123')) return mockPatient;
      if (url.includes('/appointments?patientId=123')) return { data: mockAppointments, total: 2, skip: 0, limit: 5 };
      return { data: [], total: 0, skip: 0, limit: 5 };
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });

    expect(screen.getByText('+1234567890')).toBeInTheDocument();
    expect(screen.getByText('john@example.com')).toBeInTheDocument();
    
    // Check appointments rendered
    expect(screen.getByText('Checkup')).toBeInTheDocument();
    expect(screen.getByText('Cleaning')).toBeInTheDocument();

    // No family relationship card rendered for solo patient
    expect(screen.queryByTestId('family-relationship-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('family-head-indicator')).not.toBeInTheDocument();
  });

  it('renders family relationship card in header for a family member', async () => {
    const mockMember = {
      id: 'member-456',
      fullName: 'prassana mother',
      phone: '+917972837579',
      familyId: 'fam-789',
      isFamilyHead: false,
    };

    const mockFamily = {
      id: 'fam-789',
      canonicalPhone: '+917972837579',
      headPatientId: 'head-123',
      members: [
        { id: 'head-123', fullName: 'Prassana', phone: '+917972837579', isFamilyHead: true },
        { id: 'member-456', fullName: 'prassana mother', phone: '+917972837579', isFamilyHead: false },
      ],
    };

    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url === '/api/v1/patients/member-456/family') return mockFamily;
      if (url === '/api/v1/patients/member-456') return mockMember;
      if (url.includes('/appointments?patientId=member-456')) return { data: [], total: 0, skip: 0, limit: 5 };
      if (url === '/api/v1/patients/head-123') return mockFamily.members[0];
      if (url.includes('/appointments?patientId=head-123')) return { data: [], total: 0, skip: 0, limit: 5 };
      return { data: [], total: 0, skip: 0, limit: 5 };
    });

    renderComponent('/staff/patients/member-456');

    await waitFor(() => {
      expect(screen.getByText('prassana mother')).toBeInTheDocument();
    });

    // Family relationship card should be in the document with Family Head name
    await waitFor(() => {
      expect(screen.getByTestId('family-relationship-card')).toBeInTheDocument();
    });

    expect(screen.getByText(/belongs to this family/i)).toBeInTheDocument();
    expect(screen.getByText('Prassana')).toBeInTheDocument();
    expect(screen.getByText(/Family Head/)).toBeInTheDocument();

    // Verify it is placed inside the header, not inside the statistics or appointment history sections
    const card = screen.getByTestId('family-relationship-card');
    const header = card.closest('.bg-gradient-to-r');
    expect(header).toBeInTheDocument();
    expect(screen.getByText('Patient ID').closest('dl')).not.toContainElement(card);

    // Clicking the card navigates to the Family Head's profile
    fireEvent.click(card);

    await waitFor(() => {
      expect(screen.getByText('Prassana')).toBeInTheDocument();
    });
  });

  it('renders Family Head indicator on the Family Head patient profile', async () => {
    const mockHead = {
      id: 'head-123',
      fullName: 'Prassana',
      phone: '+917972837579',
      familyId: 'fam-789',
      isFamilyHead: true,
    };

    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url === '/api/v1/patients/head-123') return mockHead;
      if (url.includes('/appointments?patientId=head-123')) return { data: [], total: 0, skip: 0, limit: 5 };
      return { data: [], total: 0, skip: 0, limit: 5 };
    });

    renderComponent('/staff/patients/head-123');

    await waitFor(() => {
      expect(screen.getByText('Prassana')).toBeInTheDocument();
    });

    expect(screen.getByTestId('family-head-indicator')).toBeInTheDocument();
    expect(screen.getByText('Family Head')).toBeInTheDocument();
    expect(screen.queryByTestId('family-relationship-card')).not.toBeInTheDocument();
    expect(screen.queryByText('BELONGS TO THIS FAMILY')).not.toBeInTheDocument();
  });

  it('handles family lookup API error gracefully without breaking the rest of patient profile', async () => {
    const mockMember = {
      id: 'member-456',
      fullName: 'prassana mother',
      phone: '+917972837579',
      familyId: 'fam-789',
      isFamilyHead: false,
    };

    vi.mocked(apiClient).mockImplementation(async (url) => {
      if (url === '/api/v1/patients/member-456/family') {
        throw new Error('Family lookup service temporarily unavailable');
      }
      if (url === '/api/v1/patients/member-456') return mockMember;
      if (url.includes('/appointments?patientId=member-456')) return { data: [], total: 0, skip: 0, limit: 5 };
      return { data: [], total: 0, skip: 0, limit: 5 };
    });

    renderComponent('/staff/patients/member-456');

    // Patient profile still renders completely
    await waitFor(() => {
      expect(screen.getByText('prassana mother')).toBeInTheDocument();
      expect(screen.getByText('+917972837579')).toBeInTheDocument();
    });

    // Does not crash or show Error Loading Patient
    expect(screen.queryByText('Error Loading Patient')).not.toBeInTheDocument();
  });

  it('handles error state if patient not found', async () => {
    vi.mocked(apiClient).mockRejectedValue(new Error('Patient not found'));

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Error Loading Patient')).toBeInTheDocument();
    });
    
    expect(screen.getByText('Patient not found')).toBeInTheDocument();
  });
});
