import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useScrollReveal } from '../../hooks/useGsap';
import { Calendar, Clock, Sparkles, RefreshCw } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { FeaturedPostSpotlight } from './FeaturedPostSpotlight';
import { BlogAuthorFooter } from './BlogAuthorFooter';
import { BlogNewsletter } from './BlogNewsletter';
import { EditorialStandards } from './EditorialStandards';
import { useLenis } from '../ui/SmoothScroll';
import {
  deriveBlogCategories,
  filterBlogPosts,
  resolveActiveBlogCategory,
  scrollToBlogArticleCard,
} from '../../lib/blogSearch';

export interface BlogListHandle {
  scrollToFirstMatch: () => void;
}

interface BlogListProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  blogPosts: any[];
  isLoading?: boolean;
}

const getPostMatchKey = (post: any): string =>
  post?.id != null ? String(post.id) : String(post?.slug ?? post?.title ?? '');

export const BlogList = forwardRef<BlogListHandle, BlogListProps>(({ searchQuery, setSearchQuery, blogPosts, isLoading = false }, ref) => {
  const sectionRef = useRef<HTMLElement>(null);
  const featuredCardRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const pendingScrollCleanupRef = useRef<(() => void) | null>(null);
  useScrollReveal(sectionRef);
  const { lenis } = useLenis();

  const [searchParams, setSearchParams] = useSearchParams();
  const categoryParam = searchParams.get('category');

  const setCardRef = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) {
        cardRefs.current.set(key, el);
      } else {
        cardRefs.current.delete(key);
      }
    },
    []
  );

  // Dynamic categories derived from published blog posts, always starting with 'View all'
  const categories = useMemo(() => deriveBlogCategories(blogPosts), [blogPosts]);

  // Derive active category from URL search params (or default to 'View all')
  const activeCategory = useMemo(
    () => resolveActiveBlogCategory(categoryParam, categories),
    [categoryParam, categories]
  );

  const handleSelectCategory = (cat: string) => {
    if (cat === 'View all') {
      // Complete reset: clear search query, clear category filter, and scroll to publications
      setSearchQuery('');
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('category');
        return next;
      }, { replace: true });

      const target = document.getElementById('clinical-publications') || sectionRef.current;
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    } else {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('category', cat);
        return next;
      }, { replace: true });
    }
  };

  // Filtered Posts matching selected category and search query
  const filteredPosts = useMemo(
    () => filterBlogPosts(blogPosts, searchQuery, activeCategory),
    [activeCategory, searchQuery, blogPosts]
  );

  // Featured spotlight card updates dynamically with the selected category!
  const featuredPost = filteredPosts.length > 0 ? filteredPosts[0] : null;

  useEffect(() => {
    return () => {
      pendingScrollCleanupRef.current?.();
      pendingScrollCleanupRef.current = null;
    };
  }, []);

  const scrollToFirstMatch = useCallback(() => {
    pendingScrollCleanupRef.current?.();
    pendingScrollCleanupRef.current = null;

    if (!searchQuery.trim() || filteredPosts.length === 0) {
      return;
    }

    const firstMatch = filteredPosts[0];
    const targetKey = getPostMatchKey(firstMatch);
    if (!targetKey) return;

    const findTargetElement = (): HTMLElement | null => {
      // filteredPosts[0] always renders in FeaturedPostSpotlight; check it first so an exiting grid card from AnimatePresence is never targeted mid-transition
      const featuredEl = featuredCardRef.current;
      if (featuredEl && featuredEl.isConnected && featuredEl.dataset.blogPostId === targetKey) {
        return featuredEl;
      }
      const root = sectionRef.current;
      if (!root) return null;
      const featuredByAttr = root.querySelector<HTMLElement>('[data-testid="blog-article-card-featured"]');
      if (featuredByAttr && featuredByAttr.isConnected && featuredByAttr.dataset.blogPostId === targetKey) {
        return featuredByAttr;
      }
      return null;
    };

    const immediateTarget = findTargetElement();
    if (immediateTarget) {
      scrollToBlogArticleCard(immediateTarget, lenis);
      return;
    }

    // If AnimatePresence is transitioning between featured cards, wait for the matching card to mount
    const root = sectionRef.current;
    if (!root || typeof MutationObserver === 'undefined') return;

    let rafId: number | null = null;
    const observer = new MutationObserver(() => {
      const mountedEl = findTargetElement();
      if (mountedEl) {
        observer.disconnect();
        window.clearTimeout(timeoutId);
        rafId = window.requestAnimationFrame(() => {
          if (pendingScrollCleanupRef.current === cleanup) {
            pendingScrollCleanupRef.current = null;
          }
          if (mountedEl.isConnected) {
            scrollToBlogArticleCard(mountedEl, lenis);
          }
        });
      }
    });

    const timeoutId = window.setTimeout(() => {
      cleanup();
    }, 800);

    const cleanup = () => {
      observer.disconnect();
      window.clearTimeout(timeoutId);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (pendingScrollCleanupRef.current === cleanup) {
        pendingScrollCleanupRef.current = null;
      }
    };

    pendingScrollCleanupRef.current = cleanup;
    observer.observe(root, { childList: true, subtree: true });
  }, [filteredPosts, lenis, searchQuery]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToFirstMatch,
    }),
    [scrollToFirstMatch]
  );

  // Grid posts logic:
  // If filteredPosts has more than 1 article, show remaining articles in this category.
  // If filteredPosts has only 1 article, provide related clinical studies across other specialties
  // so the bottom content always appears rich, complete, and engaging!
  const isSinglePostCategory = filteredPosts.length === 1 && activeCategory !== 'View all';

  const displayGridPosts = useMemo(() => {
    if (filteredPosts.length > 1) {
      return filteredPosts.slice(1);
    }
    if (isSinglePostCategory && featuredPost) {
      return blogPosts.filter((p: any) => p.id !== featuredPost.id).slice(0, 3);
    }
    return [];
  }, [filteredPosts, isSinglePostCategory, featuredPost, blogPosts]);

  const handleResetFilters = () => {
    handleSelectCategory('View all');
  };

  return (
    <section ref={sectionRef} className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12 py-8 md:py-12">
      <h2 className="sr-only">Clinical Articles and Dental Guides</h2>
      
      {/* Categories Filter Bar (Positioned prominently at top of listings) */}
      <div className="flex justify-center mb-10 sm:mb-12">
        <div className="bg-[#FCFBF8] rounded-2xl p-2 sm:p-2.5 border border-[#E8E2D5] shadow-sm flex items-center overflow-x-auto no-scrollbar gap-1.5 sm:gap-2 max-w-full">
          {categories.map((cat) => {
            const count = cat === 'View all' 
              ? blogPosts.length 
              : blogPosts.filter((p: any) => p.category && p.category.toLowerCase() === cat.toLowerCase()).length;

            const isActive = activeCategory.toLowerCase() === cat.toLowerCase();

            return (
              <button
                key={cat}
                type="button"
                data-testid={cat === 'View all' ? 'blog-view-all-btn' : `blog-category-${cat.toLowerCase().replace(/\s+/g, '-')}`}
                aria-label={cat === 'View all' ? `View all ${blogPosts.length} articles` : `Filter by ${cat}`}
                onClick={() => handleSelectCategory(cat)}
                className={`relative px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-all duration-300 flex items-center gap-2 cursor-pointer font-sans ${
                  isActive
                    ? 'text-white'
                    : 'bg-[#FAF7F2] text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="blogActiveCategoryPill"
                    className="absolute inset-0 bg-[#141518] rounded-xl shadow-md z-0"
                    transition={{ type: "spring", stiffness: 360, damping: 28, mass: 0.8 }}
                  />
                )}
                <span className="relative z-10">{cat}</span>
                <span 
                  data-testid={cat === 'View all' ? 'blog-view-all-count' : undefined}
                  className={`relative z-10 text-[10px] px-1.5 py-0.5 rounded-md font-sans transition-colors ${
                    isActive ? 'bg-[#DCA51B] text-[#141518] font-extrabold shadow-sm' : 'bg-[#E8E2D5] text-zinc-600 font-semibold'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && blogPosts.length === 0 && (
        <div data-testid="blog-loading-skeleton" className="w-full space-y-6 animate-pulse mb-12">
          <div className="bg-[#FAF7F2] rounded-3xl h-[260px] sm:h-[300px] border border-[#E8E2D5] p-6 flex flex-col justify-end">
            <div className="h-4 bg-zinc-200 rounded w-1/4 mb-4"></div>
            <div className="h-8 bg-zinc-200 rounded w-2/3 mb-3"></div>
            <div className="h-4 bg-zinc-200 rounded w-1/2"></div>
          </div>
        </div>
      )}

      {/* Featured Spotlight Card (Smoothly updates when category changes) */}
      <AnimatePresence mode="wait">
        {featuredPost && (
          <motion.div
            key={featuredPost.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="mb-6 lg:mb-8"
          >
            <FeaturedPostSpotlight
              post={featuredPost}
              cardRef={(el) => {
                featuredCardRef.current = el;
                setCardRef(getPostMatchKey(featuredPost))(el);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Grid of Remaining Clinical Articles */}
      <AnimatePresence mode="wait">
        {displayGridPosts.length > 0 ? (
          <motion.div
            id="clinical-publications"
            key={activeCategory + (searchQuery || '')}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="w-full mb-16 scroll-mt-24 sm:scroll-mt-28"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 pb-4 border-b border-[#E8E2D5] gap-2">
              <div>
                <h3 className="font-serif font-bold text-xl sm:text-2xl text-zinc-900">
                  {isSinglePostCategory 
                    ? 'Related Studies & Clinical Publications' 
                    : activeCategory === 'View all'
                    ? 'More Clinical Publications'
                    : `More ${activeCategory} Publications`}
                </h3>
                {isSinglePostCategory && (
                  <p className="text-xs sm:text-sm text-zinc-500 font-sans mt-1 font-light">
                    Featured study for {activeCategory}. Explore complementary clinical research across our specialties below.
                  </p>
                )}
              </div>
              <span className="text-xs text-zinc-500 font-sans font-medium shrink-0">
                {displayGridPosts.length} publication{displayGridPosts.length > 1 ? 's' : ''}
              </span>
            </div>
            <div className="flex items-stretch overflow-x-auto snap-x snap-mandatory gap-4 pt-3 pb-8 -my-3 md:overflow-visible md:pt-2 md:pb-6 md:-my-2 md:flex-col md:gap-8 lg:gap-10 w-full no-scrollbar">
            {displayGridPosts.map((post, idx) => {
              const isEven = idx % 2 === 0;
              const matchKey = getPostMatchKey(post);

              return (
                <article
                  key={post.id}
                  ref={setCardRef(matchKey)}
                  data-blog-post-id={matchKey || undefined}
                  data-article-slug={post.slug}
                  className={`shrink-0 w-[85vw] max-w-[340px] md:w-full md:max-w-none snap-start group luxury-card rounded-2xl sm:rounded-3xl overflow-hidden shadow-sm hover:shadow-2xl transition-all duration-500 border border-[#E8E2D5] hover:border-[#DCA51B]/50 flex flex-col scroll-mt-28 sm:scroll-mt-32 ${
                    isEven ? 'md:flex-row' : 'md:flex-row-reverse'
                  } bg-[#FCFBF8] hover:-translate-y-1 md:h-[360px] lg:h-[370px]`}
                >
                  {/* Image Side (Alternating Left/Right with Uniform Dimensions) */}
                  <Link 
                    to={`/blog/${post.slug}`} 
                    className="md:w-[42%] lg:w-[40%] h-[175px] sm:h-[220px] md:h-full relative overflow-hidden bg-[#141518] shrink-0 cursor-pointer block"
                  >
                    <img
                      src={post.coverImage || '/images/blog/blog1.webp'}
                      alt={post.title}
                      loading="lazy"
                      decoding="async"
                      width="800"
                      height="500"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (!target.dataset.fallbackApplied) {
                          target.dataset.fallbackApplied = 'true';
                          target.src = '/images/blog/blog1.webp';
                        }
                      }}
                      className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-106"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent pointer-events-none" />

                    {/* Category Tag on Image */}
                    <div className="absolute top-3 left-3 sm:top-4 sm:left-4">
                      <span className="px-3 py-1 sm:px-3.5 sm:py-1.5 bg-[#141518]/90 backdrop-blur-md text-[#DCA51B] text-[10px] sm:text-[11px] font-bold uppercase tracking-wider rounded-full border border-white/10 shadow-md font-sans">
                        Article
                      </span>
                    </div>
                  </Link>

                  {/* Editorial Content Side */}
                  <div className="md:w-[58%] lg:w-[60%] p-4 sm:p-7 lg:p-8 flex flex-col justify-between flex-1 min-w-0 bg-[#FCFBF8]">
                    <div className="flex-1 flex flex-col justify-start">
                      
                      {/* Top Metadata: Category & Publication Date */}
                      <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                        <span className="text-[9.5px] sm:text-[10px] font-bold text-[#DCA51B] uppercase tracking-[0.16em] sm:tracking-[0.2em] font-sans truncate">
                          {post.category ? `${post.category} Publication` : 'Clinical Case Publication'}
                        </span>

                        <div className="flex items-center gap-3 text-[11px] sm:text-xs text-zinc-500 font-medium font-sans shrink-0">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#DCA51B]" />
                            {post.publishedAt ? new Date(post.publishedAt).toLocaleDateString() : (post.date || 'Recent')}
                          </span>
                          <span className="hidden sm:flex items-center gap-1.5 text-zinc-400">
                            <Clock className="w-3.5 h-3.5 text-[#DCA51B]" />
                            {post.readTime || '5 min read'}
                          </span>
                        </div>
                      </div>

                      {/* Main Title with Standardized 2-Line Height Alignment */}
                      <Link to={`/blog/${post.slug}`} className="block group/title mb-1.5 sm:mb-2">
                        <h3 className="font-serif font-bold text-lg sm:text-2xl lg:text-[23px] text-[#141518] group-hover:text-[#DCA51B] transition-colors duration-200 leading-[1.24] line-clamp-2 min-h-[2.8rem] sm:min-h-[3.6rem] flex items-center">
                          {post.title}
                        </h3>
                      </Link>

                      {/* Excerpt with Uniform 2-Line Height */}
                      <p className="font-sans text-zinc-600 text-xs sm:text-[13.5px] line-clamp-2 leading-relaxed mb-3 font-light min-h-[2.4rem] sm:min-h-[2.6rem]">
                        {post.excerpt}
                      </p>
                    </div>

                    {/* Standardized Bottom Author Footer */}
                    <BlogAuthorFooter post={post} />

                  </div>

                </article>
              );
            })}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Empty State when no articles match */}
      {!isLoading && !featuredPost && filteredPosts.length === 0 && (
        <div className="luxury-card rounded-3xl p-12 text-center my-8">
          <div className="w-16 h-16 rounded-2xl bg-[#FAF7F2] border border-[#DCA51B]/30 flex items-center justify-center text-[#DCA51B] mx-auto mb-4">
            <Sparkles className="w-8 h-8" />
          </div>
          <h3 className="font-serif text-2xl text-[#141518] mb-2">No Matching Articles Found</h3>
          <p className="font-sans text-zinc-600 text-sm max-w-md mx-auto mb-6 leading-relaxed font-light">
            We couldn't find any clinical publications matching your filter criteria. Try clearing search filters or selecting another specialty.
          </p>
          <button
            onClick={handleResetFilters}
            className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#141518] text-white hover:bg-[#DCA51B] hover:text-[#141518] font-bold text-xs uppercase tracking-wider rounded-xl transition-all duration-300 shadow-md cursor-pointer font-sans"
          >
            <RefreshCw className="w-4 h-4" />
            <span>View All Clinical Articles</span>
          </button>
        </div>
      )}

      {/* Blog Closing Educational CTA Banner */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-40px" }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      >
        <BlogNewsletter />
      </motion.div>

      {/* Editorial Standards & Assurances */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-40px" }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      >
        <EditorialStandards />
      </motion.div>

    </section>
  );
});

BlogList.displayName = 'BlogList';
