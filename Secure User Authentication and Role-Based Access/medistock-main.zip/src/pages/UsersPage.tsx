import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { apiRequest } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import type { Role, User } from '../types';

export function UsersPage({
  currentUser,
  onToast,
}: {
  currentUser: User;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);

  // Add user form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('Pharmacy Staff');

  const isAdmin = currentUser.role === 'Admin';

  const load = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ items: User[] }>('/api/users');
      setUsers(res.items);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({ full_name: fullName, email, mobile, password, role }),
      });
      setFullName('');
      setEmail('');
      setMobile('');
      setPassword('');
      setRole('Pharmacy Staff');
      onToast('success', 'User account created.');
      load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to create user.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(u: User, nextRole: Role, nextStatus: 'Active' | 'Inactive') {
    try {
      await apiRequest(`/api/users/${u.user_id}`, {
        method: 'PUT',
        body: JSON.stringify({ role: nextRole, status: nextStatus }),
      });
      setUsers((prev) =>
        prev.map((row) => (row.user_id === u.user_id ? { ...row, role: nextRole, status: nextStatus } : row)),
      );
      onToast('success', `Updated ${u.full_name}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/users/${deleteTarget.user_id}`, { method: 'DELETE' });
      onToast('info', `Deleted ${deleteTarget.full_name}.`);
      setDeleteTarget(null);
      load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 max-w-xl">
        <h1 className="font-display text-lg font-semibold text-amber-900">Administrator Access Required</h1>
        <p className="mt-1.5 text-sm text-amber-800">
          Your current role is <strong>{currentUser.role}</strong>. Sign in with an Admin account to manage users, roles, and account status.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">User Management</h1>
        <p className="mt-1 text-sm text-slate-500">Add staff, assign roles, and activate or deactivate accounts.</p>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-display text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-[#0F5FC2]" />
          Add New User
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            required
            placeholder="Full name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="md:col-span-3 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
          />
          <input
            required
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="md:col-span-3 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
          />
          <input
            placeholder="Mobile"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            className="md:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
          />
          <input
            required
            type="password"
            minLength={8}
            placeholder="Password (8+)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="md:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            aria-label="New user role"
            className="md:col-span-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
          >
            <option value="Customer">Customer</option>
            <option value="Pharmacy Staff">Staff</option>
            <option value="Admin">Admin</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="md:col-span-1 rounded-lg bg-[#0F5FC2] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0A4794] disabled:opacity-60"
          >
            Add
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 text-left font-medium">User</th>
                <th className="px-4 py-3 text-left font-medium">Mobile</th>
                <th className="px-4 py-3 text-left font-medium">Role</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6">
                    <div className="h-10 rounded medi-skeleton" />
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{u.full_name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 font-mono">{u.mobile || '—'}</td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        onChange={(e) => handleUpdate(u, e.target.value as Role, u.status)}
                        aria-label={`Role for ${u.full_name}`}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium"
                      >
                        <option value="Customer">Customer</option>
                        <option value="Pharmacy Staff">Pharmacy Staff</option>
                        <option value="Admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.status}
                        disabled={u.user_id === currentUser.user_id}
                        onChange={(e) => handleUpdate(u, u.role, e.target.value as 'Active' | 'Inactive')}
                        aria-label={`Status for ${u.full_name}`}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-60"
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                      </select>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {u.user_id === currentUser.user_id ? (
                        <span className="text-xs text-slate-400">Current session</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(u)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete User Account"
        description={`Permanently delete ${deleteTarget?.full_name ?? ''} (${deleteTarget?.email ?? ''})?`}
        confirmLabel="Delete User"
        destructive
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
