import { useEffect, useState } from 'react';
import { apiRequest, downloadCsv } from '../api';
import { CategoryBarChart, MonthlyMovementChart, StockDoughnutChart } from '../components/ChartWidgets';
import { ExpiryStatusTag, StockStatusTag } from '../components/StatusTag';
import type { DashboardData, PageRoute } from '../types';

interface DashboardPageProps {
  onNavigate: (route: PageRoute) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function DashboardPage({ onNavigate, onToast }: DashboardPageProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<DashboardData>('/api/dashboard')
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleExport() {
    try {
      await downloadCsv('/api/reports/export?type=inventory', 'medistock_inventory_report.csv');
      onToast('success', 'Inventory CSV report downloaded.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Export failed.');
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl medi-skeleton" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 h-72 rounded-xl medi-skeleton" />
          <div className="lg:col-span-8 h-72 rounded-xl medi-skeleton" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error || 'Dashboard metrics are unavailable.'}
      </div>
    );
  }

  const kpiCards = [
    { label: 'Total Medicines', value: data.kpis.total_medicines, tone: 'text-[#0F5FC2]' },
    { label: 'Total Available Stock', value: data.kpis.total_available_stock, tone: 'text-[#0E8A5C]' },
    { label: 'Low Stock', value: data.kpis.low_stock, tone: 'text-amber-700' },
    { label: 'Out-of-Stock', value: data.kpis.out_of_stock, tone: 'text-red-700' },
    { label: 'Expiring Soon', value: data.kpis.expiring, tone: 'text-amber-700' },
    { label: 'Expired', value: data.kpis.expired, tone: 'text-red-700' },
    { label: 'Total Categories', value: data.kpis.total_categories, tone: 'text-[#0F5FC2]' },
    { label: 'Registered Users', value: data.kpis.registered_users, tone: 'text-[#0E8A5C]' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Inventory Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Real-time stock quantities, expiry windows, and automated alert activity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('stock-monitoring')}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Adjust Stock
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* 8 Live KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpiCards.map((card) => (
          <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-medium text-slate-500">{card.label}</div>
            <div className={`mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums ${card.tone}`}>
              {card.value.toLocaleString()}
            </div>
          </div>
        ))}
      </div>

      {/* Chart.js Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Stock Health Overview
          </h2>
          <StockDoughnutChart
            inStock={data.stock_distribution.in_stock}
            lowStock={data.stock_distribution.low_stock}
            outOfStock={data.stock_distribution.out_of_stock}
          />
        </div>
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Monthly Stock Movement
          </h2>
          <MonthlyMovementChart
            labels={data.monthly_movement.labels}
            stockIn={data.monthly_movement.stock_in}
            stockOut={data.monthly_movement.stock_out}
          />
        </div>
      </div>

      {/* Alerts & Expiry Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-display text-sm font-semibold text-slate-900">Low &amp; Out-of-Stock Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-semibold text-[#0F5FC2] hover:underline"
            >
              View all
            </button>
          </div>
          {data.low_alerts.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">All medicines are stocked above minimum thresholds.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/80 text-xs text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5 text-left font-medium">Medicine</th>
                    <th className="px-4 py-2.5 text-right font-medium">Qty / Min</th>
                    <th className="px-5 py-2.5 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.low_alerts.map((m) => (
                    <tr key={m.medicine_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{m.medicine_name}</div>
                        <div className="text-xs text-slate-500 font-mono">{m.batch_number}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {m.quantity} / {m.threshold}
                      </td>
                      <td className="px-5 py-3">
                        <StockStatusTag status={m.stock_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="xl:col-span-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-display text-sm font-semibold text-slate-900">Expiry Notifications</h2>
            <button
              type="button"
              onClick={() => onNavigate('expiry-management')}
              className="text-xs font-semibold text-[#0F5FC2] hover:underline"
            >
              Manage
            </button>
          </div>
          {data.expiry_alerts.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No expired or near-expiry batches detected.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/80 text-xs text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5 text-left font-medium">Medicine</th>
                    <th className="px-4 py-2.5 text-left font-medium">Expiry</th>
                    <th className="px-5 py-2.5 text-left font-medium">Window</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.expiry_alerts.map((m) => (
                    <tr key={m.medicine_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{m.medicine_name}</div>
                        <div className="text-xs text-slate-500 font-mono">{m.batch_number}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">{m.expiry_date}</td>
                      <td className="px-5 py-3">
                        <ExpiryStatusTag status={m.expiry_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Category Volume + Recent Updates */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Available Units by Category
          </h2>
          <CategoryBarChart data={data.category_totals} />
        </div>
        <div className="xl:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-display text-sm font-semibold text-slate-900">Recent Stock Updates</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#0F5FC2] hover:underline"
            >
              Open reports
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/80 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 text-left font-medium">Medicine</th>
                  <th className="px-4 py-2.5 text-left font-medium">Type</th>
                  <th className="px-4 py-2.5 text-right font-medium">Change</th>
                  <th className="px-4 py-2.5 text-right font-medium">Balance</th>
                  <th className="px-5 py-2.5 text-left font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_transactions.map((t) => (
                  <tr key={t.transaction_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-medium text-slate-900">{t.medicine_name}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{t.transaction_type}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${
                        t.quantity_changed >= 0 ? 'text-[#0E8A5C]' : 'text-[#0F5FC2]'
                      }`}
                    >
                      {t.quantity_changed >= 0 ? `+${t.quantity_changed}` : t.quantity_changed}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">{t.new_quantity}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-500">{t.user_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
