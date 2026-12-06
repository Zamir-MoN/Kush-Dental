import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FinalCTA } from '../components/appointment/FinalCTA';
import { useLenis } from '../components/ui/SmoothScroll';
import { usePatientAuth } from '../context/PatientAuthContext';
import { apiClient, ApiError } from '../lib/apiClient';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Share2,
  Copy,
  Check
} from 'lucide-react';
import { ToothSparkleIcon } from '../components/common/DentalIcons';
import { formatMarkdownToHtml } from '../lib/markdown';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { getBlogArticleMetadata } from '../seo/metadataConfig';
import {
  buildArticleCanonicalUrl,
  canUseNativeShare,
  invokeNativeShare,
  copyToClipboard
} from '../lib/shareUtils';
import { SharePopover } from '../components/blog/SharePopover';

export const BlogPostDetail = () => {
  const { slug } = useParams<{ slug: string }>();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const { scrollTo } = useLenis();
  const { isAuthenticated } = usePatientAuth();
  const [post, setPost] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<{ status?: number; message?: string } | null>(null);

  useEffect(() => {
    const fetchPost = async () => {
      if (!slug) return;
      setLoading(true);
      setPost(null);
      setFetchError(null);
      try {
        const data = await apiClient<any>(`/api/v1/public/blog/${slug}`, { method: 'GET' });
        setPost(data);
      } catch (err: any) {
        const status = err?.status || (err instanceof ApiError ? err.status : undefined);
        setFetchError({ status, message: err?.message || 'Error loading article' });
        console.error('Failed to load blog post:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchPost();
  }, [slug]);

  const isNotFound = !loading && !post && (fetchError?.status === 404 || !fetchError);
  const isServerError = !loading && !post && !isNotFound;

  useDocumentHead(
    loading
      ? {
        title: typeof document !== 'undefined' && document.title && !document.title.includes('Loading')
          ? document.title
          : 'Loading Article | Kush Dental Clinic',
        description: typeof document !== 'undefined' && document.querySelector('meta[name="description"]')?.getAttribute('content') && !document.querySelector('meta[name="description"]')?.getAttribute('content')?.includes('Loading')
          ? document.querySelector('meta[name="description"]')!.getAttribute('content')!
          : 'Loading clinical article from Kush Dental Clinic.',
        canonicalPath: slug ? `/blog/${slug}` : '/blog',
        robots: 'index, follow',
        jsonLd: undefined
      }
      : post
        ? getBlogArticleMetadata(post)
        : isNotFound
          ? {
            title: 'Post Not Found | Kush Dental Clinic',
            description: 'The clinical article you are looking for does not exist or has been moved.',
            canonicalPath: undefined,
            robots: 'noindex, nofollow',
            jsonLd: null
          }
          : {
            title: 'Kush Dental Clinic | Article',
            description: 'Temporary issue loading article.',
            canonicalPath: slug ? `/blog/${slug}` : '/blog',
            robots: 'index, follow',
            jsonLd: undefined
          }
  );

  useEffect(() => {
    scrollTo(0, { immediate: true });
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [slug, scrollTo]);

  const articleSlug = post?.slug || slug;
  const canonicalUrl = buildArticleCanonicalUrl(articleSlug);

  const handleShareClick = async () => {
    const shareData: ShareData = {
      title: post?.title || 'Kush Dental Clinic Article',
      text: 'Read this article from Kush Dental:',
      url: canonicalUrl
    };

    if (canUseNativeShare(shareData)) {
      const result = await invokeNativeShare(shareData);
      if (result.success || result.aborted) {
        return;
      }
      // If native sharing failed unexpectedly, fall back to popover
      setIsShareOpen(true);
    } else {
      // Native sharing unavailable on this device/browser -> open fallback popover
      setIsShareOpen((prev) => !prev);
    }
  };

  const isStaffAuthor = post?.authorId === '718bb0b7-39d2-4626-976c-f4a8aa13e3bc';
  const authorName = post?.author?.trim() || (isStaffAuthor ? 'Kush Dental Editorial Team' : 'Dr. Amit Kumar');
  const authorRole = isStaffAuthor ? 'Clinical Editorial Staff, Kush Dental Clinic' : 'Chief Dental Surgeon, Kush Dental Clinic';
  const authorDesc = isStaffAuthor 
    ? 'Evidence-based oral hygiene protocols and patient guides curated by the clinical team at Kush Dental Clinic.'
    : 'Dedicated to gentle dental care, natural smile restorations, and patient comfort.';

  const handleCopyLink = async () => {
    const success = await copyToClipboard(canonicalUrl);
    if (success) {
      setCopied(true);
      setCopyError(false);
      setTimeout(() => setCopied(false), 2500);
    } else {
      setCopied(false);
      setCopyError(true);
      if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
        window.prompt('Copy article link:', canonicalUrl);
      }
      setTimeout(() => setCopyError(false), 3000);
    }
  };

  if (loading) {
    return (
      <main className="w-full flex-grow pt-28 md:pt-36 bg-[#FAF7F2]">
        <div className="pb-16 sm:pb-24">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-8 animate-pulse">
            {/* Navigation skeleton */}
            <div className="h-4 bg-zinc-200 rounded w-32 mb-8"></div>

            {/* Header section skeleton */}
            <div className="mb-10 md:mb-12">
              <div className="flex gap-3 mb-6">
                <div className="h-6 bg-zinc-200 rounded-full w-20"></div>
                <div className="h-6 bg-zinc-200 rounded-full w-24"></div>
              </div>
              <div className="h-12 sm:h-14 bg-zinc-200 rounded-xl w-3/4 mb-4"></div>
              <div className="h-12 sm:h-14 bg-zinc-200 rounded-xl w-1/2 mb-8"></div>

              <div className="flex justify-between pt-6 border-t border-[#E8E2D5]">
                <div className="flex gap-4 items-center">
                  <div className="w-12 h-12 rounded-full bg-zinc-200"></div>
                  <div>
                    <div className="h-4 bg-zinc-200 rounded w-24 mb-2"></div>
                    <div className="h-3 bg-zinc-200 rounded w-16"></div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <div className="w-24 h-9 rounded-xl bg-zinc-200"></div>
                  <div className="w-9 h-9 rounded-xl bg-zinc-200"></div>
                </div>
              </div>
            </div>

            {/* Image Banner skeleton */}
            <div className="w-full h-[280px] sm:h-[380px] md:h-[480px] bg-zinc-200 rounded-3xl mb-12"></div>

            {/* Content skeleton */}
            <div className="max-w-3xl mx-auto">
              <div className="h-4 bg-zinc-200 rounded w-full mb-4"></div>
              <div className="h-4 bg-zinc-200 rounded w-full mb-4"></div>
              <div className="h-4 bg-zinc-200 rounded w-5/6 mb-4"></div>
              <div className="h-4 bg-zinc-200 rounded w-full mb-4"></div>
              <div className="h-4 bg-zinc-200 rounded w-4/5 mb-4"></div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (isServerError) {
    return (
      <main className="pt-36 pb-20 max-w-container mx-auto px-margin-mobile text-center bg-[#FAF7F2]">
        <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#141518] mb-4">Unable to Load Article</h1>
        <p className="font-body text-zinc-600 mb-8 max-w-md mx-auto text-sm sm:text-base">
          We encountered a temporary connection issue while loading this article. Please check your internet connection and try again.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            onClick={() => window.location.reload()}
            className="btn-gold-luxury inline-flex items-center gap-2 text-xs sm:text-sm font-bold tracking-wider px-6 py-3.5 rounded-xl cursor-pointer"
          >
            Retry Loading
          </button>
          <Link to="/blog" className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold tracking-wider px-6 py-3.5 rounded-xl border border-zinc-300 text-zinc-700 hover:bg-zinc-100 transition-colors">
            <ArrowLeft className="w-4 h-4" /> Return to Blog
          </Link>
        </div>
      </main>
    );
  }

  if (!post) {
    return (
      <main className="pt-36 pb-20 max-w-container mx-auto px-margin-mobile text-center">
        <h1 className="font-display font-bold text-4xl text-tertiary mb-4">Post Not Found</h1>
        <p className="font-body text-neutral mb-8">The clinical article you are looking for does not exist or has been moved.</p>
        <Link to="/blog" className="btn-gold-luxury inline-flex items-center gap-2 text-xs sm:text-sm font-bold tracking-wider px-6 py-3.5 rounded-xl cursor-pointer">
          <ArrowLeft className="w-4 h-4 text-[#141518]" /> Return to Blog
        </Link>
      </main>
    );
  }

  return (
    <main className="w-full flex-grow pt-28 md:pt-36 bg-[#FAF7F2]">
      {/* Content wrapper with bottom padding before FinalCTA */}
      <div className="pb-16 sm:pb-24">
        {/* Top Navigation */}
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-6 sm:mb-8">
          <Link
            to="/blog"
            className="inline-flex items-center gap-2 text-[#141518] hover:text-[#DCA51B] font-medium text-xs sm:text-sm transition-colors group cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#DCA51B] group-hover:-translate-x-1 transition-transform" />
            <span className="font-sans font-semibold">Back to Blog</span>
          </Link>
        </div>

        {/* Article Header Section */}
        <header className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-10 md:mb-12">
          {/* Metadata badges */}
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <span className="px-3.5 py-1 bg-[#DCA51B]/15 text-[#8C5D00] text-xs font-bold uppercase tracking-wider rounded-full border border-[#DCA51B]/30 font-sans">
              Article
            </span>
            <span className="flex items-center gap-1 text-xs text-zinc-500 font-medium font-sans">
              <Calendar className="w-3.5 h-3.5 text-[#8C5D00]" />
              {post.publishedAt ? new Date(post.publishedAt).toLocaleDateString() : 'N/A'}
            </span>
          </div>

          {/* Main Title */}
          <h1 className="font-serif font-bold text-3xl sm:text-4xl md:text-5xl lg:text-[52px] leading-[1.16] text-[#141518] mb-8 tracking-tight">
            {post.title}
          </h1>

          {/* Author Info Bar & Share Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pt-6 border-t border-[#E8E2D5]">
            {/* Author Profile */}
            <div className="flex items-center gap-4">
              <img
                src="/images/doctor-amit-kumar.webp"
                alt={`${authorName} - ${authorRole}`}
                loading="eager"
                decoding="async"
                width="48"
                height="48"
                className="w-12 h-12 rounded-full object-cover object-top border-2 border-[#DCA51B]/40 shadow-sm"
              />
              <div>
                <p className="font-serif font-bold text-base text-[#141518] leading-tight">{authorName}</p>
                <p className="font-sans text-xs text-zinc-500 mt-0.5">Kush Dental Clinic</p>
              </div>
            </div>

            {/* Social Share & Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FCFBF8] border transition-all duration-200 shadow-sm active:scale-95 cursor-pointer font-sans text-xs font-semibold ${
                  copyError ? 'border-red-300 text-red-600' : 'border-[#E8E2D5] hover:border-[#DCA51B] text-[#141518]'
                }`}
                title={copyError ? 'Could not copy automatically. Click to retry.' : 'Copy Article Link'}
                aria-label={copied ? 'Article link copied' : copyError ? 'Copy failed' : 'Copy article link'}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-green-600" />
                    <span className="text-green-600">Copied!</span>
                  </>
                ) : copyError ? (
                  <>
                    <Copy className="w-3.5 h-3.5 text-red-500" />
                    <span className="text-red-600">Copy Failed</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#DCA51B]" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              <div className="relative inline-block">
                <button
                  ref={shareButtonRef}
                  type="button"
                  onClick={handleShareClick}
                  className="w-9 h-9 rounded-xl bg-[#FCFBF8] border border-[#E8E2D5] hover:border-[#DCA51B] flex items-center justify-center text-zinc-500 hover:text-[#141518] transition-colors shadow-sm cursor-pointer"
                  title="Share article"
                  aria-label="Share article"
                  aria-haspopup="dialog"
                  aria-expanded={isShareOpen}
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>

                <SharePopover
                  isOpen={isShareOpen}
                  onClose={() => setIsShareOpen(false)}
                  title={post?.title || 'Kush Dental Clinic Article'}
                  url={canonicalUrl}
                  triggerRef={shareButtonRef}
                />
              </div>

              <Link
                to={isAuthenticated ? '/book' : '/#contact'}
                className="hidden sm:inline-flex btn-gold-luxury py-2 px-4 text-xs font-bold tracking-wider rounded-xl cursor-pointer"
              >
                {isAuthenticated ? 'Consult Author' : 'SEND AN INQUIRY'}
              </Link>
            </div>
          </div>
        </header>

        {/* Feature Image Banner */}
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 mb-12 md:mb-16">
          <div className="relative rounded-3xl overflow-hidden shadow-lg border border-[#E8E2D5]">
            <img
              src={post.coverImage || 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=800&auto=format&fit=crop'}
              alt={post.title}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              width="1200"
              height="630"
              className="w-full h-[280px] sm:h-[380px] md:h-[480px] object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60 pointer-events-none" />
            <div className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-6 sm:right-6 text-white/95 text-xs sm:text-sm font-sans">
              <span className="font-semibold text-[#DCA51B]">Clinical Archive:</span> {post.title} • Kush Dental Clinic
            </div>
          </div>
        </div>

        {/* Article Body Content */}
        <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Introduction Callout */}
          <div className="luxury-card border-l-4 border-l-[#DCA51B] p-6 sm:p-8 rounded-r-3xl rounded-l-md shadow-sm mb-10">
            <div className="flex items-center gap-2 text-[#DCA51B] font-bold text-xs uppercase tracking-wider mb-2 font-sans">
              <ToothSparkleIcon className="w-4 h-4" />
              <span>Clinical Overview</span>
            </div>
            <p className="font-sans text-base sm:text-lg text-zinc-800 leading-relaxed font-normal">
              {post.excerpt}
            </p>
          </div>

          {/* Dynamic Article Sections rendered via HTML */}
          <div
            className="article-content max-w-none mb-12"
            dangerouslySetInnerHTML={{ __html: formatMarkdownToHtml(post.content || '', { stripDuplicateTitle: post.title, demoteH1ToH2: true }) }}
          />

          {/* Author Bio Box */}
          <div className="luxury-card rounded-3xl p-6 sm:p-8 shadow-sm mb-16">
            <h2 className="sr-only">About the Author</h2>
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left">
              <img
                src="/images/doctor-amit-kumar.webp"
                alt={`${authorName} - ${authorRole}`}
                loading="lazy"
                decoding="async"
                width="80"
                height="80"
                className="w-20 h-20 rounded-2xl object-cover object-top border-2 border-[#DCA51B]/40 shadow-md shrink-0"
              />
              <div className="flex-1">
                <span className="inline-block px-3 py-0.5 bg-[#DCA51B]/15 text-[#8C5D00] text-[11px] font-bold uppercase tracking-wider rounded-full mb-1.5 font-sans">
                  About the Author
                </span>
                <h3 className="font-serif font-bold text-xl text-[#141518]">{authorName}</h3>
                <p className="font-sans text-xs text-[#8C5D00] font-semibold mb-3">{authorRole}</p>
                <p className="font-sans text-sm text-zinc-600 leading-relaxed mb-4 font-light">
                  {authorDesc}
                </p>
                <Link
                  to={isAuthenticated ? '/book' : '/#contact'}
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#141518] hover:text-[#DCA51B] border-b border-[#141518] hover:border-[#DCA51B] pb-0.5 transition-colors cursor-pointer font-sans"
                >
                  {isAuthenticated ? 'Book Appointment' : 'SEND AN INQUIRY'} <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </article>
      </div>

      {/* Final CTA Banner (Seamlessly touches Footer with zero gap) */}
      <FinalCTA />
    </main>
  );
};

