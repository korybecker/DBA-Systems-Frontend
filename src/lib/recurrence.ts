/**
 * frontend/src/lib/recurrence.ts
 *
 * Shared recurring-follow-up vocabulary and helpers.
 *
 * The weekly pattern uses ISO 8601 weekday numbers (1=Monday .. 7=Sunday),
 * matching date.isoweekday() on the backend and the events.recurrence_* DB
 * columns (migration 025). The UI maps Date.getDay() (0=Sunday .. 6=Saturday)
 * to ISO here so frontend and backend never disagree on which day is "1".
 */

export interface RecurrenceConfig {
  /** ISO weekday numbers (1=Monday .. 7=Sunday) the follow-up repeats on. */
  weekdays: number[];
  /** ISO weekday (as string key) -> 24-hour "HH:MM" time. */
  times: Record<string, string>;
  /** Inclusive YYYY-MM-DD end date, or null to repeat indefinitely. */
  until: string | null;
}

export const WEEKDAY_OPTIONS: { iso: number; label: string }[] = [
  { iso: 1, label: 'Mon' },
  { iso: 2, label: 'Tue' },
  { iso: 3, label: 'Wed' },
  { iso: 4, label: 'Thu' },
  { iso: 5, label: 'Fri' },
  { iso: 6, label: 'Sat' },
  { iso: 7, label: 'Sun' },
];

/** ISO weekday (1=Mon..7=Sun) for a local YYYY-MM-DD date string. */
export function isoWeekdayOf(dateStr: string): number {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 0;
  return ((d.getDay() + 6) % 7) + 1;
}

/**
 * First occurrence of a weekly pattern at or after startDate, as a
 * "YYYY-MM-DDTHH:MM:00" wall-clock string — or null when no weekday is set.
 * A 7-day scan is guaranteed to hit a selected weekday.
 */
export function nextOccurrence(startDate: string, times: Record<string, string>): string | null {
  const sortedDays = Object.keys(times).map(Number).sort((a, b) => a - b);
  if (sortedDays.length === 0) return null;

  const start = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;

  for (let offset = 0; offset < 7; offset++) {
    const d = new Date(start);
    d.setDate(d.getDate() + offset);
    const iso = ((d.getDay() + 6) % 7) + 1;
    const time = times[String(iso)];
    if (time) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}T${time}:00`;
    }
  }
  return null;
}

/**
 * Human-readable summary of a pattern, e.g. "Mon, Wed · 09:00/14:00 · until 2026-11-30"
 * (or "· indefinitely" when no end date). Used for confirm dialogs and badges.
 */
export function describeRecurrence(config: RecurrenceConfig): string {
  const dayNames = WEEKDAY_OPTIONS.filter((d) => config.weekdays.includes(d.iso))
    .map((d) => d.label)
    .join(', ');
  const times = Object.keys(config.times)
    .sort()
    .map((iso) => config.times[iso])
    .filter(Boolean)
    .join('/');
  const end = config.until ? `until ${config.until}` : 'indefinitely';
  return `${dayNames || 'No days'} · ${times || 'no times'} · ${end}`;
}
