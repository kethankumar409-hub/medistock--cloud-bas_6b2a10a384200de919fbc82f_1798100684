import { useEffect, useState } from 'react';
import { Bell, Database, Server } from 'lucide-react';
import { apiRequest } from '../api';
import { ConnectionTag } from '../components/StatusTag';
import type { AwsStatusData } from '../types';

export function AwsStatusPage({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [status, setStatus] = useState<AwsStatusData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<AwsStatusData>('/api/aws-status')
      .then((res) => setStatus(res))
      .catch((err) => onToast('error', err instanceof Error ? err.message : 'Unable to check cloud status.'))
      .finally(() => setLoading(false));
  }, [onToast]);

  if (loading || !status) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-44 rounded-xl medi-skeleton" />
        <div className="h-44 rounded-xl medi-skeleton" />
        <div className="h-44 rounded-xl medi-skeleton" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">AWS Cloud Status</h1>
        <p className="mt-1 text-sm text-slate-500">
          Runtime mode:{' '}
          <strong className="text-slate-900">
            {status.mode === 'mock' ? 'Local Mock Preview (USE_MOCK_DB=true)' : 'AWS Production (USE_MOCK_DB=false)'}
          </strong>{' '}
          · Region {status.region}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900 font-display font-semibold text-sm">
              <Server className="h-4 w-4 text-[#0F5FC2]" />
              Amazon EC2
            </div>
            <ConnectionTag connected={status.ec2.connected} />
          </div>
          <dl className="space-y-1.5 text-xs text-slate-600">
            <div>
              <dt className="inline text-slate-400">Host: </dt>
              <dd className="inline font-mono text-slate-700">{status.ec2.host}</dd>
            </div>
            <div>
              <dt className="inline text-slate-400">Auth: </dt>
              <dd className="inline text-slate-700">{status.ec2.auth_mode}</dd>
            </div>
            <div>
              <dt className="inline text-slate-400">Runtime: </dt>
              <dd className="inline text-slate-700">{status.ec2.runtime}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900 font-display font-semibold text-sm">
              <Database className="h-4 w-4 text-[#0F5FC2]" />
              Amazon DynamoDB
            </div>
            <ConnectionTag connected={status.dynamodb.connected} />
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{status.dynamodb.detail}</p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900 font-display font-semibold text-sm">
              <Bell className="h-4 w-4 text-[#0F5FC2]" />
              Amazon SNS
            </div>
            <ConnectionTag connected={status.sns.connected} />
          </div>
          <div className="text-xs text-slate-600 space-y-1">
            <div>
              Topic: <span className="font-mono text-slate-800">{status.sns.topic}</span>
            </div>
            <div>
              Alerts Recorded: <span className="font-mono tabular-nums text-slate-800">{status.sns.alerts_sent}</span>
            </div>
            <p className="text-slate-500 pt-1">{status.sns.detail}</p>
          </div>
        </section>
      </div>

      {/* Table Schema Overview */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-display text-sm font-semibold text-slate-900">DynamoDB Table Schemas</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2.5 text-left font-medium">Table Name</th>
                <th className="px-4 py-2.5 text-left font-medium">Partition Key</th>
                <th className="px-5 py-2.5 text-right font-medium">Active Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {status.dynamodb.tables.map((t) => (
                <tr key={t.name}>
                  <td className="px-5 py-3 font-mono text-xs font-medium text-slate-900">{t.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{t.pk}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">{t.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
