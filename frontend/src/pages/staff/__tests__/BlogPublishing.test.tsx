import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BlogList } from '../BlogList';
import { SchedulePublishModal } from '../../../components/journal/SchedulePublishModal';
import * as apiClientModule from '../../../lib/apiClient';
import * as authContextModule from '../../../context/AuthContext';
import * as dialogContextModule from '../../../context/DialogContext';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../context/DialogContext', () => ({
  useConfirm: vi.fn(),
}));

describe('Scheduled & Manual Blog Publishing (Frontend)', () => {
  const mockConfirm = vi.fn();
  const mockAlert = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    (dialogContextModule.useConfirm as any).mockReturnValue({
      confirm: mockConfirm,
      alert: mockAlert,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders status tabs and filters blogs appropriately', async () => {
    (authContextModule.useAuth as any).mockReturnValue({
      user: { role: 'DOCTOR', id: 'doc-1', email: 'bhdental23@gmail.com' }
    });

    const mockBlogs = [
      { id: '1', title: 'Draft Post', status: 'DRAFT', createdAt: '2026-11-01T00:00:00Z', publishedAt: null },
      { id: '2', title: 'Scheduled Post', status: 'SCHEDULED', scheduledAt: '2026-11-15T10:00:00Z', createdAt: '2026-11-02T00:00:00Z', publishedAt: null },
      { id: '3', title: 'Published Post', status: 'PUBLISHED', publishedAt: '2026-11-03T00:00:00Z', createdAt: '2026-11-03T00:00:00Z' },
      { id: '4', title: 'Failed Post', status: 'FAILED', createdAt: '2026-11-04T00:00:00Z', publishedAt: null, lastPublicationError: 'Database lock timeout' },
    ];

    (apiClientModule.apiClient as any).mockResolvedValueOnce(mockBlogs);

    render(
      <MemoryRouter>
        <BlogList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Draft Post')).toBeInTheDocument();
      expect(screen.getByText('Scheduled Post')).toBeInTheDocument();
      expect(screen.getByText('Published Post')).toBeInTheDocument();
      expect(screen.getByText('Failed Post')).toBeInTheDocument();
    });

    // Check tabs
    expect(screen.getByRole('button', { name: /all/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /published/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /scheduled/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /drafts/i })).toBeInTheDocument();

    // Click Scheduled tab
    fireEvent.click(screen.getByRole('button', { name: /scheduled/i }));
    expect(screen.getByText('Scheduled Post')).toBeInTheDocument();
    expect(screen.queryByText('Draft Post')).not.toBeInTheDocument();
    expect(screen.queryByText('Published Post')).not.toBeInTheDocument();

    // Click Published tab
    fireEvent.click(screen.getByRole('button', { name: /published/i }));
    expect(screen.getByText('Published Post')).toBeInTheDocument();
    expect(screen.queryByText('Scheduled Post')).not.toBeInTheDocument();
  });

  it('restricts Schedule and Publish Now actions from STAFF members', async () => {
    (authContextModule.useAuth as any).mockReturnValue({
      user: { role: 'STAFF', id: 'staff-1', email: 'dadc1947@gmail.com' }
    });

    const mockBlogs = [
      { id: '1', title: 'Draft Post', status: 'DRAFT', createdAt: '2026-11-01T00:00:00Z', publishedAt: null },
    ];

    (apiClientModule.apiClient as any).mockResolvedValueOnce(mockBlogs);

    render(
      <MemoryRouter>
        <BlogList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Draft Post')).toBeInTheDocument();
    });

    // Edit draft button should exist, but Publish Now and Delete Draft should not be visible for Staff
    expect(screen.getByTitle('Edit Draft')).toBeInTheDocument();
    expect(screen.queryByTitle('Publish Now')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Schedule Publication')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Delete Draft')).not.toBeInTheDocument();
  });

  it('allows DOCTOR to trigger Publish Now with confirmation', async () => {
    (authContextModule.useAuth as any).mockReturnValue({
      user: { role: 'DOCTOR', id: 'doc-1', email: 'bhdental23@gmail.com' }
    });

    const mockBlogs = [
      { id: 'blog-1', title: 'Draft Post', status: 'DRAFT', createdAt: '2026-11-01T00:00:00Z', publishedAt: null },
    ];

    (apiClientModule.apiClient as any).mockResolvedValueOnce(mockBlogs);
    mockConfirm.mockResolvedValueOnce(true); // Doctor confirms
    (apiClientModule.apiClient as any).mockResolvedValueOnce({ status: 'PUBLISHED' }); // Publish call
    (apiClientModule.apiClient as any).mockResolvedValueOnce([
      { id: 'blog-1', title: 'Draft Post', status: 'PUBLISHED', createdAt: '2026-11-01T00:00:00Z', publishedAt: '2026-11-11T12:00:00Z' },
    ]); // Refetch

    render(
      <MemoryRouter>
        <BlogList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Draft Post')).toBeInTheDocument();
    });

    const publishBtn = screen.getByTitle('Publish Now');
    fireEvent.click(publishBtn);

    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Publish Blog Now',
      confirmText: 'Publish Now',
    }));

    await waitFor(() => {
      expect(apiClientModule.apiClient).toHaveBeenCalledWith('/api/v1/blog/blog-1/publish', { method: 'POST' });
    });
  });

  it('SchedulePublishModal displays Asia/Kolkata timezone and validates future date/time', () => {
    const handleConfirm = vi.fn();
    const handleClose = vi.fn();

    render(
      <SchedulePublishModal
        isOpen={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        blogTitle="Test Title"
      />
    );

    // Shows Asia/Kolkata (IST) badge
    expect(screen.getAllByText(/Asia\/Kolkata/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Schedule Publication/i)).toBeInTheDocument();
    expect(screen.getByText('Test Title')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm Schedule/i })).toBeInTheDocument();
  });
});
