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

/** Format an ISO datetime as "Mon D, YYYY, HH:MM" in local time. */
export function formatDateTime(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
