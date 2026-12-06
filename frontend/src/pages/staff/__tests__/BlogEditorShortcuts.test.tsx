import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { BlogCreate } from '../BlogCreate';
import { BlogEdit } from '../BlogEdit';
import * as slugLib from '../../../lib/slug';

vi.mock('gsap', () => ({
  default: { registerPlugin: vi.fn() },
  gsap: { registerPlugin: vi.fn() }
}));

vi.mock('gsap/ScrollTrigger', () => ({
  ScrollTrigger: vi.fn()
}));

const mockApiClient = vi.fn();
vi.mock('../../../lib/apiClient', () => ({
  apiClient: (...args: any[]) => mockApiClient(...args)
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(() => ({
    user: { id: 'doc-1', email: 'doctor@kushdental.in', role: 'DOCTOR' },
    login: vi.fn(),
    logout: vi.fn(),
    loading: false
  }))
}));

vi.mock('../../../components/journal/RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange }: any) => (
    <div data-testid="mock-rich-editor">
      <textarea
        data-testid="editor-input"
        value={content}
        onChange={(e) => onChange && onChange(e.target.value)}
      />
    </div>
  )
}));

describe('Blog Editor Keyboard Shortcuts (Item 27A)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockApiClient.mockReset();
    Object.defineProperty(window, 'navigator', {
      value: { platform: 'Win32' },
      configurable: true
    });
  });

  describe('BlogCreate Shortcuts', () => {
    it('1. Ctrl+S saves a draft on Windows/Linux', async () => {
      const createSpy = vi.spyOn(slugLib, 'createBlogPostWithAutoSlug').mockResolvedValue({ id: 'blog-1' } as any);

      render(
        <MemoryRouter initialEntries={['/staff/blog/new']}>
          <Routes>
            <Route path="/staff/blog/new" element={<BlogCreate />} />
            <Route path="/staff/blog" element={<div data-testid="blog-list-page">Blog List</div>} />
          </Routes>
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title');
      fireEvent.change(titleInput, { target: { value: 'Keyboard Shortcuts in Modern Web Apps' } });

      // Press Ctrl+S
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledTimes(1);
        expect(createSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'Keyboard Shortcuts in Modern Web Apps'
          })
        );
      });
    });

    it('2. Cmd+S saves a draft on macOS', async () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'MacIntel', userAgent: 'Macintosh' },
        configurable: true
      });

      const createSpy = vi.spyOn(slugLib, 'createBlogPostWithAutoSlug').mockResolvedValue({ id: 'blog-2' } as any);

      render(
        <MemoryRouter initialEntries={['/staff/blog/new']}>
          <Routes>
            <Route path="/staff/blog/new" element={<BlogCreate />} />
            <Route path="/staff/blog" element={<div data-testid="blog-list-page">Blog List</div>} />
          </Routes>
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title');
      fireEvent.change(titleInput, { target: { value: 'Mac Shortcuts Test' } });

      // Press Cmd+S (metaKey)
      fireEvent.keyDown(window, { key: 's', metaKey: true });

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledTimes(1);
      });
    });

    it('3. Ctrl+Enter saves a draft', async () => {
      const createSpy = vi.spyOn(slugLib, 'createBlogPostWithAutoSlug').mockResolvedValue({ id: 'blog-3' } as any);

      render(
        <MemoryRouter initialEntries={['/staff/blog/new']}>
          <Routes>
            <Route path="/staff/blog/new" element={<BlogCreate />} />
            <Route path="/staff/blog" element={<div data-testid="blog-list-page">Blog List</div>} />
          </Routes>
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title');
      fireEvent.change(titleInput, { target: { value: 'Ctrl Enter Draft Save' } });

      // Press Ctrl+Enter
      fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledTimes(1);
      });
    });

    it('4. Cmd+Enter saves a draft on macOS', async () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'MacIntel' },
        configurable: true
      });

      const createSpy = vi.spyOn(slugLib, 'createBlogPostWithAutoSlug').mockResolvedValue({ id: 'blog-4' } as any);

      render(
        <MemoryRouter initialEntries={['/staff/blog/new']}>
          <Routes>
            <Route path="/staff/blog/new" element={<BlogCreate />} />
            <Route path="/staff/blog" element={<div data-testid="blog-list-page">Blog List</div>} />
          </Routes>
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title');
      fireEvent.change(titleInput, { target: { value: 'Cmd Enter Draft Save' } });

      fireEvent.keyDown(window, { key: 'Enter', metaKey: true });

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledTimes(1);
      });
    });

    it('5. Ctrl+Shift+P opens preview modal without mutating content', async () => {
      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title') as HTMLInputElement;
      fireEvent.change(titleInput, { target: { value: 'Preview Verification Article' } });

      expect(screen.queryByRole('dialog', { name: /Blog Post Preview/i })).toBeNull();

      // Press Ctrl+Shift+P
      fireEvent.keyDown(window, { key: 'p', ctrlKey: true, shiftKey: true });

      // Modal is now open
      const previewModal = await screen.findByRole('dialog', { name: /Blog Post Preview/i });
      expect(previewModal).toBeDefined();
      expect(screen.getByText('Preview Verification Article')).toBeDefined();

      // Form input value is completely intact
      expect(titleInput.value).toBe('Preview Verification Article');
    });

    it('6. Escape closes the topmost active preview modal', async () => {
      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      // Open preview
      fireEvent.keyDown(window, { key: 'p', ctrlKey: true, shiftKey: true });
      expect(await screen.findByRole('dialog', { name: /Blog Post Preview/i })).toBeDefined();

      // Press Escape
      fireEvent.keyDown(window, { key: 'Escape' });

      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: /Blog Post Preview/i })).toBeNull();
      });
    });

    it('7. Repeated shortcut presses do not generate duplicate save requests', async () => {
      let resolvePromise: any;
      const delayedPromise = new Promise((resolve) => {
        resolvePromise = resolve;
      });
      const createSpy = vi.spyOn(slugLib, 'createBlogPostWithAutoSlug').mockImplementation(() => delayedPromise as any);

      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title');
      fireEvent.change(titleInput, { target: { value: 'Concurrent Save Protection' } });

      // First save
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
      expect(createSpy).toHaveBeenCalledTimes(1);

      // Rapid second and third keydown while in-flight
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });

      // Still only 1 call
      expect(createSpy).toHaveBeenCalledTimes(1);

      resolvePromise({ id: 'saved-1' });
    });

    it('8. Saving never accidentally publishes a blog post', async () => {
      const createSpy = vi.spyOn(slugLib, 'createBlogPostWithAutoSlug').mockResolvedValue({ id: 'draft-only' } as any);

      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title');
      fireEvent.change(titleInput, { target: { value: 'Draft Assurance' } });

      fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledTimes(1);
      });

      // Confirm no publish API call was ever made
      expect(mockApiClient).not.toHaveBeenCalledWith(
        expect.stringContaining('/publish'),
        expect.anything()
      );
    });
  });

  describe('BlogEdit Shortcuts', () => {
    const mockBlog = {
      id: 'blog-edit-123',
      title: 'Existing Draft Article',
      slug: 'existing-draft-article',
      excerpt: 'Existing summary',
      coverImage: 'https://example.com/cover.webp',
      content: '<p>Existing body content</p>',
      status: 'DRAFT'
    };

    beforeEach(() => {
      mockApiClient.mockImplementation((url: string, options?: any) => {
        if (url.includes('/api/v1/blog/blog-edit-123') && options?.method === 'GET') {
          return Promise.resolve(mockBlog);
        }
        if (options?.method === 'PATCH') {
          return Promise.resolve({ ...mockBlog, ...options.data });
        }
        return Promise.resolve({});
      });
    });

    it('Ctrl+S saves changes in edit mode', async () => {
      render(
        <MemoryRouter initialEntries={['/staff/blog/blog-edit-123']}>
          <Routes>
            <Route path="/staff/blog/:id" element={<BlogEdit />} />
            <Route path="/staff/blog" element={<div>Blog List</div>} />
          </Routes>
        </MemoryRouter>
      );

      await screen.findByDisplayValue('Existing Draft Article');

      // Trigger Ctrl+S
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });

      await waitFor(() => {
        expect(mockApiClient).toHaveBeenCalledWith(
          '/api/v1/blog/blog-edit-123',
          expect.objectContaining({
            method: 'PATCH',
            data: expect.objectContaining({
              title: 'Existing Draft Article'
            })
          })
        );
      });
    });

    it('Ctrl+Enter saves changes and NEVER triggers publish', async () => {
      render(
        <MemoryRouter initialEntries={['/staff/blog/blog-edit-123']}>
          <Routes>
            <Route path="/staff/blog/:id" element={<BlogEdit />} />
            <Route path="/staff/blog" element={<div>Blog List</div>} />
          </Routes>
        </MemoryRouter>
      );

      await screen.findByDisplayValue('Existing Draft Article');

      // Trigger Ctrl+Enter
      fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });

      await waitFor(() => {
        expect(mockApiClient).toHaveBeenCalledWith(
          '/api/v1/blog/blog-edit-123',
          expect.objectContaining({ method: 'PATCH' })
        );
      });

      // Confirm /publish was never called
      const calls = mockApiClient.mock.calls;
      const publishCall = calls.find(([url]) => typeof url === 'string' && url.includes('/publish'));
      expect(publishCall).toBeUndefined();
    });
  });
});

