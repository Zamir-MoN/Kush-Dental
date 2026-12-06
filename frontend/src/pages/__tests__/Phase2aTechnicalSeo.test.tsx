import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { BlogPostDetail } from '../BlogPostDetail';
import { NotFound } from '../NotFound';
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

describe('Phase 2A Technical SEO Remediation Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.title = '';
    const robotsMeta = document.head.querySelector('meta[name="robots"]');
    if (robotsMeta) robotsMeta.remove();
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  describe('Fix 3: Blog Robots Metadata State During Loading, Loaded, and Error', () => {
    it('does NOT set noindex during blog article loading state', async () => {
      // Create a pending promise that never resolves immediately to keep loading=true
      let resolveFetch: any;
      const pendingPromise = new Promise((resolve) => {
        resolveFetch = resolve;
      });
      vi.spyOn(apiClientModule, 'apiClient').mockReturnValue(pendingPromise as any);

      render(
        <MemoryRouter initialEntries={['/blog/test-article']}>
          <Routes>
            <Route path="/blog/:slug" element={<BlogPostDetail />} />
          </Routes>
        </MemoryRouter>
      );

      // Verify robots tag during loading
      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      const robotsContent = robotsMeta?.getAttribute('content') || '';
      expect(robotsContent).not.toContain('noindex');
      expect(robotsContent).toBe('index, follow');

      // Resolve cleanly
      await act(async () => {
        resolveFetch({
          id: '123',
          title: 'Test Article',
          slug: 'test-article',
          content: 'Sample content',
          publishedAt: '2026-11-09T00:00:00Z',
          coverImage: '/images/test.jpg'
        });
      });
    });

    it('sets index, follow and article metadata when blog is successfully loaded (HTTP 200)', async () => {
      vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
        id: '123',
        title: 'Dental Implants Masterclass',
        slug: 'dental-implants-masterclass',
        content: 'Comprehensive clinical guide',
        publishedAt: '2026-11-09T00:00:00Z',
        coverImage: '/images/implant.jpg'
      });

      render(
        <MemoryRouter initialEntries={['/blog/dental-implants-masterclass']}>
          <Routes>
            <Route path="/blog/:slug" element={<BlogPostDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Dental Implants Masterclass')).toBeInTheDocument();
        expect(document.title).toContain('Dental Implants Masterclass');
      });

      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      expect(robotsMeta?.getAttribute('content')).toBe('index, follow');
    });

    it('sets noindex, nofollow when blog post is confirmed 404', async () => {
      const notFoundError = new apiClientModule.ApiError(404, 'Post not found');
      vi.spyOn(apiClientModule, 'apiClient').mockRejectedValue(notFoundError);

      render(
        <MemoryRouter initialEntries={['/blog/non-existent-post']}>
          <Routes>
            <Route path="/blog/:slug" element={<BlogPostDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Post Not Found')).toBeInTheDocument();
        const robotsMeta = document.head.querySelector('meta[name="robots"]');
        expect(robotsMeta?.getAttribute('content')).toBe('noindex, nofollow');
        expect(document.title).toBe('Post Not Found | Kush Dental Clinic');
      });
    });

    it('maintains index, follow and displays retry UI on server error (HTTP 500)', async () => {
      const serverError = new apiClientModule.ApiError(500, 'Internal Server Error');
      vi.spyOn(apiClientModule, 'apiClient').mockRejectedValue(serverError);

      render(
        <MemoryRouter initialEntries={['/blog/temporarily-broken']}>
          <Routes>
            <Route path="/blog/:slug" element={<BlogPostDetail />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Unable to Load Article')).toBeInTheDocument();
      });

      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      expect(robotsMeta?.getAttribute('content')).toBe('index, follow');
      expect(screen.getByText('Retry Loading')).toBeInTheDocument();
    });
  });

  describe('Fix 2: Dedicated NotFound Component & 404 Handling', () => {
    it('renders 404 UI and sets noindex, nofollow metadata', () => {
      render(
        <MemoryRouter initialEntries={['/unknown-random-route']}>
          <NotFound />
        </MemoryRouter>
      );

      expect(screen.getByText('Page Not Found')).toBeInTheDocument();
      expect(screen.getByText(/The page you are looking for doesn't exist/i)).toBeInTheDocument();
      expect(screen.getByText('Return to Home')).toBeInTheDocument();
      expect(screen.getByText('Explore Services')).toBeInTheDocument();

      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      expect(robotsMeta?.getAttribute('content')).toBe('noindex, nofollow');
      expect(document.title).toBe('Page Not Found | Kush Dental Clinic');
    });
  });
});

