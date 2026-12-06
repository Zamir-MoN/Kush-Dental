import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { AnimatedWaveContours } from '../common/AnimatedWaveContours';

export const BlogNewsletter = () => {
  return (
    <div className="relative my-20 overflow-hidden rounded-[32px] bg-[#121316] text-white p-8 sm:p-12 lg:p-16 border border-white/10 shadow-2xl">
      {/* Background Topographic Wave Contours (Exact multi-line water contour wave flow) */}
      <AnimatedWaveContours opacity="opacity-55" strokeColor="#DCA51B" strokeWidth={1.35} speed="water" />

      {/* Background Gold Ambient Glowing Core */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[320px] bg-[#DCA51B]/15 rounded-full blur-[100px] pointer-events-none animate-newsletter-glow" />

      <div className="relative z-10 max-w-3xl mx-auto text-center">
        <h3 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-normal leading-tight text-white mb-4">
          Ideas for Healthier, <br />
          <span className="italic text-[#DCA51B] font-light">More Confident Smiles</span>.
        </h3>

        <p className="text-zinc-300 text-sm sm:text-base max-w-xl mx-auto leading-relaxed mb-8 font-light">
          Explore practical oral-health guidance, modern treatment insights, and preventive care advice from the Kush Dental team to help you make informed decisions about your smile.
        </p>

        <div className="flex justify-center">
          <Link
            to="/services"
            className="btn-gold-luxury px-8 py-3.5 text-xs sm:text-sm font-bold tracking-wider rounded-xl cursor-pointer inline-flex items-center justify-center gap-2 group transition-all"
          >
            <span>Explore Our Services</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>
      </div>
    </div>
  );
};

export const BlogClosingCta = BlogNewsletter;
