import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { BlogCreate } from '../BlogCreate';
import { BlogEdit } from '../BlogEdit';
import * as mediaLib from '../../../lib/media';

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

describe('Blog Image Upload & WebP Integration (BlogEdit & BlogCreate)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('BlogEdit', () => {
    const mockBlogData = {
      id: 'test-blog-123',
      title: 'Complete Guide to Dental Braces',
      slug: 'complete-guide-to-dental-braces',
      excerpt: 'Wondering if dental braces are right for you?',
      coverImage: 'https://example.com/initial-cover.jpg',
      content: '<p>Content</p>',
      status: 'PUBLISHED'
    };

    it('uploads valid image, converts to WebP, updates coverImage field, displays preview, and shows success banner', async () => {
      mockApiClient.mockResolvedValueOnce(mockBlogData);
      const uploadSpy = vi.spyOn(mediaLib, 'uploadMediaImage').mockResolvedValueOnce({
        success: true,
        url: '/api/v1/media/blog_a1b2c3d4e5f67890.webp',
        filename: 'blog_a1b2c3d4e5f67890.webp',
        category: 'blog',
        width: 1200,
        height: 800,
        sizeBytes: 154200,
        origBytes: 1245000,
        mimeType: 'image/webp'
      });

      render(
        <MemoryRouter initialEntries={['/staff/blog/test-blog-123/edit']}>
          <Routes>
            <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          </Routes>
        </MemoryRouter>
      );

      // Wait for blog data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('Complete Guide to Dental Braces')).toBeDefined();
      });

      const coverInput = screen.getByPlaceholderText('https://example.com/image.jpg') as HTMLInputElement;
      expect(coverInput.value).toBe('https://example.com/initial-cover.jpg');

      // Select a valid JPEG file
      const file = new File(['valid-image-bytes'], 'braces.jpg', { type: 'image/jpeg' });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      expect(fileInput).toBeDefined();

      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(uploadSpy).toHaveBeenCalledWith(file, 'blog');
        expect(coverInput.value).toBe('/api/v1/media/blog_a1b2c3d4e5f67890.webp');
      });

      // Preview displays the updated WebP image
      const previewImg = screen.getByAltText(/Cover image preview/i) as HTMLImageElement;
      expect(previewImg.src).toContain('/api/v1/media/blog_a1b2c3d4e5f67890.webp');

      // Success notification is rendered
      expect(screen.getByText(/Cover image uploaded and converted to WebP successfully/i)).toBeDefined();
    });

    it('preserves existing cover image URL when upload fails and displays descriptive error', async () => {
      mockApiClient.mockResolvedValueOnce(mockBlogData);
      vi.spyOn(mediaLib, 'uploadMediaImage').mockRejectedValueOnce(
        new Error('File size exceeds the server upload limit (maximum 10MB).')
      );

      render(
        <MemoryRouter initialEntries={['/staff/blog/test-blog-123/edit']}>
          <Routes>
            <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Complete Guide to Dental Braces')).toBeDefined();
      });

      const coverInput = screen.getByPlaceholderText('https://example.com/image.jpg') as HTMLInputElement;
      const file = new File(['oversized-image-bytes'], 'large.jpg', { type: 'image/jpeg' });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText('File size exceeds the server upload limit (maximum 10MB).')).toBeDefined();
      });

      // Existing coverImage is preserved untouched!
      expect(coverInput.value).toBe('https://example.com/initial-cover.jpg');
      // No false-success message
      expect(screen.queryByText(/successfully/i)).toBeNull();
    });

    it('rejects oversized files (>10MB) immediately client-side with helpful feedback', async () => {
      mockApiClient.mockResolvedValueOnce(mockBlogData);
      const uploadSpy = vi.spyOn(mediaLib, 'uploadMediaImage');

      render(
        <MemoryRouter initialEntries={['/staff/blog/test-blog-123/edit']}>
          <Routes>
            <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Complete Guide to Dental Braces')).toBeDefined();
      });

      // Create a mock 15MB file
      const bigFile = new File([''], 'huge.jpg', { type: 'image/jpeg' });
      Object.defineProperty(bigFile, 'size', { value: 15 * 1024 * 1024 });

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(fileInput, { target: { files: [bigFile] } });

      await waitFor(() => {
        expect(screen.getByText(/Image file exceeds the 10MB limit/i)).toBeDefined();
      });

      // API was NOT called
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it('rejects unsupported file formats immediately client-side', async () => {
      mockApiClient.mockResolvedValueOnce(mockBlogData);
      const uploadSpy = vi.spyOn(mediaLib, 'uploadMediaImage');

      render(
        <MemoryRouter initialEntries={['/staff/blog/test-blog-123/edit']}>
          <Routes>
            <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Complete Guide to Dental Braces')).toBeDefined();
      });

      const badFile = new File(['fake-pdf'], 'document.pdf', { type: 'application/pdf' });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(fileInput, { target: { files: [badFile] } });

      await waitFor(() => {
        expect(screen.getByText(/Unsupported file type/i)).toBeDefined();
      });

      expect(uploadSpy).not.toHaveBeenCalled();
    });
  });

  describe('BlogCreate', () => {
    it('uploads valid image, populates coverImage field and shows success notification in BlogCreate', async () => {
      const uploadSpy = vi.spyOn(mediaLib, 'uploadMediaImage').mockResolvedValueOnce({
        success: true,
        url: '/api/v1/media/blog_create_test.webp',
        filename: 'blog_create_test.webp',
        category: 'blog',
        width: 1920,
        height: 1080,
        sizeBytes: 210000,
        origBytes: 1500000,
        mimeType: 'image/webp'
      });

      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const coverInput = screen.getByPlaceholderText('https://example.com/image.jpg') as HTMLInputElement;
      expect(coverInput.value).toBe('');

      const file = new File(['valid-png-bytes'], 'new-cover.png', { type: 'image/png' });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(uploadSpy).toHaveBeenCalledWith(file, 'blog');
        expect(coverInput.value).toBe('/api/v1/media/blog_create_test.webp');
      });

      expect(screen.getByText(/Cover image uploaded and converted to WebP successfully/i)).toBeDefined();
    });
  });
});
