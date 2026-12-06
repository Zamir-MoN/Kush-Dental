import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Calendar, ShieldCheck } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import StaggeredMenu, { type StaggeredMenuRef } from '../ui/StaggeredMenu';
import { useAuth } from '../../context/AuthContext';
import { usePatientAuth } from '../../context/PatientAuthContext';
import { PatientNotificationBell } from '../portal/PatientNotificationBell';
import { PatientProfileMenu } from '../portal/PatientProfileMenu';
import { ProfileSelectionModal } from '../portal/ProfileSelectionModal';
import { PatientLoginModal } from '../portal/PatientLoginModal';

export const Header = () => {
  const { isAuthenticated: isStaffAuth } = useAuth();
  const { isAuthenticated: isPatientAuth, selectedPatient } = usePatientAuth();
  const staggeredMenuRef = useRef<StaggeredMenuRef>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const isRedirectingRef = useRef(false);

  const handleLoginClick = () => {
    if (isStaffAuth) {
      navigate('/staff/dashboard');
    } else if (isPatientAuth) {
      navigate('/book');
    } else {
      setIsLoginModalOpen(true);
    }
  };

  const handleLoginSuccess = () => {
    isRedirectingRef.current = true;
    const params = new URLSearchParams(location.search);
    const redirectUrl = params.get('redirect');
    setIsLoginModalOpen(false);
    if (redirectUrl && redirectUrl.startsWith('/') && !redirectUrl.startsWith('//')) {
      navigate(redirectUrl, { replace: true });
    } else if (params.has('login')) {
      params.delete('login');
      const newSearch = params.toString();
      navigate({
        pathname: location.pathname,
        search: newSearch ? `?${newSearch}` : '',
      }, { replace: true });
    }
  };

  const handleCloseLoginModal = () => {
    setIsLoginModalOpen(false);
    if (isRedirectingRef.current) {
      isRedirectingRef.current = false;
      return;
    }
    const params = new URLSearchParams(location.search);
    if (params.has('login') || params.has('redirect')) {
      params.delete('login');
      params.delete('redirect');
      const newSearch = params.toString();
      navigate({
        pathname: location.pathname,
        search: newSearch ? `?${newSearch}` : '',
      }, { replace: true });
    }
  };

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Open login modal if URL query has ?login=true or ?login=1 (and user is not already authenticated)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('login') === 'true' || params.get('login') === '1') {
      if (isStaffAuth) {
        navigate(params.get('redirect') || '/staff/dashboard', { replace: true });
      } else if (isPatientAuth) {
        navigate(params.get('redirect') || '/book', { replace: true });
      } else {
        setIsLoginModalOpen(true);
      }
    }
  }, [location.search, isStaffAuth, isPatientAuth, navigate]);

  // Swiss Minimal Luxury Typography: Clean Title-case links
  const navLinks = [
    { name: 'Home', to: '/' },
    { name: 'Services', to: '/services' },
    { name: 'About Us', to: '/about' },
    { name: 'Blog', to: '/blog' },
  ];

  const staggeredMenuItems = [
    { label: 'Home', ariaLabel: 'Go to home', link: '/' },
    { label: 'Services', ariaLabel: 'Go to services', link: '/services' },
    { label: 'About Us', ariaLabel: 'Learn about us', link: '/about' },
    { label: 'Blog', ariaLabel: 'Read our blog', link: '/blog' },
    ...(isStaffAuth
      ? [
        { label: 'Staff Portal', ariaLabel: 'Go to staff dashboard', link: '/staff/dashboard' },
      ]
      : isPatientAuth && selectedPatient
        ? [
          { label: 'Book a Visit', ariaLabel: 'Book an appointment', link: '/book' },
        ]
        : [
          {
            label: 'Login',
            ariaLabel: 'Open login modal',
            link: '#',
            onClick: handleLoginClick,
          },
        ]),
  ];

  if (location.pathname.startsWith('/staff')) {
    return null;
  }

  return (
    <>
      <header className="fixed top-0 left-0 right-0 w-full z-50 transition-all duration-300 pointer-events-none px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-3.5">
        <div className="max-w-[1440px] 2xl:max-w-[1560px] mx-auto pointer-events-auto">
          {/* Floating Luxury Island Container - Solid Rich Sandstone / Deep Warm Ivory (#E5DDD0) */}
          <div
            className={`relative w-full rounded-full transition-all duration-300 flex items-center justify-between border ${isScrolled
              ? 'bg-[#E0D7C8] border-[#C4B29C] shadow-[0_16px_42px_rgba(20,21,24,0.15)] py-2 sm:py-2.5 px-3 sm:px-6'
              : 'bg-[#E5DDD0] border-[#CFBFAB] shadow-[0_12px_36px_rgba(20,21,24,0.12),0_2px_8px_rgba(20,21,24,0.06)] py-2.5 sm:py-3 px-3 sm:px-6'
              }`}
          >
            {/* Subtle Luxury Top Gold Sheen */}
            <div className="absolute top-0 left-10 right-10 h-[1.5px] bg-gradient-to-r from-transparent via-[#DCA51B]/60 to-transparent pointer-events-none rounded-full" />

            {/* 1. Brand Identity Crest - Pure Tooth Logo on Rich Sandstone */}
            <div className="flex items-center lg:flex-1 min-w-0 pr-1 sm:pr-0">
              <BrandLogo size="md" isDark={false} />
            </div>

            {/* 2. Center Nav Items: Defined Sandstone Track (100% Solid) */}
            <nav aria-label="Main navigation" className="hidden lg:flex items-center bg-[#D6CBBA] border border-[#C2B5A2] rounded-full p-1 shadow-inner">
              {navLinks.map((link) => {
                const isActive = link.to === '/'
                  ? location.pathname === '/'
                  : (!link.to.includes('#') && location.pathname.startsWith(link.to));

                return (
                  <Link
                    key={link.name}
                    to={link.to}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative px-4 sm:px-5 py-1.5 rounded-full font-sans text-[13.5px] tracking-[0.01em] transition-all duration-200 z-10 select-none ${isActive
                      ? 'text-[#141518] font-bold'
                      : 'text-[#423E38] hover:text-[#141518] hover:bg-white/30 font-medium'
                      }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="activeHeaderPill"
                        className="absolute inset-0 bg-[#DCA51B] rounded-full shadow-sm -z-10"
                        transition={{ type: "spring", stiffness: 400, damping: 32 }}
                      />
                    )}
                    <span>{link.name}</span>
                  </Link>
                );
              })}
            </nav>

            {/* 3. Right Area: Logged-out Login Button OR Authenticated Controls */}
            <div className="hidden lg:flex lg:flex-1 items-center justify-end gap-2.5 shrink-0">
              {isStaffAuth ? (
                <Link
                  to="/staff/dashboard"
                  data-testid="navbar-staff-dashboard-link"
                  className="btn-gold-solid h-10 px-5 text-xs font-bold tracking-wider rounded-full cursor-pointer inline-flex items-center gap-2 shadow-[0_4px_16px_rgba(220,165,27,0.35)] transition-all whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>STAFF PORTAL</span>
                </Link>
              ) : isPatientAuth ? (
                <>
                  <Link
                    to="/book"
                    className="btn-gold-solid h-10 px-4 sm:px-5 text-xs font-bold tracking-wider rounded-full cursor-pointer inline-flex items-center gap-2 shadow-[0_4px_16px_rgba(220,165,27,0.35)] whitespace-nowrap"
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>BOOK A VISIT</span>
                  </Link>

                  {selectedPatient && (
                    <div className="flex items-center gap-2">
                      <div className="h-5 w-px bg-[#C2B5A2]/70 mx-0.5" aria-hidden="true" />
                      <PatientNotificationBell />
                      <PatientProfileMenu />
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleLoginClick}
                  data-testid="navbar-login-button"
                  className="btn-gold-solid h-10 px-5 text-xs font-bold tracking-wider rounded-full cursor-pointer inline-flex items-center gap-1.5 shadow-[0_4px_16px_rgba(220,165,27,0.35)] transition-all"
                >
                  <span>LOGIN</span>
                </button>
              )}
            </div>

            {/* Mobile/Tablet Controls & 3-Lines Menu Toggle */}
            <div className="lg:hidden flex items-center gap-1.5 sm:gap-2 shrink-0">
              {isStaffAuth ? (
                <Link
                  to="/staff/dashboard"
                  data-testid="mobile-navbar-staff-dashboard-link"
                  className="btn-gold-solid py-1.5 px-3 sm:px-4 text-[10.5px] sm:text-xs font-bold tracking-wider rounded-full cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-[0_3px_12px_rgba(220,165,27,0.3)]"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>STAFF</span>
                </Link>
              ) : isPatientAuth ? (
                <>
                  {selectedPatient && (
                    <div className="flex items-center gap-1">
                      <PatientNotificationBell />
                      <PatientProfileMenu />
                    </div>
                  )}

                  <Link
                    to="/book"
                    className="btn-gold-solid py-1.5 px-2.5 sm:px-4 text-[10.5px] sm:text-xs font-bold tracking-wider rounded-full cursor-pointer hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-[0_3px_12px_rgba(220,165,27,0.3)]"
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span className="whitespace-nowrap">BOOK A VISIT</span>
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleLoginClick}
                  data-testid="mobile-navbar-login-button"
                  className="btn-gold-solid py-1.5 px-3 sm:px-4 text-[10.5px] sm:text-xs font-bold tracking-wider rounded-full cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-[0_3px_12px_rgba(220,165,27,0.3)]"
                >
                  <span>LOGIN</span>
                </button>
              )}

              {/* Centered 3-Lines Button inside the Header Pill */}
              <button
                type="button"
                onClick={() => {
                  staggeredMenuRef.current?.toggle();
                }}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex flex-col items-center justify-center gap-[4.5px] p-1.5 hover:bg-[#D6CBBA] text-[#141518] transition-colors cursor-pointer select-none shrink-0"
                aria-label="Toggle navigation menu"
              >
                <span className="w-4 sm:w-4.5 h-[2px] bg-[#141518] rounded-full" />
                <span className="w-4 sm:w-4.5 h-[2px] bg-[#141518] rounded-full" />
                <span className="w-4 sm:w-4.5 h-[2px] bg-[#141518] rounded-full" />
              </button>
            </div>

          </div>
        </div>
      </header>

      {/* In-Place Patient Login Modal */}
      <PatientLoginModal
        isOpen={isLoginModalOpen}
        onClose={handleCloseLoginModal}
        onSuccess={handleLoginSuccess}
      />

      {/* Global Profile Selection Modal for Multi-Profile Switching */}
      <ProfileSelectionModal />

      {/* Mobile Staggered Drawer */}
      <div className="lg:hidden z-[100] relative">
        <StaggeredMenu
          ref={staggeredMenuRef}
          hideToggle={true}
          position="right"
          items={staggeredMenuItems}
          displaySocials={false}
          colors={['#DCA51B', '#191A1E']}
          accentColor="#DCA51B"
          isFixed={true}
        />
      </div>
    </>
  );
};
