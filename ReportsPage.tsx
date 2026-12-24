import { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api';
import type { Medicine, StockTransaction } from '../types';

type ReportType = 'inventory' | 'low_stock' | 'expired' | 'near_expiry' | 'transactions' | 'monthly';

export function ReportsPage({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [reportType, setReportType] = useState<ReportType>('inventory');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Array<Medicine | StockTransaction>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ type: reportType });
      if (dateFrom) params.set('from', dateFrom);
      if (dateTo) params.set('to', dateTo);
      if (search.trim()) params.set('q', search.trim());
      const res = await apiRequest<{ rows: Array<Medicine | StockTransaction> }>(`/api/reports?${params.toString()}`);
      setRows(res.rows);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to generate report.');
    } finally {
      setLoading(false);
    }
  }, [reportType, dateFrom, dateTo, search, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleExport() {
    try {
      const params = new URLSearchParams({ type: reportType });
      if (dateFrom) params.set('from', dateFrom);
      if (dateTo) params.set('to', dateTo);
      if (search.trim()) params.set('q', search.trim());
      await downloadCsv(`/api/reports/export?${params.toString()}`, `medistock_${reportType}_report.csv`);
      onToast('success', 'CSV report downloaded.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'CSV export failed.');
    }
  }

  const isTxnReport = reportType === 'transactions' || reportType === 'monthly';

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Reports and Analytics</h1>
          <p className="mt-1 text-sm text-slate-500">
            Generate filtered inventory, expiry, and transaction movement reports for export or printing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5FC2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0A4794]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label htmlFor="rep-type" className="block text-xs font-medium text-slate-600 mb-1">
              Report Type
            </label>
            <select
              id="rep-type"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            >
              <option value="inventory">Full Inventory</option>
              <option value="low_stock">Low &amp; Out-of-Stock</option>
              <option value="expired">Expired Medicines</option>
              <option value="near_expiry">Near-Expiry (30/60 Days)</option>
              <option value="transactions">Stock Transactions</option>
              <option value="monthly">Monthly Movement</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label htmlFor="rep-search" className="block text-xs font-medium text-slate-600 mb-1">
              Search
            </label>
            <input
              id="rep-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Medicine or batch/ID..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="rep-from" className="block text-xs font-medium text-slate-600 mb-1">
              From Date
            </label>
            <input
              id="rep-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="rep-to" className="block text-xs font-medium text-slate-600 mb-1">
              To Date
            </label>
            <input
              id="rep-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Report Table */}
      <div className="print-card rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900 capitalize">
            {reportType.replace('_', ' ')} Report
          </h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">{rows.length} rows</span>
        </div>
        <div className="overflow-x-auto">
          {isTxnReport ? (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 text-left font-medium">Transaction ID</th>
                  <th className="px-4 py-2.5 text-left font-medium">Medicine</th>
                  <th className="px-4 py-2.5 text-left font-medium">Type</th>
                  <th className="px-4 py-2.5 text-right font-medium">Changed</th>
                  <th className="px-4 py-2.5 text-right font-medium">Prev → New</th>
                  <th className="px-5 py-2.5 text-left font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="p-5">
                      <div className="h-10 rounded medi-skeleton" />
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      No transactions matched your filters.
                    </td>
                  </tr>
                ) : (
                  (rows as StockTransaction[]).map((t) => (
                    <tr key={t.transaction_id}>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">{t.transaction_id}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{t.medicine_name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{t.transaction_type}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {t.quantity_changed >= 0 ? `+${t.quantity_changed}` : t.quantity_changed}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-600">
                        {t.previous_quantity} → {t.new_quantity}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">
                        {t.timestamp.slice(0, 16).replace('T', ' ')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 text-left font-medium">ID</th>
                  <th className="px-4 py-2.5 text-left font-medium">Medicine</th>
                  <th className="px-4 py-2.5 text-left font-medium">Batch</th>
                  <th className="px-4 py-2.5 text-left font-medium">Category</th>
                  <th className="px-4 py-2.5 text-right font-medium">Quantity</th>
                  <th className="px-4 py-2.5 text-left font-medium">Expiry</th>
                  <th className="px-5 py-2.5 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="p-5">
                      <div className="h-10 rounded medi-skeleton" />
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500">
                      No medicines matched your filters.
                    </td>
                  </tr>
                ) : (
                  (rows as Medicine[]).map((m) => (
                    <tr key={m.medicine_id}>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">{m.medicine_id}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{m.medicine_name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{m.batch_number}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{m.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {m.quantity} {m.unit}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{m.expiry_date}</td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {m.stock_status.replace(/_/g, ' ')} · {m.expiry_status.replace(/_/g, ' ')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
