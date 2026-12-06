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

describe('BlogCreate - Manual Slug Removal & Auto Generation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders all blog creation fields and confirms manual slug field is absent', async () => {
    render(
      <MemoryRouter>
        <BlogCreate />
      </MemoryRouter>
    );

    // Title field exists
    expect(screen.getByPlaceholderText('Enter post title')).toBeDefined();
    // Excerpt field exists
    expect(screen.getByPlaceholderText('Brief summary of the post')).toBeDefined();
    // Cover image field exists
    expect(screen.getByPlaceholderText('https://example.com/image.jpg')).toBeDefined();
    // Content editor exists (resolved via Suspense)
    expect(await screen.findByTestId('mock-rich-editor')).toBeDefined();

    // Verify manual slug input is completely absent
    expect(document.querySelector('input[name="slug"]')).toBeNull();
    // Verify no slug label or "Reset to title suggestion" button
    expect(screen.queryByText(/^slug$/i)).toBeNull();
    expect(screen.queryByText(/reset to title suggestion/i)).toBeNull();
    expect(screen.queryByText(/auto-generated from title/i)).toBeNull();
  });

  it('automatically derives the slug from the latest title when form is submitted', async () => {
    const createAutoSlugSpy = vi.spyOn(slugLib, 'createBlogPostWithAutoSlug').mockResolvedValue({ id: '123' });

    render(
      <MemoryRouter>
        <BlogCreate />
      </MemoryRouter>
    );

    const titleInput = screen.getByPlaceholderText('Enter post title');
    fireEvent.change(titleInput, { target: { value: 'Advancements in Laser Dentistry' } });

    const excerptInput = screen.getByPlaceholderText('Brief summary of the post');
    fireEvent.change(excerptInput, { target: { value: 'Overview of modern laser procedures.' } });

    const submitBtn = screen.getByRole('button', { name: /save draft/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(createAutoSlugSpy).toHaveBeenCalledTimes(1);
      expect(createAutoSlugSpy).toHaveBeenCalledWith({
        title: 'Advancements in Laser Dentistry',
        excerpt: 'Overview of modern laser procedures.',
        coverImage: '',
        content: ''
      });
    });
  });

  it('displays validation error if the title produces an invalid slug', async () => {
    render(
      <MemoryRouter>
        <BlogCreate />
      </MemoryRouter>
    );

    const titleInput = screen.getByPlaceholderText('Enter post title');
    fireEvent.change(titleInput, { target: { value: '??? ### @@@' } });

    const submitBtn = screen.getByRole('button', { name: /save draft/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/please enter a valid title containing letters or numbers/i)).toBeDefined();
    });
  });
});

describe('BlogEdit - Manual Slug Removal & Preservation of Existing Slug', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders edit form without manual slug field and preserves existing post slug on save', async () => {
    mockApiClient.mockImplementation((_url: string, options: any) => {
      if (options?.method === 'GET') {
        return Promise.resolve({
          id: 'post-456',
          title: 'Original Dental Care Title',
          slug: 'original-dental-care-url-123',
          excerpt: 'Original excerpt',
          content: '<p>Original content</p>',
          status: 'PUBLISHED'
        });
      }
      if (options?.method === 'PATCH') {
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/post-456/edit']}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    // Wait for data load
    await waitFor(() => {
      expect(screen.getByDisplayValue('Original Dental Care Title')).toBeDefined();
    });

    // Check status badge
    expect(screen.getByText('PUBLISHED')).toBeDefined();

    // Verify manual slug field is completely absent
    expect(document.querySelector('input[name="slug"]')).toBeNull();
    expect(screen.queryByText(/^slug$/i)).toBeNull();
    expect(screen.queryByText(/generate from title/i)).toBeNull();

    // Change the title
    const titleInput = screen.getByDisplayValue('Original Dental Care Title');
    fireEvent.change(titleInput, { target: { value: 'New Updated Title For Post' } });

    // Submit save
    const saveBtn = screen.getByRole('button', { name: /save changes/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      // Must preserve the existing slug 'original-dental-care-url-123'
      expect(mockApiClient).toHaveBeenCalledWith('/api/v1/blog/post-456', {
        method: 'PATCH',
        data: expect.objectContaining({
          title: 'New Updated Title For Post',
          slug: 'original-dental-care-url-123'
        })
      });
    });
  });

  it('generates a slug automatically if a legacy draft post has no existing slug', async () => {
    mockApiClient.mockImplementation((_url: string, options: any) => {
      if (options?.method === 'GET') {
        return Promise.resolve({
          id: 'draft-789',
          title: 'Legacy Draft Without Slug',
          slug: '',
          excerpt: 'Draft excerpt',
          content: '<p>Draft content</p>',
          status: 'DRAFT'
        });
      }
      if (options?.method === 'PATCH') {
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/draft-789/edit']}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Legacy Draft Without Slug')).toBeDefined();
    });

    const saveBtn = screen.getByRole('button', { name: /save changes/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockApiClient).toHaveBeenCalledWith('/api/v1/blog/draft-789', {
        method: 'PATCH',
        data: expect.objectContaining({
          title: 'Legacy Draft Without Slug',
          slug: 'legacy-draft-without-slug'
        })
      });
    });
  });

  it('allows toggling publication status', async () => {
    mockApiClient.mockImplementation((_url: string, options: any) => {
      if (options?.method === 'GET') {
        return Promise.resolve({
          id: 'post-101',
          title: 'Post to Publish',
          slug: 'post-to-publish',
          content: 'Content',
          status: 'DRAFT'
        });
      }
      if (options?.method === 'POST') {
        return Promise.resolve({ status: 'PUBLISHED' });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/post-101/edit']}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Post to Publish')).toBeDefined();
    });

    const publishBtns = screen.getAllByRole('button', { name: /publish now/i });
    fireEvent.click(publishBtns[0]);

    await waitFor(() => {
      expect(mockApiClient).toHaveBeenCalledWith('/api/v1/blog/post-101/publish', {
        method: 'POST'
      });
    });
  });
});
