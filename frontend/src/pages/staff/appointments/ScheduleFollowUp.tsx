import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Calendar, Clock, User, CheckCircle2, AlertCircle, Loader2, FileText, Stethoscope } from 'lucide-react';
import { apiClient } from '../../../lib/apiClient';
import { CLINIC_HOURS, formatTime12Hour } from '../../../lib/clinicHours';
import { formatDate, formatTime, getDayBoundariesUtc } from '../../../lib/formatters';
import { CustomSelect } from '../../../components/ui/CustomSelect';

interface ScheduleFollowUpProps {
  isDoctor?: boolean;
}

export const ScheduleFollowUp: React.FC<ScheduleFollowUpProps> = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [parentAppointment, setParentAppointment] = useState<any>(null);
  const [loadingParent, setLoadingParent] = useState(true);
  const [doctors, setDoctors] = useState<any[]>([]);
  
  // Section B & C state
  const [treatment, setTreatment] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [followUpNotes, setFollowUpNotes] = useState('');
  
  // Date & Slot state
  const [appointmentDate, setAppointmentDate] = useState(() => {
    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    return nextWeek.toLocaleDateString('en-CA');
  });
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [dayAppointments, setDayAppointments] = useState<any[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  
  // Form submission state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 1. Fetch parent appointment and doctors
  useEffect(() => {
    if (!id) return;
    const fetchInitialData = async () => {
      try {
        setLoadingParent(true);
        setError(null);
        const [parentData, doctorsData] = await Promise.all([
          apiClient<any>(`/api/v1/appointments/${id}`),
          apiClient<any[]>('/api/v1/appointments/doctors'),
        ]);

        if (parentData.status !== 'COMPLETED') {
          setError('Follow-up can only be scheduled for a completed appointment.');
        }

        setParentAppointment(parentData);
        setDoctors(doctorsData);
        setTreatment(parentData.treatment || '');
        setDoctorId(parentData.doctorId || '');
      } catch (err: any) {
        setError(err.details?.detail || err.message || 'Failed to load parent appointment');
      } finally {
        setLoadingParent(false);
      }
    };

    fetchInitialData();
  }, [id]);

  // 2. Fetch day slots when date changes
  useEffect(() => {
    const fetchDayApts = async () => {
      if (!appointmentDate) return;
      try {
        setLoadingSlots(true);
        const { startIso, endIso } = getDayBoundariesUtc(appointmentDate);
        const res = await apiClient<any>(`/api/v1/appointments?startDate=${startIso}&endDate=${endIso}&limit=100`);
        setDayAppointments(res?.data || []);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingSlots(false);
      }
    };
    fetchDayApts();
  }, [appointmentDate]);

  const getDaySlots = (dateStr: string) => {
    const date = new Date(`${dateStr}T12:00:00`); 
    const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
    const clinicDay = CLINIC_HOURS.find(d => d.day === dayName);
    if (!clinicDay || clinicDay.isConcierge || !clinicDay.open || !clinicDay.close) return [];
    
    const slots = [];
    let current = new Date(`${dateStr}T${clinicDay.open}:00`);
    const end = new Date(`${dateStr}T${clinicDay.close}:00`);
    
    while (current < end) {
      const slotEnd = new Date(current.getTime() + 30 * 60000);
      slots.push({
        start: new Date(current),
        end: slotEnd,
      });
      current = slotEnd;
    }
    return slots;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startsAt || !endsAt) {
      setError('Please select an available time slot for the follow-up visit.');
      return;
    }
    if (!treatment.trim()) {
      setError('Please enter the planned treatment for the follow-up appointment.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const payload = {
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        treatment: treatment.trim(),
        doctorId: doctorId || null,
        notes: followUpNotes.trim() || null,
      };

      const res = await apiClient<any>(`/api/v1/appointments/${id}/follow-up`, {
        method: 'POST',
        data: payload,
      });

      navigate(`/staff/appointments/${res.id}`, {
        state: { successMsg: 'Follow-up appointment scheduled successfully.' }
      });
    } catch (err: any) {
      if (err.status === 409) {
        setError('Time conflict! This slot overlaps with an existing appointment for this doctor or patient.');
      } else if (err.status === 422) {
        setError('Invalid scheduling data provided. Please verify the date and slot.');
      } else {
        setError(err.details?.detail || err.message || 'Failed to schedule follow-up appointment');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingParent) {
    return (
      <div className="flex flex-col items-center justify-center p-16">
        <Loader2 className="w-8 h-8 animate-spin text-[#DCA51B] mb-2" />
        <span className="text-xs font-semibold text-zinc-500">Loading original appointment details...</span>
      </div>
    );
  }

  if (!parentAppointment) {
    return (
      <div className="max-w-3xl mx-auto p-6 bg-red-50 border border-red-200 rounded-2xl text-red-700 text-sm">
        <AlertCircle className="w-5 h-5 mb-2 inline mr-2" />
        {error || 'Original appointment not found.'}
        <div className="mt-4">
          <Link to="/staff/appointments" className="underline font-bold text-red-800">Return to Appointments</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <Link
            to={`/staff/appointments/${id}`}
            className="p-2.5 bg-[#FAF7F2] rounded-2xl shadow-[3px_3px_7px_#E5DFD3,-3px_-3px_7px_#FFFFFF] border border-white/80 text-slate-700 hover:text-[#7C3AED] hover:shadow-[5px_5px_12px_#DCD5C7,-5px_-5px_12px_#FFFFFF] transition-all"
            title="Back to Original Appointment"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-zinc-900 tracking-tight">
              Schedule Follow-up Appointment
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
              Link a new clinical visit to completed appointment #{parentAppointment.id.substring(0, 8)}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 text-red-700 p-4 rounded-xl flex items-start border border-red-200 text-xs sm:text-sm">
          <AlertCircle className="w-5 h-5 mr-2 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {/* SECTION A: Previous Appointment Details (Read-only) */}
      <div className="bg-white rounded-2xl shadow-xs border border-[#E8E2D5] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#E8E2D5] pb-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <h2 className="text-sm sm:text-base font-bold text-zinc-900 uppercase tracking-wider">
              Section A: Previous Appointment Details
            </h2>
          </div>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
            {parentAppointment.status}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-1">
          <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#E2DACB]/70">
            <div className="text-[10px] font-bold uppercase text-zinc-500 mb-1 flex items-center gap-1">
              <User size={12} className="text-[#8C6B14]" /> Patient
            </div>
            <div className="text-sm font-bold text-zinc-900 truncate">
              {parentAppointment.patient?.fullName || parentAppointment.guestName || 'Unknown Patient'}
            </div>
            <div className="text-xs font-mono text-zinc-500 mt-0.5">
              ID: {parentAppointment.patient?.displayId || parentAppointment.patientId?.substring(0, 8) || 'N/A'}
            </div>
          </div>

          <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#E2DACB]/70">
            <div className="text-[10px] font-bold uppercase text-zinc-500 mb-1 flex items-center gap-1">
              <Calendar size={12} className="text-[#8C6B14]" /> Previous Date & Time
            </div>
            <div className="text-sm font-semibold text-zinc-900">
              {formatDate(parentAppointment.startsAt)}
            </div>
            <div className="text-xs text-zinc-500 flex items-center mt-0.5">
              <Clock size={11} className="mr-1 text-zinc-400" />
              {formatTime(parentAppointment.startsAt)}
            </div>
          </div>

          <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#E2DACB]/70">
            <div className="text-[10px] font-bold uppercase text-zinc-500 mb-1 flex items-center gap-1">
              <Stethoscope size={12} className="text-[#8C6B14]" /> Last Treatment
            </div>
            <div className="text-sm font-bold text-zinc-900 truncate">
              {parentAppointment.treatment}
            </div>
            <div className="text-xs text-zinc-500 mt-0.5">
              Category: {parentAppointment.category || 'GENERAL'}
            </div>
          </div>

          <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#E2DACB]/70">
            <div className="text-[10px] font-bold uppercase text-zinc-500 mb-1">
              Assigned Doctor
            </div>
            <div className="text-sm font-medium text-zinc-900 truncate">
              {doctors.find(d => d.id === parentAppointment.doctorId)?.name || 'Unassigned'}
            </div>
            <div className="text-xs text-zinc-500 mt-0.5">
              {parentAppointment.doctorId ? `ID: ${parentAppointment.doctorId.substring(0, 8)}` : 'Clinic Staff'}
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SECTION B: Follow-up Notes (Optional) */}
        <div className="bg-white rounded-2xl shadow-xs border border-[#E8E2D5] p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between border-b border-[#E8E2D5] pb-3">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#8C6B14]" />
              <h2 className="text-sm sm:text-base font-bold text-zinc-900 uppercase tracking-wider">
                Section B: Follow-up Clinical Notes
              </h2>
            </div>
            <span className="text-xs text-zinc-500 font-medium">Optional</span>
          </div>

          <div>
            <label htmlFor="followup-notes-input" className="block text-xs font-bold text-zinc-700 uppercase tracking-wider mb-1.5">
              Doctor / Staff Observations & Next-Visit Instructions
            </label>
            <textarea
              id="followup-notes-input"
              rows={3}
              value={followUpNotes}
              onChange={(e) => setFollowUpNotes(e.target.value)}
              placeholder="Record patient progress, instructions given, or specific healing milestones to check at this follow-up..."
              className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-sm text-zinc-900 placeholder:text-zinc-400 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
              maxLength={5000}
            />
            <div className="flex justify-between items-center mt-1 text-[11px] text-zinc-400">
              <span>Saved permanently with the follow-up appointment record.</span>
              <span>{followUpNotes.length}/5000</span>
            </div>
          </div>
        </div>

        {/* SECTION C: Follow-up Scheduling */}
        <div className="bg-white rounded-2xl shadow-xs border border-[#E8E2D5] p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E8E2D5] pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#8C6B14]" />
              <h2 className="text-sm sm:text-base font-bold text-zinc-900 uppercase tracking-wider">
                Section C: Follow-up Scheduling
              </h2>
            </div>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-purple-50 text-purple-700 border border-purple-200">
              Category: Follow-up
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="followup-treatment-input" className="block text-xs font-bold uppercase tracking-wider text-zinc-700 mb-1.5">
                Treatment <span className="text-rose-500">*</span>
              </label>
              <input
                id="followup-treatment-input"
                type="text"
                required
                value={treatment}
                onChange={(e) => setTreatment(e.target.value)}
                placeholder="e.g. Follow-up Checkup / Suture Removal"
                className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-sm text-zinc-900 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
              />
              <span className="text-[11px] text-zinc-500 mt-1 block">Prefilled from previous treatment, editable.</span>
            </div>

            <div>
              <label htmlFor="followup-doctor-select" className="block text-xs font-bold uppercase tracking-wider text-zinc-700 mb-1.5">
                Doctor
              </label>
              <CustomSelect
                id="followup-doctor-select"
                value={doctorId}
                onChange={(val) => setDoctorId(val)}
                className="w-full"
                placeholder="Select Doctor"
                options={[
                  { value: '', label: 'Unassigned' },
                  ...doctors.map(d => ({ value: d.id, label: d.name }))
                ]}
              />
              <span className="text-[11px] text-zinc-500 mt-1 block">Prefilled with original doctor.</span>
            </div>
          </div>

          <div>
            <label htmlFor="followup-date-input" className="block text-xs font-bold uppercase tracking-wider text-zinc-700 mb-1.5">
              Follow-up Date <span className="text-rose-500">*</span>
            </label>
            <input
              id="followup-date-input"
              type="date"
              required
              value={appointmentDate}
              onChange={(e) => {
                setAppointmentDate(e.target.value);
                setStartsAt('');
                setEndsAt('');
              }}
              className="w-full sm:w-64 px-3.5 py-2 bg-[#FAF7F2] border border-[#E2DACB] rounded-xl text-sm text-zinc-900 focus:ring-2 focus:ring-[#DCA51B]/30 focus:border-[#DCA51B] transition-all"
            />
          </div>

          {/* Time Slot Picker */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-zinc-800 uppercase tracking-wider">
                Available Time Slots for {formatDate(appointmentDate)}
              </h3>
              {startsAt && (
                <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-lg border border-emerald-200">
                  Selected: {formatTime(startsAt)} – {formatTime(endsAt)}
                </span>
              )}
            </div>

            {loadingSlots ? (
              <div className="py-8 text-center text-xs text-zinc-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#DCA51B]" />
                <span>Checking available clinic slots...</span>
              </div>
            ) : getDaySlots(appointmentDate).length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500 bg-[#FAF7F2] rounded-xl border border-[#E2DACB]">
                No operating hours for this date (Clinic closed or Concierge only). Please pick another date.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                {getDaySlots(appointmentDate).map((slot, i) => {
                  const overlaps = dayAppointments.filter(apt => {
                    if (['CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(apt.status)) return false;
                    const aStart = new Date(apt.startsAt);
                    const aEnd = new Date(apt.endsAt);
                    return aStart < slot.end && aEnd > slot.start;
                  });

                  const doctorOverlap = doctorId ? overlaps.find(a => a.doctorId === doctorId) : null;
                  const patientOverlap = parentAppointment.patientId ? overlaps.find(a => a.patientId === parentAppointment.patientId) : null;

                  let isBlocked = false;
                  let slotLabel = 'Available';
                  let subLabel = '';

                  if (doctorOverlap) {
                    isBlocked = true;
                    slotLabel = doctorOverlap.status === 'CONFIRMED' ? 'Booked' : 'Pending';
                    subLabel = 'Doctor Busy';
                  } else if (patientOverlap) {
                    isBlocked = true;
                    slotLabel = 'Booked';
                    subLabel = 'Patient Appt';
                  }

                  const isSelected = startsAt && new Date(startsAt).getTime() === slot.start.getTime();

                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={isBlocked}
                      onClick={() => {
                        const tzOffset = slot.start.getTimezoneOffset() * 60000;
                        const localStart = new Date(slot.start.getTime() - tzOffset).toISOString().slice(0, 16);
                        const localEnd = new Date(slot.end.getTime() - tzOffset).toISOString().slice(0, 16);
                        setStartsAt(localStart);
                        setEndsAt(localEnd);
                      }}
                      className={`p-2.5 rounded-xl border flex flex-col items-center justify-center text-xs transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#7C3AED] bg-purple-50 text-purple-900 ring-2 ring-purple-400 font-bold shadow-xs'
                          : isBlocked
                          ? 'border-zinc-200 bg-zinc-100/80 text-zinc-400 cursor-not-allowed opacity-60'
                          : 'border-[#E2DACB] bg-[#FAF7F2] hover:border-[#DCA51B] hover:bg-[#DCA51B]/10 text-zinc-700'
                      }`}
                    >
                      <span className="font-semibold">{formatTime12Hour(slot.start.toTimeString().slice(0, 5))}</span>
                      <span className="text-[10px] uppercase font-bold mt-0.5 tracking-tight">
                        {isSelected ? 'Selected' : slotLabel}
                      </span>
                      {subLabel && <span className="text-[9px] text-zinc-400 truncate max-w-full">{subLabel}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="pt-4 border-t border-[#E8E2D5] flex items-center justify-end gap-3">
            <Link
              to={`/staff/appointments/${id}`}
              className="px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider text-zinc-600 bg-[#FAF7F2] hover:bg-zinc-100 border border-[#E2DACB] transition-all"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting || !startsAt || parentAppointment.status !== 'COMPLETED'}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] text-[#141518] shadow-xs hover:shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              <span>Schedule Follow-up</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

