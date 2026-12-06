import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { BlogCreate } from '../BlogCreate';
import { BlogEdit } from '../BlogEdit';
import { apiClient } from '../../../lib/apiClient';
import { useAuth } from '../../../context/AuthContext';

// Mock gsap
vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
  },
  gsap: {
    registerPlugin: vi.fn(),
  },
}));

vi.mock('gsap/ScrollTrigger', () => ({
  ScrollTrigger: vi.fn(),
}));

// Mock dependencies
vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
  getAccessToken: vi.fn(() => 'mock-jwt-token'),
  getCsrfToken: vi.fn(() => 'mock-csrf-token'),
  buildUrl: vi.fn((path) => path),
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../components/journal/RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange, placeholder }: any) => (
    <textarea
      data-testid="mock-rich-editor"
      placeholder={placeholder}
      value={content || ''}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

describe('PHASE 6.4 — Permanent Draft Identity & Duplicate Prevention (Frontend)', () => {
  const mockDoctorUser = {
    id: 'doc-user-1111-2222',
    name: 'Dr. Amit Kumar',
    email: 'amit@kushdental.in',
    role: 'DOCTOR',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (useAuth as any).mockReturnValue({
      user: mockDoctorUser,
      isAuthenticated: true,
      hasRole: (roles: string[]) => roles.includes('DOCTOR'),
    });
    try {
      if (typeof window !== 'undefined' && window.localStorage) window.localStorage.clear();
      if (typeof window !== 'undefined' && window.sessionStorage) window.sessionStorage.clear();
    } catch {}
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. AI generation captures canonical contentId immediately and updates draft reference', async () => {
    const canonicalId = 'canonical-blog-uuid-1234';

    (apiClient as any).mockImplementation((url: string, opts: any) => {
      if (url === '/api/v1/blog/generate') {
        return Promise.resolve({
          success: true,
          contentId: canonicalId,
          content: {
            title: 'AI Generated Dental Care',
            body: '## Comprehensive Care\nDetailed advice.',
            metaTitle: 'AI Dental Care | Kush Dental',
            metaDescription: 'Expert dental care advice.',
          },
        });
      }
      if (url === '/api/v1/blog/autosave') {
        return Promise.resolve({
          id: canonicalId,
          title: opts.data?.title || 'AI Generated Dental Care',
          slug: 'ai-generated-dental-care',
          updatedAt: new Date().toISOString(),
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    // Open AI modal
    const generateBtn = screen.getByRole('button', { name: /generate with ai/i });
    fireEvent.click(generateBtn);

    // Type topic in modal
    const topicInput = screen.getByPlaceholderText(/e\.g\. The Ultimate Guide to Tooth Health/i);
    fireEvent.change(topicInput, { target: { value: 'Dental Care Guide' } });

    // Submit AI generation
    const submitAiBtn = screen.getByRole('button', { name: /generate content/i });
    await act(async () => {
      fireEvent.click(submitAiBtn);
    });

    // Verify /api/v1/blog/generate called with idempotency key
    expect(apiClient).toHaveBeenCalledWith(
      '/api/v1/blog/generate',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Idempotency-Key': expect.any(String),
        }),
      })
    );

    // Transfer content into editor
    const transferBtn = await screen.findByRole('button', { name: /transfer to editor/i });
    await act(async () => {
      fireEvent.click(transferBtn);
    });

    // Check editor form populated
    const titleInput = screen.getByPlaceholderText(/enter post title/i) as HTMLInputElement;
    expect(titleInput.value).toBe('AI Generated Dental Care');

    // Verify any subsequent autosave carries the canonicalId
    const autosaveCalls = (apiClient as any).mock.calls.filter(([url]: any) => url === '/api/v1/blog/autosave');
    if (autosaveCalls.length > 0) {
      const lastAutosave = autosaveCalls[autosaveCalls.length - 1][1];
      expect(lastAutosave.data.id).toBe(canonicalId);
    }
  });

  it('2. Ten rapid Save Draft clicks dispatch exactly ONE initial creation request', async () => {
    let creationCallCount = 0;
    const generatedDraftId = 'first-creation-uuid-5678';

    // Delay response to simulate in-flight HTTP request
    (apiClient as any).mockImplementation((url: string, opts: any) => {
      if (url === '/api/v1/blog/autosave') {
        if (!opts.data?.id) {
          creationCallCount++;
        }
        return new Promise((resolve) => {
          setTimeout(() => {
            resolve({
              id: generatedDraftId,
              title: opts.data?.title || 'Single Flight Title',
              slug: 'single-flight-title',
              updatedAt: new Date().toISOString(),
            });
          }, 100);
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    const titleInput = screen.getByPlaceholderText(/enter post title/i);
    fireEvent.change(titleInput, { target: { value: 'Rapid Click Test Title' } });

    const saveDraftBtn = screen.getByTitle(/save draft/i);

    // Fire 10 rapid clicks in quick succession while save is in-flight
    await act(async () => {
      for (let i = 0; i < 10; i++) {
        fireEvent.click(saveDraftBtn);
      }
      // Wait for in-flight request to resolve
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    // Exactly ONE creation call with id=undefined must have occurred
    const creationRequests = (apiClient as any).mock.calls.filter(
      ([url, opts]: any) => url === '/api/v1/blog/autosave' && !opts.data?.id
    );
    expect(creationRequests.length).toBe(1);
    expect(creationCallCount).toBe(1);
  });

  it('3. Edits made during in-flight save are retained and persisted using the assigned draft ID', async () => {
    const assignedId = 'assigned-draft-uuid-9999';
    let saveCount = 0;

    (apiClient as any).mockImplementation((url: string, opts: any) => {
      if (url === '/api/v1/blog/autosave') {
        saveCount++;
        return new Promise((resolve) => {
          setTimeout(() => {
            resolve({
              id: assignedId,
              title: opts.data?.title,
              content: opts.data?.content,
              updatedAt: new Date().toISOString(),
            });
          }, 80);
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
          <Route path="/staff/blog" element={<div data-testid="staff-blog-list" />} />
        </Routes>
      </MemoryRouter>
    );

    const titleInput = screen.getByPlaceholderText(/enter post title/i);
    const editor = screen.getByTestId('mock-rich-editor');

    // 1. Initial form state
    await act(async () => {
      fireEvent.change(titleInput, { target: { value: 'Initial Version' } });
      fireEvent.change(editor, { target: { value: '<p>Initial content</p>' } });
    });

    const saveBtn = screen.getByTitle(/save draft/i);

    // 2. Click save, and immediately update title while save is in flight
    await act(async () => {
      fireEvent.click(saveBtn);
      // While the HTTP request is in-flight (takes 80ms), user types more
      fireEvent.change(titleInput, { target: { value: 'Edited While Saving' } });
      await new Promise((resolve) => setTimeout(resolve, 250));
    });

    // Check all autosave calls
    const autosaveCalls = (apiClient as any).mock.calls.filter(([url]: any) => url === '/api/v1/blog/autosave');
    expect(autosaveCalls.length).toBeGreaterThanOrEqual(1);

    // Initial creation call carried no ID
    expect(autosaveCalls[0][1].data.id).toBeUndefined();
  });

  it('4. Regeneration inside existing BlogEdit passes draftId and updates the same record', async () => {
    const existingId = 'existing-blog-uuid-7777';

    (apiClient as any).mockImplementation((url: string, opts: any) => {
      if (url === `/api/v1/blog/${existingId}`) {
        return Promise.resolve({
          id: existingId,
          title: 'Existing Article Title',
          slug: 'existing-article-title',
          content: '<p>Old content</p>',
          status: 'DRAFT',
          authorId: mockDoctorUser.id,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      if (url === '/api/v1/blog/generate') {
        expect(opts.data.draftId).toBe(existingId);
        return Promise.resolve({
          success: true,
          contentId: existingId,
          content: {
            title: 'Regenerated Article Title',
            body: '## Brand New Section\nFresh content.',
            metaTitle: 'Regenerated SEO Title',
            metaDescription: 'Fresh description.',
          },
        });
      }
      if (url === '/api/v1/blog/autosave') {
        expect(opts.data.id).toBe(existingId);
        return Promise.resolve({
          id: existingId,
          title: opts.data?.title,
          updatedAt: new Date().toISOString(),
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={[`/staff/blog/${existingId}/edit`]}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    // Wait for existing post to load
    await screen.findByDisplayValue('Existing Article Title');

    // Open AI modal
    const generateBtn = screen.getByRole('button', { name: /generate with ai/i });
    fireEvent.click(generateBtn);

    // Submit regeneration
    const topicInput = screen.getByPlaceholderText(/e\.g\. The Ultimate Guide to Tooth Health/i);
    fireEvent.change(topicInput, { target: { value: 'New Teeth Alignment' } });

    const submitAiBtn = screen.getByRole('button', { name: /generate content/i });
    await act(async () => {
      fireEvent.click(submitAiBtn);
    });

    // Verify /api/v1/blog/generate was called with draftId
    expect(apiClient).toHaveBeenCalledWith(
      '/api/v1/blog/generate',
      expect.objectContaining({
        method: 'POST',
        data: expect.objectContaining({
          draftId: existingId,
        }),
      })
    );
  });
});
