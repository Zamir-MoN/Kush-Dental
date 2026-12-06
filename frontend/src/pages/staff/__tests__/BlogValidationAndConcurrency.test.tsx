import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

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

import { BlogCreate } from '../BlogCreate';
import { BlogEdit } from '../BlogEdit';
import { BlogList } from '../BlogList';
import { SchedulePublishModal } from '../../../components/journal/SchedulePublishModal';
import * as apiClientModule from '../../../lib/apiClient';
import * as authContextModule from '../../../context/AuthContext';
import * as dialogContextModule from '../../../context/DialogContext';
import * as draftStorageModule from '../../../lib/draftStorage';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../context/DialogContext', () => ({
  useConfirm: vi.fn(),
}));

vi.mock('../../../lib/draftStorage', () => ({
  getActiveInterruptedSession: vi.fn(),
  markSessionCleanlySaved: vi.fn(),
  dismissActiveSession: vi.fn(),
  getLocalDraft: vi.fn(),
  clearLocalDraft: vi.fn(),
  hasNewerLocalDraft: vi.fn(),
}));

// Mock RichTextEditor
vi.mock('../../../components/journal/RichTextEditor', () => ({
  RichTextEditor: ({ content, onChange }: any) => (
    <textarea
      data-testid="mock-rich-editor"
      value={content}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

// Mock Autosave hook
vi.mock('../../../hooks/useBlogAutosave', () => ({
  useBlogAutosave: () => ({
    draftId: 'test-draft-uuid',
    setDraftId: vi.fn(),
    status: 'idle',
    lastSavedAt: null,
    saveNow: vi.fn().mockResolvedValue('test-draft-uuid'),
    markRecovered: vi.fn(),
  }),
}));

describe('Blog Validation & Concurrency Audit (Frontend)', () => {
  const mockConfirm = vi.fn();
  const mockAlert = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    (dialogContextModule.useConfirm as any).mockReturnValue({
      confirm: mockConfirm,
      alert: mockAlert,
    });
    (authContextModule.useAuth as any).mockReturnValue({
      user: { role: 'DOCTOR', id: 'doc-1', email: 'bhdental23@gmail.com' },
    });
    (draftStorageModule.getActiveInterruptedSession as any).mockReturnValue(null);
  });

  afterEach(() => {
    cleanup();
  });

  describe('BlogCreate validation tests', () => {
    it('blocks Publish Now when title is empty', async () => {
      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const publishBtns = screen.getAllByRole('button', { name: /publish now/i });
      fireEvent.click(publishBtns[0]);

      expect(mockAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Validation Error',
          message: expect.stringContaining('title'),
        })
      );
      expect(mockConfirm).not.toHaveBeenCalled();
      expect(apiClientModule.apiClient).not.toHaveBeenCalled();
    });

    it('blocks Publish Now when title is "Untitled Draft"', async () => {
      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title');
      fireEvent.change(titleInput, { target: { value: 'Untitled Draft' } });

      const editor = screen.getByTestId('mock-rich-editor');
      fireEvent.change(editor, { target: { value: '<p>Valid clinical content</p>' } });

      const publishBtns = screen.getAllByRole('button', { name: /publish now/i });
      fireEvent.click(publishBtns[0]);

      expect(mockAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Validation Error',
          message: expect.stringContaining('valid blog title'),
        })
      );
      expect(mockConfirm).not.toHaveBeenCalled();
    });

    it('blocks Publish Now when content has empty HTML tags (<p></p> or <p><br></p>)', async () => {
      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title');
      fireEvent.change(titleInput, { target: { value: 'Valid Title Here' } });

      const editor = screen.getByTestId('mock-rich-editor');
      fireEvent.change(editor, { target: { value: '<p><br></p>' } });

      const publishBtns = screen.getAllByRole('button', { name: /publish now/i });
      fireEvent.click(publishBtns[0]);

      expect(mockAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Validation Error',
          message: expect.stringContaining('content cannot be empty'),
        })
      );
      expect(mockConfirm).not.toHaveBeenCalled();
    });

    it('blocks Schedule Publish when title or content is empty', async () => {
      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const scheduleBtn = screen.getByRole('button', { name: /schedule/i });
      fireEvent.click(scheduleBtn);

      expect(mockAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Validation Error',
          message: expect.stringContaining('title'),
        })
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('preserves form data when validation fails', async () => {
      render(
        <MemoryRouter>
          <BlogCreate />
        </MemoryRouter>
      );

      const titleInput = screen.getByPlaceholderText('Enter post title') as HTMLInputElement;
      fireEvent.change(titleInput, { target: { value: 'My Preserved Draft Title' } });

      const excerptInput = screen.getByPlaceholderText('Brief summary of the post') as HTMLTextAreaElement;
      fireEvent.change(excerptInput, { target: { value: 'My Preserved Excerpt' } });

      // Click publish now with empty content (will fail validation)
      const publishBtns = screen.getAllByRole('button', { name: /publish now/i });
      fireEvent.click(publishBtns[0]);

      expect(mockAlert).toHaveBeenCalled();
      // Form state is preserved
      expect(titleInput.value).toBe('My Preserved Draft Title');
      expect(excerptInput.value).toBe('My Preserved Excerpt');
    });
  });

  describe('BlogEdit validation & error recovery tests', () => {
    it('blocks Publish Now when title or content is empty and preserves edits', async () => {
      (apiClientModule.apiClient as any).mockResolvedValueOnce({
        id: 'edit-blog-1',
        title: 'Initial Blog Title',
        slug: 'initial-blog-title',
        content: '<p>Initial Content</p>',
        excerpt: 'Initial Excerpt',
        status: 'DRAFT',
        coverImage: null,
        scheduledAt: null,
      });

      render(
        <MemoryRouter initialEntries={['/staff/blog/edit-blog-1/edit']}>
          <BlogEdit />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Initial Blog Title')).toBeInTheDocument();
      });

      const titleInput = screen.getByDisplayValue('Initial Blog Title') as HTMLInputElement;
      fireEvent.change(titleInput, { target: { value: '   ' } });

      const publishBtns = screen.getAllByRole('button', { name: /publish now/i });
      fireEvent.click(publishBtns[0]);

      expect(mockAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Validation Error',
          message: expect.stringContaining('valid blog title'),
        })
      );
      expect(mockConfirm).not.toHaveBeenCalled();
      expect(apiClientModule.apiClient).not.toHaveBeenCalledWith(expect.stringContaining('/publish'), expect.anything());
    });

    it('blocks Schedule when content is empty HTML', async () => {
      (apiClientModule.apiClient as any).mockResolvedValueOnce({
        id: 'edit-blog-2',
        title: 'Title Ready',
        slug: 'title-ready',
        content: '<p></p>',
        excerpt: 'Some excerpt',
        status: 'DRAFT',
        coverImage: null,
        scheduledAt: null,
      });

      render(
        <MemoryRouter initialEntries={['/staff/blog/edit-blog-2/edit']}>
          <BlogEdit />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Title Ready')).toBeInTheDocument();
      });

      const scheduleBtn = screen.getByTitle('Schedule Publication');
      fireEvent.click(scheduleBtn);

      expect(mockAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Validation Error',
          message: expect.stringContaining('content cannot be empty'),
        })
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('SchedulePublishModal validation & concurrency tests', () => {
    it('blocks past dates/times in IST and disables the submit button', async () => {
      const mockOnConfirm = vi.fn();
      const mockOnClose = vi.fn();

      render(
        <SchedulePublishModal
          isOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />
      );

      // Set past date (e.g. 2020-01-01 10:00)
      const dateInput = screen.getByLabelText(/date/i);
      const timeInput = screen.getByLabelText(/time/i);

      fireEvent.change(dateInput, { target: { value: '2020-01-01' } });
      fireEvent.change(timeInput, { target: { value: '10:00' } });

      // Check validation banner
      expect(screen.getByText(/selected time is in the past/i)).toBeInTheDocument();

      // Submit button should be disabled
      const submitBtn = screen.getByRole('button', { name: /confirm schedule/i });
      expect(submitBtn).toBeDisabled();

      // Attempting to submit via form does not call onConfirm
      fireEvent.submit(submitBtn.closest('form')!);
      expect(mockOnConfirm).not.toHaveBeenCalled();
    });

    it('enables submit button for valid future date and submits UTC ISO', async () => {
      const mockOnConfirm = vi.fn().mockResolvedValue(undefined);
      const mockOnClose = vi.fn();

      render(
        <SchedulePublishModal
          isOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />
      );

      const dateInput = screen.getByLabelText(/date/i);
      const timeInput = screen.getByLabelText(/time/i);

      // Future date in 2030
      fireEvent.change(dateInput, { target: { value: '2030-12-25' } });
      fireEvent.change(timeInput, { target: { value: '14:30' } });

      expect(screen.getByText(/will publish automatically at/i)).toBeInTheDocument();

      const submitBtn = screen.getByRole('button', { name: /confirm schedule/i });
      expect(submitBtn).not.toBeDisabled();

      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(mockOnConfirm).toHaveBeenCalled();
        // 14:30 IST is 09:00 UTC (14:30 - 5:30)
        const calledArg = mockOnConfirm.mock.calls[0][0];
        expect(calledArg).toContain('2030-12-25T09:00:00');
        expect(mockOnClose).toHaveBeenCalled();
      });
    });
  });

  describe('BlogList concurrency & duplicate click protection', () => {
    it('disables duplicate submission during in-flight action', async () => {
      const mockBlogs = [
        { id: 'blog-123', title: 'Test Concurrency Blog', status: 'DRAFT', createdAt: '2026-11-01T00:00:00Z', publishedAt: null },
      ];

      (apiClientModule.apiClient as any).mockResolvedValueOnce(mockBlogs);
      mockConfirm.mockResolvedValue(true);

      // Long running publish call
      let resolvePublish: any;
      const publishPromise = new Promise((resolve) => {
        resolvePublish = resolve;
      });
      (apiClientModule.apiClient as any).mockImplementation((url: string) => {
        if (url.includes('/publish')) {
          return publishPromise;
        }
        return Promise.resolve([]);
      });

      render(
        <MemoryRouter>
          <BlogList />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Test Concurrency Blog')).toBeInTheDocument();
      });

      const publishBtn = screen.getByTitle('Publish Now');
      fireEvent.click(publishBtn);

      // Modal confirmation accepted
      await waitFor(() => {
        expect(mockConfirm).toHaveBeenCalledTimes(1);
      });

      // While publishing is active, clicking publish or delete again should do nothing
      fireEvent.click(publishBtn);
      expect(mockConfirm).toHaveBeenCalledTimes(1);

      // Finish publish
      resolvePublish({ status: 'PUBLISHED' });
    });
  });
});
