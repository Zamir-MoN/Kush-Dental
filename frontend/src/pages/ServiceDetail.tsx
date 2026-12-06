import React, { useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { usePatientAuth } from '../context/PatientAuthContext';
import { 
  ArrowLeft, 
  ArrowRight, 
  Calendar, 
  CheckCircle2, 
  ChevronRight, 
  Clock, 
  Phone, 
  Sparkles,
  ShieldCheck,
  Tag
} from 'lucide-react';
import { services, type ServiceItemData } from '../data';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { getServiceMetadata } from '../seo/metadataConfig';
import { FinalCTA } from '../components/appointment/FinalCTA';
import { 
  DentalMirrorIcon, 
  ToothSparkleIcon, 
  DentalImplantIcon, 
  DentalCrownIcon, 
  ToothIcon,
  SmileCurveIcon,
  DentalScanIcon,
  DentalShieldIcon 
} from '../components/common/DentalIcons';

const getServiceIcon = (id: number) => {
  switch (id) {
    case 1: return DentalImplantIcon;
    case 2: return SmileCurveIcon;
    case 3: return ToothSparkleIcon;
    case 4: return DentalCrownIcon;
    case 5: return DentalCrownIcon;
    case 6: return DentalMirrorIcon;
    case 7: return DentalMirrorIcon;
    case 8: return ToothSparkleIcon;
    case 9: return ToothIcon;
    case 10: return ToothSparkleIcon;
    case 11: return DentalScanIcon;
    case 12: return DentalShieldIcon;
    default: return ToothIcon;
  }
};

export const ServiceDetail: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated } = usePatientAuth();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [slug]);

  const service = services.find((s) => s.slug === slug);

  useDocumentHead(
    service
      ? getServiceMetadata(service)
      : {
          title: 'Treatment Not Found | Kush Dental Clinic',
          description: 'The requested dental treatment page could not be found.',
          canonicalPath: undefined,
          robots: 'noindex, nofollow',
          jsonLd: null
        }
  );

  if (!service) {
    return (
      <main className="w-full flex-grow pt-28 md:pt-36 pb-20 bg-[#FAF7F2]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center py-16">
          <div className="w-16 h-16 rounded-full bg-[#DCA51B]/15 border border-[#DCA51B]/40 flex items-center justify-center mx-auto mb-6 text-[#DCA51B]">
            <ToothIcon className="w-8 h-8" />
          </div>
          <span className="text-xs uppercase tracking-[0.2em] text-[#DCA51B] font-bold block mb-2 font-sans">
            Kush Dental Clinic
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold text-zinc-900 mb-4">
            Treatment Not Found
          </h1>
          <p className="text-zinc-600 text-sm sm:text-base font-sans font-light max-w-lg mx-auto mb-8 leading-relaxed">
            The requested dental treatment page could not be found or may have been updated. Explore our full catalog of clinical treatments and surgical services.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link 
              to="/services" 
              className="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 shadow-md hover:shadow-lg transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Treatments</span>
            </Link>
            <Link 
              to={isAuthenticated ? '/book' : '/#contact'} 
              className="btn-gold-luxury px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <Calendar className="w-4 h-4 text-[#141518]" />
              <span>{isAuthenticated ? 'Book Consultation' : 'SEND AN INQUIRY'}</span>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const ServiceIcon = getServiceIcon(service.id);

  // Related treatments: prefer same category, exclude current service, fallback to next services
  const relatedServices: ServiceItemData[] = services
    .filter((s) => s.slug !== service.slug)
    .sort((a, b) => {
      const aSameCategory = a.category === service.category ? -1 : 1;
      const bSameCategory = b.category === service.category ? -1 : 1;
      return aSameCategory - bSameCategory;
    })
    .slice(0, 3);

  return (
    <main className="w-full flex-grow pt-24 sm:pt-28 md:pt-36 bg-[#FAF7F2]">
      {/* Top Header & Breadcrumb Landmark */}
      <section className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12 pt-3 sm:pt-4 pb-6 sm:pb-12">
        {/* Navigation Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-4 sm:mb-8">
          <ol className="flex flex-wrap items-center gap-2 text-xs font-sans text-zinc-500">
            <li>
              <Link to="/" className="hover:text-[#DCA51B] transition-colors">
                Home
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
            </li>
            <li>
              <Link to="/services" className="hover:text-[#DCA51B] transition-colors">
                Services
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
            </li>
            <li className="font-semibold text-zinc-900" aria-current="page">
              {service.title}
            </li>
          </ol>
        </nav>

        {/* Hero Title Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-8">
            <div className="flex items-center gap-2.5 mb-2.5 sm:mb-3.5">
              <span className="w-7 h-7 rounded-lg bg-[#FAF3E0] border border-[#DCA51B]/30 flex items-center justify-center text-[#DCA51B]">
                <ServiceIcon className="w-4 h-4" />
              </span>
              <span className="text-[10.5px] sm:text-xs font-bold uppercase tracking-[0.18em] text-[#C49216] font-sans">
                {service.categoryLabel} • {service.number}
              </span>
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold text-zinc-900 leading-tight mb-3 sm:mb-5">
              {service.title}
            </h1>

            <p className="text-zinc-600 text-sm sm:text-lg font-sans font-light leading-relaxed max-w-2xl mb-4 sm:mb-6">
              {service.description}
            </p>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-1 sm:pt-2">
              <Link
                to={isAuthenticated ? '/book' : '/#contact'}
                className="btn-gold-solid px-3 sm:px-7 py-2.5 sm:py-3 rounded-full text-[11px] sm:text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 sm:gap-2 shadow-md hover:shadow-lg transition-all whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>{isAuthenticated ? 'Book Consultation' : 'SEND INQUIRY'}</span>
              </Link>
              <Link
                to="/services"
                className="btn-gold-luxury px-3 sm:px-6 py-2.5 sm:py-3 rounded-full text-[11px] sm:text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>All Treatments</span>
              </Link>
            </div>
          </div>

          {/* Quick Care Snapshot Card */}
          <div className="lg:col-span-4 bg-[#FCFBF8] border border-[#E8E2D5] rounded-2xl sm:rounded-3xl p-4 sm:p-7 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-500 font-sans mb-3 sm:mb-4 flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#DCA51B]" />
              <span>Care Overview</span>
            </h2>

            <dl className="space-y-2 sm:space-y-3.5 text-xs sm:text-sm font-sans">
              <div className="flex justify-between items-center py-1.5 sm:py-2 border-b border-[#E8E2D5]/70">
                <dt className="text-zinc-500">Classification</dt>
                <dd className="font-semibold text-zinc-900">{service.category}</dd>
              </div>
              <div className="flex justify-between items-center py-1.5 sm:py-2 border-b border-[#E8E2D5]/70">
                <dt className="text-zinc-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#DCA51B]" />
                  <span>Duration</span>
                </dt>
                <dd className="font-semibold text-zinc-900">{service.duration}</dd>
              </div>
              <div className="flex justify-between items-center py-1.5 sm:py-2 border-b border-[#E8E2D5]/70">
                <dt className="text-zinc-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#DCA51B]" />
                  <span>Clinical Standard</span>
                </dt>
                <dd className="font-semibold text-zinc-900">Hospital-Grade</dd>
              </div>
            </dl>

            <div className="mt-4 pt-3.5 sm:mt-6 sm:pt-5 border-t border-[#E8E2D5] space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Have questions first?</span>
                <a
                  href="tel:+919341131921"
                  className="text-[#C49216] font-bold hover:text-zinc-900 inline-flex items-center gap-1 transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>+91 93411 31921</span>
                </a>
              </div>
              <div className="bg-[#FAF7F2] p-2.5 rounded-xl border border-[#E8E2D5]/80 text-[11px] text-zinc-600 font-sans flex items-center justify-between gap-2">
                <span>Acute pain or trauma?</span>
                <Link
                  to="/urgent-visit"
                  className="font-bold text-[#C49216] hover:text-zinc-900 underline whitespace-nowrap"
                >
                  Urgent Triage &rarr;
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Clinical Details & Media Section */}
      <section className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12 py-6 sm:py-12 border-t border-[#E8E2D5]/60">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-12 items-start">
          {/* Visual Showcase Card */}
          <div className="lg:col-span-5 order-1">
            <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-[#E8E2D5] shadow-md bg-white">
              <div className="relative aspect-[16/10] sm:aspect-[4/3] w-full overflow-hidden bg-zinc-100">
                <img
                  src={service.image}
                  alt={service.title}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  width="600"
                  height="450"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-4 left-4 right-4 text-white">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#DCA51B] block font-bold">
                    Kush Dental Clinic
                  </span>
                  <p className="font-serif text-lg font-bold">
                    {service.title}
                  </p>
                </div>
              </div>
              <div className="p-4 sm:p-6 bg-[#FCFBF8]">
                <p className="text-xs sm:text-sm text-zinc-600 font-sans leading-relaxed">
                  {service.desc}
                </p>
              </div>
            </div>
          </div>

          {/* Clinical Advantages & Tags */}
          <div className="lg:col-span-7 order-2 space-y-4 sm:space-y-8">
            {/* Key Advantages */}
            <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-[#E8E2D5] shadow-xs">
              <h2 className="font-serif text-lg sm:text-2xl font-bold text-zinc-900 mb-1 sm:mb-2">
                Key Clinical Advantages
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500 font-sans mb-4 sm:mb-6">
                Evidence-based care highlights and patient-centered outcomes.
              </p>

              <ul className="space-y-3 sm:space-y-4">
                {service.benefits.map((benefit, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 sm:gap-3">
                    <span className="w-5 h-5 rounded-full bg-[#FAF3E0] border border-[#DCA51B]/40 flex items-center justify-center shrink-0 mt-0.5 text-[#DCA51B]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-xs sm:text-base font-sans text-zinc-800 leading-relaxed">
                      {benefit}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Treatment Focus Tags */}
            {service.tags && service.tags.length > 0 && (
              <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-[#E8E2D5] shadow-xs">
                <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-500 font-sans mb-3 sm:mb-4 flex items-center gap-2">
                  <Tag className="w-3.5 h-3.5 text-[#DCA51B]" />
                  <span>Clinical Focus Areas</span>
                </h3>

                <div className="flex flex-wrap gap-2">
                  {service.tags.map((tag, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-sans font-medium bg-[#FAF7F2] text-zinc-700 border border-[#E8E2D5]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Appointment Booking Prompt Card */}
            <div className="bg-[#141518] text-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 shadow-lg border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 sm:gap-6">
              <div>
                <span className="text-[10.5px] sm:text-[11px] uppercase tracking-[0.2em] text-[#DCA51B] font-bold block mb-1 font-sans">
                  Direct Consultation
                </span>
                <h3 className="font-serif text-lg sm:text-2xl font-bold text-white mb-1.5 sm:mb-2">
                  Discuss {service.title} With Our Doctors
                </h3>
                <p className="text-zinc-400 text-xs sm:text-sm font-sans max-w-md">
                  Reserve a personalized consultation to review your diagnostics and treatment plan.
                </p>
              </div>

              <Link
                to={isAuthenticated ? '/book' : '/#contact'}
                className="btn-gold-solid w-full sm:w-auto justify-center px-6 py-2.5 sm:py-3 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 shrink-0 shadow-md whitespace-nowrap"
              >
                <Calendar className="w-4 h-4 shrink-0" />
                <span>{isAuthenticated ? 'Book Visit' : 'SEND INQUIRY'}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Related Treatments Grid */}
      <section className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12 py-8 sm:py-16 border-t border-[#E8E2D5]/60">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-3 sm:gap-4 mb-5 sm:mb-10">
          <div>
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.18em] text-[#C49216] font-sans block mb-1">
              Explore Options
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-zinc-900">
              Related Dental Treatments
            </h2>
          </div>

          <Link
            to="/services"
            className="text-xs font-bold uppercase tracking-wider text-zinc-700 hover:text-[#DCA51B] inline-flex items-center gap-1.5 transition-colors"
          >
            <span>View Full Directory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="flex items-stretch overflow-x-auto snap-x snap-mandatory gap-3.5 pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-3 md:gap-7 no-scrollbar">
          {relatedServices.map((related) => {
            const RelatedIcon = getServiceIcon(related.id);
            return (
              <div
                key={related.id}
                className="shrink-0 w-[78vw] max-w-[300px] md:w-auto md:max-w-none snap-start bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-[#E8E2D5] shadow-xs hover:shadow-md hover:border-[#DCA51B]/50 transition-all flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-3 sm:mb-4">
                    <span className="w-8 h-8 rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] flex items-center justify-center text-[#DCA51B]">
                      <RelatedIcon className="w-4 h-4" />
                    </span>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-bold">
                      {related.number}
                    </span>
                  </div>

                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#C49216] font-sans block mb-1 truncate">
                    {related.categoryLabel}
                  </span>

                  <h3 className="font-serif text-lg font-bold text-zinc-900 mb-1.5 sm:mb-2 group-hover:text-black transition-colors line-clamp-1">
                    {related.title}
                  </h3>

                  <p className="text-xs text-zinc-600 font-sans font-light line-clamp-2 mb-4 leading-relaxed">
                    {related.desc}
                  </p>
                </div>

                <div className="pt-4 border-t border-[#E8E2D5]/60 flex items-center justify-between">
                  <span className="text-[11px] text-zinc-500 font-sans">{related.duration}</span>
                  <Link
                    to={`/services/${related.slug}`}
                    aria-label={`View clinical details for ${related.title}`}
                    className="text-xs font-bold uppercase tracking-wider text-zinc-900 group-hover:text-[#DCA51B] inline-flex items-center gap-1 transition-colors"
                  >
                    <span>Details</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Global Closing CTA Banner */}
      <FinalCTA />
    </main>
  );
};

export default ServiceDetail;
