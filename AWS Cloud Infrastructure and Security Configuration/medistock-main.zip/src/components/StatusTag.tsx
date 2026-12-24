import type { ExpiryStatus, StockStatus } from '../types';

export function StockStatusTag({ status }: { status: StockStatus }) {
  if (status === 'OUT_OF_STOCK') {
    return (
      <span className="inline-flex items-center rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        Out of Stock
      </span>
    );
  }
  if (status === 'LOW_STOCK') {
    return (
      <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap">
        Low Stock
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-[#E6F6EF] px-2 py-0.5 text-xs font-semibold text-[#0E8A5C] whitespace-nowrap">
      In Stock
    </span>
  );
}

export function ExpiryStatusTag({ status }: { status: ExpiryStatus }) {
  if (status === 'EXPIRED') {
    return (
      <span className="inline-flex items-center rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        Expired
      </span>
    );
  }
  if (status === 'EXPIRING_30') {
    return (
      <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap">
        Within 30d
      </span>
    );
  }
  if (status === 'EXPIRING_60') {
    return (
      <span className="inline-flex items-center rounded-md bg-[#EAF2FD] px-2 py-0.5 text-xs font-semibold text-[#0F5FC2] whitespace-nowrap">
        Within 60d
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-[#E6F6EF] px-2 py-0.5 text-xs font-semibold text-[#0E8A5C] whitespace-nowrap">
      Valid
    </span>
  );
}

export function ConnectionTag({ connected }: { connected: boolean }) {
  return connected ? (
    <span className="inline-flex items-center rounded-md bg-[#E6F6EF] px-2.5 py-1 text-xs font-semibold text-[#0E8A5C] whitespace-nowrap">
      Connected
    </span>
  ) : (
    <span className="inline-flex items-center rounded-md bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 whitespace-nowrap">
      Disconnected
    </span>
  );
}
