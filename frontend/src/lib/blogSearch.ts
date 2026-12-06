import type Lenis from 'lenis';

export interface BlogSearchPost {
  id?: string | number;
  slug?: string;
  title?: string;
  excerpt?: string;
  category?: string | null;
  [key: string]: any;
}

/**
 * Extracts unique non-empty categories from published blog posts,
 * always led by 'View all'.
 */
export const deriveBlogCategories = (posts: BlogSearchPost[]): string[] => {
  const unique = new Set<string>();
  posts.forEach((post) => {
    if (post.category && typeof post.category === 'string' && post.category.trim()) {
      unique.add(post.category.trim());
    }
  });
  return ['View all', ...Array.from(unique)];
};

/**
 * Resolves the active category pill from a query param value against
 * available categories, falling back to 'View all'.
 */
export const resolveActiveBlogCategory = (
  categoryParam: string | null,
  categories: string[]
): string => {
  if (!categoryParam) return 'View all';
  const matched = categories.find(
    (c) => c.toLowerCase() === categoryParam.toLowerCase()
  );
  return matched || 'View all';
};

/**
 * Filters blog posts by active search query (title or excerpt) and active category,
 * preserving the original collection order.
 */
export const filterBlogPosts = <T extends BlogSearchPost>(
  posts: T[],
  searchQuery: string,
  activeCategory: string = 'View all'
): T[] => {
  const normalizedQuery = searchQuery.toLowerCase().trim();
  const normalizedCategory = activeCategory.toLowerCase();

  return posts.filter((post) => {
    const matchesSearch =
      !normalizedQuery ||
      Boolean(post.title?.toLowerCase().includes(normalizedQuery)) ||
      Boolean(post.excerpt && post.excerpt.toLowerCase().includes(normalizedQuery));

    const matchesCategory =
      activeCategory === 'View all' ||
      Boolean(post.category && post.category.toLowerCase() === normalizedCategory);

    return matchesSearch && matchesCategory;
  });
};

/**
 * Computes vertical offset (in pixels) needed so a scrolled article card sits
 * cleanly below the fixed floating header on both desktop and mobile viewports.
 */
export const getStickyHeaderScrollOffset = (): number => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return 112;
  }
  const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
  if (headerBottom > 0) {
    return Math.ceil(headerBottom) + 20;
  }
  return window.innerWidth < 640 ? 96 : 112;
};

/**
 * Smoothly scrolls to the target article card element, coordinating with Lenis
 * on desktop when active and falling back cleanly to native scrollIntoView
 * (with CSS scroll-margin-top clearance) on mobile and in test environments.
 */
export const scrollToBlogArticleCard = (
  targetElement: HTMLElement,
  lenis: Lenis | null = null
): void => {
  if (typeof window === 'undefined') return;

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (lenis) {
    const offset = -getStickyHeaderScrollOffset();
    lenis.resize();
    lenis.scrollTo(targetElement, {
      offset,
      duration: prefersReducedMotion ? 0 : 0.85,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      immediate: prefersReducedMotion,
      force: true,
    });
    return;
  }

  if (typeof targetElement.scrollIntoView === 'function') {
    targetElement.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }
};
