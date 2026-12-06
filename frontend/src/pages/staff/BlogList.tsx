import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Edit,
  Trash2,
  FileText,
  XCircle,
  Calendar,
  Send,
  RotateCw,
  Clock,
  ExternalLink,
  AlertTriangle,
  Ban
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { useConfirm } from '../../context/DialogContext';
import { useAuth } from '../../context/AuthContext';
import { formatDate, formatDateTime } from '../../lib/formatters';
import { SchedulePublishModal } from '../../components/journal/SchedulePublishModal';

interface Blog {
  id: string;
  title: string;
  slug?: string;
  status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'FAILED';
  createdAt: string;
  updatedAt?: string;
  publishedAt: string | null;
  scheduledAt?: string | null;
  scheduledBy?: string | null;
  publicationAttempts?: number;
  lastPublicationError?: string | null;
}

type TabType = 'ALL' | 'PUBLISHED' | 'SCHEDULED' | 'DRAFT';

export const BlogList: React.FC = () => {
  const { user } = useAuth();
  const [blogs, setBlogs] = useState<Blog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>('ALL');

  // Scheduling modal state
  const [schedulingBlog, setSchedulingBlog] = useState<Blog | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert } = useConfirm();

  const isDoctor = user?.role === 'DOCTOR' || (user?.role as string) === 'ADMIN';

  const fetchBlogs = async () => {
    try {
      setLoading(true);
      const response = await apiClient<Blog[]>('/api/v1/blog', { method: 'GET' });
      setBlogs(response);
      setError(null);
    } catch (err: any) {
      setError(err.details?.detail || 'Failed to load blogs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBlogs();
  }, []);

  // Filtered blogs by tab
  const filteredBlogs = useMemo(() => {
    if (activeTab === 'ALL') return blogs;
    if (activeTab === 'PUBLISHED') return blogs.filter((b) => b.status === 'PUBLISHED');
    if (activeTab === 'SCHEDULED') return blogs.filter((b) => b.status === 'SCHEDULED');
    if (activeTab === 'DRAFT') return blogs.filter((b) => b.status === 'DRAFT' || b.status === 'FAILED');
    return blogs;
  }, [blogs, activeTab]);

  const counts = useMemo(() => ({
    all: blogs.length,
    published: blogs.filter((b) => b.status === 'PUBLISHED').length,
    scheduled: blogs.filter((b) => b.status === 'SCHEDULED').length,
    drafts: blogs.filter((b) => b.status === 'DRAFT' || b.status === 'FAILED').length,
  }), [blogs]);

  // Actions
  const handleDelete = async (id: string) => {
    if (actionLoadingId) return;
    const ok = await confirm({
      title: 'Delete Blog Post',
      message: 'Are you sure you want to delete this blog post? This action cannot be undone.',
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      setActionLoadingId(id);
      await apiClient(`/api/v1/blog/${id}`, { method: 'DELETE' });
      setBlogs((prev) => prev.filter((b) => b.id !== id));
    } catch (err: any) {
      alert({
        title: 'Error',
        message: err.details?.detail || err.message || 'Failed to delete blog post',
        variant: 'danger',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handlePublishNow = async (blog: Blog) => {
    if (actionLoadingId) return;
    const ok = await confirm({
      title: 'Publish Blog Now',
      message: `Are you sure you want to publish "${blog.title}" immediately? It will become publicly visible right away.`,
      confirmText: 'Publish Now',
      variant: 'info',
    });
    if (!ok) return;

    try {
      setActionLoadingId(blog.id);
      await apiClient(`/api/v1/blog/${blog.id}/publish`, { method: 'POST' });
      await fetchBlogs();
    } catch (err: any) {
      alert({
        title: 'Publication Failed',
        message: err.details?.detail || err.message || 'Failed to publish blog post',
        variant: 'danger',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUnpublish = async (id: string) => {
    if (actionLoadingId) return;
    const ok = await confirm({
      title: 'Unpublish Blog Post',
      message: 'Are you sure you want to unpublish this post? It will be reverted to draft status and hidden from the public website.',
      confirmText: 'Unpublish',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      setActionLoadingId(id);
      await apiClient(`/api/v1/blog/${id}/unpublish`, { method: 'POST' });
      await fetchBlogs();
    } catch (err: any) {
      alert({
        title: 'Error',
        message: err.details?.detail || err.message || 'Failed to unpublish blog post',
        variant: 'danger',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCancelSchedule = async (blog: Blog) => {
    if (actionLoadingId) return;
    const ok = await confirm({
      title: 'Cancel Scheduled Publication',
      message: `Are you sure you want to cancel the scheduled publication for "${blog.title}"? The post will be reverted to a draft.`,
      confirmText: 'Cancel Schedule',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      setActionLoadingId(blog.id);
      await apiClient(`/api/v1/blog/${blog.id}/cancel-schedule`, { method: 'POST' });
      await fetchBlogs();
    } catch (err: any) {
      alert({
        title: 'Error',
        message: err.details?.detail || err.message || 'Failed to cancel schedule',
        variant: 'danger',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRetryPublish = async (blog: Blog) => {
    if (actionLoadingId) return;
    try {
      setActionLoadingId(blog.id);
      await apiClient(`/api/v1/blog/${blog.id}/retry-publish`, { method: 'POST' });
      await fetchBlogs();
    } catch (err: any) {
      alert({
        title: 'Retry Failed',
        message: err.details?.detail || err.message || 'Failed to retry publishing blog post',
        variant: 'danger',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmSchedule = async (scheduledAtUtcIso: string) => {
    if (!schedulingBlog || actionLoadingId) return;
    try {
      setActionLoadingId(schedulingBlog.id);
      await apiClient(`/api/v1/blog/${schedulingBlog.id}/schedule`, {
        method: 'POST',
        data: { scheduledAt: scheduledAtUtcIso }
      });
      await fetchBlogs();
    } finally {
      setActionLoadingId(null);
    }
  };

  if (loading && blogs.length === 0) {
    return <div className="p-8 text-center text-gray-500">Loading blogs...</div>;
  }
  if (error && blogs.length === 0) {
    return <div className="p-8 text-center text-red-500">{error}</div>;
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-zinc-900 tracking-tight">Blog Management</h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">Publish articles, schedule posts, and manage clinic SEO content.</p>
        </div>
        <Link
          to="/staff/blog/new"
          className="group bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] hover:brightness-105 text-[#141518] px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center shadow-xs transition-all active:scale-95 cursor-pointer"
        >
          <Plus size={16} className="mr-1.5 transition-transform duration-300 group-hover:rotate-90 group-hover:scale-110" />
          <span>Create Post</span>
        </Link>
      </div>

      {/* Filter Tabs */}
      <div
        aria-label="Filter blog posts by status"
        className="flex items-center gap-2 border-b border-[#E8E2D5] pt-1.5 pb-3 px-1.5 -mx-1.5 overflow-x-auto custom-scrollbar"
      >
        {(
          [
            { key: 'ALL', label: 'All', count: counts.all },
            { key: 'PUBLISHED', label: 'Published', count: counts.published },
            { key: 'SCHEDULED', label: 'Scheduled', count: counts.scheduled },
            { key: 'DRAFT', label: 'Drafts', count: counts.drafts },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              aria-pressed={isActive}
              aria-label={`${tab.label} (${tab.count})`}
              onClick={() => setActiveTab(tab.key)}
              className={`blog-filter-tab inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AD16] focus-visible:ring-offset-2 ${
                isActive
                  ? 'blog-filter-tab-active bg-[#171717] text-white shadow-xs ring-1 ring-[#171717]'
                  : 'blog-filter-tab-inactive bg-[#F8F5EF] text-[#263449] border border-[#E8E2D5] hover:bg-white hover:text-[#141518] hover:border-[#C4B29C] hover:shadow-xs'
              }`}
              style={{
                backgroundColor: isActive ? '#171717' : undefined,
                color: isActive ? '#FFFFFF' : undefined,
              }}
            >
              <span
                className={`blog-tab-label font-bold tracking-wide transition-colors ${
                  isActive ? 'text-white' : 'text-[#263449]'
                }`}
                style={{
                  color: isActive ? '#FFFFFF' : undefined,
                }}
              >
                {tab.label}
              </span>
              <span
                className={`blog-tab-badge inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums transition-colors ${
                  isActive
                    ? 'bg-[#E5AD16] text-[#171717]'
                    : 'bg-[#EAE4D9] text-[#52647A]'
                }`}
                style={{
                  backgroundColor: isActive ? '#E5AD16' : undefined,
                  color: isActive ? '#171717' : undefined,
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {filteredBlogs.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-xs border border-[#E8E2D5] p-10 sm:p-12 text-center">
          <FileText size={48} className="mx-auto text-zinc-300 mb-4 anim-icon-pulse" />
          <h3 className="text-base sm:text-lg font-bold text-zinc-900 mb-1">
            {activeTab === 'ALL' ? 'No blog posts yet' : `No ${activeTab.toLowerCase()} posts`}
          </h3>
          <p className="text-zinc-500 text-xs sm:text-sm">
            {activeTab === 'ALL'
              ? 'Create your first blog post to get started.'
              : `There are currently no blog posts in ${activeTab.toLowerCase()} status.`}
          </p>
        </div>
      ) : (
        <div className="bg-white shadow-xs rounded-2xl border border-[#E8E2D5] overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="min-w-full divide-y divide-[#E8E2D5]">
              <thead className="bg-[#FAF7F2]">
                <tr>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] sm:text-xs font-bold text-zinc-600 uppercase tracking-wider">Title</th>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] sm:text-xs font-bold text-zinc-600 uppercase tracking-wider">Status</th>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] sm:text-xs font-bold text-zinc-600 uppercase tracking-wider">Schedule / Publish</th>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] sm:text-xs font-bold text-zinc-600 uppercase tracking-wider">Created</th>
                  <th className="px-4 sm:px-6 py-3.5 text-left text-[11px] sm:text-xs font-bold text-zinc-600 uppercase tracking-wider">Updated</th>
                  <th className="px-4 sm:px-6 py-3.5 text-right text-[11px] sm:text-xs font-bold text-zinc-600 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-[#E8E2D5]">
                {filteredBlogs.map((blog) => {
                  const isActionLoading = actionLoadingId === blog.id;

                  return (
                    <tr key={blog.id} className="hover:bg-[#FAF7F2]/60 transition-colors group">
                      {/* Title */}
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4">
                        <div className="text-xs sm:text-sm font-semibold text-zinc-900 line-clamp-1">
                          {blog.title?.trim() || 'Untitled Draft'}
                        </div>
                        {blog.slug && (
                          <div className="text-[11px] text-zinc-400 font-mono mt-0.5 truncate max-w-xs">
                            /{blog.slug}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap">
                        {blog.status === 'PUBLISHED' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            PUBLISHED
                          </span>
                        )}

                        {blog.status === 'SCHEDULED' && (
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
                            title={`Scheduled for ${blog.scheduledAt ? formatDateTime(blog.scheduledAt) : 'future'} (IST)`}
                          >
                            <Clock size={12} className="text-indigo-600" />
                            SCHEDULED
                          </span>
                        )}

                        {blog.status === 'DRAFT' && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold bg-[#FAF3E0] text-[#8C6B14] border border-[#DCA51B]/30">
                            DRAFT
                          </span>
                        )}

                        {blog.status === 'FAILED' && (
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200"
                            title={blog.lastPublicationError || 'Publication failed'}
                          >
                            <AlertTriangle size={12} className="text-rose-600" />
                            FAILED
                          </span>
                        )}
                      </td>

                      {/* Schedule / Published Date Info */}
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap text-xs text-zinc-600">
                        {blog.status === 'SCHEDULED' && blog.scheduledAt ? (
                          <div className="flex flex-col">
                            <span className="font-semibold text-indigo-900">{formatDateTime(blog.scheduledAt)}</span>
                            <span className="text-[10px] text-zinc-400">Asia/Kolkata (IST)</span>
                          </div>
                        ) : blog.status === 'PUBLISHED' && blog.publishedAt ? (
                          <div className="flex flex-col">
                            <span className="font-semibold text-emerald-900">{formatDate(blog.publishedAt)}</span>
                            <span className="text-[10px] text-zinc-400">{formatDateTime(blog.publishedAt)}</span>
                          </div>
                        ) : blog.status === 'FAILED' ? (
                          <span className="text-rose-600 text-[11px] font-medium truncate max-w-[180px] inline-block" title={blog.lastPublicationError || 'Error'}>
                            {blog.lastPublicationError || 'Publication error'}
                          </span>
                        ) : (
                          <span className="text-zinc-400">-</span>
                        )}
                      </td>

                      {/* Created */}
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap text-xs sm:text-sm text-zinc-500">
                        {formatDate(blog.createdAt)}
                      </td>

                      {/* Updated */}
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap text-xs sm:text-sm text-zinc-500">
                        {blog.updatedAt ? formatDate(blog.updatedAt) : formatDate(blog.createdAt)}
                      </td>

                      {/* Actions */}
                      <td className="px-4 sm:px-6 py-3.5 sm:py-4 whitespace-nowrap text-right text-sm font-medium space-x-2 sm:space-x-3">
                        {isActionLoading ? (
                          <div className="inline-block w-4 h-4 border-2 border-zinc-400 border-t-zinc-800 rounded-full animate-spin" />
                        ) : (
                          <>
                            {/* DRAFT ACTIONS */}
                            {blog.status === 'DRAFT' && (
                              <>
                                {isDoctor && (
                                  <>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => { if (!actionLoadingId) setSchedulingBlog(blog); }}
                                      className="text-indigo-600 hover:text-indigo-800 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Schedule Publication"
                                      aria-label="Schedule Publication"
                                    >
                                      <Calendar size={17} />
                                    </button>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => handlePublishNow(blog)}
                                      className="text-emerald-600 hover:text-emerald-800 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Publish Now"
                                      aria-label="Publish Now"
                                    >
                                      <Send size={17} />
                                    </button>
                                  </>
                                )}
                                <Link
                                  to={`/staff/blog/${blog.id}/edit`}
                                  onMouseEnter={() => import('./BlogEdit')}
                                  onFocus={() => import('./BlogEdit')}
                                  className="text-[#8C6B14] hover:text-[#B8871B] inline-block transition-transform hover:scale-125"
                                  title="Edit Draft"
                                  aria-label="Edit Draft"
                                >
                                  <Edit size={17} />
                                </Link>
                                {isDoctor && (
                                  <button
                                    disabled={actionLoadingId !== null}
                                    onClick={() => handleDelete(blog.id)}
                                    className="text-rose-600 hover:text-rose-800 inline-block transition-transform hover:scale-125 hover:rotate-6 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                    title="Delete Draft"
                                    aria-label="Delete Draft"
                                  >
                                    <Trash2 size={17} />
                                  </button>
                                )}
                              </>
                            )}

                            {/* SCHEDULED ACTIONS */}
                            {blog.status === 'SCHEDULED' && (
                              <>
                                {isDoctor && (
                                  <>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => { if (!actionLoadingId) setSchedulingBlog(blog); }}
                                      className="text-indigo-600 hover:text-indigo-800 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Edit Publication Schedule"
                                      aria-label="Edit Publication Schedule"
                                    >
                                      <Calendar size={17} />
                                    </button>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => handleCancelSchedule(blog)}
                                      className="text-amber-700 hover:text-amber-900 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Cancel Schedule (Revert to Draft)"
                                      aria-label="Cancel Schedule (Revert to Draft)"
                                    >
                                      <Ban size={17} />
                                    </button>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => handlePublishNow(blog)}
                                      className="text-emerald-600 hover:text-emerald-800 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Publish Immediately"
                                      aria-label="Publish Immediately"
                                    >
                                      <Send size={17} />
                                    </button>
                                  </>
                                )}
                                <Link
                                  to={`/staff/blog/${blog.id}/edit`}
                                  onMouseEnter={() => import('./BlogEdit')}
                                  onFocus={() => import('./BlogEdit')}
                                  className="text-[#8C6B14] hover:text-[#B8871B] inline-block transition-transform hover:scale-125"
                                  title="Edit Post"
                                  aria-label="Edit Post"
                                >
                                  <Edit size={17} />
                                </Link>
                              </>
                            )}

                            {/* PUBLISHED ACTIONS */}
                            {blog.status === 'PUBLISHED' && (
                              <>
                                {blog.slug && (
                                  <a
                                    href={`/journal/${blog.slug}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-zinc-600 hover:text-zinc-900 inline-block transition-transform hover:scale-125"
                                    title="View Public Article"
                                    aria-label="View Public Article"
                                  >
                                    <ExternalLink size={17} />
                                  </a>
                                )}
                                <Link
                                  to={`/staff/blog/${blog.id}/edit`}
                                  className="text-[#8C6B14] hover:text-[#B8871B] inline-block transition-transform hover:scale-125"
                                  title="Edit Article"
                                  aria-label="Edit Article"
                                >
                                  <Edit size={17} />
                                </Link>
                                {isDoctor && (
                                  <button
                                    disabled={actionLoadingId !== null}
                                    onClick={() => handleUnpublish(blog.id)}
                                    className="text-amber-700 hover:text-amber-900 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                    title="Unpublish (Revert to Draft)"
                                    aria-label="Unpublish (Revert to Draft)"
                                  >
                                    <XCircle size={17} />
                                  </button>
                                )}
                              </>
                            )}

                            {/* FAILED ACTIONS */}
                            {blog.status === 'FAILED' && (
                              <>
                                {isDoctor && (
                                  <>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => handleRetryPublish(blog)}
                                      className="text-emerald-600 hover:text-emerald-800 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Retry Publication"
                                      aria-label="Retry Publication"
                                    >
                                      <RotateCw size={17} />
                                    </button>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => { if (!actionLoadingId) setSchedulingBlog(blog); }}
                                      className="text-indigo-600 hover:text-indigo-800 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Reschedule Publication"
                                      aria-label="Reschedule Publication"
                                    >
                                      <Calendar size={17} />
                                    </button>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => handleCancelSchedule(blog)}
                                      className="text-amber-700 hover:text-amber-900 inline-block transition-transform hover:scale-125 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Cancel Schedule (Revert to Draft)"
                                      aria-label="Cancel Schedule (Revert to Draft)"
                                    >
                                      <Ban size={17} />
                                    </button>
                                    <button
                                      disabled={actionLoadingId !== null}
                                      onClick={() => handleDelete(blog.id)}
                                      className="text-rose-600 hover:text-rose-800 inline-block transition-transform hover:scale-125 hover:rotate-6 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                                      title="Delete Post"
                                      aria-label="Delete Post"
                                    >
                                      <Trash2 size={17} />
                                    </button>
                                  </>
                                )}
                                <Link
                                  to={`/staff/blog/${blog.id}/edit`}
                                  onMouseEnter={() => import('./BlogEdit')}
                                  onFocus={() => import('./BlogEdit')}
                                  className="text-[#8C6B14] hover:text-[#B8871B] inline-block transition-transform hover:scale-125"
                                  title="Edit Post"
                                  aria-label="Edit Post"
                                >
                                  <Edit size={17} />
                                </Link>
                              </>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Schedule Publish Modal */}
      {schedulingBlog && (
        <SchedulePublishModal
          isOpen={true}
          onClose={() => setSchedulingBlog(null)}
          onConfirm={handleConfirmSchedule}
          currentScheduledAt={schedulingBlog.scheduledAt}
          blogTitle={schedulingBlog.title}
        />
      )}
    </div>
  );
};
