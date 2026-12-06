import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { BlogCreate } from '../BlogCreate';
import { BlogEdit } from '../BlogEdit';
import * as apiClientModule from '../../../lib/apiClient';
import * as draftStorageModule from '../../../lib/draftStorage';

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

// Mock AuthContext
const mockUser = {
  id: 'user-staff-456',
  email: 'staff@kushdental.in',
  name: 'Staff Member',
  role: 'STAFF',
};

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    logout: vi.fn(),
  }),
}));

// Mock DialogContext
vi.mock('../../../context/DialogContext', () => ({
  useConfirm: () => ({
    confirm: vi.fn().mockResolvedValue(true),
    alert: vi.fn().mockResolvedValue(true),
  }),
}));

// Mock RichTextEditor
vi.mock('../../../components/journal/RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange }: { content: string; onChange: (v: string) => void }) => (
    <textarea
      data-testid="rich-text-editor"
      value={content}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Blog post body content"
    />
  ),
}));

describe('Automatic Blog Draft Saving and Recovery — Kush Dental', () => {
  let mockApiClient: any;

  beforeEach(() => {
    vi.clearAllMocks();
    const storage: Record<string, string> = {};
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (k: string) => storage[k] || null,
        setItem: (k: string, v: string) => {
          storage[k] = v;
        },
        removeItem: (k: string) => {
          delete storage[k];
        },
        clear: () => {
          Object.keys(storage).forEach((k) => delete storage[k]);
        },
        length: Object.keys(storage).length,
        key: (i: number) => Object.keys(storage)[i] || null,
      },
      writable: true,
      configurable: true,
    });

    mockApiClient = vi.spyOn(apiClientModule, 'apiClient').mockImplementation(async (url: string, opts?: any) => {
      if (url.includes('/drafts/active')) {
        return { draft: null };
      }
      if (url === '/api/v1/blog/autosave' && opts?.method === 'POST') {
        const payload = opts.data || {};
        return {
          id: payload.id || 'draft-uuid-auto-123',
          title: payload.title || 'Untitled Draft',
          slug: payload.slug || 'draft-slug-123',
          excerpt: payload.excerpt || '',
          content: payload.content || '',
          coverImage: payload.coverImage || '',
          status: 'DRAFT',
          authorId: mockUser.id,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      if (url === '/api/v1/blog' && opts?.method === 'POST') {
        return {
          id: 'draft-uuid-post-456',
          title: opts.data?.title,
          slug: opts.data?.slug || 'test-slug',
          status: 'DRAFT',
          authorId: mockUser.id,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      if (url.includes('/api/v1/blog/') && opts?.method === 'PATCH') {
        return {
          id: 'draft-uuid-patch-789',
          ...opts.data,
          status: 'DRAFT',
          updatedAt: new Date().toISOString(),
        };
      }
      if (url.includes('/api/v1/blog/') && opts?.method === 'GET') {
        return {
          id: 'blog-edit-123',
          title: 'Existing Server Draft',
          slug: 'existing-server-draft',
          excerpt: 'Server excerpt',
          content: '<p>Server content</p>',
          coverImage: 'https://example.com/server.webp',
          status: 'DRAFT',
          authorId: mockUser.id,
          createdAt: new Date(Date.now() - 3600000).toISOString(),
          updatedAt: new Date(Date.now() - 1800000).toISOString(),
        };
      }
      return {};
    });
  });

  it('1 & 2. Draft automatically created when meaningful content is entered after debounce', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    const titleInput = screen.getByPlaceholderText('Enter post title');
    fireEvent.change(titleInput, { target: { value: 'Clinical Whitening Protocols' } });

    // Advance timers by less than debounce threshold (e.g. 500ms)
    act(() => {
      vi.advanceTimersByTime(500);
    });

    const autosaveCallsBefore = mockApiClient.mock.calls.filter((c: any) => c[0] === '/api/v1/blog/autosave');
    expect(autosaveCallsBefore.length).toBe(0);

    // Advance past 2000ms debounce
    await act(async () => {
      vi.advanceTimersByTime(2100);
    });

    const autosaveCallsAfter = mockApiClient.mock.calls.filter((c: any) => c[0] === '/api/v1/blog/autosave');
    expect(autosaveCallsAfter.length).toBe(1);
    expect(autosaveCallsAfter[0][1].data).toEqual(
      expect.objectContaining({
        title: 'Clinical Whitening Protocols',
      })
    );
    vi.useRealTimers();
  });

  it('3. Multiple edits update one draft rather than creating duplicates', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    const titleInput = screen.getByPlaceholderText('Enter post title');

    // First edit
    fireEvent.change(titleInput, { target: { value: 'Draft Part 1' } });
    await act(async () => {
      vi.advanceTimersByTime(2100);
    });

    const callsAfterFirst = mockApiClient.mock.calls.filter((c: any) => c[0] === '/api/v1/blog/autosave');
    expect(callsAfterFirst.length).toBe(1);

    // Second edit on same draft
    fireEvent.change(titleInput, { target: { value: 'Draft Part 1 & Part 2' } });
    await act(async () => {
      vi.advanceTimersByTime(2100);
    });

    const callsAfterSecond = mockApiClient.mock.calls.filter((c: any) => c[0] === '/api/v1/blog/autosave');
    expect(callsAfterSecond.length).toBe(2);
    expect(callsAfterSecond[1][1].data.id).toBe('draft-uuid-auto-123');
    vi.useRealTimers();
  });

  it('3b. Sequential edits in edit mode transition from Saving to Saved and re-enable Save button', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <MemoryRouter initialEntries={['/staff/blog/blog-edit-123/edit']}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    // Wait for initial load
    await act(async () => {
      vi.advanceTimersByTime(100);
    });

    const contentEditor = screen.getByTestId('rich-text-editor');
    const saveButton = screen.getByRole('button', { name: /Save Changes/i });

    // First edit: Add content
    fireEvent.change(contentEditor, { target: { value: '<p>First edit content</p>' } });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });

    // Badge should show Saved and save button enabled
    expect(screen.getByText(/Saved/i)).toBeInTheDocument();
    expect(saveButton).not.toBeDisabled();

    // Second edit: Add dots at the end (exact user bug scenario)
    fireEvent.change(contentEditor, { target: { value: '<p>First edit content...</p>' } });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });

    // Badge MUST settle to Saved and button MUST NOT be disabled
    expect(screen.getByText(/Saved/i)).toBeInTheDocument();
    expect(saveButton).not.toBeDisabled();
    vi.useRealTimers();
  });

  it('4. Title, excerpt, content, and image metadata persist in autosave payload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Enter post title'), {
      target: { value: 'Complete Dental Veneers Guide' },
    });
    fireEvent.change(screen.getByPlaceholderText('Brief summary of the post'), {
      target: { value: 'An authoritative clinical guide for patients.' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://example.com/image.jpg'), {
      target: { value: 'https://example.com/veneers.webp' },
    });
    fireEvent.change(screen.getByTestId('rich-text-editor'), {
      target: { value: '<p>Comprehensive clinical overview of porcelain veneers.</p>' },
    });

    await act(async () => {
      vi.advanceTimersByTime(2100);
    });

    const calls = mockApiClient.mock.calls.filter((c: any) => c[0] === '/api/v1/blog/autosave');
    expect(calls.length).toBeGreaterThan(0);
    const lastCallData = calls[calls.length - 1][1].data;
    expect(lastCallData.title).toBe('Complete Dental Veneers Guide');
    expect(lastCallData.excerpt).toBe('An authoritative clinical guide for patients.');
    expect(lastCallData.coverImage).toBe('https://example.com/veneers.webp');
    expect(lastCallData.content).toContain('Comprehensive clinical overview');
    vi.useRealTimers();
  });

  it('5 & 6. AI-generated text and image are automatically persisted to backend draft immediately', async () => {
    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    // Open AI Modal
    const aiButton = screen.getByRole('button', { name: /Generate with AI/i });
    fireEvent.click(aiButton);
    expect(screen.getByText(/Article & Content Generator/i)).toBeInTheDocument();

    mockApiClient.mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/blog/generate') {
        return {
          content: {
            title: 'AI Generated Implant Protocol',
            metaDescription: 'AI generated excerpt regarding implantology.',
            body: '## AI Headings\n\nFull generated clinical body.',
          },
          image: null,
        };
      }
      if (url === '/api/v1/blog/autosave') {
        return {
          id: 'draft-ai-persisted-123',
          title: opts.data?.title || 'AI Generated Implant Protocol',
          status: 'DRAFT',
          updatedAt: new Date().toISOString(),
        };
      }
      return {};
    });

    const topicInput = screen.getByPlaceholderText(/e\.g\. The Ultimate Guide/i);
    fireEvent.change(topicInput, { target: { value: 'Implant Protocol' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Generate Content/i }));
    });

    await waitFor(() => {
      const autosaveCalls = mockApiClient.mock.calls.filter((c: any) => c[0] === '/api/v1/blog/autosave');
      expect(autosaveCalls.length).toBeGreaterThan(0);
      const titles = autosaveCalls.map((c: any) => c[1].data.title);
      expect(titles).toContain('AI Generated Implant Protocol');
    });
  });

  it('7. Successful text generation persists independently without image generator dependency', async () => {
    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    const aiButton = screen.getByRole('button', { name: /Generate with AI/i });
    fireEvent.click(aiButton);

    mockApiClient.mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/blog/generate') {
        return {
          content: {
            title: 'Implant Mastery without Image',
            metaDescription: 'Meta text survived.',
            body: 'Body text persisted safely.',
          },
          image: null,
        };
      }
      if (url === '/api/v1/blog/autosave') {
        return {
          id: 'draft-ai-text-only',
          title: opts.data?.title || 'Implant Mastery without Image',
          status: 'DRAFT',
          updatedAt: new Date().toISOString(),
        };
      }
      return {};
    });

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. The Ultimate Guide/i), {
      target: { value: 'Implant Mastery' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Generate Content/i }));
    });

    await waitFor(() => {
      const autosaveCalls = mockApiClient.mock.calls.filter((c: any) => c[0] === '/api/v1/blog/autosave');
      expect(autosaveCalls.length).toBeGreaterThan(0);
      const textSaved = autosaveCalls.some((c: any) => c[1].data.title === 'Implant Mastery without Image');
      expect(textSaved).toBe(true);
    });
  });

  it('8 & 9. Draft recovery banner displays active unfinished draft and restores without re-invoking AI', async () => {
    // Record an active interrupted session from an unexpected browser close (unpersisted, no server UUID yet)
    draftStorageModule.recordActiveEditingSession(mockUser.id, null, {
      title: 'Unfinished Root Canal Guide',
      excerpt: 'Saved previously',
      content: '<p>Previously persisted draft body</p>',
      coverImage: 'https://example.com/root.webp',
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    // Verify recovery banner appears
    await waitFor(() => {
      expect(screen.getByText(/Unfinished Draft Found/i)).toBeInTheDocument();
      expect(screen.getByText(/"Unfinished Root Canal Guide" was automatically saved/i)).toBeInTheDocument();
    });

    // Click Resume Draft
    fireEvent.click(screen.getByRole('button', { name: /Resume Draft/i }));

    expect((screen.getByPlaceholderText('Enter post title') as HTMLInputElement).value).toBe(
      'Unfinished Root Canal Guide'
    );
    expect((screen.getByPlaceholderText('Brief summary of the post') as HTMLTextAreaElement).value).toBe(
      'Saved previously'
    );

    // AI generation endpoint should NEVER be called on restore
    const aiCalls = mockApiClient.mock.calls.filter((c: any) => c[0].includes('/generate'));
    expect(aiCalls.length).toBe(0);
  });

  it('Test D: Manually saved draft does NOT trigger Unfinished Draft Found popup upon reopening', async () => {
    // User wrote a draft and clicked Save Draft
    draftStorageModule.markSessionCleanlySaved(mockUser.id, 'saved-draft-123');

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    // Give component time to check
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100));
    });

    // Confirmation: NO recovery popup appears
    expect(screen.queryByText(/Unfinished Draft Found/i)).not.toBeInTheDocument();
  });

  it('Test D (Part 2): Clicking Start Fresh dismisses popup without deleting draft record', async () => {
    draftStorageModule.recordActiveEditingSession(mockUser.id, null, {
      title: 'Interrupted Post',
      content: '<p>Some content</p>',
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Unfinished Draft Found/i)).toBeInTheDocument();
    });

    // Click Start Fresh
    fireEvent.click(screen.getByRole('button', { name: /Start Fresh/i }));

    // Banner is dismissed
    expect(screen.queryByText(/Unfinished Draft Found/i)).not.toBeInTheDocument();

    // Editor is clean
    expect((screen.getByPlaceholderText('Enter post title') as HTMLInputElement).value).toBe('');

    // Reopening does not show popup again for dismissed draft
    const sessionAfter = draftStorageModule.getActiveInterruptedSession(mockUser.id);
    expect(sessionAfter).toBeNull();
  });

  it('Test E: Stale persisted draft with canonical UUID (Root Canal scenario) does NOT trigger Unfinished Draft Found banner on /staff/blog/new', async () => {
    // Record a session that has already been persisted to PostgreSQL with a canonical Blog UUID
    draftStorageModule.recordActiveEditingSession(mockUser.id, 'e14569bb-f674-476d-a125-30c20b83a875', {
      title: 'Root Canal Therapy: Preserving Your Natural Smile at Kush Dental',
      content: '<p>Complete preserved guide to root canals</p>',
      isServerPersisted: true,
      serverUpdatedAt: new Date().toISOString(),
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    // Give component time to check
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100));
    });

    // Confirmation: NO recovery popup appears for already persisted canonical draft
    expect(screen.queryByText(/Unfinished Draft Found/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Root Canal Therapy/i)).not.toBeInTheDocument();

    // Editor is clean and ready for a fresh new post
    expect((screen.getByPlaceholderText('Enter post title') as HTMLInputElement).value).toBe('');
  });

  it('Test F: Initial autosave on /staff/blog/new clears new draft buffer and does not appear on /staff/blog/new after navigation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    const titleInput = screen.getByPlaceholderText('Enter post title');
    fireEvent.change(titleInput, { target: { value: 'Newly Autosaved Article' } });

    // Advance timers past debounce
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });

    const calls = mockApiClient.mock.calls.filter((c: any) => c[0] === '/api/v1/blog/autosave');
    expect(calls.length).toBeGreaterThan(0);

    // Verify session in draftStorage is marked cleanly saved
    const session = draftStorageModule.getActiveInterruptedSession(mockUser.id);
    expect(session).toBeNull();
    vi.useRealTimers();
  });

  it('Test G: Independent drafts maintain isolated recovery storage without clobbering one another', () => {
    draftStorageModule.saveLocalDraft(mockUser.id, 'draft-uuid-1', {
      title: 'Draft One Title',
      content: '<p>Draft one content</p>',
    });
    draftStorageModule.saveLocalDraft(mockUser.id, 'draft-uuid-2', {
      title: 'Draft Two Title',
      content: '<p>Draft two content</p>',
    });

    const draft1 = draftStorageModule.getLocalDraft(mockUser.id, 'draft-uuid-1');
    const draft2 = draftStorageModule.getLocalDraft(mockUser.id, 'draft-uuid-2');

    expect(draft1?.title).toBe('Draft One Title');
    expect(draft2?.title).toBe('Draft Two Title');

    // Starting or clearing a new draft does not erase existing drafts
    draftStorageModule.clearNewDraftRecovery(mockUser.id);
    expect(draftStorageModule.getLocalDraft(mockUser.id, 'draft-uuid-1')?.title).toBe('Draft One Title');
    expect(draftStorageModule.getLocalDraft(mockUser.id, 'draft-uuid-2')?.title).toBe('Draft Two Title');
  });

  it('10. Local recovery restores unsaved changes safely when local copy is newer than server', async () => {
    draftStorageModule.saveLocalDraft(mockUser.id, 'blog-edit-123', {
      title: 'Locally Recovered Newer Title',
      content: '<p>Newer unsaved content from crash</p>',
      localSavedAt: new Date(Date.now()).toISOString(),
      serverUpdatedAt: new Date(Date.now() - 3600000).toISOString(),
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/blog-edit-123/edit']}>
        <Routes>
          <Route path="/staff/blog/:id/edit" element={<BlogEdit />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Unsaved Local Changes Detected/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Restore Changes/i }));

    expect((screen.getByPlaceholderText('Enter post title') as HTMLInputElement).value).toBe(
      'Locally Recovered Newer Title'
    );
  });

  it('11. Offline changes are stored locally and status indicates offline', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    // Simulate going offline
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    window.dispatchEvent(new Event('offline'));

    fireEvent.change(screen.getByPlaceholderText('Enter post title'), {
      target: { value: 'Offline Composed Article' },
    });

    await act(async () => {
      vi.advanceTimersByTime(2100);
    });

    expect(screen.getByText(/Offline — stored locally/i)).toBeInTheDocument();

    const local = draftStorageModule.getLocalDraft(mockUser.id, 'new');
    expect(local?.title).toBe('Offline Composed Article');

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    vi.useRealTimers();
  });

  it('12. Failed autosaves display retrying status without losing newer edits', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApiClient.mockImplementation(async (url: string) => {
      if (url === '/api/v1/blog/autosave') {
        throw new Error('500 Server error during autosave');
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Enter post title'), {
      target: { value: 'Resilient Article Editing' },
    });

    await act(async () => {
      vi.advanceTimersByTime(2100);
    });

    expect(screen.getByText(/Save failed — retrying/i)).toBeInTheDocument();

    expect((screen.getByPlaceholderText('Enter post title') as HTMLInputElement).value).toBe(
      'Resilient Article Editing'
    );
    vi.useRealTimers();
  });

  it('14. Manual Save Draft button triggers immediate save and navigation', async () => {
    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
          <Route path="/staff/blog" element={<div data-testid="blog-list-page">Blog List Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Enter post title'), {
      target: { value: 'Immediate Manual Save' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Draft/i }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('blog-list-page')).toBeInTheDocument();
    });
  });

  it('15 & 16. Autosave strictly retains DRAFT status and never publishes post', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let capturedStatus: string | null = null;
    mockApiClient.mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/blog/autosave') {
        capturedStatus = opts?.data?.status || 'DRAFT';
        return {
          id: 'draft-uuid-secure',
          title: opts.data.title,
          status: 'DRAFT',
          updatedAt: new Date().toISOString(),
        };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Enter post title'), {
      target: { value: 'Draft Protection Check' },
    });

    await act(async () => {
      vi.advanceTimersByTime(2100);
    });

    expect(capturedStatus).not.toBe('PUBLISHED');
    vi.useRealTimers();
  });

  it('17. Page unload / hide flushes keepalive fetch with Bearer auth token and CSRF header', async () => {
    const fetchSpy = vi.spyOn(window, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    vi.spyOn(apiClientModule, 'getAccessToken').mockReturnValue('test-bearer-token-xyz');
    document.cookie = 'csrf_token=test-csrf-token-123';

    render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Enter post title'), {
      target: { value: 'Accidentally Closed Tab Guide' },
    });

    // Simulate pagehide event (accidental tab close or refresh)
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });

    expect(fetchSpy).toHaveBeenCalled();
    const [calledUrl, calledOpts] = fetchSpy.mock.calls[0];
    const opts = calledOpts as any;
    expect(calledUrl.toString()).toContain('/api/v1/blog/autosave');
    expect(opts?.keepalive).toBe(true);
    expect(opts?.headers?.['Authorization']).toBe('Bearer test-bearer-token-xyz');
    expect(opts?.headers?.['X-CSRF-Token']).toBe('test-csrf-token-123');

    const bodyObj = JSON.parse(opts?.body as string);
    expect(bodyObj.title).toBe('Accidentally Closed Tab Guide');
  });

  it('18. Component unmount (SPA route change to /staff/blog) immediately flushes unpersisted draft edits', async () => {
    const fetchSpy = vi.spyOn(window, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    vi.spyOn(apiClientModule, 'getAccessToken').mockReturnValue('test-auth-token-unmount');

    const { unmount } = render(
      <MemoryRouter initialEntries={['/staff/blog/new']}>
        <Routes>
          <Route path="/staff/blog/new" element={<BlogCreate />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Enter post title'), {
      target: { value: 'In-flight navigation draft' },
    });

    // Unmount simulating navigation to BlogList
    act(() => {
      unmount();
    });

    expect(fetchSpy).toHaveBeenCalled();
    const opts = fetchSpy.mock.calls[0][1] as any;
    const bodyObj = JSON.parse(opts?.body as string);
    expect(bodyObj.title).toBe('In-flight navigation draft');
    expect(opts?.headers?.['Authorization']).toBe('Bearer test-auth-token-unmount');
  });
});
