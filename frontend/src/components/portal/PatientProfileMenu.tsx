import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, LogOut, ChevronDown, Crown } from 'lucide-react';
import { usePatientAuth } from '../../context/PatientAuthContext';

export const PatientProfileMenu: React.FC = () => {
  const {
    selectedPatient,
    familyAccount,
    availableProfiles,
    logout,
    openProfileSelector,
    isAuthenticated,
  } = usePatientAuth();

  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isAuthenticated || !selectedPatient) {
    return null;
  }

  const handleLogout = async () => {
    setIsOpen(false);
    await logout();
    navigate('/');
  };

  const handleOpenSwitchProfile = () => {
    setIsOpen(false);
    openProfileSelector();
  };

  const initial = selectedPatient.fullName.charAt(0).toUpperCase();

  return (
    <div className="relative" ref={menuRef}>
      {/* Profile Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        data-testid="patient-profile-menu-trigger"
        aria-label="Patient profile menu"
        className="flex items-center gap-1.5 sm:gap-2.5 h-9 sm:h-10 pl-1 pr-2 sm:pl-1.5 sm:pr-3 rounded-full bg-[#D6CBBA] border border-[#C2B5A2] text-[#141518] hover:bg-[#C8BAA6] transition-all cursor-pointer shadow-inner select-none shrink-0"
      >
        <div className={`w-7 h-7 sm:w-7.5 sm:h-7.5 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
          selectedPatient.isFamilyHead
            ? 'bg-[#DCA51B] text-slate-950 shadow-xs'
            : 'bg-white text-slate-800 border border-[#C2B5A2]'
        }`}>
          {selectedPatient.isFamilyHead ? (
            <Crown size={14} className="text-slate-950" />
          ) : (
            <span>{initial}</span>
          )}
        </div>

        <div className="hidden sm:flex flex-col text-left max-w-[120px] lg:max-w-[150px]">
          <span className="text-xs font-bold text-[#141518] truncate leading-tight">
            {selectedPatient.fullName}
          </span>
          <span className="text-[10px] text-[#554F47] truncate">
            {selectedPatient.isFamilyHead ? 'Head of Family' : 'Family Member'}
          </span>
        </div>

        <ChevronDown
          size={13}
          className={`text-[#423E38] transition-transform duration-200 hidden xs:inline-block ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Dropdown Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-x-3 top-[68px] sm:top-auto sm:inset-x-auto sm:absolute sm:right-0 sm:mt-2.5 sm:w-64 max-w-[calc(100vw-24px)] rounded-3xl bg-[#FAF7F2] border border-[#DDD5C5] shadow-[0_20px_50px_rgba(20,21,24,0.22)] overflow-hidden z-[100]"
          >
            {/* Account Card Header - Current Selected Patient Name */}
            <div className="p-4 bg-[#F2ECE1] border-b border-[#E5DDD0]">
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${selectedPatient.isFamilyHead
                  ? 'bg-[#DCA51B] text-slate-950'
                  : 'bg-white text-slate-800 border border-[#DDD5C5]'
                  }`}>
                  {selectedPatient.isFamilyHead ? (
                    <Crown size={18} />
                  ) : (
                    <span>{initial}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-bold text-slate-900 text-sm truncate">
                    {selectedPatient.fullName}
                  </h4>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {selectedPatient.isFamilyHead ? (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase tracking-wider bg-[#FAF0D7] text-[#9E730E] border border-[#ECD394]">
                        <Crown size={9} />
                        Head of Family
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-500 font-medium">
                        Family Member
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {familyAccount?.email && (
                <div className="mt-2.5 pt-2 border-t border-[#E5DDD0] text-[10.5px] text-slate-500 truncate">
                  Account: <span className="font-medium text-slate-700">{familyAccount.email}</span>
                </div>
              )}
            </div>

            {/* Menu Items */}
            <div className="p-2 space-y-1">
              {availableProfiles.length > 1 && (
                <button
                  type="button"
                  onClick={handleOpenSwitchProfile}
                  data-testid="switch-profile-action"
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-bold text-slate-800 hover:bg-white hover:text-slate-950 hover:shadow-xs transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Users size={16} className="text-[#B88714]" />
                    <span>Switch Profile</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#FAF0D7] text-[#9E730E] border border-[#ECD394]">
                    {availableProfiles.length} profiles
                  </span>
                </button>
              )}

              {availableProfiles.length > 1 && (
                <div className="my-1 border-t border-[#EFEAE2]" />
              )}

              <button
                type="button"
                onClick={handleLogout}
                data-testid="patient-logout-action"
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold text-rose-700 hover:bg-rose-50 hover:text-rose-900 transition-all cursor-pointer"
              >
                <LogOut size={16} className="text-rose-500" />
                <span>Log Out</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
