import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Link } from 'react-router-dom';
import { ProfileDropdown } from '../ProfileDropdown';
import { useAuth } from '../../../context/AuthContext';

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: {
    div: ({ children, ...props }: any) => {
      // Filter out framer-motion specific props that shouldn't reach DOM
      const { initial, animate, exit, transition, ...domProps } = props;
      return <div {...domProps}>{children}</div>;
    }
  }
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate
  };
});

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn()
}));

describe('ProfileDropdown Component', () => {
  const mockLogout = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setup = (userOverride: any = { id: '37ff9aa4-5cb2-4cc2-bd77-067a8173425d', email: 'doctor@kushdental.in', role: 'DOCTOR' }, initialEntries = ['/staff/dashboard']) => {
    vi.mocked(useAuth).mockReturnValue({
      user: userOverride,
      login: vi.fn(),
      logout: mockLogout,
      isAuthenticated: !!userOverride,
      isLoading: false,
      setAuthenticatedUser: vi.fn()
    });

    return render(
      <MemoryRouter initialEntries={initialEntries}>
        <div data-testid="outside-area">Outside element</div>
        <ProfileDropdown />
      </MemoryRouter>
    );
  };

  it('1. renders semantic trigger button with accessible attributes and initial state', () => {
    setup();

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveAttribute('type', 'button');
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Menu should not be open initially
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('2. displays authenticated user email, role, and derived uppercase initial on trigger', () => {
    setup({ id: 'doc-1234', email: 'bhdental23@gmail.com', role: 'DOCTOR' });

    // Avatar initial should be 'B'
    expect(screen.getByText('B')).toBeInTheDocument();
    // Email should be rendered
    expect(screen.getByTitle('bhdental23@gmail.com')).toBeInTheDocument();
    // Role badge should be rendered
    expect(screen.getAllByText('DOCTOR').length).toBeGreaterThanOrEqual(1);
  });

  it('3. opens menu on click, updates aria-expanded to true, and renders full profile details', () => {
    setup({ id: '37ff9aa4-5cb2-4cc2-bd77-067a8173425d', email: 'doctor@kushdental.in', role: 'DOCTOR' });

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu');
    expect(menu).toBeInTheDocument();

    // Contains shortened user ID
    expect(screen.getByText(/37ff9aa4/i)).toBeInTheDocument();
    // Contains Logout button
    expect(screen.getByRole('menuitem', { name: /logout portal/i })).toBeInTheDocument();
  });

  it('4. closes menu on second click of the trigger button', () => {
    setup();

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('5. closes menu when clicking outside of the dropdown container', () => {
    setup();

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByTestId('outside-area'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('6. closes menu on Escape key press and restores focus to trigger', () => {
    setup();

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    const focusSpy = vi.spyOn(trigger, 'focus');
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(focusSpy).toHaveBeenCalled();
  });

  it('7. DOCTOR sees User Management link pointing to /staff/users and clicking it closes the menu', () => {
    setup({ id: 'doc-1', email: 'doctor@kushdental.in', role: 'DOCTOR' });

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);

    const userMgmtLink = screen.getByRole('menuitem', { name: /user management/i });
    expect(userMgmtLink).toBeInTheDocument();
    expect(userMgmtLink).toHaveAttribute('href', '/staff/users');

    fireEvent.click(userMgmtLink);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('8. STAFF does NOT see User Management link or any doctor-only administrative shortcuts', () => {
    setup({ id: 'staff-1', email: 'staff@kushdental.in', role: 'STAFF' });

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /user management/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/user management/i)).not.toBeInTheDocument();
  });

  it('9. handles missing user data gracefully with safe fallbacks ("U", "User", "STAFF")', () => {
    setup(null);

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    expect(trigger).toBeInTheDocument();
    // Default avatar initial fallback
    expect(screen.getByText('U')).toBeInTheDocument();

    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(menu).toBeInTheDocument();
    expect(within(menu).getByText('User')).toBeInTheDocument();
    expect(within(menu).getByText(/User ID:/i)).toBeInTheDocument();
  });

  it('10. clicking Logout Portal calls auth logout and navigates to /staff/login', async () => {
    mockLogout.mockResolvedValueOnce(undefined);
    setup();

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);

    const logoutBtn = screen.getByRole('menuitem', { name: /logout portal/i });
    fireEvent.click(logoutBtn);

    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/staff/login');
    });
  });

  it('11. handles logout failure gracefully without falsely redirecting or getting stuck', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockLogout.mockRejectedValueOnce(new Error('Network error on logout'));
    setup();

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);

    const logoutBtn = screen.getByRole('menuitem', { name: /logout portal/i });
    fireEvent.click(logoutBtn);

    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
      // Button should be re-enabled after failure
      expect(logoutBtn).not.toBeDisabled();
    });

    consoleSpy.mockRestore();
  });

  it('12. handles long email addresses with text truncation without breaking layout', () => {
    const longEmail = 'supercalifragilisticexpialidocious.physician@kushdentalclinic.com';
    setup({ id: 'long-id', email: longEmail, role: 'DOCTOR' });

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    expect(screen.getByTitle(longEmail)).toBeInTheDocument();

    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(menu).toBeInTheDocument();
    expect(within(menu).getByText(longEmail)).toBeInTheDocument();
  });

  it('13. closes menu on route change', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 'doc-1', email: 'doctor@kushdental.in', role: 'DOCTOR' },
      login: vi.fn(),
      logout: mockLogout,
      isAuthenticated: true,
      isLoading: false,
      setAuthenticatedUser: vi.fn()
    });

    const TestRouteWrapper = () => {
      return (
        <div>
          <Link to="/staff/appointments" data-testid="change-route">
            Navigate
          </Link>
          <ProfileDropdown />
        </div>
      );
    };

    render(
      <MemoryRouter initialEntries={['/staff/dashboard']}>
        <TestRouteWrapper />
      </MemoryRouter>
    );

    const trigger = screen.getByRole('button', { name: /user profile and account options/i });
    fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('change-route'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
