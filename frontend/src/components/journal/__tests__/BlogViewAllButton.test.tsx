import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, useSearchParams } from 'react-router-dom';

class IntersectionObserverMock {
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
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

// Mock GSAP hooks
vi.mock('../../../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
  useGsapStagger: vi.fn(),
}));

import { BlogList } from '../BlogList';

const mockPosts = [
  {
    id: 'post-1',
    title: 'Complete Guide to Dental Braces: Types, Benefits, and Care',
    slug: 'complete-guide-to-dental-braces',
    excerpt: 'Wondering if dental braces are right for you? Explore types, benefits, and orthodontic care options.',
    coverImage: 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=800',
    category: 'Orthodontics',
    publishedAt: '2026-10-18T07:25:21.524000Z',
    author: 'Dr. Amit Kumar',
    authorRole: 'Clinic'
  },
  {
    id: 'post-2',
    title: 'Daily Habits for Cleaning and Maintaining Healthy Teeth',
    slug: 'daily-habits-for-cleaning-and-maintaining-healthy-teeth',
    excerpt: 'Discover essential daily habits for cleaning and maintaining healthy teeth.',
    coverImage: 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=800',
    category: 'Preventive Care',
    publishedAt: '2026-10-15T13:35:40.231000Z',
    author: 'Dr. Amit Kumar',
    authorRole: 'Clinic'
  },
  {
    id: 'post-3',
    title: 'Understanding Dental Implants: Your Comprehensive Guide to a Permanent Smile',
    slug: 'understanding-dental-implants-guide',
    excerpt: 'Discover everything you need to know about dental implants. Restore your smile permanently.',
    coverImage: 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=800',
    category: 'Implantology',
    publishedAt: '2026-10-13T22:02:45.403000Z',
    author: 'Dr. Amit Kumar',
    authorRole: 'Clinic'
  }
];

describe('Blog "View All" Button & Filter Navigation', () => {
  let scrollIntoViewMock: any;

  beforeEach(() => {
    scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;
  });

  it('1. displays the exact total publication count in the View All count badge', () => {
    render(
      <MemoryRouter>
        <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={mockPosts} />
      </MemoryRouter>
    );

    const viewAllBtn = screen.getByTestId('blog-view-all-btn');
    expect(viewAllBtn).toBeInTheDocument();
    expect(viewAllBtn).toHaveTextContent(/view all/i);

    const countBadge = screen.getByTestId('blog-view-all-count');
    expect(countBadge).toHaveTextContent('3');
  });

  it('2. dynamically updates the count badge when blogPosts count changes', () => {
    const twoPosts = mockPosts.slice(0, 2);
    render(
      <MemoryRouter>
        <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={twoPosts} />
      </MemoryRouter>
    );

    const countBadge = screen.getByTestId('blog-view-all-count');
    expect(countBadge).toHaveTextContent('2');
  });

  it('3. clicking View All resets active search query and scrolls to publications section', () => {
    const setSearchQueryMock = vi.fn();

    render(
      <MemoryRouter initialEntries={['/blog']}>
        <BlogList 
          searchQuery="braces" 
          setSearchQuery={setSearchQueryMock} 
          blogPosts={mockPosts} 
        />
      </MemoryRouter>
    );

    const viewAllBtn = screen.getByTestId('blog-view-all-btn');
    fireEvent.click(viewAllBtn);

    // Verifies search query is reset to empty string
    expect(setSearchQueryMock).toHaveBeenCalledWith('');

    // Verifies smooth scroll was triggered
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth' });
  });

  it('4. clicking View All clears category URL search parameters', () => {
    const searchParamsRef = { current: null as URLSearchParams | null };

    const StateWatcher = () => {
      const [params] = useSearchParams();
      searchParamsRef.current = params;
      return null;
    };

    render(
      <MemoryRouter initialEntries={['/blog?category=Implantology']}>
        <StateWatcher />
        <BlogList 
          searchQuery="" 
          setSearchQuery={vi.fn()} 
          blogPosts={mockPosts} 
        />
      </MemoryRouter>
    );

    expect(searchParamsRef.current?.get('category')).toBe('Implantology');

    const viewAllBtn = screen.getByTestId('blog-view-all-btn');
    fireEvent.click(viewAllBtn);

    // After click, category parameter should be removed
    expect(searchParamsRef.current?.get('category')).toBeNull();
  });

  it('5. preserves accessibility: featured study is post 0 and other publications are in grid without duplication', () => {
    render(
      <MemoryRouter>
        <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={mockPosts} />
      </MemoryRouter>
    );

    // Featured study
    expect(screen.getByText(/featured study/i)).toBeInTheDocument();
    expect(screen.getByText(mockPosts[0].title)).toBeInTheDocument();

    // Publications heading
    expect(screen.getByText(/more clinical publications/i)).toBeInTheDocument();
    expect(screen.getByText('2 publications')).toBeInTheDocument();

    // Grid posts: exactly the remaining 2 posts
    expect(screen.getByText(mockPosts[1].title)).toBeInTheDocument();
    expect(screen.getByText(mockPosts[2].title)).toBeInTheDocument();

    // Verify post 0 is NOT duplicated in the grid
    const allTitlesOfPost0 = screen.getAllByText(mockPosts[0].title);
    expect(allTitlesOfPost0.length).toBe(1);
  });

  it('6. dynamically extracts categories from posts and filters accurately', () => {
    render(
      <MemoryRouter initialEntries={['/blog']}>
        <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={mockPosts} />
      </MemoryRouter>
    );

    // Verify all category buttons are rendered
    expect(screen.getByTestId('blog-view-all-btn')).toBeInTheDocument();
    expect(screen.getByTestId('blog-category-orthodontics')).toBeInTheDocument();
    expect(screen.getByTestId('blog-category-preventive-care')).toBeInTheDocument();
    expect(screen.getByTestId('blog-category-implantology')).toBeInTheDocument();

    // Click Orthodontics
    fireEvent.click(screen.getByTestId('blog-category-orthodontics'));

    // Featured post should be Orthodontics post
    expect(screen.getByText(mockPosts[0].title)).toBeInTheDocument();

    // Now click View All to restore full listing
    fireEvent.click(screen.getByTestId('blog-view-all-btn'));
    expect(screen.getByText(mockPosts[0].title)).toBeInTheDocument();
    expect(screen.getByText(mockPosts[1].title)).toBeInTheDocument();
    expect(screen.getByText(mockPosts[2].title)).toBeInTheDocument();
  });

  it('7. displays loading skeleton when isLoading is true and blogPosts is empty', () => {
    render(
      <MemoryRouter>
        <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={[]} isLoading={true} />
      </MemoryRouter>
    );

    expect(screen.getByTestId('blog-loading-skeleton')).toBeInTheDocument();
    expect(screen.queryByText(/no matching articles found/i)).not.toBeInTheDocument();
  });

  it('8. displays honest empty state when isLoading is false and no articles match', () => {
    render(
      <MemoryRouter>
        <BlogList searchQuery="xyznonexistent" setSearchQuery={vi.fn()} blogPosts={mockPosts} isLoading={false} />
      </MemoryRouter>
    );

    expect(screen.getByText(/no matching articles found/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /view all clinical articles/i })).toBeInTheDocument();
  });
});
