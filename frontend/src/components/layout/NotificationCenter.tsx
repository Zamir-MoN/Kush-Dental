import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Bell, 
  AlertTriangle, 
  Calendar, 
  Target, 
  Clock, 
  ShieldCheck, 
  CheckCheck, 
  X, 
  ChevronRight,
  Sparkles,
  Inbox,
  RefreshCw
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  type: 'URGENT' | 'APPOINTMENT' | 'LEAD' | 'FOLLOWUP' | 'SYSTEM';
  priority?: 'NORMAL' | 'HIGH' | 'URGENT';
  link: string;
  isRead: boolean;
  createdAt: string;
  entityType?: string;
  entityId?: string;
}

interface NotificationApiResponse {
  total: number;
  unreadCount: number;
  allCount?: number;
  urgentCount?: number;
  skip: number;
  limit: number;
  data: Array<{
    id: string;
    recipientId: string;
    type: 'URGENT' | 'APPOINTMENT' | 'LEAD' | 'FOLLOWUP' | 'SYSTEM';
    priority: 'NORMAL' | 'HIGH' | 'URGENT';
    title: string;
    message: string;
    link: string | null;
    isRead: boolean;
    readAt: string | null;
    isDismissed: boolean;
    dismissedAt: string | null;
    createdAt: string;
    entityType: string | null;
    entityId: string | null;
  }>;
}

const formatRelativeTime = (isoString: string): string => {
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay === 1) return 'Yesterday';
    if (diffDay < 7) return `${diffDay}d ago`;

    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return 'Recent';
  }
};

export const NotificationCenter: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'ALL' | 'UNREAD' | 'URGENT'>('ALL');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [allCount, setAllCount] = useState<number>(0);
  const [urgentCount, setUrgentCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasFetchError, setHasFetchError] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef<number>(0);
  const navigate = useNavigate();

  const tabsList: Array<'ALL' | 'UNREAD' | 'URGENT'> = ['ALL', 'UNREAD', 'URGENT'];

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIsOpen(true);
      setTimeout(() => {
        const activeTabBtn = dropdownRef.current?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]');
        activeTabBtn?.focus();
      }, 40);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = tabsList.indexOf(activeTab);
    if (currentIndex === -1) return;

    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const nextTab = tabsList[(currentIndex + 1) % tabsList.length];
      setActiveTab(nextTab);
      setTimeout(() => {
        dropdownRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${nextTab}"]`)?.focus();
      }, 10);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const prevTab = tabsList[(currentIndex - 1 + tabsList.length) % tabsList.length];
      setActiveTab(prevTab);
      setTimeout(() => {
        dropdownRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${prevTab}"]`)?.focus();
      }, 10);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveTab(tabsList[0]);
      setTimeout(() => {
        dropdownRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${tabsList[0]}"]`)?.focus();
      }, 10);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveTab(tabsList[tabsList.length - 1]);
      setTimeout(() => {
        dropdownRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${tabsList[tabsList.length - 1]}"]`)?.focus();
      }, 10);
    }
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-notification-item]'));
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (currentIndex === -1) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    }
  };

  const fetchNotifications = useCallback(async (tab = activeTab) => {
    const currentRequestId = ++requestIdRef.current;

    try {
      const response = await apiClient<NotificationApiResponse>(
        `/api/v1/notifications?tab=${tab}&limit=50`
      );

      // Discard results if a newer request was dispatched while this was in flight
      if (currentRequestId !== requestIdRef.current) return;

      if (response && Array.isArray(response.data)) {
        const formattedItems: NotificationItem[] = response.data.map(item => ({
          id: item.id,
          title: item.title,
          message: item.message,
          time: formatRelativeTime(item.createdAt),
          type: item.type,
          priority: item.priority,
          link: item.link || '/staff/dashboard',
          isRead: item.isRead,
          createdAt: item.createdAt,
          entityType: item.entityType || undefined,
          entityId: item.entityId || undefined
        }));

        setNotifications(formattedItems);

        // Update independent global counters from server response
        if (typeof response.unreadCount === 'number') {
          setUnreadCount(response.unreadCount);
        }

        if (typeof response.allCount === 'number') {
          setAllCount(response.allCount);
        } else if (tab === 'ALL') {
          setAllCount(typeof response.total === 'number' ? response.total : formattedItems.length);
        }

        if (typeof response.urgentCount === 'number') {
          setUrgentCount(response.urgentCount);
        } else if (tab === 'ALL') {
          setUrgentCount(
            formattedItems.filter(item => item.type === 'URGENT' || item.priority === 'URGENT').length
          );
        }

        setHasFetchError(false);
      }
    } catch (err) {
      if (currentRequestId !== requestIdRef.current) return;
      console.warn('Failed to fetch live notifications from server; retaining cached queue:', err);
      setHasFetchError(true);
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [activeTab]);

  // Initial load and tab changes
  useEffect(() => {
    fetchNotifications(activeTab);
  }, [activeTab, fetchNotifications]);

  // 30-second polling interval
  useEffect(() => {
    const interval = setInterval(() => {
      fetchNotifications(activeTab);
    }, 30000);

    return () => clearInterval(interval);
  }, [activeTab, fetchNotifications]);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen) {
        event.preventDefault();
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const markAllAsRead = async () => {
    const previousNotifications = [...notifications];
    const previousUnread = unreadCount;

    // Optimistic UI update
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    setUnreadCount(0);

    try {
      await apiClient('/api/v1/notifications/read-all', { method: 'POST' });
    } catch (err) {
      console.error('Failed to mark all as read on server; reverting:', err);
      setNotifications(previousNotifications);
      setUnreadCount(previousUnread);
    }
  };

  const markSingleAsRead = async (id: string) => {
    const target = notifications.find(n => n.id === id);
    if (!target || target.isRead) return;

    // Optimistic UI update
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
    setUnreadCount(prev => Math.max(0, prev - 1));

    try {
      await apiClient(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
    } catch (err) {
      console.error(`Failed to mark notification ${id} as read; reverting:`, err);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: false } : n));
      setUnreadCount(prev => prev + 1);
    }
  };

  const dismissNotification = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();

    const previousNotifications = [...notifications];
    const previousAll = allCount;
    const previousUnread = unreadCount;
    const previousUrgent = urgentCount;

    const target = notifications.find(n => n.id === id);
    const wasUnread = target ? !target.isRead : false;
    const wasUrgent = target ? (target.type === 'URGENT' || target.priority === 'URGENT') : false;

    // Optimistic UI update
    setNotifications(prev => prev.filter(n => n.id !== id));
    setAllCount(prev => Math.max(0, prev - 1));
    if (wasUnread) {
      setUnreadCount(prev => Math.max(0, prev - 1));
    }
    if (wasUrgent) {
      setUrgentCount(prev => Math.max(0, prev - 1));
    }

    try {
      await apiClient(`/api/v1/notifications/${id}/dismiss`, { method: 'PATCH' });
    } catch (err) {
      console.error(`Failed to dismiss notification ${id}; reverting:`, err);
      setNotifications(previousNotifications);
      setAllCount(previousAll);
      setUnreadCount(previousUnread);
      setUrgentCount(previousUrgent);
    }
  };

  const handleNotificationClick = (item: NotificationItem) => {
    if (!item.isRead) {
      markSingleAsRead(item.id);
    }
    setIsOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  };

  const getTypeIcon = (type: NotificationItem['type']) => {
    switch (type) {
      case 'URGENT':
        return (
          <div className="w-8 h-8 rounded-xl bg-rose-100 border border-rose-300 shadow-[inset_1.5px_1.5px_3px_#FECDD3,inset_-1.5px_-1.5px_3px_#FFFFFF] flex items-center justify-center text-rose-600 shrink-0">
            <AlertTriangle size={15} />
          </div>
        );
      case 'APPOINTMENT':
        return (
          <div className="w-8 h-8 rounded-xl bg-pink-100 border border-pink-300 shadow-[inset_1.5px_1.5px_3px_#FBCFE8,inset_-1.5px_-1.5px_3px_#FFFFFF] flex items-center justify-center text-pink-600 shrink-0">
            <Calendar size={15} />
          </div>
        );
      case 'LEAD':
        return (
          <div className="w-8 h-8 rounded-xl bg-purple-100 border border-purple-300 shadow-[inset_1.5px_1.5px_3px_#E9D5FF,inset_-1.5px_-1.5px_3px_#FFFFFF] flex items-center justify-center text-[#7C3AED] shrink-0">
            <Target size={15} />
          </div>
        );
      case 'FOLLOWUP':
        return (
          <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-300 shadow-[inset_1.5px_1.5px_3px_#FDE68A,inset_-1.5px_-1.5px_3px_#FFFFFF] flex items-center justify-center text-amber-700 shrink-0">
            <Clock size={15} />
          </div>
        );
      case 'SYSTEM':
      default:
        return (
          <div className="w-8 h-8 rounded-xl bg-emerald-100 border border-emerald-300 shadow-[inset_1.5px_1.5px_3px_#A7F3D0,inset_-1.5px_-1.5px_3px_#FFFFFF] flex items-center justify-center text-emerald-700 shrink-0">
            <ShieldCheck size={15} />
          </div>
        );
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Neumorphic Bell Trigger Button */}
      <button 
        onClick={() => setIsOpen(!isOpen)}
        onKeyDown={handleTriggerKeyDown}
        className="w-10 h-10 rounded-2xl bg-[#FAF7F2] shadow-[4px_4px_9px_#E5DFD3,-4px_-4px_9px_#FFFFFF] hover:shadow-[6px_6px_14px_#E5DFD3,-6px_-6px_14px_#FFFFFF] active:shadow-[inset_2px_2px_5px_#E5DFD3,inset_-2px_-2px_5px_#FFFFFF] border border-white/80 flex items-center justify-center text-slate-600 hover:text-slate-900 transition-all cursor-pointer relative group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC95FF]"
        title="Notifications"
        aria-label="View clinic notifications"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <Bell 
          size={18} 
          className={`transition-transform duration-300 group-hover:scale-110 group-hover:rotate-12 ${
            unreadCount > 0 ? 'text-[#7C3AED]' : 'text-slate-600'
          }`} 
        />
        
        {/* Glowing Badge Indicator */}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[19px] h-[19px] px-1 rounded-full bg-gradient-to-r from-[#DC95FF] to-[#7C3AED] text-white text-[10px] font-black flex items-center justify-center shadow-[0_2px_8px_rgba(124,58,237,0.55)] border-2 border-[#FAF7F2] animate-pulse">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Floating Neumorphic Popover */}
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Mobile backdrop */}
            <div 
              className="fixed inset-0 z-40 bg-slate-900/25 backdrop-blur-2xs sm:hidden" 
              onClick={() => setIsOpen(false)} 
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -8 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="fixed inset-x-3 top-20 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 w-auto sm:w-[410px] bg-[#FAF7F2] rounded-3xl shadow-[16px_16px_40px_rgba(200,190,175,0.7),-12px_-12px_28px_rgba(255,255,255,0.95)] border border-[#E2DACB] z-50 overflow-hidden flex flex-col"
            >
              {/* Header */}
              <div className="p-4 sm:p-5 border-b border-[#E8E2D5] bg-[#FAF7F2] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#FFF4BF] border border-[#FDE68A] shadow-[inset_1.5px_1.5px_3px_#E6DC9A,inset_-1.5px_-1.5px_3px_#FFFFFF] flex items-center justify-center text-[#713F12]">
                    <Bell size={15} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">
                        Notifications
                      </h2>
                      {unreadCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#DC95FF]/20 text-[#6B21A8] border border-[#DC95FF]/40">
                          {unreadCount} New
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <p className="text-[11px] text-slate-500 font-medium">Real-time clinical queue updates</p>
                      {hasFetchError && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-600 font-bold bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200" title="Server sync issue. Cached notifications retained.">
                          <RefreshCw size={10} className="animate-spin" />
                          <span>reconnecting...</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold text-[#7C3AED] hover:bg-white/80 active:bg-white transition-colors cursor-pointer"
                      title="Mark all notifications as read"
                    >
                      <CheckCheck size={13} />
                      <span className="hidden xs:inline">Mark read</span>
                    </button>
                  )}
                  <button
                    onClick={() => setIsOpen(false)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-white/80 transition-colors sm:hidden cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Filter Tabs */}
              <div 
                aria-label="Notification filter tabs"
                onKeyDown={handleTabKeyDown}
                className="px-4 py-2 border-b border-[#E8E2D5]/70 bg-[#FAF7F2] flex items-center gap-1.5"
              >
                {(['ALL', 'UNREAD', 'URGENT'] as const).map(tab => {
                  const count = tab === 'ALL' 
                    ? allCount 
                    : tab === 'UNREAD' 
                    ? unreadCount 
                    : urgentCount;
                  
                  return (
                    <button
                      key={tab}
                      type="button"
                      data-tab={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC95FF] ${
                        activeTab === tab
                          ? 'bg-[#FAF7F2] text-[#7C3AED] shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                      }`}
                    >
                      <span>{tab.charAt(0) + tab.slice(1).toLowerCase()}</span>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        activeTab === tab 
                          ? 'bg-[#DC95FF]/25 text-[#6B21A8] font-black' 
                          : 'bg-slate-200/80 text-slate-600'
                      }`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Notification Items List */}
              <div 
                onKeyDown={handleListKeyDown}
                className="divide-y divide-[#E8E2D5]/60 max-h-[360px] overflow-y-auto portal-notifications-scroll overscroll-contain bg-[#FAF7F2] pr-0.5"
                data-lenis-prevent
              >
                {isLoading && notifications.length === 0 ? (
                  <div className="py-12 px-6 text-center text-slate-400">
                    <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-[#7C3AED]" />
                    <p className="text-xs font-bold text-slate-600">Loading notifications...</p>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="py-12 px-6 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-[#FAF7F2] shadow-[inset_2px_2px_5px_#E5DFD3,inset_-2px_-2px_5px_#FFFFFF] border border-white mx-auto flex items-center justify-center text-slate-400 mb-3">
                      <Inbox size={22} />
                    </div>
                    <p className="text-xs font-bold text-slate-800">All caught up!</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {activeTab === 'UNREAD' 
                        ? 'No unread notifications right now.' 
                        : activeTab === 'URGENT' 
                        ? 'No active urgent visits pending.' 
                        : 'No notifications at this time.'}
                    </p>
                  </div>
                ) : (
                  notifications.map(item => (
                    <div
                      key={item.id}
                      data-notification-item
                      tabIndex={0}
                      onClick={() => handleNotificationClick(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleNotificationClick(item);
                        }
                      }}
                      className={`group relative p-3.5 sm:p-4 hover:bg-white/80 active:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC95FF] transition-all cursor-pointer flex items-start gap-3 border-l-3 ${
                        !item.isRead 
                          ? 'border-l-[#7C3AED] bg-white/40' 
                          : 'border-l-transparent'
                      }`}
                    >
                      {/* Icon */}
                      {getTypeIcon(item.type)}

                      {/* Content */}
                      <div className="flex-1 min-w-0 pr-6">
                        <div className="flex items-center gap-2">
                          <h3 className={`text-xs sm:text-[13px] tracking-tight truncate ${
                            !item.isRead ? 'font-black text-slate-900' : 'font-bold text-slate-700'
                          }`}>
                            {item.title}
                          </h3>
                          {!item.isRead && (
                            <span className="w-2 h-2 rounded-full bg-[#7C3AED] shadow-[0_0_6px_#7C3AED] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] sm:text-xs text-slate-600 line-clamp-2 mt-0.5 leading-relaxed font-medium">
                          {item.message}
                        </p>
                        <div className="flex items-center gap-2 mt-1.5 text-[10px] font-bold text-slate-500">
                          <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2] shadow-[inset_1px_1px_2px_#E5DFD3] border border-white text-slate-600">
                            {item.time}
                          </span>
                          <span className="text-[#7C3AED] opacity-0 group-hover:opacity-100 transition-opacity flex items-center">
                            Open queue &rarr;
                          </span>
                        </div>
                      </div>

                      {/* Dismiss Action (on hover) */}
                      <button
                        onClick={(e) => dismissNotification(e, item.id)}
                        className="absolute top-3.5 right-3.5 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                        title="Dismiss notification"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Footer */}
              <div className="p-3 border-t border-[#E8E2D5] bg-[#FAF7F2] flex items-center justify-between text-xs">
                <button
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/staff/dashboard');
                  }}
                  className="font-bold text-[#7C3AED] hover:text-[#5B21B6] transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={12} />
                  <span>Clinical Overview</span>
                </button>
                <button
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/staff/appointments');
                  }}
                  className="font-bold text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-0.5 cursor-pointer"
                >
                  <span>All Appointments</span>
                  <ChevronRight size={13} />
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
