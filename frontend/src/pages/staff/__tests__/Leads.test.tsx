import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Leads } from '../Leads';
import { apiClient } from '../../../lib/apiClient';
import { AuthProvider } from '../../../context/AuthContext';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
  setAccessToken: vi.fn()
}));

const mockLead1 = {
  id: 'lead-1',
  name: 'Aarav Sharma',
  phone: '+919876543210',
  email: 'aarav@example.com',
  desiredTreatment: 'Dental Implants',
  status: 'NEW',
  leadQualification: 'UNREVIEWED',
  notes: 'Needs upper jaw consultation',
  negativeReason: null,
  createdAt: '2026-10-20T10:00:00Z',
  updatedAt: '2026-10-20T10:00:00Z'
};

const mockLead2 = {
  id: 'lead-2',
  name: 'Pooja Verma',
  phone: '+919876543211',
  email: 'pooja@example.com',
  desiredTreatment: 'Teeth Whitening',
  status: 'CONVERTED',
  leadQualification: 'POSITIVE',
  notes: 'Registered for treatment',
  negativeReason: null,
  createdAt: '2026-10-19T09:00:00Z',
  updatedAt: '2026-10-19T09:00:00Z'
};

const mockLead3 = {
  id: 'lead-3',
  name: 'Rohan Gupta',
  phone: '+919876543212',
  email: null,
  desiredTreatment: 'Root Canal',
  status: 'DISMISSED',
  leadQualification: 'NEGATIVE',
  notes: 'Distance too far',
  negativeReason: 'Too far away',
  createdAt: '2026-10-18T08:00:00Z',
  updatedAt: '2026-10-18T08:00:00Z'
};

describe('Leads Staff Page (FIND-12 Server-side Filtering and Pagination)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const renderComponent = () => {
    return render(
      <MemoryRouter>
        <AuthProvider>
          <Leads />
        </AuthProvider>
      </MemoryRouter>
    );
  };

  it('loads page 1 with skip=0 and limit=20 by default', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 3,
      skip: 0,
      limit: 20,
      data: [mockLead1, mockLead2, mockLead3]
    });

    renderComponent();

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/leads?skip=0&limit=20', { method: 'GET' });
      expect(screen.getAllByText('Aarav Sharma').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Pooja Verma').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByTestId('pagination-info')).toHaveTextContent('Showing 1 to 3 of 3 results');
    });
  });

  it('sends status filter to backend and renders filtered results across pages (FIND-12)', async () => {
    // Initial call
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 3,
      skip: 0,
      limit: 20,
      data: [mockLead1, mockLead2, mockLead3]
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getAllByText('Aarav Sharma').length).toBeGreaterThanOrEqual(1);
    });

    // Mock filtered response for CONVERTED
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 1,
      skip: 0,
      limit: 20,
      data: [mockLead2]
    });

    const statusSelect = screen.getByLabelText('Status Filter');
    fireEvent.change(statusSelect, { target: { value: 'CONVERTED' } });

    await waitFor(() => {
      expect(apiClient).toHaveBeenLastCalledWith(
        '/api/v1/leads?skip=0&limit=20&status=CONVERTED',
        { method: 'GET' }
      );
      expect(screen.getAllByText('Pooja Verma').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('Aarav Sharma')).not.toBeInTheDocument();
      expect(screen.getByTestId('pagination-info')).toHaveTextContent('Showing 1 to 1 of 1 results');
    });
  });

  it('sends qualification filter to backend and updates list (FIND-12)', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 3,
      skip: 0,
      limit: 20,
      data: [mockLead1, mockLead2, mockLead3]
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getAllByText('Aarav Sharma').length).toBeGreaterThanOrEqual(1);
    });

    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 1,
      skip: 0,
      limit: 20,
      data: [mockLead3]
    });

    const qualSelect = screen.getByLabelText('Qualification Filter');
    fireEvent.change(qualSelect, { target: { value: 'NEGATIVE' } });

    await waitFor(() => {
      expect(apiClient).toHaveBeenLastCalledWith(
        '/api/v1/leads?skip=0&limit=20&leadQualification=NEGATIVE',
        { method: 'GET' }
      );
      expect(screen.getAllByText('Rohan Gupta').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('Aarav Sharma')).not.toBeInTheDocument();
    });
  });

  it('composes multiple filters (status + qualification) in query string', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 3,
      skip: 0,
      limit: 20,
      data: [mockLead1, mockLead2, mockLead3]
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getAllByText('Aarav Sharma').length).toBeGreaterThanOrEqual(1);
    });

    // 1. Select CONVERTED
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 1,
      skip: 0,
      limit: 20,
      data: [mockLead2]
    });
    fireEvent.change(screen.getByLabelText('Status Filter'), { target: { value: 'CONVERTED' } });

    // 2. Select POSITIVE
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 1,
      skip: 0,
      limit: 20,
      data: [mockLead2]
    });
    fireEvent.change(screen.getByLabelText('Qualification Filter'), { target: { value: 'POSITIVE' } });

    await waitFor(() => {
      expect(apiClient).toHaveBeenLastCalledWith(
        '/api/v1/leads?skip=0&limit=20&status=CONVERTED&leadQualification=POSITIVE',
        { method: 'GET' }
      );
    });
  });

  it('resets pagination offset to 0 when filter changes on a subsequent page', async () => {
    // Page 1
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 25,
      skip: 0,
      limit: 20,
      data: Array.from({ length: 20 }, (_, i) => ({ ...mockLead1, id: `l-${i}` }))
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('pagination-info')).toHaveTextContent('Showing 1 to 20 of 25 results');
    });

    // Page 2
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 25,
      skip: 20,
      limit: 20,
      data: [mockLead2]
    });

    const nextButtons = screen.getAllByRole('button', { name: /next/i });
    fireEvent.click(nextButtons[0]);

    await waitFor(() => {
      expect(apiClient).toHaveBeenLastCalledWith(
        '/api/v1/leads?skip=20&limit=20',
        { method: 'GET' }
      );
    });

    // Now change filter while on page 2 -> must reset skip to 0
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 1,
      skip: 0,
      limit: 20,
      data: [mockLead2]
    });

    fireEvent.change(screen.getByLabelText('Status Filter'), { target: { value: 'CONVERTED' } });

    await waitFor(() => {
      expect(apiClient).toHaveBeenLastCalledWith(
        '/api/v1/leads?skip=0&limit=20&status=CONVERTED',
        { method: 'GET' }
      );
    });
  });

  it('preserves active filters when clicking Next or Previous', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 25,
      skip: 0,
      limit: 20,
      data: Array.from({ length: 20 }, (_, i) => ({ ...mockLead2, id: `l-${i}` }))
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getAllByText('Pooja Verma').length).toBeGreaterThanOrEqual(1);
    });

    // Set filter to CONVERTED
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 25,
      skip: 0,
      limit: 20,
      data: Array.from({ length: 20 }, (_, i) => ({ ...mockLead2, id: `l-${i}` }))
    });

    fireEvent.change(screen.getByLabelText('Status Filter'), { target: { value: 'CONVERTED' } });

    await waitFor(() => {
      expect(screen.getByTestId('pagination-info')).toHaveTextContent('Showing 1 to 20 of 25 results');
    });

    // Advance to page 2 -> active filter must be retained
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 25,
      skip: 20,
      limit: 20,
      data: [{ ...mockLead2, id: 'l-21' }]
    });

    const nextButtons = screen.getAllByRole('button', { name: /next/i });
    fireEvent.click(nextButtons[0]);

    await waitFor(() => {
      expect(apiClient).toHaveBeenLastCalledWith(
        '/api/v1/leads?skip=20&limit=20&status=CONVERTED',
        { method: 'GET' }
      );
    });
  });

  it('renders descriptive empty state when no leads match the active filter', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 0,
      skip: 0,
      limit: 20,
      data: []
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('No leads found')).toBeInTheDocument();
    });

    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 0,
      skip: 0,
      limit: 20,
      data: []
    });

    // Filter to DISMISSED
    fireEvent.change(screen.getByLabelText('Status Filter'), { target: { value: 'DISMISSED' } });

    await waitFor(() => {
      expect(screen.getByText('No matching leads found')).toBeInTheDocument();
      expect(screen.getByText('Try adjusting your status or qualification filters.')).toBeInTheDocument();
    });
  });
});
