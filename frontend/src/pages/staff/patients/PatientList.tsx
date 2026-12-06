import { useState, useEffect, useRef } from 'react';
import type { UIEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, SearchX, User, Loader2, Phone, UserPlus, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiClient } from '../../../lib/apiClient';
import { CreatePatientModal, type CreatedPatient } from '../../../components/modals/CreatePatientModal';

interface PatientLookupResponse {
  id: string;
  displayId: string;
  fullName: string;
  phone: string;
}

interface PatientSearchResponse {
  total: number;
  skip: number;
  limit: number;
  data: PatientLookupResponse[];
}
export const PatientList = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [patients, setPatients] = useState<PatientLookupResponse[]>([]);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<CreatedPatient | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  
  // Pagination states
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isFetchingNextPage, setIsFetchingNextPage] = useState(false);
  const PAGE_LIMIT = 50;
  
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  
  const navigate = useNavigate();
  const requestRef = useRef<number>(0);
  const isFetchingRef = useRef<boolean>(false);

  const searchPatients = async (query: string, pageIndex: number = 0, isNewQuery: boolean = true) => {
    // Only return if it's 1 character long (wait for at least 2 chars if typing)
    if (query.trim().length === 1) return;
    
    const requestId = ++requestRef.current;
    
    if (isNewQuery) {
      setIsLoading(true);
      setPatients([]);
      setHasMore(true);
      setPage(0);
    } else {
      setIsFetchingNextPage(true);
    }
    
    isFetchingRef.current = true;
    setError(null);
    setHasSearched(true);
    
    try {
      const skip = pageIndex * PAGE_LIMIT;
      const url = `/api/v1/patients/search?q=${encodeURIComponent(query.trim())}&skip=${skip}&limit=${PAGE_LIMIT}`;
      const results = await apiClient<PatientSearchResponse>(url);
      
      if (requestRef.current !== requestId) return; // Ignore stale request
      
      if (results && Array.isArray(results.data)) {
        setPatients(prev => isNewQuery ? results.data : [...prev, ...results.data]);
        setHasMore((results.total || 0) > skip + results.data.length);
        setPage(pageIndex);
      }
    } catch (err: any) {
      if (requestRef.current !== requestId) return; // Ignore stale request
      setError(err.message || 'Failed to search patients');
      if (isNewQuery) setPatients([]);
    } finally {
      isFetchingRef.current = false;
      if (requestRef.current === requestId) {
        setIsLoading(false);
        setIsFetchingNextPage(false);
      }
    }
  };

  useEffect(() => {
    // Initial fetch of all patients
    searchPatients('', 0, true);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery.trim().length >= 2 || searchQuery.trim().length === 0) {
        searchPatients(searchQuery, 0, true);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleScroll = (e: UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    if (target.scrollHeight - target.scrollTop <= target.clientHeight + 50) {
      if (hasMore && !isFetchingNextPage && !isLoading && !isFetchingRef.current) {
        searchPatients(searchQuery, page + 1, false);
      }
    }
  };

  const refreshDirectoryAfterCreate = async () => {
    try {
      const skip = 0;
      const url = `/api/v1/patients/search?q=${encodeURIComponent(searchQuery.trim())}&skip=${skip}&limit=${PAGE_LIMIT}`;
      const results = await apiClient<PatientSearchResponse>(url);
      if (results && Array.isArray(results.data)) {
        setPatients((prev) => {
          const fetchedIds = new Set(results.data.map((p) => p.id));
          const keepLocally = prev.filter((p) => !fetchedIds.has(p.id));
          return [...keepLocally, ...results.data];
        });
        setHasMore((results.total || 0) > results.data.length);
      }
    } catch {
      setRefreshError('Patient registered successfully, but the directory could not be refreshed. Click to retry.');
    }
  };

  const handlePatientCreated = async (newPatient: CreatedPatient) => {
    // Prepend newly created patient to the list so user immediately sees it
    setPatients((prev) => [
      {
        id: newPatient.id,
        displayId: newPatient.displayId,
        fullName: newPatient.fullName,
        phone: newPatient.phone,
      },
      ...prev.filter((p) => p.id !== newPatient.id),
    ]);
    setCreatedBanner(newPatient);
    setRefreshError(null);

    // Refresh directory without wiping newly created record
    await refreshDirectoryAfterCreate();
  };

  return (
    <div className="space-y-4 sm:space-y-6 max-w-4xl mx-auto h-full flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-zinc-900 tracking-tight">Patient Directory</h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">Search patients by name or phone number.</p>
        </div>
        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] shadow-xs hover:shadow-md transition-all active:scale-95 text-xs font-bold uppercase tracking-wider self-start sm:self-auto cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>New Patient</span>
        </button>
      </div>

      {createdBanner && (
        <div className="flex items-center justify-between p-3.5 sm:p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 flex-shrink-0" />
            <span className="truncate">
              Patient <strong className="font-semibold text-emerald-900">{createdBanner.fullName}</strong> (ID: {createdBanner.displayId}) registered successfully!
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/staff/patients/${createdBanner.id}`)}
            className="ml-3 underline font-bold text-emerald-700 hover:text-emerald-900 flex-shrink-0 cursor-pointer"
          >
            View Profile
          </button>
        </div>
      )}

      {refreshError && (
        <div className="flex items-center justify-between p-3.5 sm:p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-800 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>{refreshError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setRefreshError(null);
              searchPatients(searchQuery, 0, true);
            }}
            className="ml-3 underline font-bold text-amber-800 hover:text-amber-950 flex-shrink-0 cursor-pointer"
          >
            Retry Refresh
          </button>
        </div>
      )}
      
      <div className="bg-[#FAF7F2] p-4 sm:p-6 md:p-8 rounded-3xl shadow-[8px_8px_18px_#E5DFD3,-8px_-8px_18px_#FFFFFF] border border-white/85 flex-1 flex flex-col min-h-0">
        <div className="relative mb-4 sm:mb-6 flex-shrink-0 group">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-slate-400 group-focus-within:text-[#7C3AED] transition-colors" aria-hidden="true" />
          </div>
          <input
            type="text"
            className="block w-full pl-10 pr-4 py-2.5 sm:py-3 bg-[#FAF7F2] border border-[#E8E2D5] rounded-full text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] focus:ring-2 focus:ring-[#DC95FF]/40 focus:border-[#DC95FF] transition-all outline-none"
            placeholder="Search by name (e.g. Sagar) or phone (e.g. 555-1234)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {isLoading && page === 0 ? (
          <div className="flex justify-center items-center py-12 flex-1">
            <Loader2 className="w-8 h-8 animate-spin text-[#DC95FF]" />
          </div>
        ) : error ? (
          <div className="bg-red-50 text-red-700 p-3.5 sm:p-4 rounded-xl text-xs sm:text-sm border border-red-200 flex-shrink-0">
            {error}
          </div>
        ) : hasSearched && patients.length === 0 ? (
          <div className="text-center py-12 flex-1">
            <SearchX className="mx-auto h-12 w-12 text-zinc-300 mb-4 anim-icon-pulse" />
            <h3 className="text-sm font-semibold text-zinc-800">No patients found</h3>
            <p className="mt-1 text-xs sm:text-sm text-zinc-500">
              Try adjusting your search query.
            </p>
          </div>
        ) : (
          <div 
            className="overflow-y-auto overflow-x-hidden bg-[#FAF7F2] border border-[#E8E2D5]/80 rounded-2xl shadow-[inset_2px_2px_5px_#E5DFD3,inset_-2px_-2px_5px_#FFFFFF] max-h-[60vh] custom-scrollbar"
            onScroll={handleScroll}
            data-lenis-prevent
          >
            <ul role="list" className="divide-y divide-[#E8E2D5]/70">
              {patients.map((patient) => (
                <li key={patient.id}>
                    <button
                      onClick={() => navigate(`/staff/patients/${patient.id}`)}
                      className="block w-full text-left transition-all duration-200 hover:bg-white/95 border-l-4 border-l-transparent hover:border-l-[#DC95FF] hover:shadow-[4px_4px_10px_#E5DFD3,-4px_-4px_10px_#FFFFFF] group cursor-pointer"
                    >
                      <div className="flex items-center px-3.5 py-3.5 sm:px-6">
                        <div className="min-w-0 flex-1 flex items-center">
                          <div className="flex-shrink-0">
                            <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-2xl bg-[#FFF4BF] border border-[#DC95FF]/40 flex items-center justify-center transition-transform duration-200 group-hover:scale-110 shadow-[2px_2px_5px_#E5DFD3,-2px_-2px_5px_#FFFFFF]">
                              <User className="h-4 w-4 sm:h-5 sm:w-5 text-[#7C3AED]" />
                            </div>
                          </div>
                          <div className="min-w-0 flex-1 px-3 sm:px-4 md:grid md:grid-cols-2 md:gap-4">
                            <div>
                              <p className="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-[#7C3AED] transition-colors truncate">{patient.fullName}</p>
                              <p className="mt-1 flex items-center text-[11px] sm:text-xs text-slate-500">
                                <Phone className="flex-shrink-0 mr-1.5 h-3 w-3 sm:h-3.5 sm:w-3.5 text-slate-400 group-hover:text-[#DC95FF] transition-colors" />
                                <span className="truncate text-slate-600 font-medium">{patient.phone}</span>
                              </p>
                            </div>
                            <div className="hidden md:block">
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Patient ID
                                </p>
                                <p className="mt-0.5 flex items-center text-xs font-mono font-semibold text-slate-700 truncate">
                                  {patient.displayId || `${patient.id.substring(0, 8)}...`}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div>
                          <svg className="h-5 w-5 text-slate-400 group-hover:text-[#DC95FF] group-hover:translate-x-1 transition-all" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                            <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
                          </svg>
                        </div>
                      </div>
                    </button>
                </li>
              ))}
            </ul>
            {isFetchingNextPage && (
              <div className="py-4 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#DC95FF]" />
              </div>
            )}
          </div>
        )}
      </div>

      <CreatePatientModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onPatientCreated={handlePatientCreated}
      />
    </div>
  );
};
