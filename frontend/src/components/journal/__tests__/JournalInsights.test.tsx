import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { JournalInsights } from '../JournalInsights';
import { BlogPostDetail } from '../../../pages/BlogPostDetail';
import { BlogCreate } from '../../../pages/staff/BlogCreate';
import { apiClient } from '../../../lib/apiClient';

// Mock matchMedia and GSAP hooks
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

vi.mock('../../../components/ui/SmoothScroll', () => ({
  useLenis: () => ({ scrollTo: vi.fn() }),
  SmoothScroll: ({ children }: any) => children,
}));

vi.mock('../../../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
  useGsapStagger: vi.fn(),
}));

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 500) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'DOCTOR' } }),
}));

// Mock RichTextEditor
vi.mock('../RichTextEditor', () => ({
  RichTextEditor: () => <div data-testid="rich-text-editor">Editor</div>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
});

describe('JournalInsights (Homepage Blog Integration)', () => {
  it('renders live published articles using returned slugs and links to /blog/:slug', async () => {
    const mockArticles = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        title: 'Advances in Guided Dental Implants',
        slug: 'advances-in-guided-dental-implants',
        excerpt: 'Exploring sub-millimeter computer guided osteotomy.',
        category: 'Implantology',
        publishedAt: '2026-09-15T10:00:00Z',
        coverImage: '/images/blog/blog1.webp',
        content: '<p>Full content</p>'
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        title: 'Digital Smile Simulation Protocols',
        slug: 'digital-smile-simulation-protocols',
        excerpt: 'Facial harmony and porcelain aesthetics.',
        category: 'Cosmetics',
        publishedAt: '2026-09-10T10:00:00Z',
        coverImage: '/images/blog/blog2.webp',
        content: '<p>Full content 2</p>'
      }
    ];

    vi.mocked(apiClient).mockResolvedValueOnce(mockArticles);

    render(
      <MemoryRouter initialEntries={['/']}>
        <JournalInsights />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/public/blog', { method: 'GET' });
      expect(screen.getByText('Advances in Guided Dental Implants')).toBeInTheDocument();
    });

    // Check that links use the article slug, NOT a numeric ID or UUID
    const leadLinks = screen.getAllByRole('link', { name: /Advances in Guided Dental Implants|READ ARTICLE/i });
    expect(leadLinks.length).toBeGreaterThan(0);
    expect(leadLinks[0]).toHaveAttribute('href', '/blog/advances-in-guided-dental-implants');

    // Check secondary article link
    expect(screen.getByText('Digital Smile Simulation Protocols')).toBeInTheDocument();
    const secondaryCardLink = screen.getByRole('link', { name: /Digital Smile Simulation Protocols/i });
    expect(secondaryCardLink).toHaveAttribute('href', '/blog/digital-smile-simulation-protocols');
  });

  it('renders honest empty state when zero articles are published without broken or mock links', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce([]);

    render(
      <MemoryRouter initialEntries={['/']}>
        <JournalInsights />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/public/blog', { method: 'GET' });
      expect(screen.getByRole('heading', { level: 3, name: /Evidence-Based Guides in Preparation/i })).toBeInTheDocument();
      expect(screen.getByText(/Our clinical specialists and dental surgeons are curating case reviews/i)).toBeInTheDocument();
    });

    const archiveLink = screen.getByRole('link', { name: /Explore Journal Archive/i });
    expect(archiveLink).toHaveAttribute('href', '/blog');

    const bookLink = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
    expect(bookLink).toHaveAttribute('href', '/#contact');
  });

  it('handles API failure gracefully without crashing the homepage', async () => {
    vi.mocked(apiClient).mockRejectedValueOnce(new Error('Network failure'));

    render(
      <MemoryRouter initialEntries={['/']}>
        <JournalInsights />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/public/blog', { method: 'GET' });
      // Should fall back gracefully to the empty state without error
      expect(screen.getByRole('heading', { level: 3, name: /Evidence-Based Guides in Preparation/i })).toBeInTheDocument();
    });
  });
});

describe('BlogPostDetail Slug Routing', () => {
  it('reads slug parameter and requests /api/v1/public/blog/{slug}', async () => {
    const mockArticle = {
      id: '33333333-3333-3333-3333-333333333333',
      title: 'Clear Aligner Staging',
      slug: 'clear-aligner-staging',
      content: '<p>Clinical orthodontic staging notes.</p>',
      publishedAt: '2026-08-01T12:00:00Z',
    };

    vi.mocked(apiClient).mockResolvedValueOnce(mockArticle);

    render(
      <MemoryRouter initialEntries={['/blog/clear-aligner-staging']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/public/blog/clear-aligner-staging', { method: 'GET' });
      expect(screen.getByRole('heading', { level: 1, name: 'Clear Aligner Staging' })).toBeInTheDocument();
    });
  });

  it('displays not-found state when slug is not found or API rejects', async () => {
    const notFoundErr = new Error('Post not found') as any;
    notFoundErr.status = 404;
    vi.mocked(apiClient).mockRejectedValueOnce(notFoundErr);

    render(
      <MemoryRouter initialEntries={['/blog/unknown-post-slug']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Post Not Found/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /Return to Blog/i })).toHaveAttribute('href', '/blog');
  });
});

describe('Staff Blog Authoring Slug Removal & Auto-Generation', () => {
  it('confirms manual slug input is removed and automatically submits with generated slug', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({ id: 'new-post-1', slug: 'smile-design-and-3d-scanning' } as any);

    render(
      <MemoryRouter>
        <BlogCreate />
      </MemoryRouter>
    );

    const titleInput = screen.getByPlaceholderText('Enter post title') as HTMLInputElement;

    // Verify manual slug input and reset button are completely absent
    expect(screen.queryByPlaceholderText('my-first-post')).not.toBeInTheDocument();
    expect(document.querySelector('input[name="slug"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /Reset to title suggestion/i })).not.toBeInTheDocument();

    // Type title and submit draft
    fireEvent.change(titleInput, { target: { value: 'Smile Design & 3D Scanning!' } });

    const submitBtn = screen.getByRole('button', { name: /save draft/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/blog', {
        method: 'POST',
        data: expect.objectContaining({
          title: 'Smile Design & 3D Scanning!',
          slug: 'smile-design-and-3d-scanning'
        })
      });
    });
  });
});

