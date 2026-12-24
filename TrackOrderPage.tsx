import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Clock, PackageCheck, Search, Truck, XCircle } from 'lucide-react';
import { apiRequest } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import type { Order, OrderStatus, User } from '../types';

const PICKUP_STEPS: OrderStatus[] = ['Confirmed', 'Packed', 'Ready for Pickup', 'Delivered'];
const DELIVERY_STEPS: OrderStatus[] = ['Confirmed', 'Packed', 'Out for Delivery', 'Delivered'];

const ALL_STATUSES: OrderStatus[] = [
  'Confirmed',
  'Packed',
  'Ready for Pickup',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

function StatusBadge({ status }: { status: OrderStatus }) {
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

interface TrackOrderPageProps {
  user: User;
  initialOrderId?: string;
  onBackToOrders: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function TrackOrderPage({
  user,
  initialOrderId = '',
  onBackToOrders,
  onToast,
}: TrackOrderPageProps) {
  const isStaff = user.role === 'Admin' || user.role === 'Pharmacy Staff';
  const [queryId, setQueryId] = useState(initialOrderId);
  const [order, setOrder] = useState<Order | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Staff tracking update controls
  const [nextStatus, setNextStatus] = useState<OrderStatus>('Confirmed');
  const [statusNote, setStatusNote] = useState('');
  const [updating, setUpdating] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const lookupOrder = useCallback(async (orderId: string) => {
    const clean = orderId.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${encodeURIComponent(clean)}/track`);
      setOrder(res.order);
      setNextStatus(res.order.status);
    } catch (err) {
      setOrder(null);
      setError(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    apiRequest<{ items: Order[] }>('/api/orders')
      .then((res) => {
        setRecentOrders(res.items.slice(0, 6));
        if (!initialOrderId && res.items.length > 0) {
          setQueryId(res.items[0].order_id);
          lookupOrder(res.items[0].order_id);
        }
      })
      .catch(() => {
        // leave empty if unavailable
      });
  }, [initialOrderId, lookupOrder]);

  useEffect(() => {
    if (initialOrderId) {
      setQueryId(initialOrderId);
      lookupOrder(initialOrderId);
    }
  }, [initialOrderId, lookupOrder]);

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    lookupOrder(queryId);
  }

  async function handleStaffUpdate(e: FormEvent) {
    e.preventDefault();
    if (!order) return;
    setUpdating(true);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${order.order_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, note: statusNote.trim() }),
      });
      setOrder(res.order);
      setStatusNote('');
      setRecentOrders((prev) => prev.map((o) => (o.order_id === res.order.order_id ? res.order : o)));
      onToast(
        'success',
        nextStatus === 'Cancelled'
          ? `Order ${res.order.order_id} cancelled and stock restored.`
          : `Tracking updated: ${res.order.order_id} is now ${nextStatus}.`,
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update tracking.');
    } finally {
      setUpdating(false);
    }
  }

  async function handleCustomerCancel() {
    if (!order) return;
    setUpdating(true);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${order.order_id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Cancelled by customer from Track Order page.' }),
      });
      setOrder(res.order);
      setConfirmCancel(false);
      setRecentOrders((prev) => prev.map((o) => (o.order_id === res.order.order_id ? res.order : o)));
      onToast('info', `Order ${res.order.order_id} cancelled and reserved stock returned.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setUpdating(false);
    }
  }

  const steps = order?.fulfillment_type === 'Delivery' ? DELIVERY_STEPS : PICKUP_STEPS;
  const activeStepIndex = order
    ? order.status === 'Cancelled'
      ? -1
      : steps.indexOf(order.status)
    : -1;

  const canSelfCancel =
    order && !isStaff && order.status === 'Confirmed';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToOrders}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5FC2] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {isStaff ? 'Customer Orders' : 'My Orders'}
          </button>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Track Order</h1>
          <p className="mt-1 text-sm text-slate-500">
            Enter your Order ID to view live fulfillment milestones, courier updates, and receipt details.
          </p>
        </div>
      </div>

      {/* Order ID Search Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              required
              value={queryId}
              onChange={(e) => setQueryId(e.target.value)}
              placeholder="Enter Order ID (e.g., ORD-1001)"
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm font-mono uppercase focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-[#0F5FC2] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? 'Searching...' : 'Track Order'}
          </button>
        </form>

        {recentOrders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Recent orders:</span>
            {recentOrders.map((ro) => (
              <button
                key={ro.order_id}
                type="button"
                onClick={() => {
                  setQueryId(ro.order_id);
                  lookupOrder(ro.order_id);
                }}
                className={`rounded-md border px-2.5 py-1 font-mono transition-colors ${
                  order?.order_id === ro.order_id
                    ? 'border-[#0F5FC2] bg-[#EAF2FD] text-[#0F5FC2] font-semibold'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {ro.order_id}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      {loading && <div className="h-64 rounded-xl medi-skeleton" />}

      {!loading && order && (
        <div className="space-y-5">
          {/* Visual Progress Stepper */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-lg font-bold text-slate-900 font-mono">{order.order_id}</h2>
                  <StatusBadge status={order.status} />
                </div>
                <p className="mt-1 text-sm text-slate-600">{order.estimated_ready}</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="text-xs text-slate-500">Order Total</div>
                  <div className="font-mono text-xl font-bold tabular-nums text-slate-900">
                    ${order.total_amount.toFixed(2)}
                  </div>
                </div>
                {canSelfCancel && (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    className="rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    Cancel Order
                  </button>
                )}
              </div>
            </div>

            {order.status === 'Cancelled' ? (
              <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <XCircle className="h-5 w-5 shrink-0" />
                <span>This order was cancelled and any reserved medicines have been returned to stock.</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {steps.map((step, idx) => {
                  const done = idx <= activeStepIndex;
                  const current = idx === activeStepIndex;
                  const Icon =
                    step === 'Confirmed'
                      ? Clock
                      : step === 'Packed'
                        ? PackageCheck
                        : step === 'Out for Delivery'
                          ? Truck
                          : CheckCircle2;
                  return (
                    <div key={step} className="flex flex-col gap-2">
                      <div className={`h-1.5 w-full rounded-full ${done ? 'bg-[#0E8A5C]' : 'bg-slate-200'}`} />
                      <div className="flex items-center gap-2">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            current ? 'text-[#0F5FC2]' : done ? 'text-[#0E8A5C]' : 'text-slate-400'
                          }`}
                        />
                        <span
                          className={`text-xs font-semibold ${
                            current ? 'text-[#0F5FC2]' : done ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {step}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Fulfillment details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-4 text-xs">
              <div>
                <div className="text-slate-500">Customer</div>
                <div className="mt-0.5 font-medium text-slate-900">{order.customer_name}</div>
                <div className="text-slate-600">{order.customer_email}</div>
              </div>
              <div>
                <div className="text-slate-500">Fulfillment Method</div>
                <div className="mt-0.5 font-medium text-slate-900">{order.fulfillment_type}</div>
                <div className="text-slate-600">{order.delivery_address}</div>
              </div>
              <div>
                <div className="text-slate-500">Contact Phone</div>
                <div className="mt-0.5 font-mono text-slate-900">{order.customer_phone || '—'}</div>
                {order.notes && <div className="mt-1 text-slate-600">Note: {order.notes}</div>}
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Tracking Event Timeline */}
            <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">Tracking Updates</h3>
              <ol className="space-y-4">
                {[...order.tracking_history].reverse().map((ev, i) => (
                  <li key={`${ev.timestamp}-${i}`} className="flex gap-3">
                    <div className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#0F5FC2]" />
                    <div className="min-w-0 flex-1 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{ev.status}</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {ev.timestamp.slice(0, 16).replace('T', ' ')} UTC
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{ev.note}</p>
                      <div className="mt-1 text-[11px] text-slate-400">Updated by {ev.updated_by}</div>
                    </div>
                  </li>
                ))}
              </ol>

              {isStaff && order.status !== 'Cancelled' && (
                <form onSubmit={handleStaffUpdate} className="mt-5 border-t border-slate-200 pt-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-800">Post Fulfillment Update</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                      aria-label="New tracking status"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
                    >
                      {ALL_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder="Optional tracking note (e.g., Ready at Counter A)"
                      className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-[#0F5FC2] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={updating}
                    className="rounded-lg bg-[#0F5FC2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A4794] disabled:opacity-60"
                  >
                    {updating ? 'Updating...' : 'Update Tracking Status'}
                  </button>
                </form>
              )}
            </section>

            {/* Itemized Receipt */}
            <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="font-display text-sm font-semibold text-slate-900">Order Items</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5 text-left font-medium">Medicine</th>
                      <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                      <th className="px-5 py-2.5 text-right font-medium">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {order.items.map((item) => (
                      <tr key={item.medicine_id}>
                        <td className="px-5 py-3">
                          <div className="font-medium text-slate-900">{item.medicine_name}</div>
                          <div className="text-xs text-slate-500 font-mono">
                            {item.batch_number} · ${item.unit_price.toFixed(2)} / unit
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                          ${item.line_total.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50/70 border-t border-slate-200">
                    <tr>
                      <td colSpan={2} className="px-5 py-3 text-right text-xs font-semibold text-slate-700">
                        Total Paid / Due
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-sm font-bold tabular-nums text-slate-900">
                        ${order.total_amount.toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmCancel}
        title="Cancel Medicine Order"
        description={`Cancel order ${order?.order_id ?? ''}? Your reserved medicines will be returned to pharmacy inventory immediately.`}
        confirmLabel="Cancel Order"
        destructive
        busy={updating}
        onConfirm={handleCustomerCancel}
        onCancel={() => setConfirmCancel(false)}
      />
    </div>
  );
}
