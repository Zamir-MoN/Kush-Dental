import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BlogList } from '../BlogList';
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

describe('Kush Dental — Blog Management Tab Color Contrast & Accessibility (WCAG 2.2 AA)', () => {
  const mockConfirm = vi.fn();
  const mockAlert = vi.fn();

  const mockBlogs = [
    { id: '1', title: 'Strong Teeth for Life', status: 'DRAFT', createdAt: '2026-11-01T00:00:00Z', publishedAt: null },
    { id: '2', title: 'Scheduled Dental Checkup', status: 'SCHEDULED', scheduledAt: '2026-11-20T10:00:00Z', createdAt: '2026-11-02T00:00:00Z', publishedAt: null },
    { id: '3', title: 'Dental Implants 2026', status: 'PUBLISHED', publishedAt: '2026-11-03T00:00:00Z', createdAt: '2026-11-03T00:00:00Z' },
    { id: '4', title: 'Draft Tips', status: 'DRAFT', createdAt: '2026-11-04T00:00:00Z', publishedAt: null },
  ];

  beforeEach(() => {
    vi.resetAllMocks();
    (dialogContextModule.useConfirm as any).mockReturnValue({
      confirm: mockConfirm,
      alert: mockAlert,
    });
    (authContextModule.useAuth as any).mockReturnValue({
      user: { role: 'DOCTOR', id: 'doc-1', email: 'bhdental23@gmail.com' },
    });
    (apiClientModule.apiClient as any).mockResolvedValue(mockBlogs);
  });

  afterEach(() => {
    cleanup();
  });

  it('renders all four filter tabs with correct labels and count badges', async () => {
    render(
      <MemoryRouter>
        <BlogList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Strong Teeth for Life')).toBeInTheDocument();
    });

    const allTab = screen.getByRole('button', { name: /all \(4\)/i });
    const publishedTab = screen.getByRole('button', { name: /published \(1\)/i });
    const scheduledTab = screen.getByRole('button', { name: /scheduled \(1\)/i });
    const draftsTab = screen.getByRole('button', { name: /drafts \(2\)/i });

    expect(allTab).toBeInTheDocument();
    expect(publishedTab).toBeInTheDocument();
    expect(scheduledTab).toBeInTheDocument();
    expect(draftsTab).toBeInTheDocument();
  });

  it('applies deep black background and pure white text to active tab, with gold badge and dark black text', async () => {
    render(
      <MemoryRouter>
        <BlogList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Strong Teeth for Life')).toBeInTheDocument();
    });

    const allTab = screen.getByRole('button', { name: /all \(4\)/i });

    // Active Tab Container: Deep Black (#171717)
    expect(allTab).toHaveClass('blog-filter-tab-active');
    expect(allTab).toHaveStyle({ backgroundColor: 'rgb(23, 23, 23)' });
    expect(allTab).toHaveStyle({ color: 'rgb(255, 255, 255)' });
    expect(allTab).toHaveAttribute('aria-pressed', 'true');

    // Active Tab Label: Pure White (#FFFFFF)
    const allLabel = allTab.querySelector('.blog-tab-label');
    expect(allLabel).toBeInTheDocument();
    expect(allLabel).toHaveTextContent('All');
    expect(allLabel).toHaveStyle({ color: 'rgb(255, 255, 255)' });

    // Active Tab Badge: Gold (#E5AD16) background, Dark Black (#171717) text
    const allBadge = allTab.querySelector('.blog-tab-badge');
    expect(allBadge).toBeInTheDocument();
    expect(allBadge).toHaveTextContent('4');
    expect(allBadge).toHaveStyle({ backgroundColor: 'rgb(229, 173, 22)' });
    expect(allBadge).toHaveStyle({ color: 'rgb(23, 23, 23)' });
  });

  it('applies warm off-white and dark navy text with muted blue badge to inactive tabs', async () => {
    render(
      <MemoryRouter>
        <BlogList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Strong Teeth for Life')).toBeInTheDocument();
    });

    const publishedTab = screen.getByRole('button', { name: /published \(1\)/i });

    // Inactive Tab Container
    expect(publishedTab).toHaveClass('blog-filter-tab-inactive');
    expect(publishedTab).toHaveAttribute('aria-pressed', 'false');

    // Inactive Tab Label: Dark navy/charcoal (#263449)
    const pubLabel = publishedTab.querySelector('.blog-tab-label');
    expect(pubLabel).toBeInTheDocument();
    expect(pubLabel).toHaveClass('text-[#263449]');

    // Inactive Tab Badge: Muted dark blue (#52647A) text
    const pubBadge = publishedTab.querySelector('.blog-tab-badge');
    expect(pubBadge).toBeInTheDocument();
    expect(pubBadge).toHaveClass('text-[#52647A]');
  });

  it('switches active tab styles dynamically when clicking different tabs', async () => {
    render(
      <MemoryRouter>
        <BlogList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Strong Teeth for Life')).toBeInTheDocument();
    });

    const publishedTab = screen.getByRole('button', { name: /published \(1\)/i });
    fireEvent.click(publishedTab);

    // Published Tab becomes active
    expect(publishedTab).toHaveClass('blog-filter-tab-active');
    expect(publishedTab).toHaveStyle({ backgroundColor: 'rgb(23, 23, 23)' });
    expect(publishedTab).toHaveStyle({ color: 'rgb(255, 255, 255)' });

    const pubBadge = publishedTab.querySelector('.blog-tab-badge');
    expect(pubBadge).toHaveStyle({ backgroundColor: 'rgb(229, 173, 22)' });
    expect(pubBadge).toHaveStyle({ color: 'rgb(23, 23, 23)' });

    // All Tab becomes inactive
    const allTab = screen.getByRole('button', { name: /all \(4\)/i });
    expect(allTab).toHaveClass('blog-filter-tab-inactive');
    expect(allTab).toHaveAttribute('aria-pressed', 'false');

    // Now click Drafts Tab
    const draftsTab = screen.getByRole('button', { name: /drafts \(2\)/i });
    fireEvent.click(draftsTab);

    expect(draftsTab).toHaveClass('blog-filter-tab-active');
    expect(draftsTab).toHaveStyle({ backgroundColor: 'rgb(23, 23, 23)' });
    expect(draftsTab).toHaveStyle({ color: 'rgb(255, 255, 255)' });

    const draftsBadge = draftsTab.querySelector('.blog-tab-badge');
    expect(draftsBadge).toHaveStyle({ backgroundColor: 'rgb(229, 173, 22)' });
    expect(draftsBadge).toHaveStyle({ color: 'rgb(23, 23, 23)' });

    // Published is now inactive
    expect(publishedTab).toHaveClass('blog-filter-tab-inactive');
  });

  it('provides visible gold focus ring styling for keyboard navigation', async () => {
    render(
      <MemoryRouter>
        <BlogList />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Strong Teeth for Life')).toBeInTheDocument();
    });

    const allTab = screen.getByRole('button', { name: /all \(4\)/i });
    expect(allTab).toHaveClass('focus-visible:ring-[#E5AD16]');
  });
});
