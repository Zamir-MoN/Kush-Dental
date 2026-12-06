import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Blog } from '../Blog';
import { apiClient } from '../../lib/apiClient';
import { getStickyHeaderScrollOffset, scrollToBlogArticleCard } from '../../lib/blogSearch';
import * as SmoothScrollModule from '../../components/ui/SmoothScroll';

class IntersectionObserverMock {
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
  takeRecords = () => [];
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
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

vi.mock('../../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
  useGsapStagger: vi.fn(),
}));

vi.mock('../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

vi.mock('framer-motion', async () => {
  const actual = await vi.importActual<typeof import('framer-motion')>('framer-motion');
  return {
    ...actual,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});

const mockBlogPosts = [
  {
    id: 'c604a0c4-6391-4c4a-b6ac-542f4457ccf9',
    title: 'How to Prevent Cavities: A Comprehensive Guide to Long-Term Oral Health',
    slug: 'how-to-prevent-cavities-guide',
    excerpt: 'Daily enamel care, fluoride, and routine cleanings to prevent cavities.',
    category: 'Patient Education',
    publishedAt: '2026-11-20T09:00:00Z',
    author: 'Dr. Amit Kumar',
    authorRole: 'Chief Dental Surgeon',
  },
  {
    id: '8a19477c-7b25-4d39-b7b4-f021865c57c9',
    title: 'The Foundation of a Lifetime: A Clinical Guide to Maintaining a Healthy Smile',
    slug: 'foundation-of-a-lifetime-healthy-smile',
    excerpt: 'Long-term preventive checkups and gum wellness fundamentals.',
    category: 'Preventive Care',
    publishedAt: '2026-11-18T09:00:00Z',
    author: 'Dr. Amit Kumar',
    authorRole: 'Chief Dental Surgeon',
  },
  {
    id: 'implant-guide-003',
    title: 'Modern Dental Implants and Gum Care Guide',
    slug: 'modern-dental-implants-gum-care',
    excerpt: 'Comprehensive implant restoration planning with long-term enamel protection.',
    category: 'Implantology',
    publishedAt: '2026-11-15T09:00:00Z',
    author: 'Dr. Amit Kumar',
    authorRole: 'Chief Dental Surgeon',
  },
];

const LocationDisplay = () => {
  const loc = useLocation();
  return <div data-testid="current-location">{`${loc.pathname}${loc.search}`}</div>;
};

const renderBlogPage = (initialEntry = '/blog') => {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocationDisplay />
      <Routes>
        <Route path="/blog" element={<Blog />} />
        <Route
          path="/blog/:slug"
          element={<div data-testid="article-detail-page">Article Detail Page</div>}
        />
      </Routes>
    </MemoryRouter>
  );
};

describe('Blog Search Enter-to-Scroll Feature (/blog)', () => {
  let scrollIntoViewMock: ReturnType<typeof vi.fn>;
  const origScrollIntoView = Element.prototype.scrollIntoView;
  const origInnerWidth = window.innerWidth;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient).mockResolvedValue(mockBlogPosts);
    scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock as any;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = origScrollIntoView;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth });
    vi.restoreAllMocks();
  });

  it('1. Typing a query filters articles dynamically and updates match counter', async () => {
    renderBlogPage();
    await screen.findByText(/How to Prevent Cavities/i);

    const searchInput = screen.getByRole('textbox', {
      name: /Search dental topics, treatments, or questions/i,
    });
    fireEvent.change(searchInput, { target: { value: 'Cavities' } });

    expect(screen.getByText(/How to Prevent Cavities/i)).toBeInTheDocument();
    expect(screen.queryByText(/The Foundation of a Lifetime/i)).not.toBeInTheDocument();
    expect(screen.getByText(/1 articles found/i)).toBeInTheDocument();
  });

  it('2-4. Pressing Enter prevents form submit/reload, scrolls smoothly to first matching article, and stays on /blog', async () => {
    renderBlogPage();
    await screen.findByText(/How to Prevent Cavities/i);

    const searchInput = screen.getByRole('textbox', {
      name: /Search dental topics, treatments, or questions/i,
    });
    fireEvent.change(searchInput, { target: { value: 'Cavities' } });

    const keyDownEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    const dispatchedNotCanceled = searchInput.dispatchEvent(keyDownEvent);
    expect(dispatchedNotCanceled).toBe(false);
    expect(keyDownEvent.defaultPrevented).toBe(true);

    // Explicitly verify form submit is also prevented and triggers at most once per action
    const searchForm = screen.getByRole('search');
    const submitNotCanceled = fireEvent.submit(searchForm);
    expect(submitNotCanceled).toBe(false);

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    const scrolledElement = scrollIntoViewMock.mock.instances[0] as HTMLElement;
    expect(scrolledElement).toHaveAttribute(
      'data-blog-post-id',
      'c604a0c4-6391-4c4a-b6ac-542f4457ccf9'
    );
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
    });

    // Remains on /blog and never navigates to detail page
    expect(screen.getByTestId('current-location')).toHaveTextContent('/blog');
    expect(screen.queryByTestId('article-detail-page')).not.toBeInTheDocument();
  });

  it('5. Multiple matching results select and scroll to the first article in current filtered order', async () => {
    renderBlogPage();
    await screen.findByText(/How to Prevent Cavities/i);

    const searchInput = screen.getByRole('textbox', {
      name: /Search dental topics, treatments, or questions/i,
    });
    // Matches posts #2 ("Guide ... Healthy Smile") and #3 ("Guide") AND #1 ("Comprehensive Guide") -> #1 is first
    fireEvent.change(searchInput, { target: { value: 'Guide' } });
    expect(screen.getByText(/3 articles found/i)).toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    const firstScrolled = scrollIntoViewMock.mock.instances[0] as HTMLElement;
    expect(firstScrolled).toHaveAttribute(
      'data-blog-post-id',
      'c604a0c4-6391-4c4a-b6ac-542f4457ccf9'
    );

    // Remaining grid cards must also expose stable identifiers and sticky header scroll margin
    const foundationCard = document.querySelector<HTMLElement>(
      '[data-blog-post-id="8a19477c-7b25-4d39-b7b4-f021865c57c9"]'
    );
    expect(foundationCard).not.toBeNull();
    expect(foundationCard?.className).toContain('scroll-mt-28');
    expect(foundationCard?.className).toContain('sm:scroll-mt-32');

    // Held key auto-repeat must not trigger duplicate scroll calls
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter', repeat: true });
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

    // Narrow to "Clinical Guide" vs "Gum" -> matches post #2 & #3 -> post #2 is first
    scrollIntoViewMock.mockClear();
    fireEvent.change(searchInput, { target: { value: 'gum' } });
    expect(screen.getByText(/2 articles found/i)).toBeInTheDocument();
    // Advance past 80ms dedupe guard cleanly by resetting perf timer mock or waiting 90ms
    await new Promise((r) => setTimeout(r, 90));
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    const gumFirstScrolled = scrollIntoViewMock.mock.instances[0] as HTMLElement;
    expect(gumFirstScrolled).toHaveAttribute(
      'data-blog-post-id',
      '8a19477c-7b25-4d39-b7b4-f021865c57c9'
    );
  });

  it('6. Zero results or blank query on Enter do not scroll and keep empty state intact', async () => {
    renderBlogPage();
    await screen.findByText(/How to Prevent Cavities/i);

    const searchInput = screen.getByRole('textbox', {
      name: /Search dental topics, treatments, or questions/i,
    });

    // Empty query Enter should not scroll
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });
    expect(scrollIntoViewMock).not.toHaveBeenCalled();

    // Non-matching query
    fireEvent.change(searchInput, { target: { value: 'orthognathicnonexistent' } });
    expect(screen.getByText(/No Matching Articles Found/i)).toBeInTheDocument();
    expect(screen.getByText(/0 articles found/i)).toBeInTheDocument();

    await new Promise((r) => setTimeout(r, 90));
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('current-location')).toHaveTextContent('/blog');
  });

  it('7. Category filters and search work together for count and Enter-to-scroll target', async () => {
    renderBlogPage();
    await screen.findByText(/How to Prevent Cavities/i);

    // Select Implantology category
    fireEvent.click(screen.getByTestId('blog-category-implantology'));
    expect(screen.getByTestId('current-location')).toHaveTextContent('/blog?category=Implantology');

    const searchInput = screen.getByRole('textbox', {
      name: /Search dental topics, treatments, or questions/i,
    });

    // Query matching only "Patient Education" post should report 0 in Implantology and not scroll
    fireEvent.change(searchInput, { target: { value: 'Cavities' } });
    expect(screen.getByText(/0 articles found/i)).toBeInTheDocument();
    expect(screen.getByText(/No Matching Articles Found/i)).toBeInTheDocument();
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });
    expect(scrollIntoViewMock).not.toHaveBeenCalled();

    // Query matching Implantology post scrolls directly to implant-guide-003
    fireEvent.change(searchInput, { target: { value: 'gum' } });
    expect(screen.getByText(/1 articles found/i)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 90));
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    const targetCard = scrollIntoViewMock.mock.instances[0] as HTMLElement;
    expect(targetCard).toHaveAttribute('data-blog-post-id', 'implant-guide-003');
  });

  it('8. Sticky header offset and scroll-margin-top prevent header from covering target article', async () => {
    const header = document.createElement('header');
    header.getBoundingClientRect = () =>
      ({ bottom: 84, top: 0, left: 0, right: 1280, width: 1280, height: 84, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    document.body.appendChild(header);

    try {
      expect(getStickyHeaderScrollOffset()).toBe(104);

      const lenisMock = {
        resize: vi.fn(),
        scrollTo: vi.fn(),
      } as any;
      vi.spyOn(SmoothScrollModule, 'useLenis').mockReturnValue({
        lenis: lenisMock,
        scrollTo: vi.fn(),
        scrollToContact: vi.fn(),
      });

      renderBlogPage();
      await screen.findByText(/How to Prevent Cavities/i);

      const featuredCard = screen.getByTestId('blog-article-card-featured');
      expect(featuredCard.className).toContain('scroll-mt-28');
      expect(featuredCard.className).toContain('sm:scroll-mt-32');

      const searchInput = screen.getByRole('textbox', {
        name: /Search dental topics, treatments, or questions/i,
      });
      fireEvent.change(searchInput, { target: { value: 'Cavities' } });
      fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

      expect(lenisMock.resize).toHaveBeenCalledTimes(1);
      expect(lenisMock.scrollTo).toHaveBeenCalledTimes(1);
      expect(lenisMock.scrollTo).toHaveBeenCalledWith(
        featuredCard,
        expect.objectContaining({
          offset: -104,
          force: true,
        })
      );
    } finally {
      document.body.removeChild(header);
    }
  });

  it('9. Mobile viewport uses smooth scrollIntoView with scroll-mt clearance and working input', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    expect(getStickyHeaderScrollOffset()).toBe(96);

    renderBlogPage();
    await screen.findByText(/How to Prevent Cavities/i);

    const searchInput = screen.getByRole('textbox', {
      name: /Search dental topics, treatments, or questions/i,
    });
    expect(searchInput).toHaveAttribute('enterkeyhint', 'search');

    fireEvent.change(searchInput, { target: { value: 'Cavities' } });
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
    });

    const el = document.createElement('div');
    el.scrollIntoView = scrollIntoViewMock as any;
    scrollToBlogArticleCard(el, null);
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);
  });

  it('10. Clicking READ STUDY after filtering and pressing Enter navigates to the article detail page', async () => {
    renderBlogPage();
    await screen.findByText(/How to Prevent Cavities/i);

    const searchInput = screen.getByRole('textbox', {
      name: /Search dental topics, treatments, or questions/i,
    });
    fireEvent.change(searchInput, { target: { value: 'Cavities' } });
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

    expect(screen.getByTestId('current-location')).toHaveTextContent('/blog');

    const readStudyLink = screen.getByTestId('blog-read-study-link');
    expect(readStudyLink).toHaveAttribute('href', '/blog/how-to-prevent-cavities-guide');
    fireEvent.click(readStudyLink);

    await waitFor(() => {
      expect(screen.getByTestId('article-detail-page')).toBeInTheDocument();
      expect(screen.getByTestId('current-location')).toHaveTextContent(
        '/blog/how-to-prevent-cavities-guide'
      );
    });
  });
});
