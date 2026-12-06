import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Users } from '../Users';
import { apiClient } from '../../../lib/apiClient';
import { useAuth } from '../../../context/AuthContext';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

describe('FIND-14: Staff & Doctor User Creation Flow', () => {
  const mockDoctorUser = { id: 'doc-uuid-1', email: 'doctor@kushdental.in', role: 'DOCTOR' };
  const mockStaffUser = { id: 'staff-uuid-1', email: 'reception@kushdental.in', role: 'STAFF' };

  const initialUsersResponse = {
    total: 1,
    skip: 0,
    limit: 50,
    data: [
      {
        id: 'existing-doc-1',
        email: 'doctor@kushdental.in',
        role: 'DOCTOR',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({ user: mockDoctorUser } as any);
    vi.mocked(apiClient).mockResolvedValue(initialUsersResponse);
  });

  it('renders "+ New User" button for DOCTOR role but hides it for STAFF', async () => {
    // 1. As DOCTOR
    const { unmount } = render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /new user/i })).toBeInTheDocument();
    });

    unmount();

    // 2. As STAFF
    vi.mocked(useAuth).mockReturnValue({ user: mockStaffUser } as any);
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /new user/i })).not.toBeInTheDocument();
    });
  });

  it('opens Create User modal on clicking New User and closes on Cancel', async () => {
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /new user/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /new user/i }));

    expect(screen.getByRole('heading', { name: 'Create User Account' })).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/account role/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm password/i)).toBeInTheDocument();

    // Click Cancel
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Create User Account' })).not.toBeInTheDocument();
    });
  });

  it('validates required fields, password length, and password matching on client side', async () => {
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /new user/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /new user/i }));

    const submitBtn = screen.getByRole('button', { name: /create account/i });

    // Submit empty fields
    fireEvent.click(submitBtn);
    expect(screen.getByText(/email address is required/i)).toBeInTheDocument();

    // Invalid email format
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'notanemail' } });
    fireEvent.click(submitBtn);
    expect(screen.getByText(/please provide a valid email address/i)).toBeInTheDocument();

    // Password required
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'newstaff@kushdental.in' } });
    fireEvent.click(submitBtn);
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();

    // Password min length
    fireEvent.change(screen.getByLabelText(/^password \*/i), { target: { value: '123' } });
    fireEvent.click(submitBtn);
    expect(screen.getByText(/password must be at least 8 characters long/i)).toBeInTheDocument();

    // Passwords mismatch
    fireEvent.change(screen.getByLabelText(/^password \*/i), { target: { value: 'ValidPassword123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'DifferentPassword123!' } });
    fireEvent.click(submitBtn);
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();

    // apiClient POST was NOT called during client validation failures
    expect(apiClient).not.toHaveBeenCalledWith('/api/v1/users', expect.objectContaining({ method: 'POST' }));
  });

  it('submits correct payload, prepends new user to list, and shows confirmation banner', async () => {
    const newUser = {
      id: 'new-user-id-999',
      email: 'newstaff@kushdental.in',
      role: 'STAFF' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    vi.mocked(apiClient).mockImplementation(async (url: string, options?: any) => {
      if (url === '/api/v1/users' && options?.method === 'POST') {
        return newUser;
      }
      return initialUsersResponse;
    });

    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /new user/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /new user/i }));

    // Fill form
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'newstaff@kushdental.in' } });
    fireEvent.change(screen.getByLabelText(/account role/i), { target: { value: 'STAFF' } });
    fireEvent.change(screen.getByLabelText(/^password \*/i), { target: { value: 'StrongPassword123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'StrongPassword123!' } });

    // Submit
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    // Verify API call payload
    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/users', {
        method: 'POST',
        data: {
          email: 'newstaff@kushdental.in',
          password: 'StrongPassword123!',
          role: 'STAFF',
        },
      });
    });

    // Modal should close
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Create User Account' })).not.toBeInTheDocument();
    });

    // Confirmation banner should be displayed
    expect(screen.getByText(/user account for newstaff@kushdental\.in created successfully/i)).toBeInTheDocument();

    // New user should appear in the directory table without reload
    expect(screen.getByText('newstaff@kushdental.in')).toBeInTheDocument();
  });

  it('handles 409 conflict when email is already registered', async () => {
    vi.mocked(apiClient).mockImplementation(async (url: string, options?: any) => {
      if (url === '/api/v1/users' && options?.method === 'POST') {
        const err: any = new Error('Email already registered');
        err.status = 409;
        err.details = { detail: 'Email already registered' };
        throw err;
      }
      return initialUsersResponse;
    });

    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /new user/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /new user/i }));

    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'existing@kushdental.in' } });
    fireEvent.change(screen.getByLabelText(/^password \*/i), { target: { value: 'StrongPassword123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'StrongPassword123!' } });

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByText(/email already registered/i)).toBeInTheDocument();
    });

    // Modal should stay open
    expect(screen.getByRole('heading', { name: 'Create User Account' })).toBeInTheDocument();
  });

  it('handles 403 forbidden error if non-authorized role attempts creation', async () => {
    vi.mocked(apiClient).mockImplementation(async (url: string, options?: any) => {
      if (url === '/api/v1/users' && options?.method === 'POST') {
        const err: any = new Error('Forbidden');
        err.status = 403;
        throw err;
      }
      return initialUsersResponse;
    });

    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /new user/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /new user/i }));

    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'forbidden@kushdental.in' } });
    fireEvent.change(screen.getByLabelText(/^password \*/i), { target: { value: 'StrongPassword123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'StrongPassword123!' } });

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByText(/you do not have permission to create user accounts/i)).toBeInTheDocument();
    });
  });
});
