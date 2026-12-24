import { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { apiRequest } from '../api';
import { ExpiryStatusTag, StockStatusTag } from '../components/StatusTag';
import type { AlertEvent, Order, User } from '../types';

interface StoreMedicine {
  medicine_id: string;
  medicine_name: string;
  batch_number: string;
  category: string;
  manufacturer: string;
  quantity: number;
  unit: string;
  unit_price: number;
  expiry_date: string;
  expiry_status: 'VALID' | 'EXPIRING_30' | 'EXPIRING_60' | 'EXPIRED' | 'UNKNOWN';
  stock_status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  description: string;
}

interface StorePageProps {
  user: User;
  categories: string[];
  onOrderPlaced: (order: Order) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function StorePage({ user, categories, onOrderPlaced, onToast }: StorePageProps) {
  const [items, setItems] = useState<StoreMedicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [fulfillmentType, setFulfillmentType] = useState<'Pickup' | 'Delivery'>('Pickup');
  const [phone, setPhone] = useState(user.mobile || '');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (category) params.set('category', category);
      const res = await apiRequest<{ items: StoreMedicine[] }>(`/api/store/medicines?${params.toString()}`);
      setItems(res.items);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load medicine catalog.');
    } finally {
      setLoading(false);
    }
  }, [search, category, onToast]);

  useEffect(() => {
    const t = setTimeout(loadCatalog, 160);
    return () => clearTimeout(t);
  }, [loadCatalog]);

  // Keep a lookup table so cart entries remain accurate even when filtered
  const [knownItems, setKnownItems] = useState<Record<string, StoreMedicine>>({});
  useEffect(() => {
    setKnownItems((prev) => {
      const next = { ...prev };
      for (const m of items) next[m.medicine_id] = m;
      return next;
    });
  }, [items]);

  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([medicineId, qty]) => {
        const med = knownItems[medicineId];
        if (!med) return null;
        return {
          med,
          qty: Math.min(qty, med.quantity),
          lineTotal: Number((med.unit_price * Math.min(qty, med.quantity)).toFixed(2)),
        };
      })
      .filter((row): row is { med: StoreMedicine; qty: number; lineTotal: number } => Boolean(row));
  }, [cart, knownItems]);

  const cartCount = cartLines.reduce((sum, l) => sum + l.qty, 0);
  const cartTotal = cartLines.reduce((sum, l) => sum + l.lineTotal, 0);

  function updateQty(med: StoreMedicine, nextQty: number) {
    setCart((prev) => {
      const clamped = Math.max(0, Math.min(med.quantity, nextQty));
      if (clamped === 0) {
        const copy = { ...prev };
        delete copy[med.medicine_id];
        return copy;
      }
      return { ...prev, [med.medicine_id]: clamped };
    });
  }

  async function placeOrder() {
    if (cartLines.length === 0) {
      onToast('error', 'Add at least one medicine to your cart.');
      return;
    }
    if (fulfillmentType === 'Delivery' && !address.trim()) {
      onToast('error', 'Please enter a delivery address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: Order; alerts: AlertEvent[] }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cartLines.map((l) => ({ medicine_id: l.med.medicine_id, quantity: l.qty })),
          fulfillment_type: fulfillmentType,
          customer_phone: phone.trim(),
          delivery_address: address.trim(),
          notes: notes.trim(),
        }),
      });
      setCart({});
      setAddress('');
      setNotes('');
      onToast(
        'success',
        `Order ${res.order.order_id} confirmed ($${res.order.total_amount.toFixed(2)}). Stock updated automatically.`,
      );
      onOrderPlaced(res.order);
      loadCatalog();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to place order.');
      loadCatalog();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Buy Medicines</h1>
          <p className="mt-1 text-sm text-slate-500">
            Browse verified, non-expired stock available for counter pickup or home delivery.
          </p>
        </div>
        <div className="text-xs font-medium text-slate-600">
          Cart: <span className="font-mono tabular-nums font-semibold text-[#0F5FC2]">{cartCount}</span> items ·{' '}
          <span className="font-mono tabular-nums font-semibold text-slate-900">${cartTotal.toFixed(2)}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Catalog column */}
        <div className="xl:col-span-8 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7 relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search medicine, category, or manufacturer..."
                  className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                />
              </div>
              <div className="sm:col-span-5 flex gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  aria-label="Filter catalog by category"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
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

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-44 rounded-xl medi-skeleton" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No medicines are currently available matching your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {items.map((med) => {
                const inCartQty = cart[med.medicine_id] || 0;
                return (
                  <article
                    key={med.medicine_id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs text-slate-500 truncate">
                            {med.category} · {med.manufacturer || 'Licensed supplier'}
                          </div>
                          <h2 className="mt-1 font-display text-base font-semibold text-slate-900">
                            {med.medicine_name}
                          </h2>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-lg font-semibold tabular-nums text-[#0F5FC2]">
                            ${med.unit_price.toFixed(2)}
                          </div>
                          <div className="text-[11px] text-slate-500">per {med.unit.toLowerCase().replace(/s$/, '')}</div>
                        </div>
                      </div>

                      {med.description && (
                        <p className="mt-2.5 text-xs leading-relaxed text-slate-600 line-clamp-2">
                          {med.description}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="font-mono tabular-nums font-medium text-slate-800">
                          {med.quantity} {med.unit} left
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500">Exp {med.expiry_date}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <StockStatusTag status={med.stock_status} />
                        {med.expiry_status !== 'VALID' && <ExpiryStatusTag status={med.expiry_status} />}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                      {inCartQty === 0 ? (
                        <button
                          type="button"
                          onClick={() => updateQty(med, 1)}
                          className="w-full rounded-lg bg-[#0F5FC2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A4794] transition-colors"
                        >
                          Add to Cart
                        </button>
                      ) : (
                        <>
                          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                            <button
                              type="button"
                              onClick={() => updateQty(med, inCartQty - 1)}
                              className="p-2 text-slate-600 hover:text-slate-900"
                              aria-label={`Decrease ${med.medicine_name} quantity`}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={med.quantity}
                              value={inCartQty}
                              onChange={(e) => updateQty(med, Number(e.target.value) || 0)}
                              aria-label={`${med.medicine_name} quantity`}
                              className="w-12 bg-transparent text-center font-mono text-xs font-semibold tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={inCartQty >= med.quantity}
                              onClick={() => updateQty(med, inCartQty + 1)}
                              className="p-2 text-slate-600 hover:text-slate-900 disabled:opacity-40"
                              aria-label={`Increase ${med.medicine_name} quantity`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#0E8A5C]">
                            ${(med.unit_price * inCartQty).toFixed(2)}
                          </span>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Cart & Checkout Panel */}
        <aside className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 xl:sticky xl:top-20 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-[#0F5FC2]" />
              Your Cart
            </h2>
            {cartLines.length > 0 && (
              <button
                type="button"
                onClick={() => setCart({})}
                className="text-xs font-medium text-slate-500 hover:text-red-600"
              >
                Clear
              </button>
            )}
          </div>

          {cartLines.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Select medicines from the catalog to start your order.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto medi-scroll pr-1">
                {cartLines.map(({ med, qty, lineTotal }) => (
                  <li key={med.medicine_id} className="py-2.5 flex items-start justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{med.medicine_name}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        {qty} × ${med.unit_price.toFixed(2)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                        ${lineTotal.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQty(med, 0)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label={`Remove ${med.medicine_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setFulfillmentType('Pickup')}
                    className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                      fulfillmentType === 'Pickup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Counter Pickup
                  </button>
                  <button
                    type="button"
                    onClick={() => setFulfillmentType('Delivery')}
                    className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                      fulfillmentType === 'Delivery' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Home Delivery
                  </button>
                </div>

                <div>
                  <label htmlFor="ord-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Contact Phone
                  </label>
                  <input
                    id="ord-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (555) 000-0000"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-[#0F5FC2] focus:outline-none"
                  />
                </div>

                {fulfillmentType === 'Delivery' && (
                  <div>
                    <label htmlFor="ord-addr" className="block text-xs font-medium text-slate-700 mb-1">
                      Delivery Address *
                    </label>
                    <textarea
                      id="ord-addr"
                      rows={2}
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Street address, apartment, city, postal code"
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-[#0F5FC2] focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="ord-notes" className="block text-xs font-medium text-slate-700 mb-1">
                    Order Notes (optional)
                  </label>
                  <input
                    id="ord-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Prescription ref or instructions"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-[#0F5FC2] focus:outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">Order Total</span>
                <span className="font-mono text-xl font-bold tabular-nums text-slate-900">
                  ${cartTotal.toFixed(2)}
                </span>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={placeOrder}
                className="w-full rounded-lg bg-[#0E8A5C] py-2.5 text-sm font-semibold text-white hover:bg-[#0b714b] transition-colors disabled:opacity-60"
              >
                {submitting ? 'Placing Order...' : 'Place Order'}
              </button>
              <p className="text-[11px] text-slate-500 text-center">
                Totals and stock availability are verified on the server upon checkout.
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
