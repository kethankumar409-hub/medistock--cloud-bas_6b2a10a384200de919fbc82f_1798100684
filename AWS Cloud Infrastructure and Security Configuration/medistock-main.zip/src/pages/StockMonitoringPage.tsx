import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api';
import { ExpiryStatusTag, StockStatusTag } from '../components/StatusTag';
import type { AlertEvent, Medicine } from '../types';

export function StockMonitoringPage({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [items, setItems] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: Medicine[] }>('/api/inventory?sort=quantity&dir=asc');
      setItems(res.items);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load stock monitor.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function adjust(med: Medicine, direction: 'in' | 'out') {
    const amount = Number(amounts[med.medicine_id] || '10');
    if (!Number.isInteger(amount) || amount <= 0) {
      onToast('error', 'Enter a positive whole number quantity.');
      return;
    }
    setBusyId(med.medicine_id);
    try {
      const res = await apiRequest<{ item: Medicine; alert: AlertEvent | null }>(
        `/api/inventory/${med.medicine_id}/adjust`,
        {
          method: 'POST',
          body: JSON.stringify({ direction, amount }),
        },
      );
      setItems((prev) => prev.map((m) => (m.medicine_id === res.item.medicine_id ? res.item : m)));
      onToast(
        res.alert ? 'info' : 'success',
        res.alert
          ? `${res.item.medicine_name} updated to ${res.item.quantity} ${res.item.unit}. SNS alert dispatched (${res.alert.severity}).`
          : `${res.item.medicine_name} updated to ${res.item.quantity} ${res.item.unit}.`,
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Adjustment rejected.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Stock Monitoring</h1>
        <p className="mt-1 text-sm text-slate-500">
          Conditional stock updates prevent negative inventory, block issuing expired batches, and trigger deduplicated SNS alerts.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Medicine</th>
                <th className="px-4 py-3 text-left font-medium">Batch / Expiry</th>
                <th className="px-4 py-3 text-right font-medium">Available</th>
                <th className="px-4 py-3 text-right font-medium">Threshold</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Adjust Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-4 py-3">
                      <div className="h-5 rounded medi-skeleton" />
                    </td>
                  </tr>
                ))
              ) : (
                items.map((m) => {
                  const expired = m.expiry_status === 'EXPIRED';
                  const isBusy = busyId === m.medicine_id;
                  return (
                    <tr key={m.medicine_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{m.medicine_name}</div>
                        <div className="text-xs text-slate-500 font-mono">{m.medicine_id}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-slate-700 mb-0.5">{m.batch_number}</div>
                        <ExpiryStatusTag status={m.expiry_status} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {m.quantity} {m.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{m.threshold}</td>
                      <td className="px-4 py-3">
                        <StockStatusTag status={m.stock_status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            value={amounts[m.medicine_id] ?? '10'}
                            onChange={(e) => setAmounts((prev) => ({ ...prev, [m.medicine_id]: e.target.value }))}
                            aria-label={`Adjustment amount for ${m.medicine_name}`}
                            className="w-16 rounded-md border border-slate-200 px-2 py-1 text-xs font-mono text-right focus:border-[#0F5FC2] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => adjust(m, 'in')}
                            className="rounded-md bg-[#E6F6EF] px-2.5 py-1.5 text-xs font-semibold text-[#0E8A5C] hover:bg-[#d1f0e2] disabled:opacity-50"
                          >
                            + In
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || expired || m.quantity === 0}
                            title={expired ? 'Expired stock cannot be issued' : 'Issue stock'}
                            onClick={() => adjust(m, 'out')}
                            className="rounded-md bg-[#EAF2FD] px-2.5 py-1.5 text-xs font-semibold text-[#0F5FC2] hover:bg-[#dbeafe] disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            − Issue
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
