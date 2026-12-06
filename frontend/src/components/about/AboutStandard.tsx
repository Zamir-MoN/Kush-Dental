import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useScrollReveal } from '../../hooks/useGsap';
import { ToothIcon } from '../common/DentalIcons';
import { 
  ShieldCheck, 
  CheckCircle2, 
  Eye, 
  X, 
  ChevronLeft, 
  ChevronRight,
  GraduationCap,
  Trophy,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Landmark
} from 'lucide-react';

interface Certificate {
  id: number;
  number: string;
  title: string;
  category: string;
  issuer: string;
  recipient: string;
  year: string;
  awardedDate: string;
  credentialType: string;
  badge: string;
  image: string;
  description: string;
  highlights: string[];
  checkpoints: [string, string];
  icon: React.ComponentType<{ className?: string }>;
}

const certificates: Certificate[] = [
  {
    id: 1,
    number: "01 / 04",
    title: "Fellowship in Oral Implantology",
    category: "Surgical Fellowship",
    issuer: "American Academy of Oral Implantology",
    recipient: "Dr. Amit Kumar",
    year: "Board Certified Fellow",
    awardedDate: "October 26, 2024",
    credentialType: "Verified Credential",
    badge: "Fellowship",
    image: "/images/certificates/cert-1.webp",
    description: "Conferred in recognition of advanced clinical mastery, 3D computer-guided implantology, and surgical excellence in implant dentistry.",
    highlights: ["3D Guided Surgical Protocols", "Advanced Bone & Tissue Regeneration", "International Board Fellow"],
    checkpoints: ["Internationally Recognized", "Advanced Implant Training"],
    icon: ShieldCheck
  },
  {
    id: 2,
    number: "02 / 04",
    title: "Diplomate in Cosmetic Dentistry",
    category: "Aesthetic Accreditation",
    issuer: "American Academy of Cosmetic Dentistry",
    recipient: "Dr. Amit Kumar",
    year: "Accredited Diplomate",
    awardedDate: "January 18, 2024",
    credentialType: "Verified Credential",
    badge: "Diplomate",
    image: "/images/certificates/cert-2.webp",
    description: "Highest tier clinical credential for natural smile design, ceramic veneers, and biomimetic aesthetic rehabilitation.",
    highlights: ["Biomimetic Ceramic Veneers", "Digital Smile Architecture", "Microscopic Enamel Preservation"],
    checkpoints: ["Advanced Aesthetic Training", "Globally Recognized"],
    icon: ToothIcon
  },
  {
    id: 3,
    number: "03 / 04",
    title: "Master of Dental Surgery (M.D.S.)",
    category: "Academic Distinction",
    issuer: "Faculty of Dental Surgery & Health Sciences",
    recipient: "Dr. Amit Kumar",
    year: "Honors Distinction",
    awardedDate: "May 15, 2024",
    credentialType: "Verified Credential",
    badge: "Post-Graduate",
    image: "/images/certificates/cert-3.webp",
    description: "Conferred with highest honors for academic merit, restorative clinical trials, and surgical distinction.",
    highlights: ["Advanced Restorative Prosthodontics", "Clinical Honors & Merit", "15+ Years Clinical Research"],
    checkpoints: ["Specialized Surgical Training", "Academic Excellence"],
    icon: GraduationCap
  },
  {
    id: 4,
    number: "04 / 04",
    title: "National Dental Excellence Award",
    category: "National Recognition",
    issuer: "National Clinical Care & Dental Standards Board",
    recipient: "Kush Dental Clinic & Dr. Amit Kumar",
    year: "Clinical Mastery Award",
    awardedDate: "November 10, 2024",
    credentialType: "Verified Credential",
    badge: "Award Plaque",
    image: "/images/certificates/cert-4.webp",
    description: "Awarded to Kush Dental Clinic for outstanding patient safety standards, five-star satisfaction, and patient-centered, gentle clinical care.",
    highlights: ["Comfort-Focused Sedation Protocol", "100% Digital Workflow", "Top Patient Care Rating"],
    checkpoints: ["Outstanding Patient Care", "Excellence in Dentistry"],
    icon: Trophy
  }
];

export const AboutStandard: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  useScrollReveal(sectionRef);

  const [activeCertIndex, setActiveCertIndex] = useState<number | null>(null);
  const [featuredIndex, setFeaturedIndex] = useState<number>(0);

  const featuredCert = certificates[featuredIndex];
  const otherCertificates = certificates.filter((_, idx) => idx !== featuredIndex);

  // Close modal with ESC key or navigate with arrows
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeCertIndex === null) return;
      if (e.key === 'Escape') setActiveCertIndex(null);
      if (e.key === 'ArrowRight') setActiveCertIndex((prev) => (prev !== null ? (prev + 1) % certificates.length : null));
      if (e.key === 'ArrowLeft') setActiveCertIndex((prev) => (prev !== null ? (prev - 1 + certificates.length) % certificates.length : null));
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCertIndex]);

  // Lock scroll when modal is open
  useEffect(() => {
    if (activeCertIndex !== null) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [activeCertIndex]);

  const activeCert = activeCertIndex !== null ? certificates[activeCertIndex] : null;

  return (
    <section id="credentials" ref={sectionRef} className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12 pt-8 sm:pt-12 lg:pt-14 pb-12 sm:pb-16 lg:pb-20 scroll-mt-24 sm:scroll-mt-28">
      {/* ----------------- ACHIEVEMENTS & CERTIFICATES GALLERY ----------------- */}
      <div className="reveal-up">
        
        {/* Top Section: Hero Split (Left Text + Right Featured Showcase) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-10 items-center mb-6 sm:mb-12">
          
          {/* Left Column: Eyebrow, Title, Subtitle, 3 Badges, Explore Button */}
          <div className="lg:col-span-5 flex flex-col justify-between">
            <div>
              {/* Eyebrow */}
              <div className="inline-flex items-center gap-2 mb-2.5 sm:mb-3">
                <span className="h-[1.5px] w-5 bg-[#DCA51B]" />
                <span className="text-[10.5px] sm:text-xs font-bold uppercase tracking-[0.2em] text-[#8C5D00] font-sans">
                  OUR CREDENTIALS
                </span>
                <span className="h-[1.5px] w-8 bg-[#DCA51B]/40" />
              </div>

              {/* Title */}
              <h2 className="font-serif text-3xl sm:text-4xl lg:text-[40px] leading-[1.12] text-zinc-900 tracking-tight mb-2.5 sm:mb-4">
                Clinical Achievements &amp; <br className="hidden sm:inline" />
                <span className="italic font-normal text-[#8C5D00]">Certificates</span>.
              </h2>

              {/* Subtitle */}
              <p className="text-zinc-600 text-xs sm:text-sm font-sans font-light leading-relaxed max-w-md mb-4 sm:mb-8">
                Verified fellowships &amp; national excellence plaques earned by Dr. Amit Kumar.
              </p>

              {/* 3 Badges */}
              <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-5 sm:mb-9 max-w-md">
                <div className="flex flex-col items-center text-center sm:items-start sm:text-left">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#FAF3E0] border border-[#E8E2D5] flex items-center justify-center text-[#DCA51B] mb-2 sm:mb-2.5 shadow-2xs">
                    <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <span className="text-[11px] sm:text-[12.5px] font-semibold text-zinc-800 leading-tight font-sans">
                    Global<br />Recognition
                  </span>
                </div>

                <div className="flex flex-col items-center text-center sm:items-start sm:text-left">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#FAF3E0] border border-[#E8E2D5] flex items-center justify-center text-[#DCA51B] mb-2 sm:mb-2.5 shadow-2xs">
                    <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <span className="text-[11px] sm:text-[12.5px] font-semibold text-zinc-800 leading-tight font-sans">
                    Verified<br />Credentials
                  </span>
                </div>

                <div className="flex flex-col items-center text-center sm:items-start sm:text-left">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#FAF3E0] border border-[#E8E2D5] flex items-center justify-center text-[#DCA51B] mb-2 sm:mb-2.5 shadow-2xs">
                    <Trophy className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <span className="text-[11px] sm:text-[12.5px] font-semibold text-zinc-800 leading-tight font-sans">
                    Clinical<br />Excellence
                  </span>
                </div>
              </div>
            </div>

            {/* Action Button */}
            <div>
              <button
                type="button"
                onClick={() => setActiveCertIndex(0)}
                className="w-full sm:w-auto justify-center bg-[#DCA51B] hover:bg-[#E5B22E] text-zinc-950 font-sans font-bold px-6 py-2.5 sm:py-3 rounded-full text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-md hover:shadow-lg transition-all active:scale-95 cursor-pointer"
              >
                <span>EXPLORE ALL CERTIFICATES</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Column: Featured Showcase Card */}
          <div className="lg:col-span-7">
            <div className="relative rounded-2xl sm:rounded-[32px] bg-[#121316] text-white border border-[#DCA51B]/35 p-4 sm:p-7 lg:p-8 shadow-xl hover:shadow-2xl transition-all duration-300 overflow-hidden group">
              {/* Background Ambient Glow */}
              <div className="absolute -top-24 -right-24 w-80 h-80 bg-[#DCA51B]/15 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-[#DCA51B]/10 rounded-full blur-3xl pointer-events-none" />

              {/* 3 Background Wave Lines */}
              {/* Animated Background Wave Lines */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 opacity-50 group-hover:opacity-80 transition-opacity duration-500">
                <style>{`
                  @keyframes aboutWaveDrift1 {
                    0% { transform: translate3d(0, 0, 0); }
                    100% { transform: translate3d(-900px, 0, 0); }
                  }
                  @keyframes aboutWaveDrift2 {
                    0% { transform: translate3d(-700px, 0, 0); }
                    100% { transform: translate3d(0, 0, 0); }
                  }
                  @keyframes aboutWaveDrift3 {
                    0% { transform: translate3d(0, 0, 0); }
                    100% { transform: translate3d(-1000px, 0, 0); }
                  }
                `}</style>

                {/* Wave Line 1 */}
                <div 
                  className="absolute top-0 left-0 h-full w-[2700px] pointer-events-none"
                  style={{
                    animation: 'aboutWaveDrift1 20s linear infinite',
                    willChange: 'transform'
                  }}
                >
                  <svg className="w-full h-full" viewBox="0 0 2700 450" fill="none" preserveAspectRatio="none">
                    <path 
                      d="M 0,180 Q 225,80 450,180 T 900,180 T 1350,180 T 1800,180 T 2250,180 T 2700,180" 
                      fill="none" 
                      stroke="rgba(220, 165, 27, 0.45)" 
                      strokeWidth="1.75" 
                    />
                  </svg>
                </div>

                {/* Wave Line 2 */}
                <div 
                  className="absolute top-0 left-0 h-full w-[2800px] pointer-events-none"
                  style={{
                    animation: 'aboutWaveDrift2 16s linear infinite',
                    willChange: 'transform'
                  }}
                >
                  <svg className="w-full h-full" viewBox="0 0 2800 450" fill="none" preserveAspectRatio="none">
                    <path 
                      d="M 0,220 Q 175,340 350,220 T 700,220 T 1050,220 T 1400,220 T 1750,220 T 2100,220 T 2450,220 T 2800,220" 
                      fill="none" 
                      stroke="rgba(250, 247, 242, 0.28)" 
                      strokeWidth="1.5" 
                    />
                  </svg>
                </div>

                {/* Wave Line 3 */}
                <div 
                  className="absolute top-0 left-0 h-full w-[3000px] pointer-events-none"
                  style={{
                    animation: 'aboutWaveDrift3 24s linear infinite',
                    willChange: 'transform'
                  }}
                >
                  <svg className="w-full h-full" viewBox="0 0 3000 450" fill="none" preserveAspectRatio="none">
                    <path 
                      d="M 0,280 Q 250,200 500,280 T 1000,280 T 1500,280 T 2000,280 T 2500,280 T 3000,280" 
                      fill="none" 
                      stroke="rgba(220, 165, 27, 0.35)" 
                      strokeWidth="2" 
                    />
                  </svg>
                </div>
              </div>

              <div className="relative z-10">
                {/* Eyebrow + Counter */}
                <div className="flex items-center justify-between mb-2.5 sm:mb-5">
                  <div className="inline-flex items-center gap-2">
                    <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.2em] text-[#DCA51B] font-sans">
                      FEATURED CERTIFICATE
                    </span>
                    <span className="h-[1px] w-6 bg-[#DCA51B]/60" />
                  </div>
                  <span className="text-xs font-semibold text-zinc-400 font-mono tracking-wider">
                    {featuredCert.number}
                  </span>
                </div>

                {/* 2-Column Inside Featured Card */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 sm:gap-8 items-center">
                  {/* Left Info */}
                  <div className="md:col-span-6 flex flex-col justify-between">
                    <div>
                      <h3 className="font-serif font-bold text-xl sm:text-[26px] lg:text-3xl text-white leading-tight mb-1 sm:mb-2">
                        {featuredCert.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-zinc-400 font-sans mb-2.5 sm:mb-5 leading-relaxed">
                        {featuredCert.issuer}
                      </p>
                      
                      <div className="space-y-1.5 sm:space-y-2.5 mb-3 sm:mb-6">
                        {featuredCert.checkpoints.map((cp, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#DCA51B] shrink-0" />
                            <span className="text-xs sm:text-[13px] font-sans text-zinc-200 font-medium">{cp}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() => setActiveCertIndex(featuredIndex)}
                        className="text-xs font-bold text-[#DCA51B] hover:text-[#F3C24B] inline-flex items-center gap-1.5 transition-colors cursor-pointer font-sans group/link"
                      >
                        <span>View Certificate</span>
                        <span className="group-hover/link:translate-x-0.5 transition-transform">→</span>
                      </button>
                    </div>
                  </div>

                  {/* Right Framed Photo */}
                  <div className="md:col-span-6 relative">
                    <div 
                      onClick={() => setActiveCertIndex(featuredIndex)}
                      className="relative aspect-[16/10] sm:aspect-[4/3] rounded-xl sm:rounded-2xl overflow-hidden shadow-xl border border-zinc-700/80 group/img cursor-pointer bg-zinc-900"
                    >
                      <img 
                        src={featuredCert.image} 
                        alt={featuredCert.title}
                        loading="lazy"
                        decoding="async"
                        width="600"
                        height="450"
                        className="w-full h-full object-cover group-hover/img:scale-105 transition-transform duration-500" 
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover/img:bg-black/30 transition-colors flex items-center justify-center">
                        <span className="w-10 h-10 rounded-full bg-zinc-900/90 border border-white/20 backdrop-blur-md flex items-center justify-center opacity-0 group-hover/img:opacity-100 transition-opacity shadow text-[#DCA51B]">
                          <Eye className="w-5 h-5 text-[#DCA51B]" />
                        </span>
                      </div>
                    </div>

                    {/* Navigation Arrows */}
                    <div className="flex items-center gap-2 justify-end mt-2.5 sm:mt-4">
                      <button
                        type="button"
                        onClick={() => setFeaturedIndex((prev) => (prev - 1 + certificates.length) % certificates.length)}
                        aria-label="Previous Certificate"
                        className="w-9 h-9 rounded-full bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700/80 flex items-center justify-center shadow transition-all active:scale-90 cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFeaturedIndex((prev) => (prev + 1) % certificates.length)}
                        aria-label="Next Certificate"
                        className="w-9 h-9 rounded-full bg-[#DCA51B] hover:bg-[#E5B22E] text-zinc-950 flex items-center justify-center shadow transition-all active:scale-90 cursor-pointer"
                      >
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 3-Card Grid (Swipeable on mobile) */}
        <div className="flex items-stretch overflow-x-auto snap-x snap-mandatory gap-3.5 pt-3 pb-8 -my-3 -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible md:pt-2 md:pb-6 md:-my-2 md:grid md:grid-cols-3 md:gap-6 no-scrollbar">
          {otherCertificates.map((cert) => {
            const Icon = cert.icon;
            return (
              <div 
                key={cert.id}
                onClick={() => setFeaturedIndex(cert.id - 1)}
                className="shrink-0 w-[78vw] max-w-[300px] md:w-auto md:max-w-none snap-start bg-white rounded-2xl sm:rounded-[24px] border border-[#E8E2D5] hover:border-[#DCA51B]/70 p-3.5 sm:p-5 shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col sm:flex-row gap-3 sm:gap-4 group cursor-pointer"
              >
                {/* Left: Framed Image */}
                <div 
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveCertIndex(cert.id - 1);
                  }}
                  className="w-full sm:w-[42%] aspect-[16/10] sm:aspect-auto rounded-xl overflow-hidden bg-[#FAF7F2] border border-[#E8E2D5] shrink-0 relative"
                >
                  <img 
                    src={cert.image} 
                    alt={cert.title} 
                    loading="lazy"
                    decoding="async"
                    width="400"
                    height="300"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                    <span className="w-8 h-8 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow">
                      <Eye className="w-4 h-4 text-[#DCA51B]" />
                    </span>
                  </div>
                </div>

                {/* Right: Certificate Info */}
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    {/* Header: Icon + Number Counter */}
                    <div className="flex items-center justify-between mb-2">
                      <div className="w-7 h-7 rounded-lg bg-[#FAF3E0] border border-[#E8E2D5] flex items-center justify-center text-[#DCA51B]">
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[11px] font-semibold text-zinc-600 font-mono">
                        {cert.number}
                      </span>
                    </div>

                    {/* Title */}
                    <h4 className="font-serif font-bold text-sm sm:text-[15px] text-zinc-900 group-hover:text-[#8C5D00] transition-colors leading-snug mb-1">
                      {cert.title}
                    </h4>

                    {/* Subtitle / Issuer */}
                    <p className="text-[11px] text-zinc-500 font-sans line-clamp-1 mb-2.5">
                      {cert.issuer}
                    </p>

                    {/* 2 Checkpoints */}
                    <div className="space-y-1 mb-3">
                      {cert.checkpoints.map((cp, cIdx) => (
                        <div key={cIdx} className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#DCA51B] shrink-0" />
                          <span className="text-[11px] font-sans text-zinc-700 font-normal truncate">
                            {cp}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* View Link */}
                  <div className="pt-2 border-t border-[#E8E2D5]/60 flex items-center justify-start">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveCertIndex(cert.id - 1);
                      }}
                      className="text-[11px] font-bold text-[#8C5D00] hover:text-[#DCA51B] inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-all font-sans cursor-pointer"
                    >
                      <span>View Certificate</span>
                      <span>→</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Fullscreen Certificate Inspection Lightbox Modal (Portaled) */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {activeCert && activeCertIndex !== null && (
            <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 sm:p-6 lg:p-10">
              {/* Dark Glass Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setActiveCertIndex(null)}
                className="absolute inset-0 bg-black/85 backdrop-blur-lg cursor-pointer"
              />

              {/* Modal Container */}
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 15 }}
                transition={{ type: 'spring', damping: 28, stiffness: 280 }}
                className="relative z-10 max-w-5xl w-full bg-white rounded-2xl sm:rounded-[32px] p-4 sm:p-7 md:p-8 shadow-2xl border border-[#E8E2D5] flex flex-col lg:flex-row gap-4 sm:gap-6 lg:gap-8 max-h-[92vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Close Icon Top Right of Modal */}
                <button
                  onClick={() => setActiveCertIndex(null)}
                  className="absolute top-3 right-3 sm:top-5 sm:right-5 z-20 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/95 border border-[#E8E2D5] text-zinc-600 hover:text-zinc-950 hover:bg-[#FAF7F2] transition-colors flex items-center justify-center cursor-pointer shadow-md"
                  aria-label="Close Certificate View"
                >
                  <X className="w-4 h-4 stroke-[2.5]" />
                </button>

                {/* Left: Certificate Preview Container */}
                <div className="w-full lg:w-[53%] aspect-[16/10] sm:aspect-[16/11] lg:aspect-auto lg:min-h-[440px] bg-[#ECE7DF] rounded-xl sm:rounded-[24px] border border-[#E0D9CD] relative flex items-center justify-center p-3 sm:p-8 shrink-0 overflow-hidden">
                  <img 
                    src={activeCert.image} 
                    alt={activeCert.title} 
                    loading="eager"
                    decoding="async"
                    className="max-w-full max-h-full lg:max-h-[380px] object-contain rounded-lg sm:rounded-xl shadow-md border border-[#DCD5C9] transition-all duration-300"
                  />

                  {/* Previous / Next Arrow Controls */}
                  <button
                    onClick={() => setActiveCertIndex((activeCertIndex - 1 + certificates.length) % certificates.length)}
                    className="absolute left-2.5 sm:left-4 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-11 sm:h-11 rounded-full bg-white/95 shadow-md border border-[#E0D9CD] text-zinc-700 hover:text-zinc-950 hover:bg-zinc-50 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                    aria-label="Previous certificate"
                  >
                    <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
                  </button>
                  <button
                    onClick={() => setActiveCertIndex((activeCertIndex + 1) % certificates.length)}
                    className="absolute right-2.5 sm:right-4 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-11 sm:h-11 rounded-full bg-white/95 shadow-md border border-[#E0D9CD] text-zinc-700 hover:text-zinc-950 hover:bg-zinc-50 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                    aria-label="Next certificate"
                  >
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
                  </button>

                  {/* Index Counter */}
                  <span className="absolute bottom-2.5 left-3 sm:bottom-4 sm:left-5 px-2.5 py-0.5 rounded-full bg-black/70 backdrop-blur-md text-[11px] sm:text-xs font-mono tracking-widest text-white font-semibold select-none">
                    {String(activeCertIndex + 1).padStart(2, '0')} / {String(certificates.length).padStart(2, '0')}
                  </span>
                </div>

                {/* Right: Specifications & Details */}
                <div data-lenis-prevent className="w-full lg:w-[47%] flex flex-col justify-between relative">
                  <div className="mb-1 sm:mb-2">
                    <span className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.2em] text-[#C99728] font-sans">
                      CERTIFICATE
                    </span>
                  </div>

                  <div>
                    <h3 className="font-serif font-bold text-xl sm:text-3xl text-zinc-900 leading-tight mb-1 sm:mb-2">
                      {activeCert.title}
                    </h3>

                    <p className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-sans mb-3 sm:mb-4">
                      ISSUED TO: <span className="text-zinc-900 font-bold ml-0.5">{activeCert.recipient}</span>
                    </p>

                    <div className="w-full h-[1px] bg-[#EDE7DC] mb-3.5 sm:mb-5" />

                    {/* 3 Icon Specs Rows */}
                    <div className="space-y-3 mb-3.5 sm:mb-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#FAF5EB] border border-[#E8E1D2] flex items-center justify-center text-[#C99728] shrink-0">
                          <Landmark className="w-4 h-4 sm:w-5 sm:h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400 font-sans leading-none mb-1">
                            ISSUING AUTHORITY
                          </p>
                          <p className="text-xs sm:text-[13px] font-semibold text-zinc-900 font-sans leading-snug">
                            {activeCert.issuer}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                        <div className="flex items-center gap-2.5 sm:gap-3">
                          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#FAF5EB] border border-[#E8E1D2] flex items-center justify-center text-[#C99728] shrink-0">
                            <Calendar className="w-4 h-4 sm:w-5 sm:h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-400 font-sans leading-none mb-1">
                              AWARDED ON
                            </p>
                            <p className="text-xs sm:text-[13px] font-semibold text-zinc-900 font-sans truncate">
                              {activeCert.awardedDate}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 sm:gap-3">
                          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#FAF5EB] border border-[#E8E1D2] flex items-center justify-center text-[#C99728] shrink-0">
                            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[9.5px] sm:text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-400 font-sans leading-none mb-1">
                              CREDENTIAL
                            </p>
                            <p className="text-xs sm:text-[13px] font-semibold text-zinc-900 font-sans truncate">
                              {activeCert.credentialType}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="w-full h-[1px] bg-[#EDE7DC] mb-3 sm:mb-4" />

                    <p className="font-sans text-xs sm:text-[13px] text-zinc-600 leading-relaxed font-light mb-4 sm:mb-6">
                      {activeCert.description}
                    </p>
                  </div>

                  {/* Bottom Action: Gold CLOSE -> button */}
                  <div className="flex justify-end pt-1">
                    <button
                      onClick={() => setActiveCertIndex(null)}
                      className="w-full sm:w-auto justify-center bg-[#D9A028] hover:bg-[#C99120] text-zinc-950 font-sans font-bold px-7 py-2.5 rounded-xl text-xs uppercase tracking-wider inline-flex items-center gap-2 shadow-sm hover:shadow-md transition-all active:scale-95 cursor-pointer"
                    >
                      <span>CLOSE</span>
                      <span className="text-sm leading-none">→</span>
                    </button>
                  </div>
                </div>

              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </section>
  );
};
