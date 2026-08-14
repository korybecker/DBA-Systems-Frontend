/**
 * frontend/src/lib/format.test.ts
 *
 * Smoke tests for the shared money/date formatters (lib/format.ts).
 * The locale is pinned to en-US inside the formatters, so assertions are
 * deterministic across environments (CI included). Dates are built from
 * local-time components so expectations are timezone-independent.
 */
import { describe, expect, it } from 'vitest';
import {
  formatCurrency,
  formatDateTime,
  formatDateTimeShort,
  formatPrice,
  formatTime,
} from './format';

describe('formatPrice', () => {
  it('renders wire-format dollars as whole-dollar USD', () => {
    // The parameter name says "cents" (legacy), but callers pass the
    // dollar wire format (backend converts cents -> dollars before the
    // wire), so no division happens here.
    expect(formatPrice(250000)).toBe('$250,000');
    expect(formatPrice(0)).toBe('$0');
    expect(formatPrice(1234567)).toBe('$1,234,567');
  });
});

describe('formatCurrency', () => {
  it('renders dollar wire values with cents precision', () => {
    expect(formatCurrency(10.46)).toBe('$10.46');
    expect(formatCurrency(8.4)).toBe('$8.40');
    expect(formatCurrency(0)).toBe('$0.00');
  });
});

describe('formatDateTime / formatTime / formatDateTimeShort', () => {
  // Local-time ISO string (no Z) keeps the assertions TZ-independent.
  const iso = '2026-08-12T15:00:00';

  it('formats a full date-time with a pinned 12-hour cycle', () => {
    expect(formatDateTime(iso)).toBe('Aug 12, 2026, 03:00 PM');
  });

  it('formats a wall-clock time', () => {
    expect(formatTime(iso)).toBe('3:00 PM');
  });

  it('formats a compact date-time without the year', () => {
    expect(formatDateTimeShort(iso)).toBe('Aug 12, 3:00 PM');
  });
});