import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useScrollReveal } from '../../hooks/useGsap';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import { usePatientAuth } from '../../context/PatientAuthContext';
import { ArrowRight, ArrowUpRight, CheckCircle2, X, Calendar } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  DentalMirrorIcon,
  ToothSparkleIcon,
  DentalImplantIcon,
  DentalCrownIcon,
  ToothIcon,
  SmileCurveIcon,
  DentalScanIcon,
  DentalShieldIcon
} from '../common/DentalIcons';
import { services as allDataServices } from '../../data';

interface ServiceItem {
  id: number;
  number: string;
  slug: string;
  title: string;
  category: string;
  categoryLabel: string;
  desc: string;
  benefits: string[];
  duration: string;
  icon: React.ComponentType<{ className?: string }>;
  img: string;
  isDark: boolean;
  inverted: boolean;
  scriptText?: string;
  scriptPosition?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  imgPosition?: string;
}

const getServiceGridIcon = (id: number) => {
  switch (id) {
    case 1: return DentalImplantIcon; // 01 Dental Implants
    case 2: return SmileCurveIcon;    // 02 Smile Design
    case 3: return ToothSparkleIcon;  // 03 Clear Aligners
    case 4: return DentalCrownIcon;    // 04 Root Canal Treatment
    case 5: return DentalCrownIcon;    // 05 Crown and Bridge
    case 6: return DentalMirrorIcon;   // 06 Wisdom Tooth Removal
    case 7: return DentalMirrorIcon;   // 07 Minor Oral Surgery
    case 8: return ToothSparkleIcon;   // 08 Teeth Whitening
    case 9: return ToothIcon;          // 09 Dental Cavity Restoration
    case 10: return ToothSparkleIcon;  // 10 Laser Soft Tissue Treatment
    case 11: return DentalScanIcon;    // 11 Diagnostic OPG and CBCT
    case 12: return DentalShieldIcon;  // 12 Geriatric Dental Care
    default: return ToothIcon;
  }
};

const scriptTexts: Record<number, { text: string; position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' }> = {
  1: { text: 'Durable\nNatural\nStrength', position: 'bottom-right' },
  2: { text: 'Harmonious\nRadiant\nConfidence', position: 'top-right' },
  3: { text: 'Discreet\nWire-Free\nComfort', position: 'bottom-left' },
  4: { text: 'Gentle\nLasting\nRelief', position: 'bottom-right' },
  5: { text: 'Durable\nSeamless\nCeramics', position: 'top-left' },
  6: { text: 'Gentle\nSafe\nRecovery', position: 'bottom-right' },
  7: { text: 'Hospital\nSterile\nPrecision', position: 'bottom-left' },
  8: { text: 'Whiter\nBrighter\nYou', position: 'top-right' },
  9: { text: 'Invisible\nNatural\nEnamel', position: 'bottom-right' },
  10: { text: 'Gentle\nDiode\nLaser', position: 'top-left' },
  11: { text: '3D Digital\nSub-Millimeter\nClarity', position: 'bottom-right' },
  12: { text: 'Compassionate\nSenior\nCare', position: 'bottom-left' }
};

const services: ServiceItem[] = allDataServices.map((s, idx) => ({
  id: s.id,
  number: s.number,
  slug: s.slug,
  title: s.title,
  category: s.category,
  categoryLabel: s.categoryLabel,
  desc: s.desc,
  benefits: s.benefits,
  duration: s.duration,
  icon: getServiceGridIcon(s.id),
  img: s.image,
  isDark: idx % 2 === 0, // Alternates dark & light cards for luxury visual rhythm
  inverted: idx % 2 !== 0,
  scriptText: scriptTexts[s.id]?.text || 'Personalized\nGentle\nCare',
  scriptPosition: scriptTexts[s.id]?.position || 'bottom-right'
}));

const categories = [
  { name: 'All Services', count: services.length },
  { name: 'Surgical', count: services.filter(s => s.category === 'Surgical').length },
  { name: 'Cosmetic', count: services.filter(s => s.category === 'Cosmetic').length },
  { name: 'Restorative', count: services.filter(s => s.category === 'Restorative').length },
  { name: 'Preventive', count: services.filter(s => s.category === 'Preventive').length }
];

export const ServicesGrid = () => {
  const [activeCategory, setActiveCategory] = useState('All Services');
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  useScrollReveal(sectionRef);
  const { isAuthenticated } = usePatientAuth();

  const { modalRef } = useModalAccessibility({
    isOpen: !!selectedService,
    onClose: () => setSelectedService(null),
  });

  useEffect(() => {
    if (selectedService) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [selectedService]);

  // Smooth scroll to targeted service if URL has hash (e.g., #service-01)
  useEffect(() => {
    if (window.location.hash) {
      const targetId = window.location.hash.replace('#', '');
      const el = document.getElementById(targetId);
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 200);
      }
    }
  }, []);

  const filteredServices = services.filter(s =>
    activeCategory === 'All Services' || s.category === activeCategory
  );

  return (
    <section id="treatments-grid" ref={sectionRef} className="py-12 sm:py-16 lg:py-18 xl:py-20 bg-[#FAF7F2] relative z-10 overflow-hidden scroll-mt-24 sm:scroll-mt-28">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12">
        <h2 className="sr-only">Comprehensive Dental Treatments and Clinical Solutions</h2>

        {/* Category Navigation Pills with Sliding Obsidian Indicator */}
        <div className="flex justify-center mb-10 sm:mb-14 reveal-up">
          <div className="bg-[#FCFBF8] rounded-2xl p-2 sm:p-2.5 border border-[#E8E2D5] shadow-xs flex flex-wrap justify-center gap-1.5 sm:gap-2">
            {categories.map((cat) => {
              const isActive = activeCategory === cat.name;
              return (
                <button
                  key={cat.name}
                  onClick={() => setActiveCategory(cat.name)}
                  className={`relative px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl font-sans text-xs uppercase font-bold tracking-wider transition-all duration-300 flex items-center gap-2 cursor-pointer select-none ${isActive
                    ? 'text-white'
                    : 'bg-[#FAF7F2] text-zinc-600 hover:text-zinc-900'
                    }`}
                >
                  {/* Sliding Obsidian Pill Background */}
                  {isActive && (
                    <motion.div
                      layoutId="servicesActivePill"
                      className="absolute inset-0 bg-[#141518] rounded-xl shadow-md z-0"
                      transition={{ type: "spring", stiffness: 360, damping: 28, mass: 0.8 }}
                    />
                  )}

                  <span className="relative z-10">{cat.name}</span>
                  <span className={`relative z-10 text-[10px] px-1.5 py-0.5 rounded-md font-sans transition-colors ${isActive ? 'bg-[#DCA51B] text-[#141518] font-extrabold shadow-sm' : 'bg-[#E8E2D5] text-zinc-600 font-semibold'
                    }`}>
                    {cat.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2-Column Curved Architectural Bento Cards */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeCategory}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={`w-full ${filteredServices.length === 1 ? 'max-w-[700px] mx-auto' : 'grid grid-cols-2 gap-3 sm:gap-6 lg:gap-8 items-stretch'}`}
          >
            {filteredServices.map((service, index) => {
              const Icon = service.icon;
              // TRUE ZIGZAG ARCHITECTURAL RHYTHM:
              // Row 0, 2, 4 (even rows): Both cards have [Content Left | Image Right] (isInverted = false)
              //   - Left Col (col 0): Dark Obsidian (#141518)
              //   - Right Col (col 1): Pure White (#FFFFFF)
              // Row 1, 3, 5 (odd rows): Both cards have [Image Left | Content Right] (isInverted = true)
              //   - Left Col (col 0): Pure White (#FFFFFF)
              //   - Right Col (col 1): Dark Obsidian (#141518)
              const row = Math.floor(index / 2);
              const col = index % 2;
              const isDark = (row + col) % 2 === 0;
              const isInverted = row % 2 === 1;
              const cardBg = isDark ? '#141518' : '#FFFFFF';
              const scriptPos = !isInverted
                ? (isDark ? 'bottom-right' : 'top-right')
                : (isDark ? 'bottom-left' : 'top-left');

              return (
                <div
                  key={service.id}
                  id={`service-${service.number}`}
                  tabIndex={0}
                  role="region"
                  aria-label={`${service.title} - Click or press Enter to preview`}
                  onClick={() => setSelectedService(service)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setSelectedService(service);
                    }
                  }}
                  className={`relative rounded-2xl sm:rounded-[30px] overflow-hidden shadow-md hover:shadow-2xl hover:-translate-y-1.5 transition-all duration-500 ease-out border group cursor-pointer flex flex-col h-full scroll-mt-32 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-offset-2 ${isInverted ? 'sm:flex-row-reverse' : 'sm:flex-row'
                    } ${isDark
                      ? 'bg-[#141518] text-white border-white/10 hover:border-[#DCA51B]/60 hover:shadow-[#DCA51B]/15 focus-visible:ring-offset-[#141518]'
                      : 'bg-white text-zinc-900 border-[#E8E2D5] hover:border-[#DCA51B]/70 hover:shadow-xl focus-visible:ring-offset-[#FAF7F2]'
                    }`}
                >

                  {/* Content Column */}
                  <div className={`order-2 sm:order-none flex-1 w-full sm:w-[55%] lg:w-[56%] p-3 sm:p-6 lg:p-7.5 flex flex-col justify-between relative z-10 ${isInverted ? 'sm:pl-6 lg:pl-8' : 'sm:pr-4 lg:pr-6'
                    }`}>
                    <div>
                      {/* Eyebrow: Icon + Category Badge */}
                      <div className="flex items-center gap-1.5 sm:gap-2 mb-1.5 sm:mb-3 min-w-0">
                        <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#DCA51B] shrink-0" />
                        <span className={`text-[8.5px] sm:text-[11px] font-bold uppercase tracking-[0.12em] sm:tracking-[0.16em] font-sans truncate ${isDark ? 'text-[#DCA51B]' : 'text-[#8C5D00]'
                          }`}>
                          {service.categoryLabel}
                        </span>
                      </div>

                      {/* Service Title */}
                      <h3 className={`font-serif font-bold text-sm sm:text-[22px] lg:text-2xl leading-tight mb-1 sm:mb-2 line-clamp-1 sm:line-clamp-none transition-colors ${isDark ? 'text-white group-hover:text-[#FAF7F2]' : 'text-zinc-900 group-hover:text-black'
                        }`}>
                        {service.title}
                      </h3>

                      {/* Short Description */}
                      <p className={`text-[11px] sm:text-[12.5px] leading-snug sm:leading-relaxed mb-3 sm:mb-4 line-clamp-2 font-sans font-light ${isDark ? 'text-zinc-300' : 'text-zinc-600'
                        }`}>
                        {service.desc}
                      </p>

                      {/* 3 Checkpoint Benefits (Desktop/Tablet) */}
                      <div className="hidden sm:block space-y-1.5 sm:space-y-2 mb-5 sm:mb-6">
                        {service.benefits.map((benefit, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#DCA51B] shrink-0" />
                            <span className={`text-xs sm:text-[12.5px] font-sans font-normal leading-snug ${isDark ? 'text-zinc-200' : 'text-zinc-700'
                              }`}>
                              {benefit}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bottom Action Buttons: Solid Gold Book + Secondary View Details */}
                    <div
                      className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-3 pt-1 shrink-0 relative z-20"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <Link
                        to={isAuthenticated ? `/book?service=${encodeURIComponent(service.slug)}` : `/?service=${encodeURIComponent(service.slug)}#contact`}
                        onClick={(e) => e.stopPropagation()}
                        className="btn-gold-solid group/book px-2 sm:px-5 py-1.5 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 sm:gap-1.5 shadow-md hover:shadow-lg transition-all cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-offset-2 shrink-0 whitespace-nowrap"
                        aria-label={`Book appointment for ${service.title}`}
                      >
                        <span>BOOK</span>
                        <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 group-hover/book:translate-x-0.5 transition-transform" />
                      </Link>

                      <Link
                        to={`/services/${service.slug}`}
                        onClick={(e) => e.stopPropagation()}
                        className={`px-2 sm:px-5 py-1.5 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-all duration-200 shadow-xs hover:shadow-md cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] focus-visible:ring-offset-2 group/btn shrink-0 whitespace-nowrap ${
                          isDark
                            ? 'border border-white/20 bg-white/5 hover:bg-white/10 text-white/90 hover:text-[#DCA51B] hover:border-[#DCA51B]/60'
                            : 'border border-[#E8E2D5] bg-[#FAF7F2] hover:bg-[#F2ECE1] text-zinc-800 hover:text-black hover:border-[#DCA51B]'
                        }`}
                        aria-label={`View treatment details for ${service.title}`}
                      >
                        <span className="sm:hidden">DETAILS</span>
                        <span className="hidden sm:inline">VIEW DETAILS</span>
                        <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#DCA51B] shrink-0 transition-transform duration-200 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" />
                      </Link>
                    </div>
                  </div>

                  {/* Image Column */}
                  <div className={`order-1 sm:order-none w-full sm:w-[45%] lg:w-[44%] h-28 sm:h-auto relative overflow-hidden shrink-0 ${isDark ? 'bg-[#141518]' : 'bg-white'
                    }`}>
                    <img
                      src={service.img}
                      alt={service.title}
                      loading="lazy"
                      decoding="async"
                      width="600"
                      height="400"
                      style={service.imgPosition ? { objectPosition: service.imgPosition } : undefined}
                      className="w-full h-full object-cover object-[center_35%] sm:object-center transition-transform duration-700 ease-out group-hover:scale-106"
                    />

                    {/* Soft gradient overlay for contrast */}
                    <div className={`absolute inset-0 pointer-events-none ${isDark
                      ? 'bg-gradient-to-t from-black/65 via-black/15 to-transparent'
                      : 'bg-gradient-to-b from-white/20 via-transparent to-transparent'
                      }`} />

                    {/* Cursive Handwriting Script Text */}
                    {service.scriptText && (
                      <div className={`hidden sm:block absolute z-10 pointer-events-none font-script text-2xl sm:text-[28px] lg:text-3xl leading-[1.1] font-bold select-none ${scriptPos === 'top-left'
                        ? 'top-4 left-4 sm:left-5 text-left text-zinc-900 drop-shadow-[0_1px_4px_rgba(255,255,255,0.95)]'
                        : scriptPos === 'top-right'
                          ? 'top-4 right-4 sm:right-5 text-right text-zinc-900 drop-shadow-[0_1px_4px_rgba(255,255,255,0.95)]'
                          : scriptPos === 'bottom-left'
                            ? 'bottom-4 left-4 sm:left-5 text-left text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]'
                            : 'bottom-4 right-4 sm:right-5 text-right text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]'
                        }`}>
                        {service.scriptText.split('\n').map((line, lIdx) => (
                          <div key={lIdx}>{line}</div>
                        ))}
                      </div>
                    )}

                    {/* Elegant Curved Gold Divider (Bleeding past column seam to guarantee zero visible straight lines) */}
                    {!isInverted ? (
                      <div className="hidden sm:block absolute top-0 bottom-0 -left-[3px] w-[40px] lg:w-[46px] z-10 pointer-events-none h-full overflow-visible">
                        <svg className="w-full h-full overflow-visible" viewBox="0 0 36 320" preserveAspectRatio="none" fill="none">
                          <path
                            d="M-10,-5 L-10,325 L0,320 C24,220 24,100 0,0 L-10,-5 Z"
                            fill={cardBg}
                          />
                          <path
                            d="M0,0 C24,100 24,220 0,320"
                            stroke="#DCA51B"
                            strokeWidth="2.5"
                            fill="none"
                          />
                        </svg>
                      </div>
                    ) : (
                      <div className="hidden sm:block absolute top-0 bottom-0 -right-[3px] w-[40px] lg:w-[46px] z-10 pointer-events-none h-full overflow-visible">
                        <svg className="w-full h-full overflow-visible" viewBox="0 0 36 320" preserveAspectRatio="none" fill="none">
                          <path
                            d="M46,-5 L46,325 L36,320 C12,220 12,100 36,0 L46,-5 Z"
                            fill={cardBg}
                          />
                          <path
                            d="M36,0 C12,100 12,220 36,320"
                            stroke="#DCA51B"
                            strokeWidth="2.5"
                            fill="none"
                          />
                        </svg>
                      </div>
                    )}
                  </div>

                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>

      </div>

      {/* Interactive Service Details Modal (Portaled) */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {selectedService && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedService(null)}
                className="fixed inset-0 bg-black/80 z-[100] backdrop-blur-md cursor-pointer"
              />
              <motion.div
                ref={modalRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-title"
                initial={{ top: '100%', left: '50%', x: '-50%', y: 0, opacity: 0 }}
                animate={{ top: '50%', left: '50%', x: '-50%', y: '-50%', opacity: 1 }}
                exit={{ top: '100%', left: '50%', x: '-50%', y: 0, opacity: 0 }}
                transition={{ type: 'spring', damping: 26, stiffness: 220 }}
                className="fixed w-[92%] max-w-2xl bg-[#FCFBF8] rounded-3xl z-[101] max-h-[90vh] shadow-2xl border border-[#E8E2D5] flex flex-col overflow-hidden"
              >
                <button
                  onClick={() => setSelectedService(null)}
                  className="absolute top-4 right-4 sm:top-5 sm:right-5 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/90 hover:bg-white text-[#141518] border border-[#E8E2D5] shadow-xs flex items-center justify-center transition-all cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-5 h-5" />
                </button>

                {/* Scrollable Content Container */}
                <div data-lenis-prevent className="flex-1 overflow-y-auto custom-scrollbar p-6 sm:p-9 overscroll-contain">
                  <span className="text-[#DCA51B] tracking-[0.2em] text-xs uppercase font-bold block mb-2 font-sans">
                    {selectedService.categoryLabel}
                  </span>

                  <h2 id="modal-title" className="font-serif font-bold text-2xl sm:text-3xl lg:text-4xl mb-4 text-[#141518] pr-10">
                    {selectedService.title}
                  </h2>

                  <div className="w-full max-h-[260px] aspect-[16/9] mb-5 rounded-2xl overflow-hidden bg-[#FAF7F2] shadow-md border border-[#E8E2D5]">
                    <img src={selectedService.img} alt={selectedService.title} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  </div>

                  <p className="text-zinc-600 text-sm sm:text-base leading-relaxed mb-6 font-sans font-light">
                    {selectedService.desc}
                  </p>

                  <div className="mb-4">
                    <h3 className="font-serif font-bold text-lg text-[#141518] mb-3">Key Clinical Advantages</h3>
                    <div className="space-y-2.5">
                      {selectedService.benefits.map((b: string, idx: number) => (
                        <div key={idx} className="flex items-start gap-2.5 text-sm font-sans text-zinc-700">
                          <CheckCircle2 className="w-4 h-4 text-[#DCA51B] shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Fixed Modal Action Footer */}
                <div className="w-full border-t border-[#E8E2D5] bg-[#FCFBF8] px-6 sm:px-9 py-4 shrink-0 flex flex-col sm:flex-row justify-between items-center gap-3">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <span className="text-xs sm:text-sm text-zinc-500 font-sans">Duration: {selectedService.duration}</span>
                    <Link
                      to={`/services/${selectedService.slug}`}
                      onClick={() => setSelectedService(null)}
                      className="text-xs font-bold uppercase tracking-wider text-[#C49216] hover:text-zinc-900 inline-flex items-center gap-1 transition-colors font-sans"
                    >
                      <span>Treatment Page</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                  <Link
                    to={isAuthenticated ? '/book' : '/#contact'}
                    onClick={() => setSelectedService(null)}
                    className="btn-gold-luxury px-7 py-3 rounded-xl shadow-md transition-all inline-flex items-center gap-2 font-sans text-sm font-bold uppercase tracking-wider"
                  >
                    <Calendar className="w-4 h-4 text-[#141518]" />
                    <span>{isAuthenticated ? 'BOOK CONSULTATION' : 'SEND AN INQUIRY'}</span>
                  </Link>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}

    </section>
  );
};
