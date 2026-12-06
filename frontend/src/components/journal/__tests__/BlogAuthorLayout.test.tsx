import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  BlogAuthorFooter,
  DEFAULT_AUTHOR_AVATAR,
  DEFAULT_AUTHOR_NAME,
  DEFAULT_AUTHOR_ROLE,
} from '../BlogAuthorFooter';
import { FeaturedPostSpotlight } from '../FeaturedPostSpotlight';
import { BlogList } from '../BlogList';

class IntersectionObserverMock {
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);

// Mock GSAP and hooks
vi.mock('../../../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
  useGsapFade: vi.fn(),
  useGsapStagger: vi.fn(),
}));

describe('Blog Author Profile Standardization across all Blog Cards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sampleFeaturedPost = {
    id: 'feat-1',
    slug: 'daily-habits-healthy-teeth',
    title: 'Daily Habits for Cleaning and Maintaining Healthy Teeth',
    excerpt: 'Discover essential daily habits for cleaning and maintaining healthy teeth.',
    coverImage: 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=800',
    category: 'Article',
    author: 'Dr. Amit Kumar',
    authorRole: 'Clinic',
    authorAvatar: 'https://images.unsplash.com/photo-doctor-amit.jpg',
    publishedAt: '2026-10-15T00:00:00.000Z',
    readTime: '5 min read',
    tags: ['Hygiene', 'Preventive'],
  };

  const sampleRegularPost1 = {
    id: 'reg-1',
    slug: 'understanding-dental-implants',
    title: 'Understanding Dental Implants: Your Comprehensive Guide',
    excerpt: 'Discover everything you need to know about dental implants and permanent restorations.',
    coverImage: 'https://images.unsplash.com/photo-implants.jpg',
    category: 'Implantology',
    author: 'Dr. Michael Chang',
    authorRole: 'Implant Specialist',
    authorAvatar: 'https://images.unsplash.com/photo-doctor-chang.jpg',
    publishedAt: '2026-10-14T00:00:00.000Z',
    readTime: '6 min read',
  };

  const sampleRegularPost2 = {
    id: 'reg-2',
    slug: 'clear-aligners-guide',
    title: 'Clear Aligners: Adult Orthodontic Evolution',
    excerpt: 'Modern discrete orthodontics using biocompatible polymer aligners.',
    coverImage: 'https://images.unsplash.com/photo-aligners.jpg',
    category: 'Orthodontics',
    author: 'Dr. Sarah Jenkins',
    authorRole: 'Orthodontist',
    authorAvatar: 'https://images.unsplash.com/photo-doctor-jenkins.jpg',
    publishedAt: '2026-10-12T00:00:00.000Z',
    readTime: '4 min read',
  };

  describe('Shared BlogAuthorFooter Component', () => {
    it('1 & 2. displays the doctor avatar and author name together in bottom author footer', () => {
      render(
        <MemoryRouter>
          <BlogAuthorFooter post={sampleRegularPost1} />
        </MemoryRouter>
      );

      const footer = screen.getByTestId('blog-author-footer');
      expect(footer).toBeInTheDocument();

      const avatar = screen.getByTestId('blog-author-avatar');
      expect(avatar).toHaveAttribute('src', sampleRegularPost1.authorAvatar);
      expect(avatar).toHaveAttribute('alt', '');

      const authorName = screen.getByTestId('blog-author-name');
      expect(authorName).toHaveTextContent('Dr. Michael Chang');
    });

    it('3. displays the supporting clinic subtitle beneath author name', () => {
      render(
        <MemoryRouter>
          <BlogAuthorFooter post={sampleRegularPost1} />
        </MemoryRouter>
      );

      const role = screen.getByTestId('blog-author-role');
      expect(role).toHaveTextContent('Implant Specialist');
    });

    it('6. keeps the "Read Study" action button functional and linking to the article slug', () => {
      render(
        <MemoryRouter>
          <BlogAuthorFooter post={sampleRegularPost1} />
        </MemoryRouter>
      );

      const readLink = screen.getByTestId('blog-read-study-link');
      expect(readLink).toHaveAttribute('href', '/blog/understanding-dental-implants');
      expect(readLink).toHaveTextContent(/read study/i);
    });

    it('7. renders unique author names and profile avatars across different articles', () => {
      const { unmount } = render(
        <MemoryRouter>
          <BlogAuthorFooter post={sampleRegularPost1} />
        </MemoryRouter>
      );
      expect(screen.getByTestId('blog-author-name')).toHaveTextContent('Dr. Michael Chang');
      expect(screen.getByTestId('blog-author-avatar')).toHaveAttribute('src', sampleRegularPost1.authorAvatar);
      unmount();

      render(
        <MemoryRouter>
          <BlogAuthorFooter post={sampleRegularPost2} />
        </MemoryRouter>
      );
      expect(screen.getByTestId('blog-author-name')).toHaveTextContent('Dr. Sarah Jenkins');
      expect(screen.getByTestId('blog-author-avatar')).toHaveAttribute('src', sampleRegularPost2.authorAvatar);
    });

    it('8. falls back gracefully to default avatar if authorAvatar is missing or errors', () => {
      const postWithoutAvatar = {
        slug: 'post-no-avatar',
        author: 'Dr. Anita',
      };

      const { rerender } = render(
        <MemoryRouter>
          <BlogAuthorFooter post={postWithoutAvatar} />
        </MemoryRouter>
      );

      const avatar = screen.getByTestId('blog-author-avatar');
      expect(avatar).toHaveAttribute('src', DEFAULT_AUTHOR_AVATAR);

      // Test image onError trigger
      const postWithBrokenAvatar = {
        slug: 'post-broken-avatar',
        author: 'Dr. Anita',
        authorAvatar: 'https://broken.invalid/img.png',
      };

      rerender(
        <MemoryRouter>
          <BlogAuthorFooter post={postWithBrokenAvatar} />
        </MemoryRouter>
      );

      const brokenAvatar = screen.getByTestId('blog-author-avatar');
      expect(brokenAvatar).toHaveAttribute('src', 'https://broken.invalid/img.png');
      fireEvent.error(brokenAvatar);
      expect(brokenAvatar).toHaveAttribute('src', DEFAULT_AUTHOR_AVATAR);
    });

    it('9. falls back gracefully to default name and role if author fields are missing', () => {
      const emptyAuthorPost = {
        slug: 'empty-author',
      };

      render(
        <MemoryRouter>
          <BlogAuthorFooter post={emptyAuthorPost} />
        </MemoryRouter>
      );

      expect(screen.getByTestId('blog-author-name')).toHaveTextContent(DEFAULT_AUTHOR_NAME);
      expect(screen.getByTestId('blog-author-role')).toHaveTextContent(DEFAULT_AUTHOR_ROLE);
    });

    it('preserves verified doctor badge when applicable', () => {
      const { unmount } = render(
        <MemoryRouter>
          <BlogAuthorFooter post={{ ...sampleRegularPost1, isVerified: true }} />
        </MemoryRouter>
      );
      expect(screen.getByTestId('blog-author-verified')).toBeInTheDocument();
      unmount();

      render(
        <MemoryRouter>
          <BlogAuthorFooter post={{ ...sampleRegularPost1, isVerified: false }} />
        </MemoryRouter>
      );
      expect(screen.queryByTestId('blog-author-verified')).not.toBeInTheDocument();
    });
  });

  describe('FeaturedPostSpotlight Component', () => {
    it('renders featured study badge, date, reading time, and standardized bottom author footer', () => {
      render(
        <MemoryRouter>
          <FeaturedPostSpotlight post={sampleFeaturedPost} />
        </MemoryRouter>
      );

      // Badges
      expect(screen.getByText(/featured study/i)).toBeInTheDocument();
      expect(screen.getByText('Article')).toBeInTheDocument();

      // Title & Excerpt
      expect(screen.getByText(sampleFeaturedPost.title)).toBeInTheDocument();
      expect(screen.getByText(sampleFeaturedPost.excerpt)).toBeInTheDocument();

      // Standardized Bottom Author Footer
      const footer = screen.getByTestId('blog-author-footer');
      expect(footer).toBeInTheDocument();
      expect(screen.getByTestId('blog-author-name')).toHaveTextContent('Dr. Amit Kumar');
      expect(screen.getByTestId('blog-author-role')).toHaveTextContent('Clinic');
      expect(screen.getByTestId('blog-read-study-link')).toHaveAttribute('href', `/blog/${sampleFeaturedPost.slug}`);
    });
  });

  describe('BlogList & All Card Variants Integration', () => {
    const allPosts = [sampleFeaturedPost, sampleRegularPost1, sampleRegularPost2];

    it('4. ensures regular cards do NOT duplicate author avatar/name in the top metadata row', () => {
      render(
        <MemoryRouter>
          <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={allPosts} />
        </MemoryRouter>
      );

      // Verify that all author avatars are rendered strictly inside the bottom footer
      const footers = screen.getAllByTestId('blog-author-footer');
      expect(footers.length).toBe(3); // 1 featured + 2 regular grid publications

      const avatars = screen.getAllByTestId('blog-author-avatar');
      expect(avatars.length).toBe(3); // Exactly one avatar per card, none duplicated in top metadata!
    });

    it('5. preserves the publication date in the metadata area across all cards', () => {
      render(
        <MemoryRouter>
          <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={allPosts} />
        </MemoryRouter>
      );

      // All publication dates are rendered
      expect(screen.getByText(new Date(sampleFeaturedPost.publishedAt).toLocaleDateString())).toBeInTheDocument();
      expect(screen.getByText(new Date(sampleRegularPost1.publishedAt).toLocaleDateString())).toBeInTheDocument();
      expect(screen.getByText(new Date(sampleRegularPost2.publishedAt).toLocaleDateString())).toBeInTheDocument();
    });

    it('10. keeps featured badge, article badge, reading time, and titles intact', () => {
      render(
        <MemoryRouter>
          <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={allPosts} />
        </MemoryRouter>
      );

      expect(screen.getByText(/featured study/i)).toBeInTheDocument();
      expect(screen.getByText(sampleFeaturedPost.title)).toBeInTheDocument();
      expect(screen.getByText(sampleRegularPost1.title)).toBeInTheDocument();
      expect(screen.getByText(sampleRegularPost2.title)).toBeInTheDocument();

      // Read time
      expect(screen.getAllByText(/min read/i).length).toBeGreaterThanOrEqual(1);
    });

    it('11. standardizes all card variants to use the exact same author-footer layout', () => {
      render(
        <MemoryRouter>
          <BlogList searchQuery="" setSearchQuery={vi.fn()} blogPosts={allPosts} />
        </MemoryRouter>
      );

      const footers = screen.getAllByTestId('blog-author-footer');
      expect(footers).toHaveLength(3);

      footers.forEach((footer) => {
        expect(footer.querySelector('[data-testid="blog-author-avatar"]')).toBeInTheDocument();
        expect(footer.querySelector('[data-testid="blog-author-name"]')).toBeInTheDocument();
        expect(footer.querySelector('[data-testid="blog-author-role"]')).toBeInTheDocument();
        expect(footer.querySelector('[data-testid="blog-read-study-link"]')).toBeInTheDocument();
      });
    });
  });
});
