import React, { useState, useEffect } from 'react';
import { Link, useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { Calendar, Clock, Eye, AlertCircle, Plus, CheckCircle } from 'lucide-react';
import { apiClient } from '../../../lib/apiClient';
import { formatDate, formatTime, getClinicTodayDateStr, getDayBoundariesUtc, normalizeClinicDate } from '../../../lib/formatters';
import { CustomSelect } from '../../../components/ui/CustomSelect';
import { ContactList } from '../contacts/ContactList';

const TABS = [
  { id: 'all', label: 'All Appointments' },
  { id: 'urgent-requests', label: 'Pending Requests' },
];

const CATEGORY_OPTIONS = [
  { value: 'ALL', label: 'All Categories' },
  { value: 'GENERAL', label: 'General' },
  { value: 'FOLLOW_UP', label: 'Follow-up' },
  { value: 'URGENT_VISIT', label: 'Urgent Visit' },
];

interface AppointmentListProps {
  isDoctor: boolean;
}

export const AppointmentList: React.FC<AppointmentListProps> = () => {
  const navigate = useNavigate();
  const [appointments, setAppointments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [total, setTotal] = useState(0);
  
  const [skip, setSkip] = useState(0);
  const limit = 20;

  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const [successMsg] = useState<string | null>((location.state as any)?.successMsg || null);

  useEffect(() => {
    if ((location.state as any)?.successMsg) {
      window.history.replaceState({}, document.title);
    }
  }, [location]);
  
  // Filters from URL: prefer 'date', fallback to legacy 'startDate' / 'endDate'
  const rawDateParam = searchParams.get('date') || searchParams.get('startDate') || searchParams.get('endDate') || '';
  const isAllTime = rawDateParam.toLowerCase() === 'all';
  const dateParam = !isAllTime && rawDateParam ? normalizeClinicDate(rawDateParam) : '';
  const dateFilterType: 'ALL_TIME' | 'SPECIFIC_DATE' = isAllTime ? 'ALL_TIME' : 'SPECIFIC_DATE';
  const selectedDate = dateParam || getClinicTodayDateStr();
  const doctorId = searchParams.get('doctorId') || '';
  const statusFilter = searchParams.get('status') || 'ALL';
  const rawTab = searchParams.get('tab');
  const rawCategory = searchParams.get('category');

  // Support legacy category tabs in URL (?tab=general, ?tab=follow-ups, ?tab=urgent-visits)
  const legacyCategoryFromTab = 
    rawTab === 'follow-ups' ? 'FOLLOW_UP' :
    rawTab === 'urgent-visits' ? 'URGENT_VISIT' :
    rawTab === 'general' ? 'GENERAL' :
    null;

  const categoryFilter = rawCategory || legacyCategoryFromTab || 'ALL';
  const currentTab = rawTab === 'urgent-requests' ? 'urgent-requests' : 'all';

  const handleTabChange = (tabId: string) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (tabId === 'all') {
        next.delete('tab');
      } else {
        next.set('tab', tabId);
      }
      return next;
    }, { replace: false });
    setSkip(0);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tabElements = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    );
    if (!tabElements.length) return;

    const currentIndex = tabElements.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex === -1) return;

    let targetIndex = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      targetIndex = (currentIndex + 1) % tabElements.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      targetIndex = (currentIndex - 1 + tabElements.length) % tabElements.length;
    } else if (e.key === 'Home') {
      e.preventDefault();
      targetIndex = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      targetIndex = tabElements.length - 1;
    }

    if (targetIndex >= 0 && targetIndex < tabElements.length) {
      tabElements[targetIndex].focus();
      handleTabChange(TABS[targetIndex].id);
    }
  };

  const handleDateRadioKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const radioElements = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    );
    if (!radioElements.length) return;

    const currentIndex = radioElements.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex === -1) return;

    let targetIndex = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      targetIndex = (currentIndex + 1) % radioElements.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      targetIndex = (currentIndex - 1 + radioElements.length) % radioElements.length;
    }

    if (targetIndex >= 0 && targetIndex < radioElements.length) {
      radioElements[targetIndex].focus();
      radioElements[targetIndex].click();
    }
  };

  const getCategoryBadge = (category?: string) => {
    switch (category) {
      case 'URGENT_VISIT':
        return {
          label: 'Urgent Visit',
          classes: 'bg-red-50 text-red-700 border-red-200'
        };
      case 'FOLLOW_UP':
        return {
          label: 'Follow-up',
          classes: 'bg-purple-50 text-purple-700 border-purple-200'
        };
      case 'GENERAL':
      default:
        return {
          label: 'General',
          classes: 'bg-blue-50 text-blue-700 border-blue-200'
        };
    }
  };

  const handleSelectAllTime = () => {
    if (dateFilterType === 'ALL_TIME') {
      return;
    }
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('date', 'all');
      next.delete('startDate');
      next.delete('endDate');
      return next;
    }, { replace: false });
    setSkip(0);
  };

  const handleSelectSpecificDate = (newDate?: string) => {
    const targetDate = newDate || selectedDate;
    if (dateFilterType === 'SPECIFIC_DATE' && targetDate === dateParam) {
      return;
    }
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete('startDate');
      next.delete('endDate');
      next.set('date', targetDate);
      return next;
    }, { replace: false });
    setSkip(0);
  };

  const handleFilterChange = (key: string, value: string) => {
    if (key === 'date') {
      if (!value || value.toLowerCase() === 'all') {
        handleSelectAllTime();
      } else {
        handleSelectSpecificDate(value);
      }
      return;
    }

    // For secondary filters (doctorId, category, status)
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (value && value !== 'ALL') {
        next.set(key, value);
      } else {
        next.delete(key);
      }
      // If category was changed and a legacy tab param was in URL, clean up the legacy tab param
      if (key === 'category' && next.get('tab') && next.get('tab') !== 'urgent-requests') {
        next.delete('tab');
      }
      return next;
    }, { replace: true });
    setSkip(0);
  };

  const [doctors, setDoctors] = useState<any[]>([]);

  useEffect(() => {
    const fetchDoctors = async () => {
      try {
        const data = await apiClient<any[]>('/api/v1/appointments/doctors');
        setDoctors(data);
      } catch (err) {
        console.error('Failed to load doctors');
      }
    };
    fetchDoctors();
  }, []);

  const fetchAppointments = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const query = new URLSearchParams({
        skip: skip.toString(),
        limit: limit.toString(),
        orderDesc: 'true',
      });
      
      if (dateFilterType === 'SPECIFIC_DATE') {
        const targetDate = dateParam || selectedDate;
        const { startIso, endIso } = getDayBoundariesUtc(targetDate);
        query.append('startDate', startIso);
        query.append('endDate', endIso);
      }
      
      if (doctorId) {
        query.append('doctorId', doctorId);
      }
      if (statusFilter && statusFilter !== 'ALL') {
        query.append('status', statusFilter);
      }
      if (categoryFilter && categoryFilter !== 'ALL') {
        query.append('category', categoryFilter);
      }

      const data = await apiClient<any>(`/api/v1/appointments?${query.toString()}`);
      setAppointments(data.data);
      setTotal(data.total);
    } catch (err: any) {
      setError(err.details?.detail || err.message || 'Failed to load appointments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentTab === 'urgent-requests') {
      setLoading(false);
      return;
    }
    fetchAppointments();
  }, [skip, dateFilterType, dateParam, doctorId, statusFilter, categoryFilter, currentTab]);

  const filteredAppointments = appointments;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'REQUESTED': return 'bg-blue-100 text-blue-800';
      case 'CONFIRMED': return 'bg-green-100 text-green-800';
      case 'CANCELLED': return 'bg-red-100 text-red-800';
      case 'COMPLETED': return 'bg-white text-zinc-700 border-zinc-200';
      case 'NO_SHOW': return 'bg-yellow-100 text-yellow-800';
      default: return 'bg-white text-zinc-700 border-zinc-200';
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {successMsg && (
        <div className="bg-emerald-50 text-emerald-700 p-4 rounded-xl flex items-start border border-emerald-200 text-sm">
          <CheckCircle className="w-5 h-5 mr-2 flex-shrink-0 mt-0.5" />
          <p>{successMsg}</p>
        </div>
      )}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-zinc-900 tracking-tight">Appointments</h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">Manage patient bookings and schedule</p>
        </div>
        
        <Link
          to="/staff/appointments/new"
          className="group inline-flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] shadow-xs hover:shadow-md transition-all active:scale-95"
        >
          <Plus size={16} className="transition-transform duration-300 group-hover:rotate-90 group-hover:scale-110" />
          <span>New Appointment</span>
        </Link>
      </div>

      {/* Category Navigation Tabs */}
      <div 
        role="tablist"
        aria-label="Appointment Navigation"
        onKeyDown={handleTabKeyDown}
        className="flex border-b border-[#E8E2D5] space-x-1 sm:space-x-2 overflow-x-auto pb-px"
      >
        {TABS.map((tab) => {
          const isActive = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              data-testid={`appointment-tab-${tab.id}`}
              onClick={() => handleTabChange(tab.id)}
              className={`px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold rounded-t-xl transition-all whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DCA51B] ${
                isActive
                  ? 'bg-white text-zinc-900 border-t-2 border-l border-r border-[#E8E2D5] border-t-[#DCA51B] -mb-px shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800 hover:bg-[#FAF7F2]/60'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {currentTab === 'urgent-requests' ? (
        <ContactList isUrgentQueue={true} hideHeader={true} />
      ) : (
        <>
          <div className="bg-white p-3.5 sm:p-5 rounded-2xl shadow-xs border border-[#E8E2D5] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div>
          <label id="appointment-date-label" className="block text-[11px] sm:text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">Appointment Date</label>
          <div className="space-y-2">
            <div 
              role="radiogroup" 
              aria-labelledby="appointment-date-label"
              onKeyDown={handleDateRadioKeyDown}
              className="inline-flex p-1 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl w-full text-xs font-medium"
            >
              <button
                type="button"
                role="radio"
                aria-checked={dateFilterType === 'ALL_TIME'}
                data-testid="filter-all-time"
                onClick={handleSelectAllTime}
                className={`flex-1 py-1.5 px-2 rounded-lg transition-all text-center cursor-pointer ${
                  dateFilterType === 'ALL_TIME'
                    ? 'bg-white text-zinc-900 font-bold shadow-xs border border-[#E2DACB]'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                All Time
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={dateFilterType === 'SPECIFIC_DATE'}
                data-testid="filter-specific-date"
                onClick={() => handleSelectSpecificDate()}
                className={`flex-1 py-1.5 px-2 rounded-lg transition-all text-center cursor-pointer ${
                  dateFilterType === 'SPECIFIC_DATE'
                    ? 'bg-white text-zinc-900 font-bold shadow-xs border border-[#E2DACB]'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                Specific Date
              </button>
            </div>
            {dateFilterType === 'SPECIFIC_DATE' ? (
              <div className="relative animate-in fade-in duration-150">
                <input
                  id="appointment-date-filter"
                  aria-label="Appointment Date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => handleSelectSpecificDate(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-xs sm:text-sm text-zinc-900 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
                />
              </div>
            ) : (
              <div className="px-3 py-1.5 bg-[#FAF7F2]/60 border border-dashed border-[#E2DACB] rounded-xl text-[11px] text-zinc-500 flex items-center justify-between">
                <span>All dates included</span>
                <button
                  type="button"
                  onClick={() => handleSelectSpecificDate()}
                  className="text-[#8C6B14] hover:text-[#B8871B] font-semibold cursor-pointer underline"
                >
                  Pick date
                </button>
              </div>
            )}
          </div>
        </div>
        <div>
          <label htmlFor="doctor-filter" className="block text-[11px] sm:text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">Doctor Filter</label>
          <CustomSelect
            id="doctor-filter"
            value={doctorId}
            onChange={(val) => handleFilterChange('doctorId', val)}
            className="w-full"
            placeholder="All Doctors"
            options={[
              { value: '', label: 'All Doctors' },
              ...doctors.map(d => ({ value: d.id, label: d.name }))
            ]}
          />
        </div>
        <div>
          <label htmlFor="category-filter" className="block text-[11px] sm:text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">Category Filter</label>
          <CustomSelect
            id="category-filter"
            value={categoryFilter}
            onChange={(val) => handleFilterChange('category', val)}
            className="w-full"
            placeholder="All Categories"
            options={CATEGORY_OPTIONS}
          />
        </div>
        <div>
          <label htmlFor="status-filter" className="block text-[11px] sm:text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1.5">Status Filter</label>
          <CustomSelect
            id="status-filter"
            value={statusFilter}
            onChange={(val) => handleFilterChange('status', val)}
            className="w-full"
            options={[
              { value: 'ALL', label: 'All Statuses' },
              { value: 'REQUESTED', label: 'Requested' },
              { value: 'CONFIRMED', label: 'Confirmed' },
              { value: 'CANCELLED', label: 'Cancelled' },
              { value: 'COMPLETED', label: 'Completed' },
              { value: 'NO_SHOW', label: 'No Show' },
            ]}
          />
        </div>
      </div>

      {error && (
        <div className="bg-red-50 text-red-700 p-4 rounded-xl flex items-start border border-red-200 text-sm">
          <AlertCircle className="w-5 h-5 mr-2 flex-shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {loading && appointments.length === 0 ? (
        <div className="p-12 text-center text-zinc-500">Loading appointments...</div>
      ) : appointments.length === 0 && !error ? (
        <div className="bg-white rounded-2xl shadow-sm border border-[#E8E2D5] p-10 sm:p-12 text-center">
          <Calendar size={48} className="mx-auto text-zinc-300 mb-4 anim-icon-pulse" />
          <h3 className="text-base sm:text-lg font-bold text-zinc-900 mb-1">No appointments found</h3>
          <p className="text-xs sm:text-sm text-zinc-500">Adjust your filters or create a new appointment.</p>
        </div>
      ) : (
        <div className="bg-white shadow-xs rounded-2xl border border-[#E8E2D5] overflow-hidden">
          {/* Mobile Card Stack (Phone Screens < md) */}
          <div className="md:hidden divide-y divide-[#E8E2D5]">
            {filteredAppointments.map((apt) => {
              const start = new Date(apt.startsAt);
              return (
                <div 
                  key={apt.id}
                  onClick={() => navigate(`/staff/appointments/${apt.id}`)}
                  className="p-3.5 sm:p-4 bg-white hover:bg-[#FAF7F2]/70 active:bg-[#FAF7F2] transition-colors cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {apt.patient ? (
                        <>
                          <div className="text-sm font-bold text-zinc-900 truncate">
                            {apt.patient.fullName}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono mt-0.5">
                            ID: {apt.patient.displayId || apt.patientId?.substring(0, 8)}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-sm font-bold text-[#7C3AED] truncate">
                            Guest Request
                          </div>
                          <div className="text-[11px] text-zinc-700 font-medium mt-0.5 truncate">
                            {apt.guestName || 'Unknown'} {apt.guestPhone ? `(${apt.guestPhone})` : ''}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-semibold border ${getCategoryBadge(apt.category).classes}`}>
                        {getCategoryBadge(apt.category).label}
                      </span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border ${getStatusColor(apt.status)}`}>
                        {apt.status}
                      </span>
                      <Link 
                        to={`/staff/appointments/${apt.id}`} 
                        onClick={(e) => e.stopPropagation()}
                        className="p-1.5 text-[#7C3AED] hover:text-[#DC95FF] rounded-xl bg-[#FAF7F2] border border-[#E8E2D5]" 
                        title="View/Edit"
                      >
                        <Eye size={15} />
                      </Link>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                    <span className="flex items-center gap-1 font-semibold text-zinc-800">
                      <Calendar size={13} className="text-[#DC95FF]" />
                      {formatDate(start)}
                    </span>
                    <span className="flex items-center gap-1 font-medium text-zinc-700">
                      <Clock size={13} className="text-[#DC95FF]" />
                      {formatTime(start)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#FAF7F2] border border-[#E8E2D5] text-zinc-800">
                      {apt.treatment}
                    </span>
                  </div>

                  <div className="text-[11px] text-zinc-500 flex items-center justify-between pt-1 border-t border-slate-100">
                    <span>
                      Doctor: <strong className="text-zinc-700 font-semibold">{apt.doctor?.name || (apt.doctorId ? apt.doctorId.substring(0, 8) + '...' : 'Unassigned')}</strong>
                    </span>
                    <span className="text-[#7C3AED] font-bold text-[11px]">View &rarr;</span>
                  </div>
                </div>
              );
            })}
            {filteredAppointments.length === 0 && appointments.length > 0 && (
              <div className="p-6 text-center text-zinc-500 text-xs">
                No appointments match the current status filter.
              </div>
            )}
          </div>

          {/* Desktop Table (Screens >= md) */}
          <div className="hidden md:block overflow-x-auto custom-scrollbar">
            <table className="min-w-full divide-y divide-[#E8E2D5]">
              <thead className="bg-[#FAF7F2]">
                <tr>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Date & Time</th>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Patient & Doctor</th>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Category</th>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Treatment</th>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Status</th>
                  <th className="px-4 sm:px-6 py-3.5 text-right text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-[#E8E2D5]">
                {filteredAppointments.map((apt) => {
                  const start = new Date(apt.startsAt);
                  const categoryBadge = getCategoryBadge(apt.category);
                  return (
                    <tr key={apt.id} className="hover:bg-white/90 border-l-2 border-l-transparent hover:border-l-[#DC95FF] transition-all group">
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                        <div className="text-sm font-semibold text-zinc-900">
                          {formatDate(start)}
                        </div>
                        <div className="text-xs text-zinc-500 flex items-center mt-0.5">
                          <Clock size={12} className="mr-1 text-zinc-400 group-hover:text-[#DC95FF] transition-colors" />
                          {formatTime(start)}
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                        {apt.patient ? (
                          <>
                            <div className="text-sm font-medium text-zinc-900">Patient: <span className="font-mono text-xs text-zinc-600">{apt.patient.displayId || apt.patientId.substring(0, 8)}</span></div>
                            <div className="text-xs text-zinc-500 mt-0.5">{apt.patient.fullName}</div>
                          </>
                        ) : (
                          <>
                            <div className="text-sm font-medium text-[#7C3AED]">Guest Request</div>
                            <div className="text-xs text-zinc-500 mt-0.5">{apt.guestName || 'Unknown'}</div>
                            <div className="text-xs text-zinc-400 mt-0.5">{apt.guestPhone || 'No Phone'}</div>
                          </>
                        )}
                        <div className="text-xs text-zinc-500 mt-1">Doctor: {apt.doctorId ? <span className="text-[#7C3AED] font-medium">{apt.doctorId.substring(0, 8)}...</span> : 'Unassigned'}</div>
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${categoryBadge.classes}`}>
                          {categoryBadge.label}
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-zinc-900">{apt.treatment}</div>
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-bold uppercase tracking-wider border ${getStatusColor(apt.status)}`}>
                          {apt.status}
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap text-right text-sm font-medium">
                        <Link 
                          to={`/staff/appointments/${apt.id}`} 
                          className="text-[#7C3AED] hover:text-[#DC95FF] transition-all p-1.5 inline-block hover:scale-125" 
                          title="View/Edit"
                        >
                          <Eye size={18} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {filteredAppointments.length === 0 && appointments.length > 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-zinc-500 text-sm">
                      No appointments match the current status filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          
          <div className="bg-[#FAF7F2]/50 px-4 py-3 flex items-center justify-between border-t border-[#E8E2D5] sm:px-6">
            <div className="flex-1 flex justify-between sm:hidden">
              <button
                onClick={() => setSkip(Math.max(0, skip - limit))}
                disabled={skip === 0}
                className="relative inline-flex items-center px-4 py-2 border border-[#E2DACB] text-xs font-semibold rounded-lg text-zinc-700 bg-white hover:bg-[#FAF7F2] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white transition-colors"
              >
                Previous
              </button>
              <button
                onClick={() => setSkip(skip + limit)}
                disabled={skip + limit >= total}
                className="ml-3 relative inline-flex items-center px-4 py-2 border border-[#E2DACB] text-xs font-semibold rounded-lg text-zinc-700 bg-white hover:bg-[#FAF7F2] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white transition-colors"
              >
                Next
              </button>
            </div>
            <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
              <div>
                <p className="text-sm text-zinc-600">
                  Showing <span className="font-semibold text-zinc-900">{total > 0 ? skip + 1 : 0}</span> to <span className="font-semibold text-zinc-900">{Math.min(skip + limit, total)}</span> of <span className="font-semibold text-zinc-900">{total}</span> results
                </p>
              </div>
              <div>
                <nav className="relative z-0 inline-flex rounded-xl shadow-sm gap-1" aria-label="Pagination">
                  <button
                    onClick={() => setSkip(Math.max(0, skip - limit))}
                    disabled={skip === 0}
                    className="relative inline-flex items-center px-4 py-2 rounded-lg border border-[#E2DACB] bg-white text-xs font-semibold text-zinc-700 hover:bg-[#FAF7F2] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white transition-colors"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setSkip(skip + limit)}
                    disabled={skip + limit >= total}
                    className="relative inline-flex items-center px-4 py-2 rounded-lg border border-[#E2DACB] bg-white text-xs font-semibold text-zinc-700 hover:bg-[#FAF7F2] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white transition-colors"
                  >
                    Next
                  </button>
                </nav>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )}
</div>
);
};
