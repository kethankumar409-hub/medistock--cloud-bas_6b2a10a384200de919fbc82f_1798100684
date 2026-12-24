import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import { ExpiryStatusTag } from '../components/StatusTag';
import type { Medicine } from '../types';

export function ExpiryManagementPage({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [items, setItems] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ items: Medicine[] }>('/api/inventory?sort=expiry_date&dir=asc')
      .then((res) => setItems(res.items))
      .catch((err) => onToast('error', err instanceof Error ? err.message : 'Unable to load expiry records.'))
      .finally(() => setLoading(false));
  }, [onToast]);

  const groups = [
    {
      title: 'Expired (Blocked from Issue)',
      desc: 'Quarantine and dispose of these batches immediately. Issuing is disabled system-wide.',
      items: items.filter((m) => m.expiry_status === 'EXPIRED'),
    },
    {
      title: 'Expiring Within 30 Days',
      desc: 'Prioritize rotation (FEFO) or transfer to high-utilization wards.',
      items: items.filter((m) => m.expiry_status === 'EXPIRING_30'),
    },
    {
      title: 'Expiring Within 60 Days',
      desc: 'Monitor upcoming reorder schedules to avoid overstocking.',
      items: items.filter((m) => m.expiry_status === 'EXPIRING_60'),
    },
    {
      title: 'Valid Inventory',
      desc: 'Batches outside the 60-day warning horizon.',
      items: items.filter((m) => m.expiry_status === 'VALID'),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Expiry Management</h1>
        <p className="mt-1 text-sm text-slate-500">
          Automatic classification of expired, 30-day, and 60-day expiring batches.
        </p>
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="h-32 rounded-xl medi-skeleton" />
          <div className="h-32 rounded-xl medi-skeleton" />
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.title} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  {group.title} · <span className="font-mono tabular-nums">{group.items.length}</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{group.desc}</p>
              </div>
            </div>
            {group.items.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">No batches in this expiry window.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/80 text-xs text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5 text-left font-medium">Medicine</th>
                      <th className="px-4 py-2.5 text-left font-medium">Batch</th>
                      <th className="px-4 py-2.5 text-right font-medium">Quantity</th>
                      <th className="px-4 py-2.5 text-left font-medium">Expiry Date</th>
                      <th className="px-4 py-2.5 text-right font-medium">Days Left</th>
                      <th className="px-5 py-2.5 text-left font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {group.items.map((m) => (
                      <tr key={m.medicine_id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 font-medium text-slate-900">{m.medicine_name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{m.batch_number}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {m.quantity} {m.unit}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">{m.expiry_date}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {m.days_to_expiry !== null ? (m.days_to_expiry < 0 ? `${Math.abs(m.days_to_expiry)}d ago` : `${m.days_to_expiry}d`) : '—'}
                        </td>
                        <td className="px-5 py-3">
                          <ExpiryStatusTag status={m.expiry_status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))
      )}
    </div>
  );
}
