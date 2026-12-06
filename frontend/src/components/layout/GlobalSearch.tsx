import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Search, 
  X, 
  Users, 
  Calendar, 
  Target, 
  ArrowRight, 
  Loader2,
  AlertCircle,
  Command
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { formatDateTime } from '../../lib/formatters';

export interface PatientSearchResult {
  id: string;
  displayId?: string | null;
  fullName: string;
  phone: string;
  email?: string | null;
}

export interface AppointmentSearchResult {
  id: string;
  treatment: string;
  startsAt: string;
  status: string;
  patientName?: string | null;
  patientPhone?: string | null;
  patientDisplayId?: string | null;
}

export interface LeadSearchResult {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  status: string;
  desiredTreatment?: string | null;
}

export interface UnifiedSearchResponse {
  query: string;
  patients: PatientSearchResult[];
  appointments: AppointmentSearchResult[];
  leads: LeadSearchResult[];
  total: number;
}

type SearchCategory = 'patient' | 'appointment' | 'lead';

interface FlattenedSearchItem {
  id: string;
  category: SearchCategory;
  title: string;
  subtitle: string;
  meta?: string | null;
  badge?: string | null;
  route: string;
}

export const GlobalSearch: React.FC = () => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<UnifiedSearchResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const navigate = useNavigate();

  // Debounce query
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);

    return () => clearTimeout(handler);
  }, [query]);

  // Execute Search with Stale-Response Protection & Cancellation
  useEffect(() => {
    if (!debouncedQuery || debouncedQuery.length < 2) {
      setResults(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const currentRequestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);

    apiClient<UnifiedSearchResponse>(
      `/api/v1/search?q=${encodeURIComponent(debouncedQuery)}&limit=5`,
      { signal: controller.signal }
    )
      .then(data => {
        if (currentRequestId === requestIdRef.current) {
          setResults(data);
          setIsLoading(false);
          setSelectedIndex(-1);
        }
      })
      .catch((err: any) => {
        if (err?.name === 'AbortError') return;
        if (currentRequestId === requestIdRef.current) {
          setError('Unable to fetch search results. Please try again.');
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [debouncedQuery]);

  // Global Keyboard Shortcut: Cmd/Ctrl + K or "/" and Escape to close
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInputActive = ['INPUT', 'TEXTAREA', 'SELECT'].includes((activeEl?.tagName || '')) ||
        (activeEl as HTMLElement)?.isContentEditable ||
        !!activeEl?.closest('[contenteditable="true"]');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth < 768) {
          setIsMobileOpen(true);
        } else {
          desktopInputRef.current?.focus();
          setIsOpen(true);
        }
      } else if (e.key === '/' && !isInputActive) {
        e.preventDefault();
        if (window.innerWidth < 768) {
          setIsMobileOpen(true);
        } else {
          desktopInputRef.current?.focus();
          setIsOpen(true);
        }
      } else if (e.key === 'Escape') {
        const isSearchFocused = activeEl === desktopInputRef.current || activeEl === mobileInputRef.current;
        if (isOpen || isMobileOpen || isSearchFocused) {
          e.preventDefault();
          setIsOpen(false);
          setIsMobileOpen(false);
          desktopInputRef.current?.blur();
          mobileInputRef.current?.blur();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isOpen, isMobileOpen]);

  // Click outside to dismiss desktop popover
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current && 
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Autofocus mobile input when modal opens
  useEffect(() => {
    if (isMobileOpen) {
      setTimeout(() => {
        mobileInputRef.current?.focus();
      }, 50);
    }
  }, [isMobileOpen]);

  // Flattened searchable items for keyboard navigation across categories
  const flattenedItems = useMemo<FlattenedSearchItem[]>(() => {
    if (!results) return [];

    const items: FlattenedSearchItem[] = [];

    // 1. Patients
    results.patients.forEach(p => {
      items.push({
        id: `p-${p.id}`,
        category: 'patient',
        title: p.fullName,
        subtitle: p.phone,
        meta: p.email || null,
        badge: p.displayId ? `ID: ${p.displayId}` : null,
        route: `/staff/patients/${p.id}`
      });
    });

    // 2. Appointments
    results.appointments.forEach(a => {
      items.push({
        id: `a-${a.id}`,
        category: 'appointment',
        title: a.treatment,
        subtitle: a.patientName ? `Patient: ${a.patientName}` : 'Guest Appointment',
        meta: formatDateTime(a.startsAt),
        badge: a.status,
        route: `/staff/appointments/${a.id}`
      });
    });

    // 3. Leads
    results.leads.forEach(l => {
      items.push({
        id: `l-${l.id}`,
        category: 'lead',
        title: l.name,
        subtitle: l.desiredTreatment ? `Treatment: ${l.desiredTreatment}` : l.phone,
        meta: l.phone,
        badge: l.status,
        route: `/staff/leads/${l.id}`
      });
    });

    return items;
  }, [results]);

  const handleSelectItem = useCallback((item: FlattenedSearchItem) => {
    navigate(item.route);
    setIsOpen(false);
    setIsMobileOpen(false);
    setQuery('');
    setResults(null);
  }, [navigate]);

  // Key navigation handler (Arrows, Enter, Escape)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      setIsMobileOpen(false);
      e.currentTarget.blur();
      return;
    }

    if (!flattenedItems.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < flattenedItems.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : flattenedItems.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0 && selectedIndex < flattenedItems.length) {
        handleSelectItem(flattenedItems[selectedIndex]);
      }
    }
  };

  const clearSearch = () => {
    setQuery('');
    setResults(null);
    setSelectedIndex(-1);
    setError(null);
  };

  const renderBadge = (category: SearchCategory, badgeText?: string | null) => {
    if (!badgeText) return null;

    let badgeClass = 'bg-[#FAF7F2] text-slate-700 border-slate-300';
    if (category === 'patient') {
      badgeClass = 'bg-[#DC95FF]/20 text-[#6B21A8] border-[#DC95FF]/40 font-mono';
    } else if (category === 'appointment') {
      if (badgeText === 'CONFIRMED') badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-200';
      else if (badgeText === 'REQUESTED') badgeClass = 'bg-[#FFF4BF] text-amber-800 border-amber-300';
      else if (badgeText === 'CANCELLED') badgeClass = 'bg-rose-100 text-rose-800 border-rose-200';
      else badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
    } else if (category === 'lead') {
      if (badgeText === 'NEW') badgeClass = 'bg-blue-100 text-blue-800 border-blue-200';
      else if (badgeText === 'CONVERTED') badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-200';
      else badgeClass = 'bg-amber-100 text-amber-800 border-amber-200';
    }

    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${badgeClass}`}>
        {badgeText}
      </span>
    );
  };

  const renderResultSection = (
    title: string,
    icon: React.ReactNode,
    items: FlattenedSearchItem[]
  ) => {
    if (items.length === 0) return null;

    return (
      <div className="py-2 first:pt-0">
        <div className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
          <span className="text-[#7C3AED]">{icon}</span>
          <span>{title}</span>
          <span className="ml-auto text-[10px] bg-slate-200/80 text-slate-600 px-1.5 py-0.5 rounded-full">
            {items.length}
          </span>
        </div>
        <div className="space-y-1 mt-1">
          {items.map(item => {
            const isHighlighted = flattenedItems[selectedIndex]?.id === item.id;
            return (
              <div
                key={item.id}
                role="option"
                aria-selected={isHighlighted}
                onClick={() => handleSelectItem(item)}
                className={`group flex items-center justify-between px-3.5 py-2.5 rounded-xl cursor-pointer transition-all duration-150 ${
                  isHighlighted 
                    ? 'bg-[#DC95FF]/20 text-[#6B21A8] shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]' 
                    : 'text-slate-800 hover:bg-[#FAF7F2] hover:shadow-[3px_3px_6px_#E5DFD3,-3px_-3px_6px_#FFFFFF]'
                }`}
              >
                <div className="flex flex-col min-w-0 pr-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm truncate">{item.title}</span>
                    {renderBadge(item.category, item.badge)}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 truncate">
                    <span>{item.subtitle}</span>
                    {item.meta && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span className="truncate">{item.meta}</span>
                      </>
                    )}
                  </div>
                </div>
                <ArrowRight 
                  size={15} 
                  className={`shrink-0 transition-transform duration-200 ${
                    isHighlighted ? 'text-[#7C3AED] translate-x-1' : 'text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5'
                  }`} 
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const patientItems = flattenedItems.filter(i => i.category === 'patient');
  const appointmentItems = flattenedItems.filter(i => i.category === 'appointment');
  const leadItems = flattenedItems.filter(i => i.category === 'lead');
  const hasResults = flattenedItems.length > 0;
  const isQueryActive = query.trim().length >= 2;

  const renderDropdownBody = () => {
    if (isLoading) {
      return (
        <div className="p-8 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 size={24} className="animate-spin text-[#7C3AED]" />
          <span className="text-xs font-semibold">Searching Kush Dental records...</span>
        </div>
      );
    }

    if (error) {
      return (
        <div className="p-6 flex items-center gap-3 text-rose-600 bg-rose-50/50 rounded-xl m-2 border border-rose-200">
          <AlertCircle size={20} className="shrink-0" />
          <div className="text-xs">
            <p className="font-bold">Search error</p>
            <p>{error}</p>
          </div>
        </div>
      );
    }

    if (isQueryActive && !hasResults && !isLoading) {
      return (
        <div className="p-8 flex flex-col items-center justify-center text-center gap-2 text-slate-500">
          <Search size={28} className="text-slate-300 stroke-[1.5]" />
          <p className="text-sm font-bold text-slate-700">No records found for &ldquo;{debouncedQuery || query}&rdquo;</p>
          <p className="text-xs text-slate-400 max-w-xs">
            Try searching by patient full name, 10-digit phone number, display ID, or treatment.
          </p>
        </div>
      );
    }

    if (!isQueryActive) {
      return (
        <div className="p-5 text-xs text-slate-500 space-y-3">
          <div className="font-semibold text-slate-600 uppercase tracking-wider text-[11px]">
            Quick Search Directory
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] shadow-[2px_2px_5px_#E5DFD3,-2px_-2px_5px_#FFFFFF] text-center">
              <Users size={16} className="mx-auto text-[#7C3AED] mb-1" />
              <span className="font-bold text-slate-700 block">Patients</span>
              <span className="text-[10px] text-slate-400">Name, Phone, ID</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] shadow-[2px_2px_5px_#E5DFD3,-2px_-2px_5px_#FFFFFF] text-center">
              <Calendar size={16} className="mx-auto text-amber-600 mb-1" />
              <span className="font-bold text-slate-700 block">Appts</span>
              <span className="text-[10px] text-slate-400">Treatment, Time</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E8E2D5] shadow-[2px_2px_5px_#E5DFD3,-2px_-2px_5px_#FFFFFF] text-center">
              <Target size={16} className="mx-auto text-blue-600 mb-1" />
              <span className="font-bold text-slate-700 block">Leads</span>
              <span className="text-[10px] text-slate-400">Name, Phone, Status</span>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="p-2 divide-y divide-[#E8E2D5]/70 max-h-[380px] overflow-y-auto custom-scrollbar">
        {renderResultSection('Patients', <Users size={14} />, patientItems)}
        {renderResultSection('Appointments', <Calendar size={14} />, appointmentItems)}
        {renderResultSection('Leads', <Target size={14} />, leadItems)}
      </div>
    );
  };

  return (
    <>
      {/* 1. Desktop Search Input & Floating Popover */}
      <div ref={containerRef} className="relative hidden md:block">
        <div 
          className={`flex items-center gap-3 px-4 py-2 rounded-full bg-[#FAF7F2] shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-[#E8E2D5] w-96 lg:w-[460px] xl:w-[500px] group transition-all duration-200 ${
            isOpen 
              ? 'ring-2 ring-[#DC95FF]/60 shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF,0_0_0_2px_rgba(220,149,255,0.4)]' 
              : 'hover:border-slate-300'
          }`}
        >
          {isLoading ? (
            <Loader2 size={16} className="animate-spin text-[#7C3AED] shrink-0" />
          ) : (
            <Search size={16} className="text-slate-400 group-focus-within:text-[#7C3AED] shrink-0 transition-colors" />
          )}

          <input
            ref={desktopInputRef}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-autocomplete="list"
            aria-controls="global-search-dropdown"
            aria-label="Search appointments, patients, and leads"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            onKeyDown={handleKeyDown}
            placeholder="Search appointments, patients, leads..."
            className="global-search-input bg-transparent text-xs sm:text-sm text-slate-700 outline-none w-full placeholder:text-slate-400 font-medium pr-1"
          />

          {query ? (
            <button
              type="button"
              onClick={clearSearch}
              className="text-slate-400 hover:text-slate-700 p-0.5 rounded-full hover:bg-slate-200/50 transition-colors cursor-pointer"
              aria-label="Clear search input"
            >
              <X size={14} />
            </button>
          ) : (
            <div className="hidden lg:flex items-center gap-1 text-[10px] font-bold text-slate-400 bg-white/70 px-1.5 py-0.5 rounded-md border border-[#E8E2D5] select-none shrink-0">
              <Command size={10} />
              <span>K</span>
            </div>
          )}
        </div>

        {/* Desktop Floating Results Dropdown */}
        <AnimatePresence>
          {isOpen && (
            <motion.div
              id="global-search-dropdown"
              ref={dropdownRef}
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className="absolute left-0 right-0 mt-2 rounded-2xl bg-[#FAF7F2] border border-[#E8E2D5] shadow-[0_16px_36px_rgba(229,223,211,0.9),0_6px_16px_rgba(0,0,0,0.06)] overflow-hidden z-50 backdrop-blur-md"
            >
              {renderDropdownBody()}

              {/* Tactile Keyboard Helper Footer */}
              <div className="flex items-center justify-between px-4 py-2 border-t border-[#E8E2D5]/80 bg-[#FAF7F2]/90 text-[11px] text-slate-400 select-none">
                <span>Navigate with <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E8E2D5] text-[10px] text-slate-600 font-mono">↑</kbd> <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E8E2D5] text-[10px] text-slate-600 font-mono">↓</kbd></span>
                <span>Select <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E8E2D5] text-[10px] text-slate-600 font-mono">↵</kbd></span>
                <span>Close <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E8E2D5] text-[10px] text-slate-600 font-mono">Esc</kbd></span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 2. Mobile Search Trigger Button (Rendered in PortalLayout Header) */}
      <button
        type="button"
        onClick={() => setIsMobileOpen(true)}
        aria-label="Open mobile global search"
        className="md:hidden flex items-center justify-center w-9 h-9 rounded-xl bg-[#FAF7F2] text-slate-600 shadow-[3px_3px_6px_#E5DFD3,-3px_-3px_6px_#FFFFFF] active:shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-[#E8E2D5]/60 transition-all cursor-pointer"
      >
        <Search size={17} className="text-slate-600" />
      </button>

      {/* 3. Mobile Responsive Search Modal / Overlay */}
      <AnimatePresence>
        {isMobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex flex-col bg-slate-900/40 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.2 }}
              className="w-full bg-[#FAF7F2] border-b border-[#E8E2D5] shadow-xl flex flex-col max-h-[85vh] rounded-b-3xl overflow-hidden"
            >
              {/* Top Search Header Bar */}
              <div className="flex items-center gap-2.5 p-3.5 border-b border-[#E8E2D5]/80 bg-[#FAF7F2]">
                <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#FAF7F2] shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-[#E8E2D5]">
                  {isLoading ? (
                    <Loader2 size={16} className="animate-spin text-[#7C3AED] shrink-0" />
                  ) : (
                    <Search size={16} className="text-slate-400 shrink-0" />
                  )}
                  <input
                    ref={mobileInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Search patients, appts, leads..."
                    className="global-search-input bg-transparent text-sm text-slate-800 outline-none w-full placeholder:text-slate-400 font-medium"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={clearSearch}
                      className="text-slate-400 hover:text-slate-700 p-1"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsMobileOpen(false)}
                  className="px-3 py-2 text-xs font-bold text-slate-600 rounded-xl bg-[#FAF7F2] shadow-[2px_2px_5px_#E5DFD3,-2px_-2px_5px_#FFFFFF] active:shadow-[inset_2px_2px_4px_#E5DFD3] shrink-0"
                >
                  Cancel
                </button>
              </div>

              {/* Scrollable Results */}
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                {renderDropdownBody()}
              </div>
            </motion.div>

            {/* Click backdrop to close */}
            <div 
              className="flex-1" 
              onClick={() => setIsMobileOpen(false)} 
            />
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
