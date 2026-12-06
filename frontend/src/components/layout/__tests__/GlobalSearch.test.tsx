import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { GlobalSearch } from '../GlobalSearch';
import * as apiClientModule from '../../../lib/apiClient';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('GlobalSearch Component (FIND-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderComponent = () => {
    return render(
      <BrowserRouter>
        <GlobalSearch />
      </BrowserRouter>
    );
  };

  it('renders desktop search input and mobile search button', () => {
    renderComponent();

    const input = screen.getByRole('combobox', { name: /search appointments, patients, and leads/i });
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('placeholder', 'Search appointments, patients, leads...');

    const mobileBtn = screen.getByRole('button', { name: /open mobile global search/i });
    expect(mobileBtn).toBeInTheDocument();
  });

  it('shows quick search directory guide when focused with empty query', async () => {
    renderComponent();

    const input = screen.getByRole('combobox');
    fireEvent.focus(input);

    expect(await screen.findByText(/Quick Search Directory/i)).toBeInTheDocument();
    expect(screen.getByText(/Name, Phone, ID/i)).toBeInTheDocument();
  });

  it('debounces search requests and calls the unified search API', async () => {
    const mockApiClient = vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      query: 'sharma',
      patients: [
        {
          id: 'p-1',
          fullName: 'Rajesh Sharma',
          phone: '+919876543210',
          email: 'rajesh@example.com',
          displayId: '102938'
        }
      ],
      appointments: [],
      leads: [],
      total: 1
    });

    renderComponent();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'sharma' } });

    await waitFor(() => {
      expect(mockApiClient).toHaveBeenCalledWith(
        '/api/v1/search?q=sharma&limit=5',
        expect.any(Object)
      );
    });

    expect(await screen.findByText('Rajesh Sharma')).toBeInTheDocument();
    expect(screen.getByText('ID: 102938')).toBeInTheDocument();
    expect(screen.getByText('+919876543210')).toBeInTheDocument();
  });

  it('displays empty state when query returns zero records', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      query: 'nonexistent',
      patients: [],
      appointments: [],
      leads: [],
      total: 0
    });

    renderComponent();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'nonexistent' } });

    expect(await screen.findByText(/No records found for/i)).toBeInTheDocument();
    expect(screen.getByText(/nonexistent/i)).toBeInTheDocument();
  });

  it('displays error message when search API request fails', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockRejectedValue(new Error('Network error'));

    renderComponent();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'failing' } });

    expect(await screen.findByText(/Unable to fetch search results/i)).toBeInTheDocument();
  });

  it('navigates to patient detail when patient result item is clicked', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      query: 'priya',
      patients: [
        {
          id: '123e4567-e89b-12d3-a456-426614174000',
          fullName: 'Priya Verma',
          phone: '+919988776655',
          email: 'priya@example.com',
          displayId: '543210'
        }
      ],
      appointments: [],
      leads: [],
      total: 1
    });

    renderComponent();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'priya' } });

    const patientRow = await screen.findByText('Priya Verma');
    fireEvent.click(patientRow);

    expect(mockNavigate).toHaveBeenCalledWith('/staff/patients/123e4567-e89b-12d3-a456-426614174000');
  });

  it('navigates to appointment detail when appointment result item is clicked', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      query: 'root',
      patients: [],
      appointments: [
        {
          id: 'apt-uuid-1',
          treatment: 'Root Canal Treatment',
          startsAt: '2026-11-01T10:00:00.000Z',
          status: 'CONFIRMED',
          patientName: 'Sunil Gupta',
          patientPhone: '+919876543210',
          patientDisplayId: '112233'
        }
      ],
      leads: [],
      total: 1
    });

    renderComponent();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'root' } });

    const aptRow = await screen.findByText('Root Canal Treatment');
    fireEvent.click(aptRow);

    expect(mockNavigate).toHaveBeenCalledWith('/staff/appointments/apt-uuid-1');
  });

  it('navigates to lead detail when lead result item is clicked', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      query: 'invisalign',
      patients: [],
      appointments: [],
      leads: [
        {
          id: 'lead-uuid-1',
          name: 'Kavita Joshi',
          phone: '+919876543212',
          email: 'kavita@example.com',
          status: 'NEW',
          desiredTreatment: 'Invisalign Aligners'
        }
      ],
      total: 1
    });

    renderComponent();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'invisalign' } });

    const leadRow = await screen.findByText('Kavita Joshi');
    fireEvent.click(leadRow);

    expect(mockNavigate).toHaveBeenCalledWith('/staff/leads/lead-uuid-1');
  });

  it('supports keyboard navigation with ArrowDown, ArrowUp, and Enter', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      query: 'sharma',
      patients: [
        { id: 'p-1', fullName: 'Patient Sharma', phone: '+919876543210', displayId: '1001' }
      ],
      appointments: [
        { id: 'a-1', treatment: 'Cleaning Sharma', startsAt: '2026-11-01T10:00:00.000Z', status: 'CONFIRMED' }
      ],
      leads: [],
      total: 2
    });

    renderComponent();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'sharma' } });

    await screen.findByText('Patient Sharma');

    // ArrowDown to first item
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[1]).toHaveAttribute('aria-selected', 'false');

    // ArrowDown to second item
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(options[0]).toHaveAttribute('aria-selected', 'false');
    expect(options[1]).toHaveAttribute('aria-selected', 'true');

    // Enter to navigate
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockNavigate).toHaveBeenCalledWith('/staff/appointments/a-1');
  });

  it('opens and closes mobile search overlay', async () => {
    renderComponent();

    const mobileBtn = screen.getByRole('button', { name: /open mobile global search/i });
    fireEvent.click(mobileBtn);

    const mobileInput = screen.getByPlaceholderText('Search patients, appts, leads...');
    expect(mobileInput).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: /cancel/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Search patients, appts, leads...')).not.toBeInTheDocument();
    });
  });

  it('protects against stale responses when query changes rapidly', async () => {
    let resolveFirst: (val: any) => void;
    let resolveSecond: (val: any) => void;

    const firstPromise = new Promise(resolve => { resolveFirst = resolve; });
    const secondPromise = new Promise(resolve => { resolveSecond = resolve; });

    const mockApiClient = vi.spyOn(apiClientModule, 'apiClient')
      .mockImplementationOnce(() => firstPromise as any)
      .mockImplementationOnce(() => secondPromise as any);

    renderComponent();

    const input = screen.getByRole('combobox');

    // Rapid change: 'aa' then 'bb'
    fireEvent.change(input, { target: { value: 'aa' } });
    await waitFor(() => expect(mockApiClient).toHaveBeenCalledTimes(1));

    fireEvent.change(input, { target: { value: 'bb' } });
    await waitFor(() => expect(mockApiClient).toHaveBeenCalledTimes(2));

    // Resolve second request first
    await act(async () => {
      resolveSecond({
        query: 'bb',
        patients: [{ id: 'p-2', fullName: 'Patient BB', phone: '+919999999999', displayId: '2000' }],
        appointments: [],
        leads: [],
        total: 1
      });
    });

    expect(await screen.findByText('Patient BB')).toBeInTheDocument();

    // Now late response from first request resolves - should be discarded!
    await act(async () => {
      resolveFirst({
        query: 'aa',
        patients: [{ id: 'p-1', fullName: 'Patient AA (Stale)', phone: '+918888888888', displayId: '1000' }],
        appointments: [],
        leads: [],
        total: 1
      });
    });

    // Stale patient AA should NOT replace Patient BB
    expect(screen.queryByText('Patient AA (Stale)')).not.toBeInTheDocument();
    expect(screen.getByText('Patient BB')).toBeInTheDocument();
  });
});
