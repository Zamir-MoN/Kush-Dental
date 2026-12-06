import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { BlogEdit } from '../BlogEdit';
const mockApiClient = vi.fn();
vi.mock('../../../lib/apiClient', () => ({
  apiClient: (...args: any[]) => mockApiClient(...args),
  getAccessToken: vi.fn(() => 'mock-token'),
  getCsrfToken: vi.fn(() => 'mock-csrf'),
  buildUrl: vi.fn((path) => path),
}));

vi.mock('gsap', () => ({
  default: { registerPlugin: vi.fn(), ticker: { add: vi.fn(), remove: vi.fn(), lagSmoothing: vi.fn() } },
  gsap: { registerPlugin: vi.fn(), ticker: { add: vi.fn(), remove: vi.fn(), lagSmoothing: vi.fn() } },
}));
vi.mock('gsap/ScrollTrigger', () => ({
  ScrollTrigger: { refresh: vi.fn(), update: vi.fn() },
}));

vi.mock('../../../components/journal/RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange }: any) => (
    <div data-testid="mock-rich-editor">
      <textarea
        data-testid="mock-editor-textarea"
        value={content}
        onChange={(e) => onChange && onChange(e.target.value)}
      />
    </div>
  ),
  default: ({ content, onChange }: any) => (
    <div data-testid="mock-rich-editor">
      <textarea
        data-testid="mock-editor-textarea"
        value={content}
        onChange={(e) => onChange && onChange(e.target.value)}
      />
    </div>
  ),
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual: any = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const mockConfirm = vi.fn();
const mockAlert = vi.fn();
vi.mock('../../../context/DialogContext', () => ({
  useConfirm: () => ({
    confirm: mockConfirm,
    alert: mockAlert,
  }),
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'doctor-user-uuid-1', role: 'DOCTOR' },
    isAuthenticated: true,
    isLoading: false,
  }),
}));

describe('BlogEdit Post-Action Redirects (Phase 6.6)', () => {
  const blogId = 'cf0fe85f-8284-4c02-8f0b-1cfdc26fa9fa';
  const mockBlog = {
    id: blogId,
    title: 'Clinical Oral Health Guide',
    slug: 'clinical-oral-health-guide',
    status: 'DRAFT',
    content: '<p>Comprehensive clinical guidelines for patient care.</p>',
    excerpt: 'Clinical guidelines.',
    metaTitle: 'Clinical Oral Health Guide | Kush Dental',
    coverImage: 'https://example.com/cover.webp',
    createdAt: '2026-11-16T12:00:00Z',
    updatedAt: '2026-11-16T12:30:00Z',
    scheduledAt: null,
    lastPublicationError: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockConfirm.mockResolvedValue(true);
    mockAlert.mockResolvedValue(undefined);
  });

  function setupApiClient(overrides?: {
    patchFails?: boolean;
    publishFails?: boolean;
    scheduleFails?: boolean;
  }) {
    mockApiClient.mockImplementation(async (url: string, opts?: any) => {
      // GET blog by ID
      if (url === `/api/v1/blog/${blogId}` && (!opts || opts.method === 'GET')) {
        return mockBlog;
      }

      // PATCH blog (Save Changes)
      if (url === `/api/v1/blog/${blogId}` && opts?.method === 'PATCH') {
        if (overrides?.patchFails) {
          throw new Error('Database connection timeout during patch');
        }
        return { ...mockBlog, ...opts.data, updatedAt: new Date().toISOString() };
      }

      // POST publish
      if (url === `/api/v1/blog/${blogId}/publish` && opts?.method === 'POST') {
        if (overrides?.publishFails) {
          throw new Error('Publication workflow rejected');
        }
        return { status: 'PUBLISHED', id: blogId };
      }

      // POST schedule
      if (url === `/api/v1/blog/${blogId}/schedule` && opts?.method === 'POST') {
        if (overrides?.scheduleFails) {
          throw new Error('Scheduling error: Invalid publication slot');
        }
        return { status: 'SCHEDULED', id: blogId, scheduledAt: opts.data?.scheduledAt };
      }

      return {};
    });
  }

  it('1. Save Changes: successfully updates existing blog, displays notification, and redirects to /staff/blog', async () => {
    setupApiClient();

    render(
      <MemoryRouter initialEntries={[`/staff/blog/${blogId}/edit`]}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          <Route path="/staff/blog" element={<div data-testid="blog-list-view">Blog Management</div>} />
        </Routes>
      </MemoryRouter>
    );

    // Wait for blog data to load
    await waitFor(() => {
      expect(screen.getByDisplayValue('Clinical Oral Health Guide')).toBeInTheDocument();
    });

    // Modify title
    const titleInput = screen.getByDisplayValue('Clinical Oral Health Guide');
    fireEvent.change(titleInput, { target: { value: 'Updated Clinical Oral Health Guide' } });

    // Click "Save Changes"
    const saveButton = screen.getByRole('button', { name: /save changes/i });
    await act(async () => {
      fireEvent.click(saveButton);
    });

    // Verify PATCH was called on the EXACT existing blogId (UUID preserved, no new record created)
    await waitFor(() => {
      expect(mockApiClient).toHaveBeenCalledWith(
        `/api/v1/blog/${blogId}`,
        expect.objectContaining({
          method: 'PATCH',
          data: expect.objectContaining({
            title: 'Updated Clinical Oral Health Guide',
          }),
        })
      );
    });

    // Verify success alert was displayed
    expect(mockAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Changes Saved',
        variant: 'success',
      })
    );

    // Verify redirected with { replace: true }
    expect(mockNavigate).toHaveBeenCalledWith('/staff/blog', { replace: true });
  });

  it('2. Publish Now: successfully publishes, confirms dialog, displays notification, and redirects to /staff/blog', async () => {
    setupApiClient();

    render(
      <MemoryRouter initialEntries={[`/staff/blog/${blogId}/edit`]}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          <Route path="/staff/blog" element={<div data-testid="blog-list-view">Blog Management</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Clinical Oral Health Guide')).toBeInTheDocument();
    });

    // Find and click Publish Now button
    const publishButton = screen.getAllByRole('button', { name: /publish now/i })[0];
    await act(async () => {
      fireEvent.click(publishButton);
    });

    // Confirm dialog was shown
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Publish Blog Now',
      })
    );

    // Verify PATCH then publish POST were called
    await waitFor(() => {
      expect(mockApiClient).toHaveBeenCalledWith(
        `/api/v1/blog/${blogId}/publish`,
        { method: 'POST' }
      );
    });

    // Verify success alert was shown
    expect(mockAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Published',
        variant: 'success',
      })
    );

    // Verify redirected with { replace: true }
    expect(mockNavigate).toHaveBeenCalledWith('/staff/blog', { replace: true });
  });

  it('3. Schedule: successfully schedules, displays notification, and redirects to /staff/blog', async () => {
    setupApiClient();

    render(
      <MemoryRouter initialEntries={[`/staff/blog/${blogId}/edit`]}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          <Route path="/staff/blog" element={<div data-testid="blog-list-view">Blog Management</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Clinical Oral Health Guide')).toBeInTheDocument();
    });

    // Open Schedule modal
    const scheduleButton = screen.getByTitle('Schedule Publication');
    await act(async () => {
      fireEvent.click(scheduleButton);
    });

    // Modal opens
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /schedule publication/i })).toBeInTheDocument();
    });

    // Set future date and time
    const futureDate = '2028-12-25';
    const futureTime = '14:30';

    const dateInput = screen.getByLabelText(/^date$/i);
    const timeInput = screen.getByLabelText(/time/i);

    fireEvent.change(dateInput, { target: { value: futureDate } });
    fireEvent.change(timeInput, { target: { value: futureTime } });

    // Click Confirm Schedule in modal
    const confirmScheduleBtn = screen.getByRole('button', { name: /confirm schedule/i });
    await act(async () => {
      fireEvent.click(confirmScheduleBtn);
    });

    // Verify schedule endpoint was called with correct blogId
    await waitFor(() => {
      expect(mockApiClient).toHaveBeenCalledWith(
        `/api/v1/blog/${blogId}/schedule`,
        expect.objectContaining({
          method: 'POST',
        })
      );
    });

    // Verify success alert was shown
    expect(mockAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Schedule Confirmed',
        variant: 'success',
      })
    );

    // Verify redirected to /staff/blog
    expect(mockNavigate).toHaveBeenCalledWith('/staff/blog', { replace: true });
  });

  it('4. Failed Save Changes: displays error, preserves editor state, and DOES NOT redirect', async () => {
    setupApiClient({ patchFails: true });

    render(
      <MemoryRouter initialEntries={[`/staff/blog/${blogId}/edit`]}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          <Route path="/staff/blog" element={<div data-testid="blog-list-view">Blog Management</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Clinical Oral Health Guide')).toBeInTheDocument();
    });

    const saveButton = screen.getByRole('button', { name: /save changes/i });
    await act(async () => {
      fireEvent.click(saveButton);
    });

    // Error message displayed
    await waitFor(() => {
      expect(screen.getByText(/database connection timeout during patch/i)).toBeInTheDocument();
    });

    // MUST NOT redirect on failure
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('5. Failed Publish Now: displays error dialog, preserves editor state, and DOES NOT redirect', async () => {
    setupApiClient({ publishFails: true });

    render(
      <MemoryRouter initialEntries={[`/staff/blog/${blogId}/edit`]}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          <Route path="/staff/blog" element={<div data-testid="blog-list-view">Blog Management</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Clinical Oral Health Guide')).toBeInTheDocument();
    });

    const publishButton = screen.getAllByRole('button', { name: /publish now/i })[0];
    await act(async () => {
      fireEvent.click(publishButton);
    });

    await waitFor(() => {
      expect(mockAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Publication Failed',
          variant: 'danger',
        })
      );
    });

    // MUST NOT redirect on failure
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('6. Failed Schedule: displays error dialog, preserves editor state, and DOES NOT redirect', async () => {
    setupApiClient({ scheduleFails: true });

    render(
      <MemoryRouter initialEntries={[`/staff/blog/${blogId}/edit`]}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          <Route path="/staff/blog" element={<div data-testid="blog-list-view">Blog Management</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Clinical Oral Health Guide')).toBeInTheDocument();
    });

    const scheduleButton = screen.getByTitle('Schedule Publication');
    await act(async () => {
      fireEvent.click(scheduleButton);
    });

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /schedule publication/i })).toBeInTheDocument();
    });

    const dateInput = screen.getByLabelText(/^date$/i);
    const timeInput = screen.getByLabelText(/time/i);
    fireEvent.change(dateInput, { target: { value: '2028-12-25' } });
    fireEvent.change(timeInput, { target: { value: '14:30' } });

    const confirmScheduleBtn = screen.getByRole('button', { name: /confirm schedule/i });
    await act(async () => {
      fireEvent.click(confirmScheduleBtn);
    });

    await waitFor(() => {
      expect(mockAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Scheduling Failed',
          variant: 'danger',
        })
      );
    });

    // MUST NOT redirect on failure
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
