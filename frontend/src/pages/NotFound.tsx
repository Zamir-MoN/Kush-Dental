import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Home, PhoneCall, Stethoscope } from 'lucide-react';
import { useDocumentHead } from '../hooks/useDocumentHead';

export const NotFound: React.FC = () => {
  useDocumentHead({
    title: 'Page Not Found | Kush Dental Clinic',
    description: 'The page you are looking for does not exist or has been moved.',
    robots: 'noindex, nofollow',
    canonicalPath: undefined,
    jsonLd: null
  });

  return (
    <section className="relative min-h-[78vh] flex items-center justify-center overflow-hidden bg-[#FAF7F2] px-4 py-24">
      {/* Subtle ambient warmth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full bg-[#DCA51B]/[0.07] blur-3xl"
      />

      <div className="relative z-10 w-full max-w-2xl mx-auto text-center">
        {/* Clean 404 Numeral */}
        <p className="font-serif font-bold text-7xl sm:text-8xl tracking-tight text-[#DCA51B]/30 leading-none select-none mb-3">
          404
        </p>

        {/* Gold Accent Divider */}
        <div className="w-12 h-[2px] bg-[#DCA51B] mx-auto mb-6 rounded-full" />

        {/* Heading */}
        <h1 className="font-serif font-bold text-3xl sm:text-5xl text-[#141518] tracking-tight mb-4">
          Page Not Found
        </h1>

        {/* Explanation */}
        <p className="font-sans text-sm sm:text-base text-zinc-600 leading-relaxed mb-10 max-w-md mx-auto">
          The page you are looking for doesn&apos;t exist, may have been relocated, or is temporarily unavailable.
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 whitespace-nowrap px-7 py-3.5 rounded-full bg-[#DCA51B] hover:bg-[#C49216] text-[#141518] font-bold text-xs uppercase tracking-wider transition-all shadow-sm hover:shadow cursor-pointer"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Return to Home</span>
          </Link>

          <Link
            to="/services"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 whitespace-nowrap px-7 py-3.5 rounded-full border border-zinc-300 hover:border-[#DCA51B] text-[#141518] hover:text-[#B8860B] font-bold text-xs uppercase tracking-wider transition-all bg-white/80 backdrop-blur-sm cursor-pointer"
          >
            <Stethoscope className="w-4 h-4 shrink-0" />
            <span>Explore Services</span>
          </Link>

          <Link
            to="/urgent-visit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 whitespace-nowrap px-7 py-3.5 rounded-full border border-red-200 text-red-700 hover:bg-red-50 hover:border-red-300 font-bold text-xs uppercase tracking-wider transition-all bg-white/80 cursor-pointer"
          >
            <PhoneCall className="w-4 h-4 shrink-0" />
            <span>Urgent Visit</span>
          </Link>
        </div>

        {/* Helpful Secondary Link */}
        <div className="mt-10 pt-8 border-t border-zinc-200/70">
          <Link
            to="/book"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-[#141518] transition-colors"
          >
            <span>Looking to schedule an appointment?</span>
            <span className="text-[#B8860B] inline-flex items-center gap-1">
              Book a Visit <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
};

export default NotFound;
