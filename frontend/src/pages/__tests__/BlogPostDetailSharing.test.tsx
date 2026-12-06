import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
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
  id: 'post-1',
  title: 'Daily Habits for Cleaning and Maintaining Healthy Teeth',
  slug: 'daily-habits-for-cleaning-and-maintaining-healthy-teeth',
  excerpt: 'Essential daily oral hygiene guide.',
  content: 'Proper daily brushing and flossing techniques...',
  coverImage: 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95',
  publishedAt: '2026-10-15T00:00:00Z',
  status: 'PUBLISHED'
};

describe('BlogPostDetail - Cross-Platform Sharing and Copy Link', () => {
  const originalClipboard = navigator.clipboard;
  const originalShare = navigator.share;
  const originalPrompt = window.prompt;
  const originalIsSecureContext = window.isSecureContext;

  beforeEach(() => {
    vi.restoreAllMocks();
    document.title = '';
    window.scrollTo = vi.fn();
    Object.defineProperty(window, 'isSecureContext', { value: true, writable: true, configurable: true });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'clipboard', {
      value: originalClipboard,
      writable: true,
      configurable: true
    });
    Object.defineProperty(navigator, 'share', {
      value: originalShare,
      writable: true,
      configurable: true
    });
    Object.defineProperty(window, 'isSecureContext', {
      value: originalIsSecureContext,
      writable: true,
      configurable: true
    });
    window.prompt = originalPrompt;
  });

  it('invokes native navigator.share on devices where Web Share API is available', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {
      value: shareMock,
      writable: true,
      configurable: true
    });

    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce(mockPost);

    render(
      <MemoryRouter initialEntries={['/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    const shareBtn = await screen.findByRole('button', { name: /share article/i });
    expect(shareBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(shareBtn);
    });

    expect(shareMock).toHaveBeenCalledWith({
      title: 'Daily Habits for Cleaning and Maintaining Healthy Teeth',
      text: 'Read this article from Kush Dental:',
      url: 'https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth'
    });

    // Fallback popover should NOT open when native share succeeded
    expect(screen.queryByRole('dialog', { name: /share this article/i })).not.toBeInTheDocument();
  });

  it('silently handles AbortError when user cancels native share dialog', async () => {
    const abortErr = new Error('Share canceled');
    abortErr.name = 'AbortError';
    const shareMock = vi.fn().mockRejectedValue(abortErr);
    Object.defineProperty(navigator, 'share', {
      value: shareMock,
      writable: true,
      configurable: true
    });

    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce(mockPost);

    render(
      <MemoryRouter initialEntries={['/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    const shareBtn = await screen.findByRole('button', { name: /share article/i });

    await act(async () => {
      fireEvent.click(shareBtn);
    });

    expect(shareMock).toHaveBeenCalled();
    // No error rendered and no popover forced open
    expect(screen.queryByRole('dialog', { name: /share this article/i })).not.toBeInTheDocument();
  });

  it('opens accessible fallback share popover when Web Share API is unavailable', async () => {
    // Explicitly delete navigator.share to simulate desktop browser without Web Share
    Object.defineProperty(navigator, 'share', {
      value: undefined,
      writable: true,
      configurable: true
    });

    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce(mockPost);

    render(
      <MemoryRouter initialEntries={['/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    const shareBtn = await screen.findByRole('button', { name: /share article/i });
    expect(shareBtn).toHaveAttribute('aria-expanded', 'false');

    await act(async () => {
      fireEvent.click(shareBtn);
    });

    expect(shareBtn).toHaveAttribute('aria-expanded', 'true');
    const popover = screen.getByRole('dialog', { name: /share this article/i });
    expect(popover).toBeInTheDocument();

    // 1. WhatsApp link
    const waLink = screen.getByRole('link', { name: /share on whatsapp/i });
    expect(waLink).toBeInTheDocument();
    expect(waLink).toHaveAttribute('href');
    expect(waLink.getAttribute('href')).toContain('api.whatsapp.com/send?text=');
    expect(waLink.getAttribute('href')).toContain(encodeURIComponent('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth'));

    // 2. Facebook link
    const fbLink = screen.getByRole('link', { name: /share on facebook/i });
    expect(fbLink).toBeInTheDocument();
    expect(fbLink.getAttribute('href')).toBe(
      'https://www.facebook.com/sharer/sharer.php?u=' +
      encodeURIComponent('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth')
    );

    // 3. X (Twitter) link
    const xLink = screen.getByRole('link', { name: /share on x/i });
    expect(xLink).toBeInTheDocument();
    expect(xLink.getAttribute('href')).toContain('https://twitter.com/intent/tweet?');
    expect(xLink.getAttribute('href')).toContain(encodeURIComponent('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth'));

    // 4. LinkedIn link
    const liLink = screen.getByRole('link', { name: /share on linkedin/i });
    expect(liLink).toBeInTheDocument();
    expect(liLink.getAttribute('href')).toBe(
      'https://www.linkedin.com/sharing/share-offsite/?url=' +
      encodeURIComponent('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth')
    );

    // 5. Email link
    const emailLink = screen.getByRole('link', { name: /share via email/i });
    expect(emailLink).toBeInTheDocument();
    expect(emailLink.getAttribute('href')).toContain('mailto:?subject=');
    expect(emailLink.getAttribute('href')).toContain(encodeURIComponent('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth'));

    // 6. Direct selectable URL input box
    const urlInput = screen.getByLabelText(/direct article link/i);
    expect(urlInput).toBeInTheDocument();
    expect(urlInput).toHaveValue('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth');
  });

  it('copies link to clipboard from inside the share popover', async () => {
    Object.defineProperty(navigator, 'share', {
      value: undefined,
      writable: true,
      configurable: true
    });
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      writable: true,
      configurable: true
    });

    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce(mockPost);

    render(
      <MemoryRouter initialEntries={['/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    const shareBtn = await screen.findByRole('button', { name: /share article/i });
    await act(async () => {
      fireEvent.click(shareBtn);
    });

    const popoverCopyBtn = screen.getByRole('button', { name: /copy link/i });
    await act(async () => {
      fireEvent.click(popoverCopyBtn);
    });

    expect(writeTextMock).toHaveBeenCalledWith('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth');
    expect(screen.getByText('Copied!')).toBeInTheDocument();
  });

  it('closes share popover when pressing Escape key or clicking close button', async () => {
    Object.defineProperty(navigator, 'share', {
      value: undefined,
      writable: true,
      configurable: true
    });

    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce(mockPost);

    render(
      <MemoryRouter initialEntries={['/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    const shareBtn = await screen.findByRole('button', { name: /share article/i });

    // 1. Open and close via close button
    await act(async () => {
      fireEvent.click(shareBtn);
    });
    expect(screen.getByRole('dialog', { name: /share this article/i })).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /close share options/i });
    await act(async () => {
      fireEvent.click(closeBtn);
    });
    expect(screen.queryByRole('dialog', { name: /share this article/i })).not.toBeInTheDocument();

    // 2. Open and close via Escape key
    await act(async () => {
      fireEvent.click(shareBtn);
    });
    expect(screen.getByRole('dialog', { name: /share this article/i })).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(screen.queryByRole('dialog', { name: /share this article/i })).not.toBeInTheDocument();
  });

  it('existing standalone Copy Link button still copies canonical URL properly', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      writable: true,
      configurable: true
    });

    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValueOnce(mockPost);

    render(
      <MemoryRouter initialEntries={['/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostDetail />} />
        </Routes>
      </MemoryRouter>
    );

    const standaloneCopyBtn = await screen.findByTitle('Copy Article Link');
    await act(async () => {
      fireEvent.click(standaloneCopyBtn);
    });

    expect(writeTextMock).toHaveBeenCalledWith('https://kushdental.in/blog/daily-habits-for-cleaning-and-maintaining-healthy-teeth');
    expect(await screen.findByText('Copied!')).toBeInTheDocument();
  });
});

