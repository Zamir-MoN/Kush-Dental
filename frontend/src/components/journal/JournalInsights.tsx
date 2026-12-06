import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useScrollReveal } from '../../hooks/useGsap';
import { apiClient } from '../../lib/apiClient';
import { usePatientAuth } from '../../context/PatientAuthContext';
import { 
  Sparkles, 
  ArrowRight, 
  Calendar, 
  Clock, 
  ArrowUpRight, 
  CheckCircle2,
  Bookmark,
  BookOpen
} from 'lucide-react';
import { DentalMirrorIcon } from '../common/DentalIcons';
import { Link } from 'react-router-dom';

interface JournalInsightsProps {
  showFilters?: boolean;
}

export const JournalInsights: React.FC<JournalInsightsProps> = ({ showFilters = false }) => {
  const [activeCategory, setActiveCategory] = useState<string>('All Topics');
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const { isAuthenticated } = usePatientAuth();
  const sectionRef = useRef<HTMLElement>(null);
  useScrollReveal(sectionRef);

  useEffect(() => {
    let isMounted = true;
    const fetchArticles = async () => {
      try {
        setLoading(true);
        const data = await apiClient<any[]>('/api/v1/public/blog', { method: 'GET' });
        if (isMounted) {
          setPosts(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        if (isMounted) {
          setPosts([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    fetchArticles();
    return () => {
      isMounted = false;
    };
  }, []);

  const categories = ['All Topics', 'Preventive Care', 'Cosmetic Dentistry', 'Dental Technology', 'Restorative Care'];

  // Published articles up to 4 for homepage showcase
  const allCurated = posts.slice(0, 4);

  // Filter posts based on active category
  const filteredPosts = activeCategory === 'All Topics' 
    ? allCurated 
    : allCurated.filter(p => (p.category || '').toLowerCase() === activeCategory.toLowerCase());

  // In "All Topics" mode, first post is the panoramic lead story, next 3 are column features
  const leadPost = allCurated.length > 0 ? allCurated[0] : null;
  const secondaryPosts = allCurated.slice(1, 4);

  const getReadTime = (content?: string, excerpt?: string) => {
    const text = (content || excerpt || '').replace(/<[^>]+>/g, ' ');
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const minutes = Math.max(1, Math.ceil(words / 200));
    return `${minutes} min read`;
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Recently Published';
    try {
      return new Date(dateStr).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    } catch {
      return 'Recently Published';
    }
  };

  return (
    <section 
      id="journal" 
      ref={sectionRef} 
      className="py-12 sm:py-16 lg:py-18 xl:py-20 px-4 sm:px-6 lg:px-12 bg-[#FAF7F2] border-b border-[#E8E2D5] overflow-hidden relative scroll-mt-24 sm:scroll-mt-28"
    >
      {/* Ambient background glow */}
      <div className="absolute top-1/4 right-0 w-[500px] h-[500px] bg-[#DCA51B]/[0.04] rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-[1400px] mx-auto relative z-10">
        
        {/* 1. Editorial Masthead */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-end mb-8 sm:mb-10 lg:mb-12">
          <div className="lg:col-span-8 reveal-up">
            <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] xl:text-5xl text-zinc-900 leading-[1.12] tracking-tight">
              Journal &amp; Insights<span className="text-[#DCA51B]">.</span>
            </h2>
          </div>

          <div className="lg:col-span-4 flex flex-col justify-end lg:pb-1 reveal-up">
            <p className="text-zinc-600 text-xs sm:text-sm lg:text-[15px] font-sans font-light leading-relaxed border-l-2 border-[#DCA51B]/60 pl-4 sm:pl-5 mb-3">
              Helpful oral care guides, dental treatment comparisons, and smile tips from our dental team.
            </p>
            <div className="pl-4 sm:pl-5">
              <Link 
                to="/blog" 
                className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-900 hover:text-[#DCA51B] transition-colors group font-sans"
              >
                <span>EXPLORE ALL ARTICLES</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform duration-300 text-[#DCA51B]" />
              </Link>
            </div>
          </div>
        </div>

        {/* 2. Interactive Category Filter Bar (Hidden on Home Page) */}
        {showFilters && (
          <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto pb-4 mb-8 sm:mb-10 no-scrollbar reveal-up">
            {categories.map((cat) => {
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-xs font-bold font-sans tracking-wider uppercase transition-all duration-300 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#141518] text-[#DCA51B] shadow-md border border-[#DCA51B]/40 scale-102'
                      : 'bg-white text-zinc-600 hover:text-zinc-900 border border-[#E8E2D5] hover:border-[#DCA51B]/40'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        {/* 3. Editorial Layout: Loading, Empty State, or Live Articles */}
        <AnimatePresence mode="wait">
          {loading ? (
            /* Loading Skeleton State */
            <motion.div
              key="loading-skeleton"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-6 animate-pulse"
            >
              <div className="bg-[#141518]/60 rounded-3xl h-[280px] sm:h-[340px] border border-white/5 p-6 flex flex-col justify-end">
                <div className="h-4 bg-white/10 rounded w-1/4 mb-4"></div>
                <div className="h-8 bg-white/10 rounded w-2/3 mb-3"></div>
                <div className="h-4 bg-white/10 rounded w-1/2"></div>
              </div>
            </motion.div>
          ) : posts.length === 0 ? (
            /* Honest, Elegant Empty State (0 Published Posts) */
            <motion.div
              key="empty-state"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35 }}
              className="bg-[#141518] text-white rounded-3xl border border-white/10 p-8 sm:p-12 lg:p-14 shadow-2xl relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-80 h-80 bg-[#DCA51B]/[0.05] rounded-full blur-3xl pointer-events-none" />
              <div className="max-w-2xl relative z-10">
                <div className="inline-flex items-center gap-2 text-[#DCA51B] text-[11px] font-bold uppercase tracking-[0.2em] font-sans mb-3">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Clinical Journal &amp; Publications</span>
                </div>
                <h3 className="font-serif font-bold text-2xl sm:text-3xl lg:text-4xl text-white mb-4 leading-tight">
                  Evidence-Based Guides in Preparation<span className="text-[#DCA51B]">.</span>
                </h3>
                <p className="text-zinc-300 text-sm sm:text-base font-sans font-light leading-relaxed mb-8">
                  Our clinical specialists and dental surgeons are curating case reviews, digital smile simulations, and patient education guides. In the meantime, explore our treatments catalog or arrange a consultation at Kush Dental Clinic.
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <Link
                    to="/blog"
                    className="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 shadow-md hover:shadow-lg transition-all"
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>Explore Journal Archive</span>
                  </Link>
                  <Link
                    to={isAuthenticated ? '/book' : '/#contact'}
                    className="btn-gold-luxury px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2"
                  >
                    <Calendar className="w-4 h-4 text-[#141518]" />
                    <span>{isAuthenticated ? 'Book Consultation' : 'SEND AN INQUIRY'}</span>
                  </Link>
                </div>
              </div>
            </motion.div>
          ) : activeCategory === 'All Topics' && leadPost ? (
            /* ---------------- MODE A: PANORAMIC LEAD + 3-COLUMN DISPATCHES ---------------- */
            <motion.div
              key="all-topics"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35 }}
              className="space-y-6 lg:space-y-8"
            >
              {/* Grand Panoramic Lead Feature (Obsidian Edition) */}
              <div className="bg-[#141518] text-white rounded-2xl sm:rounded-3xl border border-white/10 hover:border-[#DCA51B]/60 shadow-2xl hover:shadow-[0_20px_50px_rgba(220,165,27,0.15)] hover:-translate-y-1 transition-all duration-400 ease-out overflow-hidden group reveal-up">
                <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  
                  {/* Left: Cinematic Clinical Image */}
                  <div className="lg:col-span-7 relative h-[180px] sm:h-[260px] lg:h-auto min-h-[180px] lg:min-h-[280px] overflow-hidden bg-[#121316]">
                    <img 
                      src={leadPost.coverImage || '/images/blog/blog1.webp'} 
                      alt={leadPost.title} 
                      loading="lazy"
                      decoding="async"
                      width="800"
                      height="450"
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 filter brightness-95"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-black/20 lg:to-black/60" />

                    {/* Top Floating Badges */}
                    <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-[#121316]/90 backdrop-blur-md border border-[#DCA51B]/40 text-[#DCA51B] text-[10px] font-bold uppercase tracking-wider font-sans flex items-center gap-1 shadow-lg">
                        <Bookmark className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-[#DCA51B]" />
                        Featured
                      </span>
                      <span className="px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-white/95 text-zinc-900 text-[10px] font-bold uppercase tracking-wider font-sans shadow-md">
                        {leadPost.category || 'Article'}
                      </span>
                    </div>

                    {/* Bottom Metadata */}
                    <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 text-white/90 flex items-center justify-between text-[11px] sm:text-xs font-sans">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#DCA51B]" />
                        {formatDate(leadPost.publishedAt || leadPost.createdAt)}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#DCA51B]" />
                        {getReadTime(leadPost.content, leadPost.excerpt)}
                      </span>
                    </div>
                  </div>

                  {/* Right: Rich Editorial Content */}
                  <div className="lg:col-span-5 p-4 sm:p-7 lg:p-8 flex flex-col justify-between">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-[#DCA51B] text-[10px] font-bold uppercase tracking-[0.16em] font-sans mb-1.5 sm:mb-2">
                        <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        <span>Featured Article</span>
                      </div>

                      <Link to={`/blog/${leadPost.slug}`} className="block group/title">
                        <h3 className="font-serif font-bold text-lg sm:text-2xl lg:text-[26px] text-white group-hover/title:text-[#DCA51B] transition-colors leading-[1.2] tracking-tight mb-2 line-clamp-2">
                          {leadPost.title}
                        </h3>
                      </Link>

                      <p className="text-zinc-300 text-xs sm:text-sm font-sans font-light leading-relaxed line-clamp-2 mb-3.5 sm:mb-4">
                        {leadPost.excerpt}
                      </p>
                    </div>

                    {/* Author & Action */}
                    <div className="pt-3 sm:pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#1B1C20] border border-[#DCA51B]/40 flex items-center justify-center text-[#DCA51B] font-bold text-[11px] sm:text-xs font-sans shadow-xs shrink-0">
                          KD
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="text-xs sm:text-sm font-bold text-white font-sans truncate">
                              Dr. Amit Kumar
                            </span>
                            <CheckCircle2 className="w-3 h-3 text-[#DCA51B] shrink-0" />
                          </div>
                          <span className="text-[10.5px] sm:text-[11px] text-zinc-400 font-sans block truncate">
                            Chief Dental Surgeon
                          </span>
                        </div>
                      </div>

                      <Link 
                        to={`/blog/${leadPost.slug}`}
                        className="btn-gold-luxury group/btn py-1.5 px-3.5 sm:py-2 sm:px-4 text-[11px] sm:text-xs font-bold tracking-wider inline-flex items-center justify-center shrink-0"
                      >
                        <span>Read</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover/btn:translate-x-1 transition-transform" />
                      </Link>
                    </div>

                  </div>

                </div>
              </div>

              {/* 3 Companion Editorial Columns (Swipeable on mobile) */}
              {secondaryPosts.length > 0 && (
                <div className="flex overflow-x-auto snap-x snap-mandatory gap-3.5 pt-3 pb-8 -my-3 -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible md:pt-2 md:pb-6 md:-my-2 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-6 no-scrollbar">
                  {secondaryPosts.map((post) => (
                    <Link
                      key={post.id || post.slug}
                      to={`/blog/${post.slug}`}
                      className="shrink-0 w-[80vw] max-w-[310px] md:w-auto md:max-w-none snap-start bg-white rounded-2xl sm:rounded-3xl border border-[#E8E2D5] hover:border-[#DCA51B] p-4 sm:p-6 shadow-sm hover:shadow-2xl hover:-translate-y-1.5 transition-all duration-400 ease-out flex flex-col justify-between h-full group cursor-pointer reveal-up"
                    >
                      <div>
                        {/* Card Image */}
                        <div className="relative w-full h-[140px] sm:h-[170px] rounded-xl sm:rounded-2xl overflow-hidden mb-3 sm:mb-4 bg-[#141518]">
                          <img 
                            src={post.coverImage || '/images/blog/blog2.webp'} 
                            alt={post.title} 
                            loading="lazy"
                            decoding="async"
                            width="400"
                            height="200"
                            className="w-full h-full object-cover transition-transform duration-600 group-hover:scale-105 filter brightness-95"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                          
                          <div className="absolute top-3 left-3">
                            <span className="px-2.5 py-0.5 rounded-full bg-white/95 text-zinc-900 text-[10px] font-bold uppercase tracking-wider font-sans shadow-md">
                              {post.category || 'Article'}
                            </span>
                          </div>

                          <div className="absolute bottom-2.5 left-3 right-3 text-white/90 flex items-center justify-between text-[11px] font-sans">
                            <span>{formatDate(post.publishedAt || post.createdAt)}</span>
                            <span>{getReadTime(post.content, post.excerpt)}</span>
                          </div>
                        </div>

                        {/* Title */}
                        <h3 className="font-serif font-bold text-base sm:text-xl text-zinc-900 group-hover:text-[#DCA51B] transition-colors leading-snug mb-1.5 sm:mb-2.5 line-clamp-2">
                          {post.title}
                        </h3>

                        {/* Excerpt */}
                        <p className="text-zinc-600 text-xs sm:text-sm font-sans font-light leading-relaxed line-clamp-2 mb-4 sm:mb-5">
                          {post.excerpt}
                        </p>
                      </div>

                      {/* Bottom Author Row */}
                      <div className="pt-3 sm:pt-4 border-t border-[#E8E2D5] flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#FAF7F2] border border-[#DCA51B]/30 flex items-center justify-center text-[#8C6B14] font-bold text-xs font-sans">
                            KD
                          </div>
                          <div>
                            <p className="text-xs font-bold text-zinc-900 font-sans leading-tight">
                              Dr. Amit Kumar
                            </p>
                            <p className="text-[10px] text-zinc-500 font-sans">
                              {getReadTime(post.content, post.excerpt)}
                            </p>
                          </div>
                        </div>

                        <div className="w-8 h-8 rounded-full bg-[#FAF7F2] border border-[#E8E2D5] group-hover:bg-[#DCA51B] group-hover:border-[#DCA51B] group-hover:text-[#141518] text-zinc-700 flex items-center justify-center transition-all duration-300 shrink-0">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </div>
                      </div>

                    </Link>
                  ))}
                </div>
              )}

            </motion.div>
          ) : (
            /* ---------------- MODE B: FILTERED CATEGORY GRID (Swipeable on mobile) ---------------- */
            <motion.div
              key={activeCategory}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35 }}
              className="flex overflow-x-auto snap-x snap-mandatory gap-3.5 pt-3 pb-8 -my-3 -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible md:pt-2 md:pb-6 md:-my-2 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-6 lg:gap-7 no-scrollbar"
            >
              {filteredPosts.map((post) => (
                <Link
                  key={post.id || post.slug}
                  to={`/blog/${post.slug}`}
                  className="shrink-0 w-[80vw] max-w-[310px] md:w-auto md:max-w-none snap-start bg-white rounded-2xl sm:rounded-3xl border border-[#E8E2D5] hover:border-[#DCA51B]/60 p-4 sm:p-7 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between group cursor-pointer"
                >
                  <div>
                    {/* Card Image */}
                    <div className="relative w-full h-[220px] rounded-2xl overflow-hidden mb-5 bg-[#141518]">
                      <img 
                        src={post.coverImage || '/images/blog/blog1.webp'} 
                        alt={post.title} 
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-600 group-hover:scale-105 filter brightness-95"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                      
                      <div className="absolute top-3.5 left-3.5">
                        <span className="px-3 py-1 rounded-full bg-white/95 text-zinc-900 text-[10px] font-bold uppercase tracking-wider font-sans shadow-md">
                          {post.category || 'Article'}
                        </span>
                      </div>

                      <div className="absolute bottom-3 left-3.5 right-3.5 text-white/90 flex items-center justify-between text-[11px] font-sans">
                        <span>{formatDate(post.publishedAt || post.createdAt)}</span>
                        <span>{getReadTime(post.content, post.excerpt)}</span>
                      </div>
                    </div>

                    {/* Title */}
                    <h3 className="font-serif font-bold text-xl text-zinc-900 group-hover:text-[#DCA51B] transition-colors leading-snug mb-3">
                      {post.title}
                    </h3>

                    {/* Excerpt */}
                    <p className="text-zinc-600 text-xs sm:text-sm font-sans font-light leading-relaxed line-clamp-3 mb-6">
                      {post.excerpt}
                    </p>
                  </div>

                  {/* Bottom Author Row */}
                  <div className="pt-4 border-t border-[#E8E2D5] flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#FAF7F2] border border-[#DCA51B]/30 flex items-center justify-center text-[#8C6B14] font-bold text-xs font-sans">
                        KD
                      </div>
                      <div>
                        <p className="text-xs font-bold text-zinc-900 font-sans leading-tight">
                          Dr. Amit Kumar
                        </p>
                        <p className="text-[10px] text-zinc-500 font-sans">
                          {getReadTime(post.content, post.excerpt)}
                        </p>
                      </div>
                    </div>

                    <div className="w-8 h-8 rounded-full bg-[#FAF7F2] border border-[#E8E2D5] group-hover:bg-[#DCA51B] group-hover:border-[#DCA51B] group-hover:text-[#141518] text-zinc-700 flex items-center justify-center transition-all duration-300 shrink-0">
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </div>
                  </div>

                </Link>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* 4. Bottom Academic Banner Strip (Obsidian Edition) */}
        <div className="mt-6 sm:mt-10 rounded-2xl bg-[#141518] text-white border border-[#DCA51B]/25 p-5 sm:p-6 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4 reveal-up">
          <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-3.5 text-center sm:text-left">
            <div className="w-10 h-10 rounded-xl bg-[#1B1C20] border border-[#DCA51B]/40 flex items-center justify-center shrink-0 text-[#DCA51B] shadow-inner">
              <DentalMirrorIcon className="w-4 h-4" />
            </div>
            <div>
              <p className="font-serif font-bold text-base text-white leading-snug">
                Explore Our Clinical Archive
              </p>
              <p className="text-xs text-zinc-400 font-sans mt-0.5">
                Browse patient guides and smile transformation stories.
              </p>
            </div>
          </div>

          <Link 
            to="/blog"
            className="btn-gold-luxury w-full sm:w-auto justify-center py-2.5 px-5 text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer"
          >
            <span>VIEW ALL ARTICLES</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

      </div>
    </section>
  );
};
