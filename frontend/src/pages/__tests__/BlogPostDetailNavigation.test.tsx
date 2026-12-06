import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { BlogPostDetail } from '../BlogPostDetail';
import * as apiClientModule from '../../lib/apiClient';

vi.hoisted(() => {
  class MockIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  Object.defineProperty(window, 'IntersectionObserver', {
    writable: true,
    configurable: true,
    value: MockIntersectionObserver,
  });

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

vi.mock('../../components/ui/SmoothScroll', () => ({
  useLenis: () => ({
    scrollTo: vi.fn(),
  }),
}));

const mockPost = {
  id: 'test-article-id',
  slug: 'the-clinical-importance-of-professional-teeth-cleaning',
  title: 'The Clinical Importance of Professional Teeth Cleaning: Beyond the Surface',
  category: 'Article',
  content: '# Professional Cleaning\n\nClinical importance details here.',
  excerpt: 'A comprehensive clinical overview of professional hygiene.',
  coverImage: '/images/blog/cleaning.webp',
  author: 'Dr. Amit Kumar',
  authorRole: 'Chief Dental Surgeon',
  publishedAt: '2026-11-11T00:00:00.000Z',
  status: 'PUBLISHED',
};

describe('BlogPostDetail - Breadcrumb Removal & Navigation QA', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.title = '';
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders "Back to Blog" link pointing to /blog', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce(mockPost);

    await act(async () => {
      render(
        <MemoryRouter initialEntries={['/blog/the-clinical-importance-of-professional-teeth-cleaning']}>
          <Routes>
            <Route path="/blog/:slug" element={<BlogPostDetail />} />
          </Routes>
        </MemoryRouter>
      );
    });

    const backLink = screen.getByRole('link', { name: /Back to Blog/i });
    expect(backLink).toBeInTheDocument();
    expect(backLink).toHaveAttribute('href', '/blog');
  });

  it('does NOT render redundant "Home > Blog > Article" breadcrumb navigation', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce(mockPost);

    await act(async () => {
      render(
        <MemoryRouter initialEntries={['/blog/the-clinical-importance-of-professional-teeth-cleaning']}>
          <Routes>
            <Route path="/blog/:slug" element={<BlogPostDetail />} />
          </Routes>
        </MemoryRouter>
      );
    });

    // Verify aria-label="Breadcrumb" is NOT rendered on the article detail page
    expect(screen.queryByRole('navigation', { name: /breadcrumb/i })).not.toBeInTheDocument();

    // Verify there are no breadcrumb links to Home or duplicate Blog navigation in the article header
    const allLinks = screen.getAllByRole('link');
    const headerHomeLinks = allLinks.filter(l => l.getAttribute('href') === '/' && l.textContent?.trim() === 'Home');
    expect(headerHomeLinks).toHaveLength(0);
  });

  it('keeps Back to Blog link visible during both loading and loaded states', async () => {
    // 1. Loading state
    let resolveApi: (value: any) => void;
    const apiPromise = new Promise((resolve) => {
      resolveApi = resolve;
    });
    vi.spyOn(apiClientModule, 'apiClient').mockReturnValueOnce(apiPromise as any);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/blog/the-clinical-importance-of-professional-teeth-cleaning']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    // During loading, skeleton navigation placeholder is rendered
    expect(screen.queryByRole('navigation', { name: /breadcrumb/i })).not.toBeInTheDocument();

    // 2. Resolve data
    await act(async () => {
      resolveApi!(mockPost);
    });

    expect(screen.getByRole('link', { name: /Back to Blog/i })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /breadcrumb/i })).not.toBeInTheDocument();

    unmount();
  });
});

