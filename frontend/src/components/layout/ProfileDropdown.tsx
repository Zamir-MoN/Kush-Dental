import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ShieldCheck, 
  LogOut, 
  UserCircle,
  ChevronDown
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const ProfileDropdown: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Derived user values with safe fallbacks
  const userEmail = user?.email || 'User';
  const userRole = user?.role || 'STAFF';
  const avatarInitial = user?.email?.charAt(0).toUpperCase() || 'U';
  const shortId = user?.id ? `${user.id.substring(0, 8)}...` : '—';
  const isDoctor = userRole === 'DOCTOR';

  const getMenuItems = (): HTMLElement[] => {
    if (!menuRef.current) return [];
    return Array.from(
      menuRef.current.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([disabled]):not([aria-disabled="true"])'
      )
    );
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIsOpen(true);
      setTimeout(() => {
        const items = getMenuItems();
        if (items.length > 0) {
          if (e.key === 'ArrowDown') {
            items[0]?.focus();
          } else {
            items[items.length - 1]?.focus();
          }
        }
      }, 30);
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = getMenuItems();
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIndex = currentIndex === -1 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
      items[nextIndex]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Close on Escape key press and restore focus to trigger
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen) {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Close menu on route change
  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    try {
      setIsLoggingOut(true);
      await logout();
      setIsOpen(false);
      navigate('/staff/login');
    } catch (e) {
      console.error('Logout failed:', e);
      setIsLoggingOut(false);
    }
  };

  return (
    <div ref={containerRef} className="relative flex items-center">
      <div className="h-6 w-px bg-slate-300/60 mr-2 sm:mr-3 shrink-0" aria-hidden="true" />

      {/* Semantic Accessible Trigger Button */}
      <button
        ref={triggerRef}
        id="profile-menu-trigger"
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="User profile and account options"
        className="group flex items-center gap-2 sm:gap-2.5 rounded-2xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC95FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2] transition-all select-none"
      >
        {/* Desktop Email & Role Display */}
        <div className="hidden sm:flex flex-col items-end gap-0.5 min-w-0 text-right">
          <span 
            className="text-xs sm:text-sm font-bold text-slate-800 truncate max-w-[150px] lg:max-w-[190px] group-hover:text-[#6B21A8] transition-colors" 
            title={userEmail}
          >
            {userEmail}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF4BF] shadow-[inset_1.5px_1.5px_3px_#E6DC9A,inset_-1.5px_-1.5px_3px_#FFFFFF] border border-[#DC95FF]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#6B21A8] uppercase tracking-wider">
            <ShieldCheck size={10} className="text-[#7C3AED]" />
            {userRole}
          </span>
        </div>

        {/* Mobile Role Pill */}
        <span className="sm:hidden inline-flex items-center rounded-full bg-[#FFF4BF] shadow-[inset_1.5px_1.5px_3px_#E6DC9A,inset_-1.5px_-1.5px_3px_#FFFFFF] border border-[#DC95FF]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#6B21A8]">
          {userRole}
        </span>

        {/* Tactile Neumorphic Avatar Plate with Inline Chevron */}
        <div className="flex items-center gap-1.5">
          <div 
            className={`h-9 w-9 sm:h-10 sm:w-10 flex items-center justify-center rounded-2xl bg-gradient-to-br from-[#FFF4BF] to-[#DC95FF]/25 border border-[#DC95FF]/40 text-[#6B21A8] font-extrabold text-sm shrink-0 transition-all duration-300 ${
              isOpen 
                ? 'shadow-[inset_2px_2px_5px_#E5DFD3,inset_-2px_-2px_5px_#FFFFFF] scale-95 border-[#7C3AED]' 
                : 'shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF] group-hover:shadow-[6px_6px_14px_#E5DFD3,-6px_-6px_14px_#FFFFFF] group-hover:scale-105'
            }`}
          >
            {avatarInitial}
          </div>
          <ChevronDown
            size={14}
            className={`text-slate-500 transition-transform duration-200 shrink-0 ${
              isOpen ? 'rotate-180 text-[#7C3AED]' : 'group-hover:text-slate-800'
            }`}
          />
        </div>
      </button>

      {/* Floating Neumorphic Profile Dropdown Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={menuRef}
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            role="menu"
            aria-orientation="vertical"
            aria-labelledby="profile-menu-trigger"
            onKeyDown={handleMenuKeyDown}
            className="absolute right-0 top-full mt-3 w-72 sm:w-80 bg-[#FAF7F2] border border-white/95 rounded-3xl p-5 shadow-[8px_8px_22px_#E5DFD3,-8px_-8px_22px_#FFFFFF] z-50 text-slate-800"
          >
            {/* User Account Header */}
            <div className="flex items-start gap-3.5 pb-4 border-b border-[#E8E2D5]/80">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#FFF4BF] to-[#DC95FF]/30 border border-[#DC95FF]/50 shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] flex items-center justify-center text-lg font-black text-[#6B21A8] shrink-0 select-none">
                {avatarInitial}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Signed in as
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF4BF] px-2 py-0.5 text-[9px] font-extrabold text-[#6B21A8] border border-[#DC95FF]/30">
                    <ShieldCheck size={9} className="text-[#7C3AED]" />
                    {userRole}
                  </span>
                </div>
                <p 
                  className="text-xs sm:text-sm font-bold text-slate-900 break-all leading-tight" 
                  title={userEmail}
                >
                  {userEmail}
                </p>
                <p className="text-[10px] font-mono text-slate-500 mt-1">
                  User ID: <span className="text-slate-700 font-semibold">{shortId}</span>
                </p>
              </div>
            </div>

            {/* Menu Actions */}
            <div className="py-2.5 space-y-1">
              {/* Doctor-Scoped Navigation Shortcut */}
              {isDoctor && (
                <Link
                  to="/staff/users"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => setIsOpen(false)}
                  className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold text-slate-700 hover:text-[#6B21A8] hover:bg-[#DC95FF]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC95FF] focus-visible:bg-[#DC95FF]/15 transition-all cursor-pointer group"
                >
                  <span className="p-1 rounded-lg bg-[#DC95FF]/20 text-[#7C3AED] group-hover:scale-110 transition-transform">
                    <UserCircle size={15} />
                  </span>
                  <span>User Management</span>
                </Link>
              )}
            </div>

            {/* Logout Action */}
            <div className="pt-2.5 border-t border-[#E8E2D5]/80">
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold text-rose-600 bg-[#FAF7F2] border border-white/90 shadow-[3px_3px_7px_#E5DFD3,-3px_-3px_7px_#FFFFFF] hover:bg-rose-50/60 hover:text-rose-700 hover:border-rose-200/70 hover:shadow-[4px_4px_10px_#E5DFD3,-4px_-4px_10px_#FFFFFF] active:shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 transition-all cursor-pointer disabled:opacity-50"
              >
                <LogOut size={14} className="shrink-0 transition-transform group-hover:scale-110" />
                <span>{isLoggingOut ? 'Logging out...' : 'Logout Portal'}</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
