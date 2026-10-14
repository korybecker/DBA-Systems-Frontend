/**
 * frontend/src/lib/format.ts
 *
 * Shared presentation formatters (previously copy-pasted across pages).
 */

/** Format a cents amount as a whole-dollar USD string. */
export function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(cents);
}

/**
 * Format a dollar amount (wire format) with cents precision: $10.46.
 * Unlike formatPrice, which rounds to whole dollars for list prices,
 * billing amounts ($8.40/mo, $10.46/yr) lose real information when rounded.
 */
export function formatCurrency(dollars: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}

/**
 * Format an ISO datetime as "Mon D, YYYY, HH:MM AM/PM" in local time.
 * en-US + explicit hour12 forces the mod-12 cycle regardless of the
 * viewer's browser/OS locale (the default hour cycle is locale-dependent,
 * e.g. h23 on de-DE), so the same string reads identically everywhere.
 */
export function formatDateTime(dateString: string): string {
  return new Date(dateString).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Format an ISO datetime as a local 12-hour wall-clock time, "3:00 PM".
 * Like formatDateTime, en-US + hour12 pins the mod-12 cycle locale-proof.
 */
export function formatTime(dateString: string): string {
  return new Date(dateString).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Compact local datetime for tight list rows: "Aug 12, 3:00 PM" (no year).
 */
export function formatDateTimeShort(dateString: string): string {
  return new Date(dateString).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Buyer market label: "Nashville, TN" for a city market, "All TN" for a
 * whole-state market (city null). Mirrors the buyer market semantics in
 * backend buyers/service.py.
 */
export function formatBuyerMarket(market: { city: string | null; state: string }): string {
  return market.city ? `${market.city}, ${market.state}` : `All ${market.state}`;
}
