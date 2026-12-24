import { useState, type FormEvent } from 'react';
import { apiRequest } from '../api';
import type { AlertEvent, Medicine } from '../types';

interface MedicineFormPageProps {
  categories: string[];
  units: string[];
  editing: Medicine | null;
  onSaved: () => void;
  onCancel: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function MedicineFormPage({
  categories,
  units,
  editing,
  onSaved,
  onCancel,
  onToast,
}: MedicineFormPageProps) {
  const [medicineName, setMedicineName] = useState(editing?.medicine_name ?? '');
  const [batchNumber, setBatchNumber] = useState(editing?.batch_number ?? '');
  const [category, setCategory] = useState(editing?.category ?? categories[0] ?? 'Antibiotics');
  const [manufacturer, setManufacturer] = useState(editing?.manufacturer ?? '');
  const [quantity, setQuantity] = useState(String(editing?.quantity ?? 50));
  const [unit, setUnit] = useState(editing?.unit ?? units[0] ?? 'Tablets');
  const [unitPrice, setUnitPrice] = useState(String(editing?.unit_price ?? '1.00'));
  const [threshold, setThreshold] = useState(String(editing?.threshold ?? 25));
  const [mfgDate, setMfgDate] = useState(editing?.manufacturing_date ?? '');
  const [expiryDate, setExpiryDate] = useState(editing?.expiry_date ?? '');
  const [supplierName, setSupplierName] = useState(editing?.supplier_name ?? '');
  const [supplierContact, setSupplierContact] = useState(editing?.supplier_contact ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/inventory/${editing.medicine_id}`, {
          method: 'PUT',
          body: JSON.stringify({
            medicine_name: medicineName,
            batch_number: batchNumber,
            category,
            manufacturer,
            unit,
            unit_price: Number(unitPrice),
            threshold: Number(threshold),
            manufacturing_date: mfgDate,
            expiry_date: expiryDate,
            supplier_name: supplierName,
            supplier_contact: supplierContact,
            description,
          }),
        });
        onToast('success', `Updated ${medicineName}.`);
      } else {
        const res = await apiRequest<{ item: Medicine; alert: AlertEvent | null }>('/api/inventory', {
          method: 'POST',
          body: JSON.stringify({
            medicine_name: medicineName,
            batch_number: batchNumber,
            category,
            manufacturer,
            quantity: Number(quantity),
            unit,
            unit_price: Number(unitPrice),
            threshold: Number(threshold),
            manufacturing_date: mfgDate,
            expiry_date: expiryDate,
            supplier_name: supplierName,
            supplier_contact: supplierContact,
            description,
          }),
        });
        onToast(
          res.alert ? 'info' : 'success',
          res.alert
            ? `Added ${res.item.medicine_name} (${res.item.medicine_id}). Low-stock SNS alert sent.`
            : `Added ${res.item.medicine_name} (${res.item.medicine_id}) to inventory.`,
        );
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save medicine.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          {editing ? `Edit Medicine (${editing.medicine_id})` : 'Add Medicine'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {editing
            ? 'Update batch metadata, supplier details, or low-stock alert threshold.'
            : 'Medicine ID is auto-generated on save. Low-stock items trigger an SNS alert automatically.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="med-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Medicine Name *
            </label>
            <input
              id="med-name"
              required
              value={medicineName}
              onChange={(e) => setMedicineName(e.target.value)}
              placeholder="e.g., Azithromycin 500mg"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
            />
          </div>
          <div>
            <label htmlFor="med-batch" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Batch Number *
            </label>
            <input
              id="med-batch"
              required
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="e.g., AZM-2026-091"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
            />
          </div>
          <div>
            <label htmlFor="med-cat" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Category *
            </label>
            <select
              id="med-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="med-mfg" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Manufacturer
            </label>
            <input
              id="med-mfg"
              value={manufacturer}
              onChange={(e) => setManufacturer(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 border-t border-slate-100 pt-5">
          {!editing && (
            <div>
              <label htmlFor="med-qty" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Initial Quantity *
              </label>
              <input
                id="med-qty"
                type="number"
                min={0}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-[#0F5FC2] focus:outline-none"
              />
            </div>
          )}
          <div>
            <label htmlFor="med-unit" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Unit
            </label>
            <select
              id="med-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            >
              {units.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="med-price" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Unit Price ($) *
            </label>
            <input
              id="med-price"
              type="number"
              min={0}
              step="0.01"
              required
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="med-thr" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Minimum Threshold *
            </label>
            <input
              id="med-thr"
              type="number"
              min={0}
              required
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-5">
          <div>
            <label htmlFor="med-mfg-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Manufacturing Date
            </label>
            <input
              id="med-mfg-date"
              type="date"
              value={mfgDate}
              onChange={(e) => setMfgDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="med-exp-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Expiry Date *
            </label>
            <input
              id="med-exp-date"
              type="date"
              required
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="med-sup" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Supplier Name
            </label>
            <input
              id="med-sup"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="med-sup-contact" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Supplier Contact
            </label>
            <input
              id="med-sup-contact"
              value={supplierContact}
              onChange={(e) => setSupplierContact(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="med-desc" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Description &amp; Storage Notes
          </label>
          <textarea
            id="med-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#0F5FC2] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Medicine'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
