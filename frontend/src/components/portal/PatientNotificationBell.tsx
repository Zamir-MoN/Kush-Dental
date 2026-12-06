import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, CheckCheck, Clock, Calendar, Check, AlertCircle, Loader2 } from 'lucide-react';
import { usePatientAuth } from '../../context/PatientAuthContext';
import apiClient from '../../lib/apiClient';

interface PatientNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  isRead?: boolean;
  appointmentId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  createdAt: string;
}

interface NotificationsResponse {
  notifications?: PatientNotification[];
  data?: PatientNotification[];
  total?: number;
  unreadCount?: number;
}

export const PatientNotificationBell: React.FC = () => {
  const { selectedPatient, isAuthenticated } = usePatientAuth();
  const [notifications, setNotifications] = useState<PatientNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);

  // Fetch unread count & notifications strictly scoped to active profile
  const fetchNotifications = useCallback(async () => {
    if (!isAuthenticated || !selectedPatient) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const data: NotificationsResponse = await apiClient('/api/v1/patient-portal/notifications?limit=20');
      const rawList = data.notifications || data.data || [];
      const normalizedList: PatientNotification[] = rawList.map((n) => ({
        ...n,
        read: typeof n.read === 'boolean' ? n.read : Boolean(n.isRead),
        appointmentId: n.appointmentId || (n.entityType === 'Appointment' ? n.entityId : null),
      }));
      setNotifications(normalizedList);
      setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
    } catch (err: any) {
      console.warn('Failed to load patient notifications:', err);
      setError('Unable to load notifications.');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, selectedPatient]);

  // Refetch immediately whenever the active profile changes!
  useEffect(() => {
    // Clear previous profile data immediately to prevent cross-profile leakage
    setNotifications([]);
    setUnreadCount(0);
    if (selectedPatient) {
      fetchNotifications();
    }
  }, [selectedPatient, fetchNotifications]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleMarkAsRead = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiClient(`/api/v1/patient-portal/notifications/${id}/read`, {
        method: 'PATCH',
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true, isRead: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await apiClient('/api/v1/patient-portal/notifications/mark-all-read', {
        method: 'POST',
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    }
  };

  if (!isAuthenticated || !selectedPatient) {
    return null;
  }

  const formatTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="relative" ref={panelRef}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) {
            fetchNotifications();
          }
        }}
        aria-label={`Notifications for ${selectedPatient.fullName}`}
        data-testid="patient-notification-bell"
        className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center bg-[#D6CBBA] border border-[#C2B5A2] text-[#141518] hover:bg-[#C8BAA6] transition-all cursor-pointer shadow-inner shrink-0"
      >
        <Bell size={16} className="text-[#2C2824]" />

        {/* Profile-specific Unread Count Badge */}
        {unreadCount > 0 && (
          <span
            data-testid="notification-badge"
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#DCA51B] text-slate-950 text-[10px] font-black rounded-full flex items-center justify-center border-2 border-[#E5DDD0] shadow-sm animate-pulse"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-x-3 top-[68px] sm:top-auto sm:inset-x-auto sm:absolute sm:right-0 sm:mt-2.5 sm:w-[380px] max-w-[calc(100vw-24px)] rounded-3xl bg-[#FAF7F2] border border-[#DDD5C5] shadow-[0_20px_50px_rgba(20,21,24,0.22)] overflow-hidden z-[100]"
          >
            {/* Header */}
            <div className="p-4 border-b border-[#E5DDD0] bg-[#F2ECE1] flex items-center justify-between">
              <div>
                <h3 className="font-serif font-black text-slate-900 text-sm">
                  Notifications
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  For <span className="font-bold text-slate-700">{selectedPatient.fullName}</span>
                </p>
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllAsRead}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#9E730E] hover:text-[#7A5807] transition-colors cursor-pointer"
                >
                  <CheckCheck size={14} />
                  Mark all read
                </button>
              )}
            </div>

            {/* Notification List */}
            <div className="max-h-[360px] overflow-y-auto divide-y divide-[#EFEAE2]">
              {isLoading && notifications.length === 0 ? (
                <div className="p-8 text-center text-slate-500 flex flex-col items-center gap-2">
                  <Loader2 size={20} className="animate-spin text-[#DCA51B]" />
                  <span className="text-xs">Loading notifications...</span>
                </div>
              ) : error ? (
                <div className="p-6 text-center text-rose-700 text-xs flex items-center justify-center gap-2">
                  <AlertCircle size={16} />
                  <span>{error}</span>
                </div>
              ) : notifications.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  <div className="w-10 h-10 rounded-full bg-[#EFEAE2] mx-auto flex items-center justify-center text-slate-400 mb-2">
                    <Bell size={18} />
                  </div>
                  <p className="text-xs font-semibold text-slate-700">No notifications yet</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Appointment updates for {selectedPatient.fullName} will appear here.
                  </p>
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    data-testid={`notification-item-${n.id}`}
                    className={`p-3.5 sm:p-4 transition-colors flex items-start justify-between gap-3 ${n.read ? 'bg-transparent hover:bg-[#F5EFE6]' : 'bg-[#FAF0D7]/50 hover:bg-[#FAF0D7]/80'
                      }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        {!n.read && (
                          <span className="w-2 h-2 rounded-full bg-[#DCA51B] shrink-0" />
                        )}
                        <h4 className="text-xs font-bold text-slate-900 truncate">
                          {n.title}
                        </h4>
                      </div>
                      <p className="text-[11.5px] text-slate-600 leading-snug">
                        {n.message}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5 text-[10px] text-slate-400">
                        <Clock size={11} />
                        <span>{formatTime(n.createdAt)}</span>
                        {n.appointmentId && (
                          <span className="inline-flex items-center gap-0.5 text-slate-500 font-medium">
                            <Calendar size={10} />
                            Appointment
                          </span>
                        )}
                      </div>
                    </div>

                    {!n.read && (
                      <button
                        type="button"
                        onClick={(e) => handleMarkAsRead(n.id, e)}
                        title="Mark as read"
                        className="shrink-0 p-1 rounded-full text-slate-400 hover:text-[#9E730E] hover:bg-white/80 transition-colors cursor-pointer"
                      >
                        <Check size={14} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="p-2.5 bg-[#F2ECE1] border-t border-[#E5DDD0] text-center">
              <span className="text-[10.5px] text-slate-500">
                Only notifications for {selectedPatient.fullName} are shown.
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
