/**
 * frontend/src/components/presenters/CalendarPresenter.tsx
 *
 * Pure UI: DaisyUI calendar grid, month navigator, day-cell badges, and the
 * admin/manager appointment-visibility filter (My / All / individual member).
 * Built on the unified ui/ design-system primitives.
 */

import { Link } from 'wouter-preact';
import { Alert, Badge, Button, EmptyState, SelectInput } from '../ui';
import type { CalendarCommitment } from '../../lib/types';
import { formatDateTime } from '../../lib/format';

export interface CalendarViewOption {
  value: string;
  label: string;
}

interface CalendarPresenterProps {
  year: number;
  month: number;
  totalCount: number;
  dayCounts: Record<string, number>;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onDayClick: (day: number) => void;
  /** Visibility filter (admin/manager only; employees see only their own). */
  canFilter?: boolean;
  viewValue?: string;
  viewOptions?: CalendarViewOption[];
  onViewChange?: (value: string) => void;
  commitments?: CalendarCommitment[];
  commitmentsError?: string | null;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const DAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Return the number of days in a given month/year.
 */
function daysInMonth(year: number, month: number): number {
  // month is 1-indexed, Date month is 0-indexed. Day 0 of next month = last day.
  return new Date(year, month, 0).getDate();
}

/**
 * Return the day-of-week (0=Sun, 6=Sat) for the first day of the month.
 */
function firstDayOfMonth(year: number, month: number): number {
  return new Date(year, month - 1, 1).getDay();
}

export function CalendarPresenter(props: CalendarPresenterProps) {
  const {
    year, month, totalCount, dayCounts, onPrevMonth, onNextMonth, onDayClick,
    canFilter = false, viewValue = 'mine', viewOptions = [], onViewChange,
    commitments = [], commitmentsError = null,
  } = props;

  const numDays = daysInMonth(year, month);
  const startDay = firstDayOfMonth(year, month);

  const dateStr = (day: number): string =>
    `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const isToday = (day: number): boolean => {
    const now = new Date();
    return (
      now.getFullYear() === year &&
      now.getMonth() + 1 === month &&
      now.getDate() === day
    );
  };

  // Total cells needed: pad before + days + pad after to fill last row
  const totalCells = Math.ceil((startDay + numDays) / 7) * 7;
  const paddingEnd = totalCells - startDay - numDays;

  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;

  const showEmptyState = totalCount === 0;

  return (
    <div class="p-4">
      <div class="flex justify-end mb-2">
        <Link href="/work" class="btn btn-ghost btn-sm" data-testid="calendar-my-work-link">
          Open My Work
        </Link>
      </div>
      {/* Month/Year Navigation Header */}
      <div class="flex items-center justify-between mb-4">
        <Button
          variant="ghost"
          size="sm"
          data-testid="month-prev-btn"
          onClick={onPrevMonth}
          aria-label="Previous month"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path fill-rule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clip-rule="evenodd" />
          </svg>
        </Button>

        <h2 class="text-xl font-semibold" data-testid="month-year-label">
          {monthLabel}
        </h2>

        <Button
          variant="ghost"
          size="sm"
          data-testid="month-next-btn"
          onClick={onNextMonth}
          aria-label="Next month"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" />
          </svg>
        </Button>
      </div>

      {/* Appointment visibility filter (admins: all + any operator; managers:
          all team + direct reports; employees default to their own) */}
      {canFilter && viewOptions.length > 0 && onViewChange && (
        <div class="flex items-center justify-end gap-2 mb-3">
          <label class="text-sm text-base-content/70" for="calendar-view-filter">
            Viewing
          </label>
          <SelectInput
            id="calendar-view-filter"
            data-testid="calendar-view-filter"
            value={viewValue}
            onChange={(e: any) => onViewChange(e.currentTarget.value)}
            className="max-w-xs"
          >
            {viewOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectInput>
        </div>
      )}

      {/* Calendar Grid */}
      <div
        class="grid grid-cols-7 gap-1"
        data-testid="calendar-grid"
      >
        {/* Day Header Row */}
        {DAY_HEADERS.map((header) => (
          <div key={header} class="text-center text-sm font-medium text-base-content/60 py-2">
            {header}
          </div>
        ))}

        {/* Leading Blank Cells */}
        {Array.from({ length: startDay }).map((_, i) => (
          <div key={`blank-start-${i}`} class="min-h-[80px]" />
        ))}

        {/* Day Cells */}
        {Array.from({ length: numDays }, (_, i) => {
          const day = i + 1;
          const ds = dateStr(day);
          const count = dayCounts[ds] ?? 0;

          return (
            <div
              key={ds}
              data-testid={`calendar-day-${day}`}
              class={`
                border rounded-lg p-1 min-h-[80px] cursor-pointer
                flex flex-col items-center justify-start gap-1
                hover:bg-base-200 transition-colors
                ${isToday(day) ? 'border-primary' : 'border-base-300'}
              `}
              onClick={() => onDayClick(day)}
            >
              <span class="text-sm">{day}</span>
              {count > 0 && (
                <Badge
                  variant="primary"
                  size="sm"
                  testId={`day-badge-${day}`}
                >
                  {count}
                </Badge>
              )}
            </div>
          );
        })}

        {/* Trailing Blank Cells */}
        {Array.from({ length: paddingEnd }).map((_, i) => (
          <div key={`blank-end-${i}`} class="min-h-[80px]" />
        ))}
      </div>

      {commitmentsError && (
        <div data-testid="calendar-commitments-error" className="mt-4">
          <Alert variant="error">
            Transaction commitments could not be loaded: {commitmentsError}
          </Alert>
        </div>
      )}

      {commitments.length > 0 && (
        <div class="mt-4 rounded-box border border-base-300 p-3" data-testid="calendar-commitments">
          <div class="font-semibold text-sm mb-2">
            Transaction commitments due this month ({commitments.length})
          </div>
          <ul class="space-y-1">
            {commitments.map((commitment) => (
              <li key={commitment.canonical_id} class="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span class="flex flex-wrap items-center gap-2">
                  <Badge variant={commitment.overdue ? 'error' : commitment.is_shared_opportunity ? 'info' : 'warning'} size="sm">
                    {commitment.is_shared_opportunity ? 'shared opportunity' : commitment.canonical_type}
                  </Badge>
                  <span>{commitment.label}</span>
                  <span class="text-xs text-base-content/60">{formatDateTime(commitment.due_at)}</span>
                </span>
                {commitment.action_url && (
                  <Link href={commitment.action_url} class="btn btn-ghost btn-xs">Open</Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Empty State */}
      {showEmptyState && (
        <EmptyState testId="empty-state">
          No follow-ups scheduled this month
        </EmptyState>
      )}
    </div>
  );
}
