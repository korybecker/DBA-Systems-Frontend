/**
 * frontend/src/lib/recurrence.test.ts
 *
 * Unit tests for the weekly-recurrence vocabulary (lib/recurrence.ts):
 * ISO weekday derivation (Date.getDay 0=Sun..6=Sat -> 1=Mon..7=Sun) and
 * nextOccurrence (first pattern day at or after the start date). These
 * helpers power the RecurringSchedulePicker and both scheduling modals, so
 * the weekday math is pinned here.
 */
import { describe, expect, it } from 'vitest';
import { isoWeekdayOf, nextOccurrence, describeRecurrence } from './recurrence';

describe('isoWeekdayOf', () => {
  it('maps Sunday to 7 and Monday to 1', () => {
    // 2026-08-02 is a Sunday, 2026-08-03 a Monday.
    expect(isoWeekdayOf('2026-08-02')).toBe(7);
    expect(isoWeekdayOf('2026-08-03')).toBe(1);
    expect(isoWeekdayOf('2026-08-05')).toBe(3); // Wednesday
  });

  it('returns 0 for garbage dates instead of crashing', () => {
    expect(isoWeekdayOf('not-a-date')).toBe(0);
  });
});

describe('nextOccurrence', () => {
  it('returns the start day itself when it is in the pattern', () => {
    expect(
      nextOccurrence('2026-08-03', { '1': '09:00' }), // Monday
    ).toBe('2026-08-03T09:00:00');
  });

  it('walks forward to the next pattern day', () => {
    // Start Tuesday, pattern Mon/Wed -> Wednesday.
    expect(
      nextOccurrence('2026-08-04', { '1': '09:00', '3': '14:00' }),
    ).toBe('2026-08-05T14:00:00');
  });

  it('wraps across week boundaries', () => {
    // Start Friday, pattern only Monday -> following Monday.
    expect(
      nextOccurrence('2026-08-07', { '1': '09:00' }),
    ).toBe('2026-08-10T09:00:00');
  });

  it('returns null when no weekday has a time', () => {
    expect(nextOccurrence('2026-08-03', {})).toBeNull();
  });
});

describe('describeRecurrence', () => {
  it('summarizes days, times, and end state', () => {
    expect(
      describeRecurrence({
        weekdays: [1, 3],
        times: { '1': '09:00', '3': '14:00' },
        until: '2026-11-30',
      }),
    ).toBe('Mon, Wed · 09:00/14:00 · until 2026-11-30');

    expect(
      describeRecurrence({
        weekdays: [1],
        times: { '1': '09:00' },
        until: null,
      }),
    ).toBe('Mon · 09:00 · indefinitely');
  });
});
