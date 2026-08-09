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
