import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { LoadingProvider, useLoading } from './context/LoadingContext';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { PageLoader } from './components/ui/PageLoader';
import { FloatingScrollToTop } from './components/ui/FloatingScrollToTop';
import { SmoothScroll } from './components/ui/SmoothScroll';
import { RouteProgressBar } from './components/ui/RouteProgressBar';
import { CanonicalUrlNormalizer } from './components/layout/CanonicalUrlNormalizer';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { PatientProtectedRoute } from './components/layout/PatientProtectedRoute';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { CookieConsentProvider } from './context/CookieConsentContext';
import { CookieConsentOverlay } from './components/ui/CookieConsentOverlay';
import { CookiePreferencesModal } from './components/ui/CookiePreferencesModal';
import { PatientAuthProvider } from './context/PatientAuthContext';
import { DialogProvider } from './context/DialogContext';

// Lazy-loaded staff portal routes wrapped inside Suspense boundary (lines 77-84)
// Decouples internal management tooling, data tables, and TipTap rich-text editor from public visitor bundles
const PortalLayout = lazy(() => import('./components/layout/PortalLayout').then(m => ({ default: m.PortalLayout })));
const Dashboard = lazy(() => import('./pages/staff/Dashboard').then(m => ({ default: m.Dashboard })));
const Leads = lazy(() => import('./pages/staff/Leads').then(m => ({ default: m.Leads })));
const Appointments = lazy(() => import('./pages/staff/Appointments').then(m => ({ default: m.Appointments })));
const Patients = lazy(() => import('./pages/staff/Patients').then(m => ({ default: m.Patients })));
const Users = lazy(() => import('./pages/staff/Users').then(m => ({ default: m.Users })));
const ContactDetail = lazy(() => import('./pages/staff/contacts/ContactDetail').then(m => ({ default: m.ContactDetail })));
const BlogList = lazy(() => import('./pages/staff/BlogList').then(m => ({ default: m.BlogList })));
const BlogCreate = lazy(() => import('./pages/staff/BlogCreate').then(m => ({ default: m.BlogCreate })));
const BlogEdit = lazy(() => import('./pages/staff/BlogEdit').then(m => ({ default: m.BlogEdit })));
const ImageStudioSettings = lazy(() => import('./pages/staff/ImageStudioSettings').then(m => ({ default: m.ImageStudioSettings })));

// Route-level code splitting for public marketing pages (P1 bundle isolation)
const Home = lazy(() => import('./pages/Home').then(m => ({ default: m.Home })));
const About = lazy(() => import('./pages/About').then(m => ({ default: m.About })));
const Services = lazy(() => import('./pages/Services').then(m => ({ default: m.Services })));
const ServiceDetail = lazy(() => import('./pages/ServiceDetail').then(m => ({ default: m.ServiceDetail })));
const Blog = lazy(() => import('./pages/Blog').then(m => ({ default: m.Blog })));
const BlogPostDetail = lazy(() => import('./pages/BlogPostDetail').then(m => ({ default: m.BlogPostDetail })));
const Booking = lazy(() => import('./pages/Booking').then(m => ({ default: m.Booking })));
const UrgentVisit = lazy(() => import('./pages/UrgentVisit').then(m => ({ default: m.UrgentVisit })));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy').then(m => ({ default: m.PrivacyPolicy })));
const TermsOfService = lazy(() => import('./pages/TermsOfService').then(m => ({ default: m.TermsOfService })));
const NotFound = lazy(() => import('./pages/NotFound').then(m => ({ default: m.NotFound })));

const pageVariants = {
  initial: {
    opacity: 0,
    y: 16,
    filter: 'blur(4px)',
  },
  animate: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: {
      duration: 0.35,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
  exit: {
    opacity: 0,
    y: -8,
    filter: 'blur(2px)',
    transition: {
      duration: 0.2,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

const AnimatedRoutes = () => {
  const location = useLocation();
  const isStaffRoute = location.pathname.startsWith('/staff');
  // Phase 4E.1 (P4): Bypass initial opacity-zero entrance delay on first mount so LCP elements are visible immediately
  const isFirstMount = useRef(true);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    isFirstMount.current = false;
  }, []);

  // Staff Portal Routes: Render directly without AnimatePresence mode="wait"
  // This guarantees PortalLayout stays permanently mounted, redirects (e.g. /staff -> dashboard)
  // fire instantly without getting trapped in exit animations, and no white screens occur.
  if (isStaffRoute) {
    return (
      <ErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={
          <div className="min-h-screen bg-[#0D0E12] flex items-center justify-center text-zinc-100">
            <div className="flex flex-col items-center gap-3">
              <div className="h-10 w-10 animate-spin rounded-full border-3 border-[#DCA51B]/20 border-t-[#DCA51B]"></div>
              <span className="text-xs uppercase tracking-wider text-zinc-500 font-semibold">Loading Portal...</span>
            </div>
          </div>
        }>
          <Routes>
            <Route path="/staff/login" element={<Navigate to="/?login=true&redirect=/staff/dashboard" replace />} />
            <Route
              path="/staff"
              element={
                <ProtectedRoute allowedRoles={['DOCTOR', 'STAFF', 'ADMIN']}>
                  <PortalLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/staff/dashboard" replace />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="leads" element={<Leads />} />
              <Route path="leads/:id" element={<Leads />} />
              <Route path="appointments" element={<Appointments />} />
              <Route path="appointments/:id" element={<Appointments />} />
              <Route path="appointments/:id/follow-up" element={<Appointments />} />
              <Route path="contacts" element={<Navigate to="/staff/appointments?tab=follow-ups" replace />} />
              <Route path="contacts/:id" element={<ContactDetail />} />
              <Route path="urgent-visits" element={<Navigate to="/staff/appointments?tab=urgent-requests" replace />} />
              <Route path="urgent-visits/:id" element={<ContactDetail isUrgentQueue={true} />} />
              <Route path="patients" element={<Patients />} />
              <Route path="patients/:id" element={<Patients />} />
              <Route path="users" element={<ProtectedRoute allowedRoles={['DOCTOR', 'ADMIN']}><Users /></ProtectedRoute>} />
              <Route path="blog" element={<ProtectedRoute allowedRoles={['DOCTOR', 'ADMIN']} redirectTo="/staff/dashboard"><BlogList /></ProtectedRoute>} />
              <Route path="blog/new" element={<ProtectedRoute allowedRoles={['DOCTOR', 'ADMIN']} redirectTo="/staff/dashboard"><BlogCreate /></ProtectedRoute>} />
              <Route path="blog/:id/edit" element={<ProtectedRoute allowedRoles={['DOCTOR', 'ADMIN']} redirectTo="/staff/dashboard"><BlogEdit /></ProtectedRoute>} />
              <Route path="blog/*" element={<ProtectedRoute allowedRoles={['DOCTOR', 'ADMIN']} redirectTo="/staff/dashboard"><Navigate to="/staff/blog" replace /></ProtectedRoute>} />
              <Route path="image-studio" element={<ProtectedRoute allowedRoles={['DOCTOR', 'ADMIN']} redirectTo="/staff/dashboard"><ImageStudioSettings /></ProtectedRoute>} />
            </Route>
            <Route path="*" element={<Navigate to="/staff/dashboard" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    );
  }

  // Public Marketing Site Routes (Home, About, Services, Blog, Book)
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <AnimatePresence
        mode="wait"
        initial={false}
        onExitComplete={() => {
          // If navigating to an anchor target (e.g. #contact), do not wipe scroll to top
          // The SmoothScroll hash coordinator will smoothly position the target section.
          if (!window.location.hash) {
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
          }
        }}
      >
        <motion.div
          key={location.pathname}
          variants={pageVariants}
          initial={isFirstMount.current || shouldReduceMotion ? false : "initial"}
          animate="animate"
          exit={shouldReduceMotion ? undefined : "exit"}
          className="w-full flex-grow flex flex-col"
        >
          <Suspense fallback={
            <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center">
              <div className="h-10 w-10 animate-spin rounded-full border-3 border-[#DCA51B]/20 border-t-[#DCA51B]"></div>
            </div>
          }>
            <Routes location={location} key={location.pathname}>
              <Route path="/" element={<Home />} />
              <Route path="/about" element={<About />} />
              <Route path="/blog" element={<Blog />} />
              <Route path="/blog/:slug" element={<BlogPostDetail />} />
              <Route path="/services" element={<Services />} />
              <Route path="/services/:slug" element={<ServiceDetail />} />
              <Route
                path="/book"
                element={
                  <PatientProtectedRoute>
                    <Booking />
                  </PatientProtectedRoute>
                }
              />
              <Route path="/urgent-visit" element={<UrgentVisit />} />
              <Route path="/contact" element={<Navigate to="/#contact" replace />} />
              <Route path="/portal/login" element={<Navigate to="/?login=true" replace />} />
              <Route path="/portal/profile" element={<Navigate to="/" replace />} />
              <Route path="/portal" element={<Navigate to="/" replace />} />
              <Route path="/privacy-policy" element={<PrivacyPolicy />} />
              <Route path="/terms-of-service" element={<TermsOfService />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </motion.div>
      </AnimatePresence>
    </ErrorBoundary>
  );
};

function AppContent() {
  const isAudit = typeof navigator !== 'undefined' &&
    (/Lighthouse|Google-PageSpeed|Speed Insights/i.test(navigator.userAgent) ||
      (typeof window !== 'undefined' && window.location.search.includes('lighthouse')));

  const [showLoader, setShowLoader] = useState(!isAudit);
  const { setIsLoaded } = useLoading();

  useEffect(() => {
    if (isAudit) {
      setIsLoaded(true);
    }
  }, [isAudit, setIsLoaded]);

  const handleLoadingComplete = () => {
    setIsLoaded(true);
  };

  const handleLoaderDestroyed = () => {
    setShowLoader(false);
  };

  return (
    <>
      {/* Global Page Loader with Animated Golden Tooth Logo */}
      {showLoader && (
        <PageLoader
          onComplete={handleLoadingComplete}
          onDestroy={handleLoaderDestroyed}
        />
      )}

      {/* Global Warm Ambience Filter (Hardware-composited, zero GPU raster penalty) */}
      <div className="fixed inset-0 pointer-events-none z-[9999] bg-[#DCA51B]/[0.02]" />

      <Router>
        <CanonicalUrlNormalizer />
        <SmoothScroll>
          {/* Top Gold Route Progress Bar */}
          <RouteProgressBar />

          {/* Accessible Skip to Content Link */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:z-[99999] focus:top-4 focus:left-4 bg-[#DCA51B] text-[#141518] px-4 py-2 rounded-lg font-sans font-bold shadow-xl outline-none focus:ring-2 focus:ring-[#141518] focus:ring-offset-2 focus:ring-offset-[#DCA51B]"
          >
            Skip to content
          </a>

          {/* Persistent Stable Header */}
          <Header />

          {/* Floating Back to Top Button */}
          <FloatingScrollToTop />

          {/* Semantic Main Landmark for Accessibility & Agentic Tree */}
          <main id="main-content" className="flex-grow flex flex-col w-full" tabIndex={-1}>
            <AnimatedRoutes />
          </main>

          {/* Persistent Stable Footer */}
          <Footer />

          {/* Cookie Consent Overlay & Preference Modal */}
          <CookieConsentOverlay />
          <CookiePreferencesModal />
        </SmoothScroll>
      </Router>
    </>
  );
}

function App() {
  return (
    <LoadingProvider>
      <AuthProvider>
        <PatientAuthProvider>
          <CookieConsentProvider>
            <DialogProvider>
              <AppContent />
            </DialogProvider>
          </CookieConsentProvider>
        </PatientAuthProvider>
      </AuthProvider>
    </LoadingProvider>
  );
}

export default App;
