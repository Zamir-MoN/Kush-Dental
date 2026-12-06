import React from 'react';
import { Calendar, Clock, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BlogAuthorFooter } from './BlogAuthorFooter';

interface FeaturedPostSpotlightProps {
  post: any;
  cardRef?: React.Ref<HTMLDivElement>;
}

export const FeaturedPostSpotlight = ({ post, cardRef }: FeaturedPostSpotlightProps) => {
  return (
    <div
      ref={cardRef}
      data-blog-post-id={post?.id != null ? String(post.id) : post?.slug}
      data-article-slug={post?.slug}
      data-testid="blog-article-card-featured"
      className="relative mb-6 sm:mb-8 scroll-mt-28 sm:scroll-mt-32"
    >
      {/* Decorative ambient background */}
      <div className="absolute -inset-1 bg-gradient-to-r from-[#DCA51B]/12 via-transparent to-[#DCA51B]/8 rounded-3xl blur-xl opacity-50 pointer-events-none" />

      <div className="relative luxury-card rounded-2xl sm:rounded-3xl overflow-hidden shadow-[0_8px_28px_rgba(20,21,24,0.06)] hover:shadow-[0_18px_42px_rgba(220,165,27,0.12),0_6px_16px_rgba(20,21,24,0.05)] transition-all duration-300 border border-[#E8E2D5]">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-0">
          
          {/* Image Side (Compact & Proportional) */}
          <div className="md:col-span-5 relative h-52 sm:h-60 md:h-auto min-h-[200px] md:min-h-[260px] max-h-[320px] overflow-hidden group">
            <img
              src={post.coverImage || 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?q=80&w=800&auto=format&fit=crop'}
              alt={post.title}
              loading="lazy"
              decoding="async"
              width="800"
              height="500"
              className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
            
            {/* Overlay Badges */}
            <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-1 bg-[#141518]/90 backdrop-blur-md text-[#DCA51B] text-[10px] sm:text-[11px] font-bold uppercase tracking-wider rounded-full border border-white/10 flex items-center gap-1 font-sans">
                <Sparkles className="w-3 h-3" />
                Featured Study
              </span>
              <span className="px-2.5 py-0.5 bg-[#FAF7F2]/95 backdrop-blur-md text-[#141518] text-[10px] sm:text-[11px] font-bold uppercase tracking-wider rounded-full font-sans">
                {post.category || 'Article'}
              </span>
            </div>

            <div className="absolute bottom-3 left-3 right-3 text-white flex items-center justify-between text-[11px] font-medium font-sans">
              <span className="flex items-center gap-1.5 opacity-90">
                <Calendar className="w-3 h-3 text-[#DCA51B]" />
                {post.publishedAt ? new Date(post.publishedAt).toLocaleDateString() : 'Recent'}
              </span>
              <span className="flex items-center gap-1.5 opacity-90">
                <Clock className="w-3 h-3 text-[#DCA51B]" />
                5 min read
              </span>
            </div>
          </div>

          {/* Details Side (Clean, Compact, Balanced) */}
          <div className="md:col-span-7 p-4 sm:p-5 lg:p-6 flex flex-col justify-between bg-[#FCFBF8]">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-[10px] font-bold text-[#DCA51B] uppercase tracking-[0.2em] font-sans">
                  Lead Surgeon Case Review
                </span>
              </div>

              <Link to={`/blog/${post.slug}`} className="group block mb-2">
                <h2 className="font-serif font-bold text-lg sm:text-xl md:text-2xl text-[#141518] leading-snug group-hover:text-[#DCA51B] transition-colors line-clamp-2">
                  {post.title}
                </h2>
              </Link>

              <p className="font-sans text-zinc-600 text-xs sm:text-sm leading-relaxed mb-3 line-clamp-2 sm:line-clamp-3 font-normal">
                {post.excerpt}
              </p>

              {/* Tags */}
              {post.tags && post.tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mb-3">
                  {post.tags.slice(0, 3).map((tag: string) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 bg-[#FAF7F2] border border-[#E8E2D5] text-zinc-600 text-[11px] rounded-md font-medium font-sans"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <BlogAuthorFooter post={post} />
          </div>

        </div>
      </div>
    </div>
  );
};
