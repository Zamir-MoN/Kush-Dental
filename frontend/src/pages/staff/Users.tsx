import { useState, useEffect, useRef } from 'react';
import type { UIEvent } from 'react';
import { Loader2, Users as UsersIcon, Shield, Calendar, AlertCircle, UserPlus, CheckCircle2 } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { useAuth } from '../../context/AuthContext';
import { CreateUserModal } from '../../components/modals/CreateUserModal';
import { CustomSelect } from '../../components/ui/CustomSelect';

interface UserResponse {
  id: string;
  email: string;
  role: 'DOCTOR' | 'STAFF' | 'ADMIN';
  createdAt: string;
  updatedAt: string;
}

interface UserListResponse {
  total: number;
  skip: number;
  limit: number;
  data: UserResponse[];
}

export const Users = () => {
  const { user: authUser } = useAuth();
  const [users, setUsers] = useState<UserResponse[]>([]);
  
  // Pagination states
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isFetchingNextPage, setIsFetchingNextPage] = useState(false);
  const PAGE_LIMIT = 50;
  
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const requestRef = useRef<number>(0);

  // Mutation states
  const [editingUser, setEditingUser] = useState<UserResponse | null>(null);
  const [deactivatingUser, setDeactivatingUser] = useState<UserResponse | null>(null);
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<'DOCTOR' | 'STAFF'>('STAFF');
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // User creation states
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const handleUserCreated = (newUser: UserResponse) => {
    setUsers(prev => [newUser, ...prev]);
    setSuccessBanner(`User account for ${newUser.email} created successfully.`);
    setTimeout(() => {
      setSuccessBanner(null);
    }, 6000);
  };

  const loadUsers = async (pageIndex: number = 0, isInitialLoad: boolean = true) => {
    const requestId = ++requestRef.current;
    
    if (isInitialLoad) {
      setIsLoading(true);
      setUsers([]);
      setHasMore(true);
      setPage(0);
    } else {
      setIsFetchingNextPage(true);
    }
    
    setError(null);
    
    try {
      const skip = pageIndex * PAGE_LIMIT;
      const url = `/api/v1/users?skip=${skip}&limit=${PAGE_LIMIT}`;
      const results = await apiClient<UserListResponse>(url);
      
      if (requestRef.current !== requestId) return; // Ignore stale request
      
      setUsers(prev => isInitialLoad ? results.data : [...prev, ...results.data]);
      setHasMore(results.total > skip + results.data.length);
      setPage(pageIndex);
    } catch (err: any) {
      if (requestRef.current !== requestId) return; // Ignore stale request
      setError(err.message || 'Failed to load users');
      if (isInitialLoad) setUsers([]);
    } finally {
      if (requestRef.current === requestId) {
        setIsLoading(false);
        setIsFetchingNextPage(false);
      }
    }
  };

  useEffect(() => {
    loadUsers(0, true);
  }, []);

  const handleScroll = (e: UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    if (target.scrollHeight - target.scrollTop <= target.clientHeight + 50) {
      if (hasMore && !isFetchingNextPage && !isLoading) {
        loadUsers(page + 1, false);
      }
    }
  };

  const openEditModal = (u: UserResponse) => {
    setEditingUser(u);
    setEditEmail(u.email);
    setEditRole(u.role === 'ADMIN' ? 'STAFF' : u.role);
    setModalError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    
    setIsSaving(true);
    setModalError(null);
    try {
      const payload: any = {};
      const trimmedEmail = editEmail.trim();
      
      if (trimmedEmail !== editingUser.email) payload.email = trimmedEmail;
      if (editRole !== editingUser.role) payload.role = editRole;
      
      if (Object.keys(payload).length > 0) {
        const result = await apiClient<UserResponse>(`/api/v1/users/${editingUser.id}`, {
          method: 'PATCH',
          data: payload,
          headers: { 'Content-Type': 'application/json' }
        });
        setUsers(prev => prev.map(u => u.id === editingUser.id ? { ...u, ...result } : u));
      }
      setEditingUser(null);
    } catch (err: any) {
      setModalError(err.message || 'Failed to update user');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivatingUser) return;
    
    setIsSaving(true);
    setModalError(null);
    try {
      await apiClient(`/api/v1/users/${deactivatingUser.id}`, { method: 'DELETE' });
      setUsers(prev => prev.filter(u => u.id !== deactivatingUser.id));
      setDeactivatingUser(null);
    } catch (err: any) {
      setModalError(err.message || 'Failed to deactivate user');
    } finally {
      setIsSaving(false);
    }
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'DOCTOR':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FAF3E0] text-[#8C6B14] border border-[#DCA51B]/40">Doctor</span>;
      case 'STAFF':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">Staff</span>;
      case 'ADMIN':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">Admin</span>;
      default:
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FAF7F2] text-zinc-700 border border-[#E8E2D5]">{role}</span>;
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 max-w-6xl mx-auto h-full flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-zinc-900 tracking-tight">Users Directory</h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">Manage internal clinic staff and doctor accounts.</p>
        </div>
        {authUser?.role === 'DOCTOR' && (
          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-[#141518] bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] shadow-xs hover:brightness-105 active:scale-95 transition-all cursor-pointer w-fit"
          >
            <UserPlus size={16} />
            <span>New User</span>
          </button>
        )}
      </div>

      {successBanner && (
        <div className="bg-emerald-50 text-emerald-800 p-4 rounded-xl text-xs sm:text-sm border border-emerald-200 flex items-center justify-between gap-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="text-emerald-600 hover:text-emerald-800 text-xs font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      
      <div className="bg-white rounded-2xl shadow-xs border border-[#E8E2D5] flex-1 flex flex-col min-h-0 overflow-hidden">
        {isLoading && page === 0 ? (
          <div className="flex justify-center items-center py-16 flex-1">
            <Loader2 className="w-8 h-8 animate-spin text-[#DCA51B]" />
          </div>
        ) : error ? (
          <div className="m-4 sm:m-6 bg-red-50 text-red-600 p-4 rounded-xl text-xs sm:text-sm border border-red-200">
            {error}
          </div>
        ) : users.length === 0 ? (
          <div className="text-center py-16 flex-1">
            <UsersIcon className="mx-auto h-12 w-12 text-zinc-300 mb-4 anim-icon-pulse" />
            <h3 className="text-sm font-semibold text-zinc-900">No users found</h3>
          </div>
        ) : (
          <div 
            className="overflow-y-auto overflow-x-auto flex-1 custom-scrollbar"
            onScroll={handleScroll}
            data-lenis-prevent
          >
            <table className="w-full text-left border-collapse min-w-[650px]">
              <thead className="bg-[#FAF7F2] sticky top-0 z-10 border-b border-[#E8E2D5]">
                <tr>
                  <th scope="col" className="py-3.5 px-4 sm:px-6 text-[11px] sm:text-xs font-bold text-zinc-700 uppercase tracking-wider">User</th>
                  <th scope="col" className="py-3.5 px-4 sm:px-6 text-[11px] sm:text-xs font-bold text-zinc-700 uppercase tracking-wider">Role</th>
                  <th scope="col" className="py-3.5 px-4 sm:px-6 text-[11px] sm:text-xs font-bold text-zinc-700 uppercase tracking-wider">Status</th>
                  <th scope="col" className="py-3.5 px-4 sm:px-6 text-[11px] sm:text-xs font-bold text-zinc-700 uppercase tracking-wider">Created Date</th>
                  <th scope="col" className="py-3.5 px-4 sm:px-6 text-right text-[11px] sm:text-xs font-bold text-zinc-700 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E2D5] bg-white">
                {users.map((user) => (
                  <tr key={user.id} className="hover:bg-[#FAF7F2]/60 transition-colors group">
                    <td className="py-3.5 sm:py-4 px-4 sm:px-6">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 sm:h-10 sm:w-10 shrink-0 rounded-2xl bg-[#FAF3E0] border border-[#DCA51B]/40 flex items-center justify-center shadow-2xs transition-transform duration-200 group-hover:scale-110">
                          <span className="text-[#8C6B14] font-bold text-xs sm:text-sm uppercase">{user.email.charAt(0)}</span>
                        </div>
                        <div className="min-w-0 max-w-[200px] sm:max-w-xs md:max-w-sm">
                          <div className="font-semibold text-zinc-900 truncate text-xs sm:text-sm" title={user.email}>
                            {user.email}
                          </div>
                          <div className="text-[11px] sm:text-xs text-zinc-500 flex items-center gap-1.5 mt-0.5 truncate">
                            <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#DCA51B]/70 shrink-0" />
                            <span>Internal Account</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 sm:py-4 px-4 sm:px-6 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <Shield className="w-3.5 h-3.5 text-zinc-400 group-hover:text-[#DCA51B] transition-colors" />
                        {getRoleBadge(user.role)}
                      </div>
                    </td>
                    <td className="py-3.5 sm:py-4 px-4 sm:px-6 whitespace-nowrap text-sm">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span className="font-medium text-xs text-zinc-700">Active</span>
                      </div>
                    </td>
                    <td className="py-3.5 sm:py-4 px-4 sm:px-6 whitespace-nowrap text-sm">
                      <div className="flex items-center gap-1.5 text-xs text-zinc-500 font-medium">
                        <Calendar className="w-3.5 h-3.5 text-zinc-400 group-hover:text-[#8C6B14] transition-colors" />
                        {new Date(user.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-3.5 sm:py-4 px-4 sm:px-6 whitespace-nowrap text-right text-sm">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEditModal(user)}
                          className="px-3 py-1.5 text-xs font-semibold text-[#8C6B14] bg-[#FAF3E0] hover:bg-[#F5E8C7] border border-[#DCA51B]/40 rounded-xl transition-all cursor-pointer shadow-2xs hover:scale-105 active:scale-95"
                        >
                          Edit
                        </button>
                        {user.id !== authUser?.id && (
                          <button
                            onClick={() => setDeactivatingUser(user)}
                            className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-all cursor-pointer shadow-2xs hover:scale-105 active:scale-95"
                          >
                            Deactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            
            {isFetchingNextPage && (
              <div className="py-4 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#DCA51B]" />
              </div>
            )}
            
            {!hasMore && users.length > 0 && (
              <div className="py-4 text-center text-xs font-medium text-zinc-400 border-t border-[#E8E2D5] bg-[#FAF7F2]/40">
                End of directory
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          onClick={() => !isSaving && setEditingUser(null)}
        >
          <div
            className="w-full max-w-md bg-[#FAF7F2] rounded-3xl border border-[#E2DACB] shadow-2xl p-6 sm:p-7 space-y-5 animate-in zoom-in-95 duration-200 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCA51B]/15 text-[#8C6B14] border border-[#DCA51B]/30 shadow-xs">
                <UsersIcon className="h-6 w-6 text-[#8C6B14]" aria-hidden="true" />
              </div>
              <div className="mt-3.5 text-center sm:mt-4">
                <h3 className="text-lg font-bold leading-6 text-zinc-900 tracking-tight">Edit User</h3>
                <div className="mt-1">
                  <p className="text-xs text-zinc-500">
                    Update details for <span className="font-semibold text-zinc-700">{editingUser.email}</span>
                  </p>
                </div>
              </div>
            </div>
            
            {modalError && (
              <div className="bg-red-50 text-red-700 p-3.5 rounded-xl text-xs flex items-start gap-2 border border-red-200">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
                <span className="font-medium">{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4 text-left">
              <div>
                <label htmlFor="email" className="block text-xs font-bold text-zinc-600 uppercase tracking-wider mb-1.5">Email Address</label>
                <input
                  type="email"
                  id="email"
                  required
                  className="block w-full rounded-xl bg-white border border-[#E2DACB] px-3.5 py-2.5 text-zinc-900 text-sm focus:border-[#DCA51B] focus:ring-2 focus:ring-[#DCA51B]/40 outline-none transition-all"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  disabled={isSaving}
                />
              </div>
              
              <div>
                <label htmlFor="role" className="block text-xs font-bold text-zinc-600 uppercase tracking-wider mb-1.5">Role</label>
                <CustomSelect
                  id="role"
                  className="w-full"
                  value={editRole}
                  onChange={(val) => setEditRole(val as 'DOCTOR' | 'STAFF')}
                  disabled={isSaving}
                  options={[
                    { value: 'DOCTOR', label: 'Doctor', disabled: editingUser.id === authUser?.id && editRole === 'STAFF' },
                    { value: 'STAFF', label: 'Staff', disabled: editingUser.id === authUser?.id },
                  ]}
                />
                {editingUser.id === authUser?.id && (
                  <p className="mt-1.5 text-xs text-amber-700 font-medium">You cannot downgrade your own role to Staff.</p>
                )}
              </div>

              <div className="mt-6 sm:grid sm:grid-flow-row-dense sm:grid-cols-2 sm:gap-3 pt-4 border-t border-[#E8E2D5]">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex w-full justify-center items-center gap-2 rounded-xl bg-gradient-to-r from-[#E5B22D] via-[#DCA51B] to-[#C49216] px-4 py-2.5 text-sm font-bold text-[#141518] shadow-xs hover:brightness-105 active:scale-95 focus:outline-none sm:col-start-2 disabled:opacity-50 cursor-pointer transition-all"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Changes'}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  className="mt-3 inline-flex w-full justify-center rounded-xl border border-[#E2DACB] bg-white px-4 py-2.5 text-sm font-semibold text-zinc-600 shadow-xs hover:bg-zinc-100/60 sm:col-start-1 sm:mt-0 cursor-pointer transition-all"
                  onClick={() => setEditingUser(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate User Modal */}
      {deactivatingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          onClick={() => !isSaving && setDeactivatingUser(null)}
        >
          <div
            className="w-full max-w-md bg-[#FAF7F2] rounded-3xl border border-[#E2DACB] shadow-2xl p-6 sm:p-7 space-y-5 animate-in zoom-in-95 duration-200 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:flex sm:items-start">
              <div className="mx-auto flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-red-100 border border-red-200 sm:mx-0 sm:h-10 sm:w-10">
                <AlertCircle className="h-5 w-5 text-red-600" aria-hidden="true" />
              </div>
              <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                <h3 className="text-lg font-bold leading-6 text-zinc-900 tracking-tight">Deactivate User</h3>
                <div className="mt-1.5">
                  <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                    Are you sure you want to deactivate the account for <strong className="text-zinc-900">{deactivatingUser.email}</strong>? 
                    They will immediately lose access to the system.
                  </p>
                </div>
              </div>
            </div>

            {modalError && (
              <div className="bg-red-50 text-red-700 p-3.5 rounded-xl text-xs flex items-start gap-2 border border-red-200">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
                <span className="font-medium">{modalError}</span>
              </div>
            )}

            <div className="mt-6 sm:flex sm:flex-row-reverse sm:gap-3 pt-4 border-t border-[#E8E2D5]">
              <button
                type="button"
                disabled={isSaving}
                className="inline-flex w-full justify-center rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-red-700 focus:outline-none sm:w-auto disabled:opacity-50 cursor-pointer transition-all"
                onClick={handleDeactivate}
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Deactivate'}
              </button>
              <button
                type="button"
                disabled={isSaving}
                className="mt-3 inline-flex w-full justify-center rounded-xl border border-[#E2DACB] bg-white px-4 py-2.5 text-sm font-semibold text-zinc-600 shadow-xs hover:bg-zinc-100/60 focus:outline-none sm:mt-0 sm:w-auto cursor-pointer transition-all"
                onClick={() => setDeactivatingUser(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      <CreateUserModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={handleUserCreated}
      />
    </div>
  );
};
