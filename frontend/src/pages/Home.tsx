import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useDocumentHead } from '../hooks/useDocumentHead';
import { getRouteMetadata } from '../seo/metadataConfig';
import { Hero } from '../components/hero/Hero';
import { AboutSection } from '../components/about/AboutSection';

const WhyClinic = lazy(() =>
  import('../components/why/WhyClinic').then((m) => ({ default: m.WhyClinic }))
);
const ClinicalSolutions = lazy(() =>
  import('../components/solutions/ClinicalSolutions').then((m) => ({ default: m.ClinicalSolutions }))
);
const TreatmentCollection = lazy(() =>
  import('../components/treatments/TreatmentCollection').then((m) => ({ default: m.TreatmentCollection }))
);
const PrecisionSection = lazy(() =>
  import('../components/precision/PrecisionSection').then((m) => ({ default: m.PrecisionSection }))
);
const BeforeAfterSlider = lazy(() =>
  import('../components/transformations/BeforeAfterSlider').then((m) => ({ default: m.BeforeAfterSlider }))
);
const PatientStories = lazy(() =>
  import('../components/testimonials/PatientStories').then((m) => ({ default: m.PatientStories }))
);
const JournalInsights = lazy(() =>
  import('../components/journal/JournalInsights').then((m) => ({ default: m.JournalInsights }))
);
const Statistics = lazy(() =>
  import('../components/stats/Statistics').then((m) => ({ default: m.Statistics }))
);
const FAQ = lazy(() =>
  import('../components/faq/FAQ').then((m) => ({ default: m.FAQ }))
);
const ContactForm = lazy(() =>
  import('../components/appointment/AppointmentForm').then((m) => ({ default: m.ContactForm }))
);
const FinalCTA = lazy(() =>
  import('../components/appointment/FinalCTA').then((m) => ({ default: m.FinalCTA }))
);

const SectionPlaceholder: React.FC<{ minHeight?: string }> = ({ minHeight = '320px' }) => (
  <div className="w-full" style={{ minHeight }} aria-hidden="true" />
);

const DeferredLowerSections: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { hash } = useLocation();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [shouldRender, setShouldRender] = useState<boolean>(
    () => Boolean(hash) || typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    if (hash) {
      setShouldRender(true);
    }
  }, [hash]);

  useEffect(() => {
    if (shouldRender) return;

    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShouldRender(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldRender(true);
          observer.disconnect();
        }
      },
      { rootMargin: '900px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldRender]);

  if (!shouldRender) {
    return <div ref={sentinelRef} className="w-full min-h-[2400px]" aria-hidden="true" />;
  }

  return (
    <Suspense fallback={<SectionPlaceholder minHeight="2400px" />}>
      {children}
    </Suspense>
  );
};

export const Home = () => {
  useDocumentHead(getRouteMetadata('/')!);

  return (
    <div className="w-full">
      <Hero />
      <AboutSection />
      <Suspense fallback={<SectionPlaceholder minHeight="1600px" />}>
        <WhyClinic />
        <ClinicalSolutions />
        <TreatmentCollection />
        <PrecisionSection />
      </Suspense>
      <DeferredLowerSections>
        <BeforeAfterSlider />
        <PatientStories />
        <JournalInsights />
        <Statistics />
        <FAQ />
        <ContactForm />
        <FinalCTA />
      </DeferredLowerSections>
    </div>
  );
};

export default Home;
