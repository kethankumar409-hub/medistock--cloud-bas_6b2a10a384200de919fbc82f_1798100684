import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import type { ActivityLog } from '../types';

export function ActivityLogsPage({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ items: ActivityLog[] }>('/api/logs')
      .then((res) => setLogs(res.items))
      .catch((err) => onToast('error', err instanceof Error ? err.message : 'Unable to load activity logs.'))
      .finally(() => setLoading(false));
  }, [onToast]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Activity Logs</h1>
        <p className="mt-1 text-sm text-slate-500">Audit record of authentication events, stock adjustments, alerts, and admin actions.</p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 text-left font-medium">Log ID</th>
                <th className="px-4 py-3 text-left font-medium">Username</th>
                <th className="px-4 py-3 text-left font-medium">Action</th>
                <th className="px-5 py-3 text-left font-medium">Date / Time (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={4} className="p-5">
                    <div className="h-12 rounded medi-skeleton" />
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-slate-500">
                    No activity recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.log_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">{log.log_id}</td>
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{log.username}</td>
                    <td className="px-4 py-3 text-slate-700">{log.action}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {log.timestamp.slice(0, 19).replace('T', ' ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
