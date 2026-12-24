import { useCallback, useEffect, useMemo, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { apiRequest } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import type { Order, OrderStatus, User } from '../types';

const STATUS_TABS: Array<'All' | OrderStatus> = [
  'All',
  'Confirmed',
  'Packed',
  'Ready for Pickup',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

function OrderStatusTag({ status }: { status: OrderStatus }) {
  if (status === 'Delivered') {
    return (
      <span className="inline-flex items-center rounded-md bg-[#E6F6EF] px-2.5 py-0.5 text-xs font-semibold text-[#0E8A5C] whitespace-nowrap">
        Delivered
      </span>
    );
  }
  if (status === 'Ready for Pickup' || status === 'Out for Delivery') {
    return (
      <span className="inline-flex items-center rounded-md bg-[#EAF2FD] px-2.5 py-0.5 text-xs font-semibold text-[#0F5FC2] whitespace-nowrap">
        {status}
      </span>
    );
  }
  if (status === 'Cancelled') {
    return (
      <span className="inline-flex items-center rounded-md bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        Cancelled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap">
      {status}
    </span>
  );
}

interface OrdersPageProps {
  user: User;
  onGoToStore: () => void;
  onTrackOrder: (orderId: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function OrdersPage({ user, onGoToStore, onTrackOrder, onToast }: OrdersPageProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [search, setSearch] = useState('');
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const isStaff = user.role === 'Admin' || user.role === 'Pharmacy Staff';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: Order[] }>('/api/orders');
      setOrders(res.items);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (
        q &&
        !o.order_id.toLowerCase().includes(q) &&
        !o.customer_name.toLowerCase().includes(q) &&
        !o.items.some((it) => it.medicine_name.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  const stats = useMemo(() => {
    const active = orders.filter((o) => ['Confirmed', 'Packed', 'Ready for Pickup', 'Out for Delivery'].includes(o.status)).length;
    const delivered = orders.filter((o) => o.status === 'Delivered').length;
    const totalValue = orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((acc, o) => acc + o.total_amount, 0);
    return { total: orders.length, active, delivered, totalValue };
  }, [orders]);

  async function updateStatus(orderId: string, nextStatus: OrderStatus) {
    setBusyId(orderId);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setOrders((prev) => prev.map((o) => (o.order_id === orderId ? res.order : o)));
      onToast(
        'success',
        nextStatus === 'Cancelled'
          ? `Order ${orderId} cancelled and items restocked automatically.`
          : `Order ${orderId} marked as ${nextStatus}.`,
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update order status.');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmCustomerCancel() {
    if (!cancelTarget) return;
    setBusyId(cancelTarget.order_id);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${cancelTarget.order_id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Cancelled by customer from My Orders page.' }),
      });
      setOrders((prev) => prev.map((o) => (o.order_id === cancelTarget.order_id ? res.order : o)));
      onToast('info', `Order ${cancelTarget.order_id} cancelled and stock restored.`);
      setCancelTarget(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {isStaff ? 'Customer Orders' : 'My Orders'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isStaff
              ? 'Manage incoming customer purchases, fulfillment tracking, and cancellations.'
              : 'Review your medicine orders, receipts, and live tracking status.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToStore}
          className="rounded-lg bg-[#0F5FC2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A4794] transition-colors whitespace-nowrap"
        >
          Buy Medicines
        </button>
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Orders</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0F5FC2]">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">In Progress</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700">{stats.active}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Delivered / Collected</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0E8A5C]">{stats.delivered}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">{isStaff ? 'Active Order Revenue' : 'Total Spend'}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            ${stats.totalValue.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Search & Status Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order ID, medicine, or customer..."
            className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-[#0F5FC2] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="h-36 rounded-xl medi-skeleton" />
          <div className="h-36 rounded-xl medi-skeleton" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm text-slate-500">
            {orders.length === 0
              ? 'No medicine orders have been placed yet.'
              : 'No orders match the current filter.'}
          </p>
          <button
            type="button"
            onClick={orders.length === 0 ? onGoToStore : () => { setStatusFilter('All'); setSearch(''); }}
            className="mt-3 rounded-lg bg-[#0F5FC2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A4794]"
          >
            {orders.length === 0 ? 'Browse Medicines' : 'Clear Filters'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => (
            <section key={order.order_id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-slate-900">{order.order_id}</span>
                    <OrderStatusTag status={order.status} />
                    <span className="text-xs text-slate-500">
                      {order.created_at.slice(0, 16).replace('T', ' ')} UTC
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    {order.customer_name} · {order.fulfillment_type} · {order.estimated_ready}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="text-right mr-1">
                    <div className="text-[11px] text-slate-500">Total</div>
                    <div className="font-mono text-base font-bold tabular-nums text-slate-900">
                      ${order.total_amount.toFixed(2)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTrackOrder(order.order_id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F5FC2]/30 bg-[#EAF2FD] px-3 py-1.5 text-xs font-semibold text-[#0F5FC2] hover:bg-[#dbeafe] whitespace-nowrap"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Track Order
                  </button>
                  {!isStaff && order.status === 'Confirmed' && (
                    <button
                      type="button"
                      disabled={busyId === order.order_id}
                      onClick={() => setCancelTarget(order)}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  )}
                  {isStaff && (
                    <select
                      disabled={busyId === order.order_id || order.status === 'Cancelled'}
                      value={order.status}
                      onChange={(e) => updateStatus(order.order_id, e.target.value as OrderStatus)}
                      aria-label={`Update status for ${order.order_id}`}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      <option value="Confirmed">Confirmed</option>
                      <option value="Packed">Packed</option>
                      <option value="Ready for Pickup">Ready for Pickup</option>
                      <option value="Out for Delivery">Out for Delivery</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-5 py-2 text-left font-medium">Medicine</th>
                      <th className="px-4 py-2 text-left font-medium">Batch</th>
                      <th className="px-4 py-2 text-right font-medium">Unit Price</th>
                      <th className="px-4 py-2 text-right font-medium">Qty</th>
                      <th className="px-5 py-2 text-right font-medium">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {order.items.map((item) => (
                      <tr key={`${order.order_id}-${item.medicine_id}`}>
                        <td className="px-5 py-2.5 font-medium text-slate-900">{item.medicine_name}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{item.batch_number}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-600">
                          ${item.unit_price.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-800">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                          ${item.line_total.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel Order"
        description={`Cancel order ${cancelTarget?.order_id ?? ''}? Reserved medicines will be returned to pharmacy inventory.`}
        confirmLabel="Cancel Order"
        destructive
        busy={Boolean(cancelTarget && busyId === cancelTarget.order_id)}
        onConfirm={confirmCustomerCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
