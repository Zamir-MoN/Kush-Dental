import { useState, useRef, Suspense } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  UserCircle,
  LogOut,
  Menu,
  X,
  Target,
  FileText,
  Plug,
  Keyboard
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { AnimatedLogo } from '../ui/AnimatedLogo';
import { NotificationCenter } from './NotificationCenter';
import { GlobalSearch } from './GlobalSearch';
import { ProfileDropdown } from './ProfileDropdown';
import { ShortcutsHelpModal } from '../common/ShortcutsHelpModal';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useDocumentHead } from '../../hooks/useDocumentHead';

export const PortalLayout = () => {
  useDocumentHead({
    title: 'Staff Portal | Kush Dental Clinic',
    robots: 'noindex, nofollow'
  });
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);

  // Global admin dashboard keyboard shortcuts
  useKeyboardShortcuts([
    {
      key: 's',
      ctrlOrCmd: true,
      allowInInputs: true,
      handler: () => {
        // Find active form or first visible form in main viewport
        const activeEl = document.activeElement;
        const form = (activeEl?.closest('form') || document.querySelector('main form')) as HTMLFormElement | null;
        if (form && typeof form.requestSubmit === 'function') {
          const submitBtn = form.querySelector('button[type="submit"]') as HTMLButtonElement | null;
          if (!submitBtn?.disabled) {
            form.requestSubmit();
          }
        }
      }
    },
    {
      key: '?',
      allowInInputs: false,
      handler: () => {
        setIsShortcutsHelpOpen(prev => !prev);
      }
    }
  ]);

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/staff/login');
    } catch (e) {
      console.error(e);
    }
  };

  const navRef = useRef<HTMLElement>(null);

  const handleNavKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    // Arrow Left and Arrow Right must NOT navigate or change the active route
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      return;
    }

    if (e.key === ' ' && (document.activeElement as HTMLElement)?.tagName === 'A') {
      // Allow Space key to activate the focused link per accessibility standards
      e.preventDefault();
      (document.activeElement as HTMLAnchorElement)?.click();
      return;
    }

    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
      return;
    }

    const navEl = navRef.current;
    if (!navEl) return;

    const links = Array.from(
      navEl.querySelectorAll<HTMLAnchorElement>('a:not([aria-disabled="true"]):not([disabled])')
    );
    if (links.length === 0) return;

    const currentIndex = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (currentIndex === -1) return;

    e.preventDefault();
    let nextIndex: number;
    if (e.key === 'ArrowDown') {
      // Focus next navigable sidebar item, wrapping from last to first
      nextIndex = (currentIndex + 1) % links.length;
    } else {
      // Focus previous navigable sidebar item, wrapping from first to last
      nextIndex = (currentIndex - 1 + links.length) % links.length;
    }

    links[nextIndex]?.focus();
  };

  const handleMobileNavKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') {
      return;
    }
    const navEl = e.currentTarget;
    const items = Array.from(
      navEl.querySelectorAll<HTMLElement>('a:not([disabled]), button:not([disabled])')
    );
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (currentIndex === -1) return;

    e.preventDefault();
    let nextIndex: number;
    if (e.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % items.length;
    } else {
      nextIndex = (currentIndex - 1 + items.length) % items.length;
    }
    items[nextIndex]?.focus();
  };

  const navItems = [
    { label: 'Dashboard', path: '/staff/dashboard', icon: <LayoutDashboard size={20} />, allowedRoles: ['DOCTOR', 'STAFF', 'ADMIN'] },
    { label: 'Appointments', path: '/staff/appointments', icon: <CalendarDays size={20} />, allowedRoles: ['DOCTOR', 'STAFF', 'ADMIN'] },
    { label: 'Leads', path: '/staff/leads', icon: <Target size={20} />, allowedRoles: ['DOCTOR', 'STAFF', 'ADMIN'] },
    { label: 'Patients', path: '/staff/patients', icon: <Users size={20} />, allowedRoles: ['DOCTOR', 'STAFF', 'ADMIN'] },
    { label: 'Users', path: '/staff/users', icon: <UserCircle size={20} />, allowedRoles: ['DOCTOR', 'ADMIN'] },
    { label: 'Blog', path: '/staff/blog', icon: <FileText size={20} />, allowedRoles: ['DOCTOR', 'ADMIN'] },
    { label: 'Image Studio', path: '/staff/image-studio', icon: <Plug size={20} />, allowedRoles: ['DOCTOR', 'ADMIN'] },
  ];

  const visibleNavItems = navItems.filter(item => item.allowedRoles.includes(user?.role || ''));

  return (
    <div className="portal-neumorphic flex h-screen h-dvh overflow-hidden bg-[#FAF7F2] text-slate-800 font-sans selection:bg-[#DC95FF]/30 selection:text-[#3B0764]">
      {/* Mobile Sidebar Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Neumorphic Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 sm:w-72 transform bg-[#FAF7F2] border-r border-[#E8E2D5]/80 shadow-[8px_0_24px_rgba(229,223,211,0.6)] md:shadow-[6px_0_18px_rgba(229,223,211,0.45)] transition-transform duration-300 ease-in-out md:static md:translate-x-0 flex flex-col
          ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Brand Header */}
        <div className="flex h-20 items-center justify-between px-6 border-b border-[#E8E2D5]/70 bg-[#FAF7F2]">
          <div className="flex items-center">
            <BrandLogo isDark={false} size="sm" />
          </div>
          <button
            className="md:hidden text-slate-500 hover:text-slate-800 p-2 rounded-xl bg-[#FAF7F2] shadow-[3px_3px_6px_#E5DFD3,-3px_-3px_6px_#FFFFFF] active:shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] transition-all cursor-pointer"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Items */}
        <nav 
          ref={navRef}
          data-lenis-prevent
          role="navigation"
          aria-label="Staff sidebar navigation"
          onKeyDown={handleNavKeyDown}
          className="flex-1 space-y-2.5 px-4 py-6 overflow-y-auto custom-scrollbar"
        >
          {visibleNavItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setIsMobileMenuOpen(false)}
              className={({ isActive }) =>
                `group flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC95FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2] ${isActive
                  ? 'bg-[#FAF7F2] text-[#7C3AED] font-bold border border-white/95 shadow-[inset_3px_3px_6px_#E5DFD3,inset_-3px_-3px_6px_#FFFFFF]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-[#FAF7F2] hover:shadow-[4px_4px_10px_#E5DFD3,-4px_-4px_10px_#FFFFFF] hover:-translate-y-0.5'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className="flex items-center space-x-3.5">
                    <span className={`shrink-0 p-1.5 rounded-xl transition-all duration-300 ${isActive
                      ? 'text-[#7C3AED] bg-[#DC95FF]/20 shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]'
                      : 'group-hover:scale-110 group-hover:rotate-3 group-hover:text-[#DC95FF]'
                      }`}>
                      {item.icon}
                    </span>
                    <span className="tracking-wide">{item.label}</span>
                  </div>
                  {isActive && (
                    <span className="w-1.5 h-4 rounded-full bg-gradient-to-b from-[#DC95FF] to-[#FFF4BF] shadow-[0_0_8px_rgba(220,149,255,0.7)]" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Logout Bottom Bar */}
        <div className="p-4 border-t border-[#E8E2D5]/70 bg-[#FAF7F2]">
          <button
            onClick={handleLogout}
            className="group flex w-full items-center justify-center space-x-2.5 rounded-2xl px-4 py-3 text-sm font-bold text-rose-600 bg-[#FAF7F2] border border-white/80 shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF] hover:shadow-[6px_6px_14px_#E5DFD3,-6px_-6px_14px_#FFFFFF] hover:-translate-y-0.5 active:shadow-[inset_3px_3px_6px_#E5DFD3,inset_-3px_-3px_6px_#FFFFFF] active:translate-y-0 transition-all cursor-pointer"
          >
            <span className="shrink-0 transition-transform duration-300 group-hover:scale-115 group-hover:-rotate-12">
              <LogOut size={17} />
            </span>
            <span>Logout Portal</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden bg-[#FAF7F2]">
        {/* Neumorphic Top Header */}
        <header className="flex h-16 sm:h-20 items-center justify-between bg-[#FAF7F2]/95 backdrop-blur-md px-3 sm:px-6 md:px-8 border-b border-[#E8E2D5]/80 shadow-[0_4px_16px_rgba(229,223,211,0.4)] z-30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="md:hidden flex items-center gap-1.5 shrink-0">
              <AnimatedLogo size={22} className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" animate={false} />
              <span className="font-serif font-bold text-xs sm:text-sm text-slate-800 tracking-tight whitespace-nowrap">Kush Dental</span>
            </div>

            {/* Unified Global Search (Desktop bar and Mobile overlay) */}
            <GlobalSearch />
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            {/* Keyboard Shortcuts Reference Trigger */}
            <button
              type="button"
              onClick={() => setIsShortcutsHelpOpen(true)}
              className="hidden sm:flex w-10 h-10 rounded-2xl bg-[#FAF7F2] shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF] hover:shadow-[6px_6px_14px_#E5DFD3,-6px_-6px_14px_#FFFFFF] active:shadow-[inset_2px_2px_5px_#E5DFD3,inset_-2px_-2px_5px_#FFFFFF] border border-white/80 items-center justify-center text-slate-600 hover:text-slate-900 transition-all cursor-pointer relative group"
              title="Keyboard Shortcuts (?)"
              aria-label="View keyboard shortcuts"
            >
              <Keyboard size={18} className="group-hover:scale-110 transition-transform text-[#8C6B14]" />
            </button>

            {/* Working Interactive Notification Center */}
            <NotificationCenter />

            {/* Accessible User Profile Dropdown & Header Logout */}
            <ProfileDropdown />
          </div>
        </header>

        {/* Page Content Viewport */}
        <main data-lenis-prevent className="flex-1 overflow-y-auto p-3.5 sm:p-6 md:p-8 pb-24 md:pb-8 custom-scrollbar bg-[#FAF7F2]">
          <ErrorBoundary resetKey={location.pathname} inline>
            <Suspense
              fallback={
                <div className="flex items-center justify-center min-h-[400px]">
                  <div className="flex flex-col items-center gap-3">
                    <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#DCA51B]/20 border-t-[#DCA51B]"></div>
                    <span className="text-xs uppercase tracking-wider text-zinc-500 font-semibold">Loading view...</span>
                  </div>
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>

        {/* Keyboard Shortcuts Help Reference Modal */}
        <ShortcutsHelpModal
          isOpen={isShortcutsHelpOpen}
          onClose={() => setIsShortcutsHelpOpen(false)}
          context="dashboard"
        />

        {/* Mobile Bottom Navigation Bar (Doctor & Staff Mobile Quick Bar) */}
        <nav
          aria-label="Mobile Navigation"
          onKeyDown={handleMobileNavKeyDown}
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FAF7F2]/95 backdrop-blur-md border-t border-[#E8E2D5]/90 px-1 py-1.5 shadow-[0_-4px_18px_rgba(229,223,211,0.65)] flex items-center justify-around safe-bottom"
        >
          <NavLink
            to="/staff/dashboard"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-xl transition-all duration-200 ${isActive
                ? 'text-[#7C3AED] font-bold bg-[#DC95FF]/15 shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]'
                : 'text-slate-500 hover:text-slate-800'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <LayoutDashboard size={19} className={isActive ? 'text-[#7C3AED] scale-105' : 'text-slate-500'} />
                <span className="text-[10px] mt-0.5 tracking-tight font-bold">Dashboard</span>
              </>
            )}
          </NavLink>

          <NavLink
            to="/staff/appointments"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-xl transition-all duration-200 ${isActive
                ? 'text-[#7C3AED] font-bold bg-[#DC95FF]/15 shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]'
                : 'text-slate-500 hover:text-slate-800'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <CalendarDays size={19} className={isActive ? 'text-[#7C3AED] scale-105' : 'text-slate-500'} />
                <span className="text-[10px] mt-0.5 tracking-tight font-bold">Appts</span>
              </>
            )}
          </NavLink>

          <NavLink
            to="/staff/leads"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-xl transition-all duration-200 ${isActive
                ? 'text-[#7C3AED] font-bold bg-[#DC95FF]/15 shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]'
                : 'text-slate-500 hover:text-slate-800'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Target size={19} className={isActive ? 'text-[#7C3AED] scale-105' : 'text-slate-500'} />
                <span className="text-[10px] mt-0.5 tracking-tight font-bold">Leads</span>
              </>
            )}
          </NavLink>

          <NavLink
            to="/staff/patients"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-xl transition-all duration-200 ${isActive
                ? 'text-[#7C3AED] font-bold bg-[#DC95FF]/15 shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]'
                : 'text-slate-500 hover:text-slate-800'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Users size={19} className={isActive ? 'text-[#7C3AED] scale-105' : 'text-slate-500'} />
                <span className="text-[10px] mt-0.5 tracking-tight font-bold">Patients</span>
              </>
            )}
          </NavLink>

          {/* More Drawer Trigger */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-xl text-slate-500 hover:text-slate-800 active:bg-slate-200/50 transition-all cursor-pointer"
          >
            <Menu size={19} className="text-slate-600" />
            <span className="text-[10px] mt-0.5 tracking-tight font-bold">More</span>
          </button>
        </nav>
      </div>
    </div>
  );
};
