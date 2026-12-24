import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { apiRequest } from '../api';
import type { CategorySummary } from '../types';

export function CategoriesPage({
  onSelectCategory,
  onToast,
}: {
  onSelectCategory: (category: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [items, setItems] = useState<CategorySummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ items: CategorySummary[] }>('/api/categories')
      .then((res) => setItems(res.items))
      .catch((err) => onToast('error', err instanceof Error ? err.message : 'Unable to load categories.'))
      .finally(() => setLoading(false));
  }, [onToast]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Categories</h1>
        <p className="mt-1 text-sm text-slate-500">
          Browse medicine inventory grouped by clinical category.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl medi-skeleton" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => onSelectCategory(cat.name)}
              className="group rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-[#0F5FC2] transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-base font-semibold text-slate-900 group-hover:text-[#0F5FC2]">
                  {cat.name}
                </h2>
                <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#0F5FC2] transition-transform group-hover:translate-x-0.5 shrink-0 mt-0.5" />
              </div>
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-600 tabular-nums">
                <span>{cat.sku_count} SKUs</span>
                <span aria-hidden="true">·</span>
                <span>{cat.total_quantity.toLocaleString()} units</span>
              </div>
              <div className="mt-2 text-xs text-slate-500">
                {cat.low_count > 0 || cat.expired_count > 0 ? (
                  <span className="text-amber-700 font-medium">
                    {cat.low_count} low/out · {cat.expired_count} expired
                  </span>
                ) : (
                  <span className="text-[#0E8A5C] font-medium">All stock nominal</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
