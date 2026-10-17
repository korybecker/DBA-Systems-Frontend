/**
 * frontend/src/lib/format.ts
 *
 * Shared presentation formatters (previously copy-pasted across pages).
 */

/**
 * Format a WHOLE-DOLLAR amount (the wire format for lead list prices — the
 * backend already converted cents to dollars) as a USD string rounded to
 * whole dollars. The value is formatted verbatim and is NOT converted; passing
 * a cents value here would render it 100x too low.
 */
export function formatPrice(dollars: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(dollars);
}

/**
 * Convert an integer-cents amount (the DB storage convention) to a dollar
 * float for display. `null`/`undefined` collapse to 0 so an absent optional
 * field renders as $0.00 rather than NaN. Use this when a source holds cents
 * rather than the dollar wire format.
 */
export function centsToDollars(cents: number | null | undefined): number {
  return (cents ?? 0) / 100;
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
