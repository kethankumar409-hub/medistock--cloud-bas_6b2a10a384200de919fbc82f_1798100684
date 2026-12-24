import { useCallback, useEffect, useState } from 'react';
import { Pencil, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import { ExpiryStatusTag, StockStatusTag } from '../components/StatusTag';
import type { Medicine } from '../types';

interface InventoryPageProps {
  categories: string[];
  initialCategory?: string;
  onEdit: (medicine: Medicine) => void;
  onAdd: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

const PAGE_SIZE = 8;

export function InventoryPage({
  categories,
  initialCategory = '',
  onEdit,
  onAdd,
  onToast,
}: InventoryPageProps) {
  const [items, setItems] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState<'medicine_name' | 'quantity' | 'expiry_date'>('medicine_name');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Medicine | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (category) params.set('category', category);
      params.set('sort', sort);
      const data = await apiRequest<{ items: Medicine[] }>(`/api/inventory?${params.toString()}`);
      setItems(data.items);
      setPage(1);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [search, category, sort, onToast]);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    const timer = setTimeout(loadItems, 160);
    return () => clearTimeout(timer);
  }, [loadItems]);

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/inventory/${deleteTarget.medicine_id}`, { method: 'DELETE' });
      onToast('info', `Removed ${deleteTarget.medicine_name} from inventory.`);
      setDeleteTarget(null);
      loadItems();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Medicine Inventory</h1>
          <p className="mt-1 text-sm text-slate-500">
            {items.length} medicine records matching your current filters.
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="rounded-lg bg-[#0F5FC2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A4794] transition-colors whitespace-nowrap"
        >
          Add Medicine
        </button>
      </div>

      {/* Filter toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, batch, manufacturer..."
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
            />
          </div>
          <div className="md:col-span-4">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3 flex gap-2">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as 'medicine_name' | 'quantity' | 'expiry_date')}
              aria-label="Sort medicines"
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            >
              <option value="medicine_name">Sort: Name</option>
              <option value="quantity">Sort: Quantity</option>
              <option value="expiry_date">Sort: Expiry Date</option>
            </select>
            {(search || category) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('');
                }}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Data Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-medium">ID</th>
                <th className="px-4 py-3 text-left font-medium">Medicine</th>
                <th className="px-4 py-3 text-left font-medium">Category</th>
                <th className="px-4 py-3 text-right font-medium">Available</th>
                <th className="px-4 py-3 text-right font-medium">Min</th>
                <th className="px-4 py-3 text-left font-medium">Expiry</th>
                <th className="px-4 py-3 text-left font-medium">Stock</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-4 py-3">
                      <div className="h-5 rounded medi-skeleton" />
                    </td>
                  </tr>
                ))
              ) : paged.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <p className="text-sm text-slate-500">No medicines matched your current filter.</p>
                    <button
                      type="button"
                      onClick={onAdd}
                      className="mt-3 rounded-lg bg-[#0F5FC2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A4794]"
                    >
                      Add First Medicine
                    </button>
                  </td>
                </tr>
              ) : (
                paged.map((m) => (
                  <tr key={m.medicine_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">{m.medicine_id}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{m.medicine_name}</div>
                      <div className="text-xs text-slate-500">
                        {m.batch_number} · {m.manufacturer || 'Unknown manufacturer'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{m.category}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {m.quantity} {m.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{m.threshold}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs text-slate-700 mb-0.5">{m.expiry_date}</div>
                      <ExpiryStatusTag status={m.expiry_status} />
                    </td>
                    <td className="px-4 py-3">
                      <StockStatusTag status={m.stock_status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(m)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-[#EAF2FD] hover:text-[#0F5FC2]"
                          aria-label={`Edit ${m.medicine_name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Delete ${m.medicine_name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-md border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Medicine Record"
        description={`Remove ${deleteTarget?.medicine_name ?? ''} (${deleteTarget?.batch_number ?? ''}) from inventory? This action cannot be undone.`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
