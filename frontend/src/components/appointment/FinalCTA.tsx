import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { useScrollReveal } from '../../hooks/useGsap';
import { usePatientAuth } from '../../context/PatientAuthContext';
import { Calendar } from 'lucide-react';
import { WaterDropRipples } from '../common/WaterDropRipples';

export const FinalCTA = () => {
  const sectionRef = useRef<HTMLElement>(null);
  useScrollReveal(sectionRef);
  const { isAuthenticated } = usePatientAuth();
  const bookingTarget = isAuthenticated ? '/book' : '/#contact';

  return (
    <section ref={sectionRef} className="py-10 sm:py-18 lg:py-20 px-4 sm:px-6 lg:px-12 bg-[#141518] text-white text-center relative overflow-hidden scroll-mt-24 sm:scroll-mt-28">
      {/* Animated Water Drop Ripple Circles */}
      <WaterDropRipples />

      {/* Soft Radial Gold Ambient Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[350px] bg-[#DCA51B]/[0.08] rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 max-w-3xl mx-auto reveal-up">
        <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl mb-2.5 sm:mb-4 text-white leading-tight font-normal">
          Excellence in Every <span className="italic font-normal text-[#DCA51B]">Smile</span><span className="text-[#DCA51B]">.</span>
        </h2>

        <p className="text-zinc-300 text-xs sm:text-sm lg:text-base mb-5 sm:mb-8 font-sans font-light max-w-md mx-auto leading-relaxed">
          Book a checkup, cleaning, or smile makeover in our gentle clinic.
        </p>

        <div className="flex flex-row flex-wrap justify-center items-center gap-2.5 sm:gap-4">
          <Link 
            to={bookingTarget} 
            className="btn-gold-solid group cursor-pointer py-2.5 px-5 sm:py-3 sm:px-7 text-[11px] sm:text-xs font-bold tracking-wider rounded-full shadow-lg shadow-[#DCA51B]/25 whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 group-hover:rotate-12 transition-transform duration-300" />
            <span>{isAuthenticated ? 'BOOK YOUR VISIT' : 'SEND INQUIRY'}</span>
          </Link>

          <Link 
            to="/about" 
            className="btn-gold-luxury group cursor-pointer py-2.5 px-5 sm:py-3 sm:px-7 text-[11px] sm:text-xs font-bold tracking-wider rounded-full shadow-sm whitespace-nowrap"
          >
            <span>ABOUT US</span>
          </Link>
        </div>
      </div>
    </section>
  );
};
