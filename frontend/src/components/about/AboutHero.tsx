import React, { useRef } from 'react';
import { useScrollReveal } from '../../hooks/useGsap';
import { usePatientAuth } from '../../context/PatientAuthContext';
import { Link } from 'react-router-dom';
import { 
  Calendar, 
  CheckCircle2 
} from 'lucide-react';
import { AnimatedWaveContours } from '../common/AnimatedWaveContours';

export const AboutHero: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  useScrollReveal(sectionRef);
  const { isAuthenticated } = usePatientAuth();

  return (
    <section 
      ref={sectionRef} 
      className="w-full bg-[#FAF7F2] text-zinc-900 pt-24 sm:pt-28 lg:pt-32 pb-12 sm:pb-16 lg:pb-20 relative overflow-hidden border-b border-[#E8E2D5]"
    >
      {/* Background Topographic Wave Contours (Golden Luxury Wave Flow) */}
      <AnimatedWaveContours />

      {/* Radial Gold Ambient Glow */}
      <div className="absolute top-1/6 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-[#DCA51B]/[0.05] rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12 relative z-10">
        
        {/* 1. Centered Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="reveal-up mb-4 flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-500 font-sans">
          <Link to="/" className="hover:text-[#DCA51B] transition-colors">Home</Link>
          <span aria-hidden="true" className="text-zinc-300">/</span>
          <span className="text-[#8C5D00]" aria-current="page">About Our Practice</span>
        </nav>

        {/* 2. Grand Centered Editorial Masthead */}
        <div className="max-w-4xl mx-auto text-center mb-8 sm:mb-10 reveal-up">

          {/* Main Title */}
          <h1 className="font-serif text-3xl sm:text-4xl md:text-5xl lg:text-[56px] font-normal leading-[1.1] text-zinc-900 mb-3 tracking-tight">
            Modern Dentistry, <br />
            <span className="italic font-normal text-[#8C5D00]">Personalized Care</span><span className="text-[#8C5D00]">.</span>
          </h1>

          {/* Subtitle / Mission Statement */}
          <p className="text-zinc-600 text-sm sm:text-base md:text-lg max-w-2xl mx-auto leading-relaxed font-sans font-light mb-6">
            Experienced dentists, gentle care, and modern 3D technology in a welcoming clinic.
          </p>

          {/* Centered Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full sm:w-auto px-4 sm:px-0">
            <Link 
              to={isAuthenticated ? '/book' : '/#contact'} 
              className="btn-gold-solid group cursor-pointer py-3.5 px-6 sm:px-7 text-xs sm:text-sm font-bold tracking-wider shadow-lg shadow-[#DCA51B]/20 hover:shadow-xl hover:shadow-[#DCA51B]/30 flex items-center justify-center"
            >
              <Calendar className="w-4 h-4 shrink-0 transition-transform duration-300 group-hover:rotate-12 mr-2" />
              <span>{isAuthenticated ? 'BOOK A CONSULTATION' : 'SEND AN INQUIRY'}</span>
            </Link>
            <Link 
              to="/services" 
              className="btn-gold-luxury group cursor-pointer py-3.5 px-6 sm:px-7 text-xs sm:text-sm font-bold tracking-wider shadow-sm flex items-center justify-center"
            >
              <span>EXPLORE TREATMENTS</span>
            </Link>
          </div>

        </div>

        {/* 3. Architectural 3-Card Balanced Gallery */}
        {/* Mobile View: High-Impact Hero Showcase Card + 2-Column Clinical Details */}
        <div className="block md:hidden mb-8 space-y-3.5">
          {/* Featured Specialist Focal Card */}
          <div className="rounded-3xl overflow-hidden relative border-2 border-[#DCA51B]/80 bg-white shadow-xl h-[330px] reveal-up">
            <img 
              src="/images/doctor-amit-kumar.webp" 
              alt="Dr. Amit Kumar, Chief Dental Surgeon and Founder at Kush Dental Clinic" 
              loading="eager"
              fetchPriority="high"
              decoding="async"
              width="600"
              height="700"
              className="w-full h-full object-cover object-top"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />

            {/* Bottom Inset Glass Pill */}
            <div className="absolute bottom-3 left-3 right-3 bg-black/60 backdrop-blur-md p-3 rounded-2xl border border-white/20 shadow-lg flex items-center justify-between">
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-1.5">
                  <p className="font-serif font-bold text-sm text-white truncate">Dr. Amit Kumar &amp; Team</p>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#DCA51B] shrink-0" />
                </div>
                <p className="text-[10px] text-zinc-300 font-sans mt-0.5 truncate">Chief Dental Surgeon &amp; Specialists</p>
              </div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#DCA51B] bg-[#DCA51B]/20 border border-[#DCA51B]/40 px-2 py-0.5 rounded-full shrink-0">
                Certified
              </div>
            </div>
          </div>

          {/* 2-Column Compact Facility Cards */}
          <div className="grid grid-cols-2 gap-3">
            {/* Facility 1: Operatory */}
            <div className="rounded-2xl overflow-hidden relative border border-[#E8E2D5] bg-white shadow-sm h-[140px] reveal-up">
              <img 
                src="https://images.unsplash.com/photo-1629909613654-28e377c37b09?q=80&w=800&auto=format&fit=crop" 
                alt="State of the Art Operatory Suite" 
                loading="lazy"
                decoding="async"
                width="400"
                height="280"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />
              <div className="absolute bottom-2.5 left-2.5 right-2.5 text-white">
                <p className="font-serif font-bold text-xs text-white leading-tight">Private Rooms</p>
                <p className="text-[9.5px] text-zinc-200 font-sans mt-0.5 truncate">Gentle &amp; quiet care</p>
              </div>
            </div>

            {/* Facility 2: Studio Lab */}
            <div className="rounded-2xl overflow-hidden relative border border-[#E8E2D5] bg-white shadow-sm h-[140px] reveal-up">
              <img 
                src="https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?q=80&w=800&auto=format&fit=crop" 
                alt="Biomimetic Ceramic Dental Studio" 
                loading="lazy"
                decoding="async"
                width="400"
                height="280"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />
              <div className="absolute bottom-2.5 left-2.5 right-2.5 text-white">
                <p className="font-serif font-bold text-xs text-white leading-tight">Porcelain Lab</p>
                <p className="text-[9.5px] text-zinc-200 font-sans mt-0.5 truncate">Custom veneers</p>
              </div>
            </div>
          </div>
        </div>

        {/* Desktop View: Architectural 3-Card Balanced Gallery */}
        <div className="hidden md:grid md:grid-cols-12 gap-5 lg:gap-6 items-end mb-10 sm:mb-12">
          
          {/* Card 1: Left - Operatory Suite (Span 4) */}
          <div className="md:col-span-4 rounded-3xl overflow-hidden relative group border border-[#E8E2D5] hover:border-[#DCA51B]/60 bg-white shadow-md hover:shadow-2xl hover:-translate-y-1.5 transition-all duration-500 ease-out h-[220px] sm:h-[280px] reveal-up">
            <img 
              src="https://images.unsplash.com/photo-1629909613654-28e377c37b09?q=80&w=1200&auto=format&fit=crop" 
              alt="State of the Art Operatory Suite" 
              loading="eager"
              decoding="async"
              width="800"
              height="560"
              className="w-full h-full object-cover filter brightness-[0.96] contrast-[1.02] transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent pointer-events-none" />

            {/* Bottom Caption */}
            <div className="absolute bottom-4 left-4 right-4 text-white">
              <p className="font-serif font-bold text-base text-white">Private Operatory Rooms</p>
              <p className="text-[11px] text-zinc-200 font-sans mt-0.5">Gentle care in quiet comfort</p>
            </div>
          </div>

          {/* Card 2: Center - Chief Specialist Focal Portrait (Span 4, Featured) */}
          <div className="md:col-span-4 rounded-3xl overflow-hidden relative group border-2 border-[#DCA51B]/70 hover:border-[#DCA51B] bg-white shadow-xl hover:shadow-2xl hover:-translate-y-1.5 transition-all duration-500 ease-out h-[280px] sm:h-[350px] md:h-[370px] -mt-0 md:-mt-3 reveal-up z-20">
            <img 
              src="/images/doctor-amit-kumar.webp" 
              alt="Dr. Amit Kumar, Chief Dental Surgeon and Founder at Kush Dental Clinic" 
              loading="eager"
              fetchPriority="high"
              decoding="async"
              width="600"
              height="740"
              className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent pointer-events-none" />

            {/* Bottom Inset Glass Pill */}
            <div className="absolute bottom-4 left-3 right-3 bg-black/40 backdrop-blur-md p-3 rounded-2xl border border-white/25 shadow-xl flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="font-serif font-bold text-sm text-white">Dr. Amit Kumar &amp; Team</p>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#DCA51B]" />
                </div>
                <p className="text-[10px] text-zinc-300 font-sans mt-0.5">Licensed Dental Surgeons &amp; Specialists</p>
              </div>
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#DCA51B] bg-[#DCA51B]/20 border border-[#DCA51B]/40 px-2 py-0.5 rounded-full shrink-0">
                Certified
              </div>
            </div>
          </div>

          {/* Card 3: Right - Biomimetic Ceramic Lab (Span 4) */}
          <div className="md:col-span-4 rounded-3xl overflow-hidden relative group border border-[#E8E2D5] hover:border-[#DCA51B]/60 bg-white shadow-md hover:shadow-2xl hover:-translate-y-1.5 transition-all duration-500 ease-out h-[220px] sm:h-[280px] reveal-up">
            <img 
              src="https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?q=80&w=800&auto=format&fit=crop" 
              alt="Biomimetic Ceramic Dental Studio" 
              loading="eager"
              decoding="async"
              width="800"
              height="560"
              className="w-full h-full object-cover filter brightness-[0.96] contrast-[1.02] transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent pointer-events-none" />

            {/* Bottom Caption */}
            <div className="absolute bottom-4 left-4 right-4 text-white">
              <p className="font-serif font-bold text-base text-white">Custom Porcelain Lab</p>
              <p className="text-[11px] text-zinc-200 font-sans mt-0.5">Handcrafted natural veneers &amp; crowns</p>
            </div>
          </div>

        </div>

        {/* 4. Unified Luxury Metrics Ribbon (Obsidian Edition) */}
        <div className="bg-[#141518] text-white rounded-3xl border border-white/10 p-6 sm:p-8 shadow-2xl reveal-up relative overflow-hidden">
          {/* Subtle Ambient Gold Glow */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[200px] bg-[#DCA51B]/[0.06] rounded-full blur-3xl pointer-events-none" />

          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 divide-y md:divide-y-0 md:divide-x divide-white/10 text-center relative z-10">
            
            <div className="pt-2 md:pt-0">
              <p className="font-sans text-3xl sm:text-4xl lg:text-[46px] font-extrabold text-white tracking-tight leading-none mb-2">
                15<span className="text-[#DCA51B]">+</span> <span className="text-xl sm:text-2xl font-serif italic font-normal text-zinc-400">Years</span>
              </p>
              <p className="text-xs sm:text-sm text-white font-sans font-bold uppercase tracking-[0.14em]">Clinical Mastery</p>
              <p className="text-[11px] text-zinc-400 font-sans mt-1 font-normal">Pioneering digital dentistry</p>
            </div>

            <div className="pt-4 md:pt-0 md:pl-4">
              <p className="font-sans text-3xl sm:text-4xl lg:text-[46px] font-extrabold text-white tracking-tight leading-none mb-2">
                12,000<span className="text-[#DCA51B]">+</span>
              </p>
              <p className="text-xs sm:text-sm text-white font-sans font-bold uppercase tracking-[0.14em]">Smiles Transformed</p>
              <p className="text-[11px] text-zinc-400 font-sans mt-1 font-normal">Patients across 40+ countries</p>
            </div>

            <div className="pt-4 md:pt-0 md:pl-4">
              <p className="font-sans text-3xl sm:text-4xl lg:text-[46px] font-extrabold text-white tracking-tight leading-none mb-2">
                99.4<span className="text-[#DCA51B] font-bold">%</span>
              </p>
              <p className="text-xs sm:text-sm text-white font-sans font-bold uppercase tracking-[0.14em]">Satisfaction Rate</p>
              <p className="text-[11px] text-zinc-400 font-sans mt-1 font-normal">Verified 5-star clinical ratings</p>
            </div>

            <div className="pt-4 md:pt-0 md:pl-4">
              <p className="font-sans text-3xl sm:text-4xl lg:text-[46px] font-extrabold text-white tracking-tight leading-none mb-2">
                100<span className="text-[#DCA51B] font-bold">%</span>
              </p>
              <p className="text-xs sm:text-sm text-white font-sans font-bold uppercase tracking-[0.14em]">Digital 3D Workflow</p>
              <p className="text-[11px] text-zinc-400 font-sans mt-1 font-normal">Pre-planned computer precision</p>
            </div>

          </div>
        </div>

      </div>
    </section>
  );
};
