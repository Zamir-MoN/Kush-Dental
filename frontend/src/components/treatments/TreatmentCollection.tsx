import { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useScrollReveal } from '../../hooks/useGsap';
import { treatments } from '../../data';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { 
  ToothSparkleIcon, 
  SmileCurveIcon, 
  DentalImplantIcon, 
  DentalCrownIcon, 
  DentalShieldIcon 
} from '../common/DentalIcons';

export const TreatmentCollection = () => {
  const sectionRef = useRef<HTMLElement>(null);
  useScrollReveal(sectionRef);
  
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);

  const toggleAccordion = (index: number) => {
    setExpandedIndex(expandedIndex === index ? null : index);
  };

  const getTreatmentIcon = (index: number) => {
    switch(index) {
      case 0: return SmileCurveIcon;
      case 1: return ToothSparkleIcon;
      case 2: return DentalImplantIcon;
      case 3: return DentalShieldIcon;
      default: return DentalCrownIcon;
    }
  };

  return (
    <section ref={sectionRef} className="py-12 sm:py-16 lg:py-18 xl:py-20 px-4 sm:px-6 lg:px-12 bg-[#FAF7F2] border-t border-[#E8E2D5] overflow-hidden scroll-mt-24 sm:scroll-mt-28">
      <div className="max-w-[1400px] mx-auto">
        
        <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-10 reveal-up">
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] text-zinc-900 leading-tight mb-2 tracking-tight">
            Treatment Collection
          </h2>
          <p className="text-zinc-600 text-xs sm:text-sm lg:text-base font-sans font-light leading-relaxed">
            Personalized treatments for lasting oral health and natural smiles.
          </p>
        </div>
        
        <div className="space-y-2.5 max-w-4xl mx-auto reveal-up">
          {treatments.slice(0, 5).map((treatment, i) => {
            const isExpanded = expandedIndex === i;
            const TreatmentIcon = getTreatmentIcon(i);
            
            return (
              <div 
                key={i} 
                className={`border rounded-2xl transition-all duration-300 group hover:-translate-y-0.5 ${
                  isExpanded 
                    ? 'bg-white shadow-lg border-[#DCA51B]' 
                    : 'bg-white/70 hover:bg-white border-[#E8E2D5] hover:border-[#DCA51B]/50 hover:shadow-md'
                }`}
              >
                <button
                  id={`accordion-button-${i}`}
                  type="button"
                  className="w-full text-left py-4 sm:py-4.5 px-4 sm:px-6 flex justify-between items-center cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-[#DCA51B] focus:ring-inset rounded-2xl"
                  onClick={() => toggleAccordion(i)}
                  aria-expanded={isExpanded}
                  aria-controls={`accordion-panel-${i}`}
                >
                  <div className="flex items-center gap-3 sm:gap-4">
                    <div className="w-8 h-8 rounded-lg bg-[#FAF7F2] border border-[#E8E2D5] text-[#DCA51B] flex items-center justify-center shrink-0 group-hover:scale-110 group-hover:border-[#DCA51B]/50 transition-all duration-300">
                      <TreatmentIcon className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
                      <span className="font-serif font-bold text-base sm:text-lg text-zinc-900 group-hover:text-[#DCA51B] transition-colors duration-200">
                        0{i + 1}. {treatment.title}
                      </span>
                      <span className="text-[10px] sm:text-xs font-sans font-bold tracking-widest text-[#DCA51B] uppercase">
                        {treatment.subtitle}
                      </span>
                    </div>
                  </div>
                  
                  <motion.div
                    animate={{ rotate: isExpanded ? 180 : 0 }}
                    transition={{ duration: 0.3 }}
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isExpanded ? 'bg-[#DCA51B] text-[#141518]' : 'bg-[#FAF7F2] text-zinc-600 group-hover:bg-[#FAF0D8] group-hover:text-[#141518]'
                    }`}
                  >
                    <ChevronDown className="w-4 h-4" />
                  </motion.div>
                </button>
                
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div 
                      id={`accordion-panel-${i}`}
                      role="region"
                      aria-labelledby={`accordion-button-${i}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] as const }}
                      className="overflow-hidden"
                    >
                      <div className="px-4 sm:px-6 pb-5 sm:pb-6 pt-1 w-full">
                        <p className="text-zinc-600 text-xs sm:text-sm leading-relaxed mb-4 font-sans font-light">
                          {treatment.description}
                        </p>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-5">
                          {treatment.benefits.map((benefit, idx) => (
                            <div key={idx} className="flex items-start gap-2 text-zinc-800 font-sans text-xs">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#DCA51B] shrink-0 mt-0.5" />
                              <span>{benefit}</span>
                            </div>
                          ))}
                        </div>
                        
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E8E2D5]/70 mt-3">
                          <div className="flex flex-wrap gap-1.5">
                            {treatment.metadata.map((meta, idx) => (
                              <span key={idx} className="bg-[#FAF7F2] border border-[#E8E2D5] px-2.5 py-0.5 rounded-lg text-[11px] font-semibold text-zinc-600">
                                {meta}
                              </span>
                            ))}
                          </div>
                          <Link 
                            to={`/services/${treatment.slug}`}
                            className="text-xs font-bold uppercase tracking-wider text-zinc-900 hover:text-[#DCA51B] inline-flex items-center gap-1.5 transition-colors group/link"
                            aria-label={`Detailed care guide for ${treatment.title}`}
                          >
                            <span>Learn More</span>
                            <span className="text-[#DCA51B] group-hover/link:translate-x-0.5 transition-transform">&rarr;</span>
                          </Link>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
        
        <div className="text-center mt-8 sm:mt-10 reveal-up">
          <Link 
            to="/services" 
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-900 hover:text-[#DCA51B] border-b border-zinc-400 hover:border-[#DCA51B] pb-1 transition-colors group"
          >
            <span>VIEW FULL CLINICAL DIRECTORY</span>
            <span className="group-hover:translate-x-1 transition-transform">&rarr;</span>
          </Link>
        </div>
      </div>
    </section>
  );
};
