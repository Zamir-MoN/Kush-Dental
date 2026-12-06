import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { useScrollReveal } from '../../hooks/useGsap';
import { CheckCircle2, Sparkles } from 'lucide-react';
import { 
  DentalScanIcon, 
  ToothSparkleIcon, 
  DentalImplantIcon, 
  DentalCrownIcon,
  DentalShieldIcon
} from '../common/DentalIcons';

interface TechFeature {
  num: string;
  icon: React.ElementType;
  title: string;
  subtitle: string;
  desc: string;
  highlights: string[];
}

export const PrecisionSection: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  useScrollReveal(sectionRef);

  const features: TechFeature[] = [
    {
      num: "01",
      icon: DentalScanIcon,
      title: "3D Dental Imaging",
      subtitle: "3D X-Rays",
      desc: "Safe jaw and tooth scans with up to 80% less radiation.",
      highlights: ["Low Radiation", "Fast Mapping"]
    },
    {
      num: "02",
      icon: ToothSparkleIcon,
      title: "Digital Tooth Scans",
      subtitle: "No Messy Putty",
      desc: "Quick optical scans in seconds, minimizing gagging.",
      highlights: ["Minimizes Gagging", "3D Preview"]
    },
    {
      num: "03",
      icon: DentalImplantIcon,
      title: "Guided Surgery",
      subtitle: "Guided Implants",
      desc: "Digital guides for accurate implants and faster healing.",
      highlights: ["High Accuracy", "Fast Healing"]
    },
    {
      num: "04",
      icon: DentalCrownIcon,
      title: "Ceramic Crowns",
      subtitle: "Enamel Safe",
      desc: "Tooth-colored ceramics that protect your enamel.",
      highlights: ["Natural Look", "Long-Lasting"]
    }
  ];

  return (
    <section 
      ref={sectionRef} 
      className="py-14 sm:py-18 lg:py-20 xl:py-24 px-4 sm:px-6 lg:px-12 bg-[#121316] text-white border-y border-white/10 overflow-hidden relative scroll-mt-24 sm:scroll-mt-28"
    >
      {/* Ambient Gold Core Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[850px] h-[450px] bg-[#DCA51B]/[0.07] rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-[1400px] mx-auto relative z-10">
        
        {/* Masthead */}
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12 lg:mb-14 reveal-up">
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] xl:text-5xl text-white leading-[1.15] tracking-tight mb-3">
            Modern Technology, <span className="italic font-normal text-[#DCA51B]">Gentle Care</span><span className="text-[#DCA51B]">.</span>
          </h2>
          
          <p className="text-zinc-400 text-xs sm:text-sm lg:text-base font-sans font-light leading-relaxed max-w-2xl mx-auto">
            Advanced digital dental tools designed to make every visit gentle, accurate, and comfortable.
          </p>
        </div>

        {/* 4-Pillar Dark Obsidian Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
          {features.map((item) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.num}
                className="bg-[#1B1C20] rounded-2xl sm:rounded-3xl border border-white/10 hover:border-[#DCA51B]/70 p-3.5 sm:p-6 shadow-xl hover:shadow-[0_16px_40px_rgba(220,165,27,0.18)] transition-all duration-400 ease-out flex flex-col justify-between h-full group cursor-default reveal-up"
                whileHover={{ y: -6 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              >
                <div>
                  {/* Top Card Header */}
                  <div className="flex items-center justify-between mb-2.5 sm:mb-4">
                    <span className="font-serif font-bold text-xl sm:text-3xl text-[#DCA51B] block leading-none">
                      {item.num}
                    </span>
                    <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-[#121316] border border-white/15 flex items-center justify-center text-[#DCA51B] group-hover:bg-[#DCA51B] group-hover:text-[#121316] group-hover:scale-110 group-hover:rotate-6 transition-all duration-400 shadow-inner">
                      <Icon className="w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-300" />
                    </div>
                  </div>

                  <span className="text-[9px] sm:text-[10.5px] font-bold uppercase tracking-wider text-[#DCA51B] block font-sans mb-1 truncate">
                    {item.subtitle}
                  </span>

                  <h3 className="font-serif font-bold text-sm sm:text-lg text-white group-hover:text-[#DCA51B] transition-colors leading-snug mb-1.5 sm:mb-2">
                    {item.title}
                  </h3>

                  <p className="text-zinc-400 text-[11px] sm:text-[13px] leading-snug sm:leading-relaxed font-sans font-light mb-3 sm:mb-4">
                    {item.desc}
                  </p>
                </div>

                {/* Bottom Highlight Pills */}
                <div className="pt-2.5 sm:pt-4 border-t border-white/10 flex flex-col gap-1 sm:gap-1.5">
                  {item.highlights.map((highlight, hIdx) => (
                    <div key={hIdx} className="flex items-center gap-1.5 sm:gap-2 text-[10.5px] sm:text-xs text-zinc-300 font-sans">
                      <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#DCA51B] shrink-0" />
                      <span>{highlight}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Subtle Frosted Dark Assurance Banner */}
        <div className="mt-6 sm:mt-10 rounded-2xl bg-[#18191E] border border-[#DCA51B]/25 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3.5 sm:gap-4 shadow-xl reveal-up">
          <div className="flex flex-col sm:flex-row items-center gap-2.5 sm:gap-3.5 text-center sm:text-left">
            <div className="w-9 h-9 rounded-xl bg-[#DCA51B]/15 border border-[#DCA51B]/30 flex items-center justify-center text-[#DCA51B] shrink-0">
              <DentalShieldIcon className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-bold text-white font-sans leading-snug">
                Safe, Digitally Guided Care
              </p>
              <p className="text-[11px] sm:text-xs text-zinc-400 font-sans mt-0.5">
                Every scan and plan is personally reviewed by Dr. Amit Kumar.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#DCA51B]/10 border border-[#DCA51B]/30 text-[11px] sm:text-xs font-semibold text-[#DCA51B] font-sans shrink-0">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>100% Comfort Focus</span>
          </div>
        </div>

      </div>
    </section>
  );
};
