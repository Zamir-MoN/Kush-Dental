import { useMemo, useState } from 'react';
import { testimonials, type PatientReview } from '../../data';
import { Star, ExternalLink, ArrowUpRight, Quote } from 'lucide-react';

const GOOGLE_REVIEWS_URL = 'https://share.google/tkkBE39b0yA3Pt1lJ';

const GoogleMark = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const ReviewerAvatar = ({ testimonial }: { testimonial: PatientReview }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (testimonial.avatar && !imgFailed) {
    return (
      <img
        src={testimonial.avatar}
        alt={testimonial.author}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-10 h-10 rounded-full object-cover border border-[#DCA51B]/50 group-hover:border-[#DCA51B] transition-all duration-300 shadow-xs shrink-0"
      />
    );
  }

  return (
    <div className="w-10 h-10 rounded-full bg-[#FAF7F2] border border-[#DCA51B]/35 group-hover:border-[#DCA51B] group-hover:bg-[#DCA51B] group-hover:text-[#141518] transition-all duration-300 flex items-center justify-center text-[#9E6D03] font-serif font-bold text-sm shadow-xs shrink-0">
      {testimonial.author.charAt(0).toUpperCase()}
    </div>
  );
};

export const PatientStories = () => {
  const uniqueTestimonials = useMemo(() => {
    const seenUrls = new Set<string>();
    const seenContent = new Set<string>();
    return testimonials.filter((item) => {
      const normUrl = item.url?.trim().toLowerCase();
      const normContent = `${item.author.trim().toLowerCase()}|${item.text.trim().toLowerCase()}`;
      if ((normUrl && seenUrls.has(normUrl)) || seenContent.has(normContent)) {
        return false;
      }
      if (normUrl) seenUrls.add(normUrl);
      seenContent.add(normContent);
      return true;
    });
  }, []);

  return (
    <section className="py-10 sm:py-16 lg:py-18 xl:py-20 bg-[#FAF7F2] border-y border-[#E8E2D5] overflow-hidden scroll-mt-24 sm:scroll-mt-28">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12 mb-5 sm:mb-10 text-center">
        <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] text-zinc-900 leading-tight mb-2 tracking-tight">
          Patient Stories
        </h2>
        <p className="text-zinc-600 text-xs sm:text-sm lg:text-base font-sans font-light max-w-xl mx-auto leading-relaxed mb-4 sm:mb-6">
          Real feedback from patients who trust Kush Dental Clinic.
        </p>

        {/* Google Reviews Summary Pill */}
        <a
          href={GOOGLE_REVIEWS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 sm:gap-3 bg-white border border-[#E8E2D5] hover:border-[#DCA51B] rounded-full px-3.5 py-2 sm:px-5 sm:py-2.5 shadow-sm transition-colors max-w-full"
        >
          <GoogleMark />
          <div className="flex items-center gap-0.5 text-[#DCA51B]">
            <Star className="w-3.5 h-3.5 fill-[#DCA51B] text-[#DCA51B] sm:hidden" />
            {[1, 2, 3, 4, 5].map((star) => (
              <Star key={star} className="hidden sm:block w-4 h-4 fill-[#DCA51B] text-[#DCA51B]" />
            ))}
          </div>
          <span className="text-xs sm:text-sm font-semibold text-zinc-800 font-sans whitespace-nowrap">
            4.8 <span className="text-zinc-400 font-normal">&bull;</span> 112 <span className="hidden sm:inline">Google </span>Reviews
          </span>
          <span className="h-3.5 w-px bg-zinc-200 shrink-0" aria-hidden="true" />
          <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#9E6D03] whitespace-nowrap">
            <span>View</span>
            <span className="hidden sm:inline">on Google</span>
            <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          </span>
        </a>
      </div>

      {uniqueTestimonials.length > 0 ? (
        <div className="relative">
          <div
            className="flex gap-3.5 sm:gap-5 px-4 sm:px-6 lg:px-12 w-max animate-marquee-scroll hover:[animation-play-state:paused] py-5 sm:py-6 -my-3"
            style={{ animationDuration: `${Math.max(38, uniqueTestimonials.length * 7)}s` }}
          >
            {[...uniqueTestimonials, ...uniqueTestimonials, ...uniqueTestimonials].map((testimonial, i) => (
              <a
                key={i}
                href={testimonial.url || GOOGLE_REVIEWS_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Read ${testimonial.author}'s review on Google`}
                className="w-[275px] sm:w-[345px] shrink-0 bg-white text-zinc-800 border border-[#E8E2D5] hover:border-[#DCA51B] p-4 sm:p-6 rounded-2xl sm:rounded-3xl flex flex-col justify-between group cursor-pointer shadow-[0_6px_24px_rgba(20,21,24,0.05)] hover:shadow-[0_18px_42px_rgba(220,165,27,0.16)] hover:-translate-y-1.5 transition-all duration-300 ease-out"
              >
                <div>
                  {/* Top: Reviewer Profile + Google Badge */}
                  <div className="flex items-center justify-between gap-2.5 sm:gap-3 mb-3 sm:mb-4">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      <ReviewerAvatar testimonial={testimonial} />
                      <div className="min-w-0">
                        <h3 className="font-serif font-bold text-sm sm:text-[15px] text-zinc-900 group-hover:text-[#9E6D03] transition-colors truncate">
                          {testimonial.author}
                        </h3>
                        <span className="text-[11px] text-zinc-500 font-sans block truncate">
                          {testimonial.date || 'Patient at Kush Dental'}
                        </span>
                      </div>
                    </div>

                    <div
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#FAF7F2] border border-[#E8E2D5] group-hover:border-[#DCA51B]/50 flex items-center justify-center shrink-0 transition-colors"
                      title="Google Review"
                    >
                      <GoogleMark />
                    </div>
                  </div>

                  {/* Rating + Quote Accent */}
                  <div className="flex items-center justify-between mb-2.5 sm:mb-3">
                    <div className="flex gap-1 text-[#DCA51B]">
                      {Array.from({ length: testimonial.rating ?? 5 }).map((_, starIdx) => (
                        <Star
                          key={starIdx}
                          className="w-3.5 h-3.5 fill-[#DCA51B] text-[#DCA51B]"
                        />
                      ))}
                    </div>
                    <Quote className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#DCA51B]/35 group-hover:text-[#DCA51B]/65 transition-colors" />
                  </div>

                  {/* Review Body */}
                  <p className="text-zinc-700 text-[13px] sm:text-sm leading-relaxed mb-4 sm:mb-5 font-sans font-normal line-clamp-4 min-h-[84px] sm:min-h-[88px]">
                    &ldquo;{testimonial.text}&rdquo;
                  </p>
                </div>

                {/* Bottom Action Footer */}
                <div className="pt-3 sm:pt-3.5 border-t border-[#EAE5D9] flex items-center justify-between gap-2 text-[10.5px] sm:text-[11px] font-sans">
                  <span className="font-semibold uppercase tracking-wider text-zinc-400 truncate">
                    <span className="sm:hidden">Google Review</span>
                    <span className="hidden sm:inline">Verified Google Review</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#9E6D03] group-hover:text-[#141518] transition-colors shrink-0">
                    <span>Read on Google</span>
                    <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                  </span>
                </div>
              </a>
            ))}
          </div>
        </div>
      ) : (
        <div className="max-w-xl mx-auto px-4 text-center">
          <a
            href={GOOGLE_REVIEWS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#DCA51B] hover:bg-[#C49216] text-[#141518] font-bold text-xs uppercase tracking-wider transition-all shadow-sm hover:shadow"
          >
            <span>Read All 112 Google Reviews</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      )}
    </section>
  );
};
