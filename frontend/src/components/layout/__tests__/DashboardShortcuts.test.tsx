import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { PortalLayout } from '../PortalLayout';
import { GlobalSearch } from '../GlobalSearch';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate
  };
});

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(() => ({
    user: { id: 'doc-1', email: 'doctor@kushdental.in', role: 'DOCTOR' },
    login: vi.fn(),
    logout: vi.fn(),
    loading: false
  }))
}));

const mockApiClient = vi.fn();
vi.mock('../../../lib/apiClient', () => ({
  apiClient: (...args: any[]) => mockApiClient(...args)
}));

describe('Admin Dashboard Shortcuts (Item 27A)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockApiClient.mockReset();
    Object.defineProperty(window, 'navigator', {
      value: { platform: 'Win32' },
      configurable: true
    });
  });

  it('1. Ctrl+K opens global search input', () => {
    render(
      <MemoryRouter>
        <GlobalSearch />
      </MemoryRouter>
    );

    const searchInput = screen.getByPlaceholderText(/search appointments, patients, leads/i);
    expect(document.activeElement).not.toBe(searchInput);

    // Press Ctrl+K
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    expect(document.activeElement).toBe(searchInput);
  });

  it('2. Cmd+K opens global search on macOS', () => {
    Object.defineProperty(window, 'navigator', {
      value: { platform: 'MacIntel', userAgent: 'Macintosh' },
      configurable: true
    });

    render(
      <MemoryRouter>
        <GlobalSearch />
      </MemoryRouter>
    );

    const searchInput = screen.getByPlaceholderText(/search appointments, patients, leads/i);

    // Press Cmd+K
    fireEvent.keyDown(window, { key: 'k', metaKey: true });

    expect(document.activeElement).toBe(searchInput);
  });

  it('3. Slash focuses search only when not typing in an input/textarea', () => {
    render(
      <MemoryRouter>
        <div>
          <GlobalSearch />
          <input data-testid="other-input" placeholder="Other form field" />
        </div>
      </MemoryRouter>
    );

    const searchInput = screen.getByPlaceholderText(/search appointments, patients, leads/i);
    const otherInput = screen.getByTestId('other-input');

    // Case A: User is NOT focused in an input -> pressing "/" focuses search
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).toBe(searchInput);

    // Case B: User is focused in another input -> pressing "/" does NOT refocus search
    otherInput.focus();
    expect(document.activeElement).toBe(otherInput);

    fireEvent.keyDown(otherInput, { key: '/' });
    // Focus remains in otherInput
    expect(document.activeElement).toBe(otherInput);
  });

  it('4. Escape closes search dropdown and blurs input', () => {
    render(
      <MemoryRouter>
        <GlobalSearch />
      </MemoryRouter>
    );

    const searchInput = screen.getByPlaceholderText(/search appointments, patients, leads/i);
    searchInput.focus();
    expect(document.activeElement).toBe(searchInput);

    // Press Escape
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(document.activeElement).not.toBe(searchInput);
  });

  it('5. Ctrl+S triggers submit on active saveable form in Dashboard', () => {
    const handleSubmit = vi.fn((e) => e.preventDefault());

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/staff" element={<PortalLayout />}>
            <Route
              index
              element={
                <form data-testid="test-active-form" onSubmit={handleSubmit}>
                  <input name="patientName" defaultValue="John Doe" />
                  <button type="submit">Save Record</button>
                </form>
              }
            />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    // Trigger Ctrl+S
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    expect(handleSubmit).toHaveBeenCalledTimes(1);
  });

  it('6. Does not trigger save when no saveable form is active or submit is disabled', () => {
    const handleSubmit = vi.fn((e) => e.preventDefault());

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/staff" element={<PortalLayout />}>
            <Route
              index
              element={
                <form data-testid="disabled-form" onSubmit={handleSubmit}>
                  <button type="submit" disabled>Processing...</button>
                </form>
              }
            />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    // Trigger Ctrl+S
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    // Submit handler should NOT be called because button is disabled
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it('7. Question mark toggles Keyboard Shortcuts Help Panel', async () => {
    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route path="/staff" element={<PortalLayout />}>
            <Route index element={<div>Dashboard Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeNull();

    // Press "?"
    fireEvent.keyDown(window, { key: '?' });

    expect(await screen.findByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeDefined();

    // Press Escape to dismiss
    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeNull();
    });
  });
});

