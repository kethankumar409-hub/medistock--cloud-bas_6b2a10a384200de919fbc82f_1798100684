import { useCallback, useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { apiRequest } from '../api';
import { StockStatusTag } from '../components/StatusTag';
import type { AlertEvent, Medicine } from '../types';

export function AlertsPage({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [topic, setTopic] = useState('MediStock_LowStock_Alerts');
  const [active, setActive] = useState<Medicine[]>([]);
  const [history, setHistory] = useState<AlertEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ topic: string; active: Medicine[]; history: AlertEvent[] }>('/api/alerts');
      setTopic(res.topic);
      setActive(res.active);
      setHistory(res.history);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load alerts.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function sendManualAlert(med: Medicine) {
    setBusyId(med.medicine_id);
    try {
      await apiRequest(`/api/alerts/${med.medicine_id}/notify`, { method: 'POST' });
      onToast('success', `SNS notification sent for ${med.medicine_name}.`);
      load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to dispatch alert.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Low Stock Alerts</h1>
        <p className="mt-1 text-sm text-slate-500">
          Amazon SNS topic <span className="font-mono text-slate-800">{topic}</span> · Duplicate alerts prevented using the <span className="font-mono">alert_sent</span> flag.
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Active Low &amp; Out-of-Stock Items ({active.length})
          </h2>
        </div>
        {loading ? (
          <div className="p-5">
            <div className="h-24 rounded-lg medi-skeleton" />
          </div>
        ) : active.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No medicines are currently at or below threshold.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/80 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 text-left font-medium">Medicine</th>
                  <th className="px-4 py-2.5 text-left font-medium">Batch</th>
                  <th className="px-4 py-2.5 text-right font-medium">Available / Min</th>
                  <th className="px-4 py-2.5 text-left font-medium">Severity</th>
                  <th className="px-4 py-2.5 text-left font-medium">Alert Flag</th>
                  <th className="px-5 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {active.map((m) => (
                  <tr key={m.medicine_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">{m.medicine_name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{m.batch_number}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {m.quantity} / {m.threshold} {m.unit}
                    </td>
                    <td className="px-4 py-3">
                      <StockStatusTag status={m.stock_status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {m.alert_sent ? 'Sent (deduplicated)' : 'Pending'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        disabled={busyId === m.medicine_id}
                        onClick={() => sendManualAlert(m)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F5FC2] hover:bg-[#EAF2FD] disabled:opacity-50"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        Send Alert
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-display text-sm font-semibold text-slate-900">SNS Notification Log</h2>
        </div>
        {history.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No SNS alerts published yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/80 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 text-left font-medium">Alert ID</th>
                  <th className="px-4 py-2.5 text-left font-medium">Subject</th>
                  <th className="px-4 py-2.5 text-left font-medium">Recipient</th>
                  <th className="px-4 py-2.5 text-right font-medium">Qty / Min</th>
                  <th className="px-5 py-2.5 text-left font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.alert_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">{h.alert_id}</td>
                    <td className="px-4 py-3 text-slate-800">{h.subject}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{h.recipient}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-700">
                      {h.quantity} / {h.threshold}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">
                      {h.timestamp.slice(0, 16).replace('T', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
