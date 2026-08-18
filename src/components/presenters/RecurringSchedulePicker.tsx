/**
 * frontend/src/components/presenters/RecurringSchedulePicker.tsx
 *
 * Weekly recurring-follow-up schedule picker (used by FollowUpModal and
 * AddEventModal). Each weekday is a toggleable chip that reveals a per-day
 * 24-hour time input once selected, plus an optional "ends on" date.
 * Pure UI: the parent owns the RecurrenceConfig state via onChange.
 * Built on the unified ui/ design-system primitives.
 */

import { WEEKDAY_OPTIONS, type RecurrenceConfig } from '../../lib/recurrence';
import { Button, TextInput } from '../ui';

export interface RecurringSchedulePickerProps {
  value: RecurrenceConfig;
  onChange: (config: RecurrenceConfig) => void;
  /** Time prefilled onto a day the first time it is toggled on. */
  defaultTime?: string;
  disabled?: boolean;
}

export function RecurringSchedulePicker(props: RecurringSchedulePickerProps) {
  const { value, onChange, defaultTime = '09:00', disabled = false } = props;

  const toggleDay = (iso: number) => {
    if (disabled) return;
    const isSelected = value.weekdays.includes(iso);
    const weekdays = isSelected
      ? value.weekdays.filter((d) => d !== iso)
      : [...value.weekdays, iso].sort((a, b) => a - b);
    const times = { ...value.times };
    if (isSelected) {
      delete times[String(iso)];
    } else {
      // Prefill the newly-enabled day with the modal's chosen time (or 09:00)
      // so "pick Mon + Wed" feels like one motion, not three.
      times[String(iso)] = value.times[String(iso)] || defaultTime;
    }
    onChange({ ...value, weekdays, times });
  };

  const setDayTime = (iso: number, time: string) => {
    if (disabled) return;
    onChange({ ...value, times: { ...value.times, [String(iso)]: time } });
  };

  const setUntil = (until: string | null) => {
    if (disabled) return;
    onChange({ ...value, until });
  };

  return (
    <div class="space-y-3">
      <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {WEEKDAY_OPTIONS.map(({ iso, label }) => {
          const isSelected = value.weekdays.includes(iso);
          return (
            <div
              key={iso}
              class={`rounded-lg border p-1.5 flex flex-col items-center gap-1.5 transition-colors ${
                isSelected
                  ? 'border-primary bg-primary/10'
                  : 'border-base-300 hover:border-base-content/30'
              }`}
            >
              <button
                type="button"
                aria-pressed={isSelected}
                data-testid={`recurring-day-toggle-${iso}`}
                class={`btn btn-xs w-full ${isSelected ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => toggleDay(iso)}
                disabled={disabled}
              >
                {label}
              </button>
              {isSelected && (
                <TextInput
                  type="time"
                  class="input-xs text-center"
                  data-testid={`recurring-time-${iso}`}
                  value={value.times[String(iso)] || ''}
                  onInput={(e: any) => setDayTime(iso, e.currentTarget.value)}
                  disabled={disabled}
                  aria-label={`${label} time`}
                />
              )}
            </div>
          );
        })}
      </div>

      <div class="flex flex-wrap items-center gap-2 text-sm">
        <span class="text-xs font-semibold text-base-content/70">Ends on:</span>
        <TextInput
          type="date"
          class="input-sm max-w-[180px]"
          data-testid="recurring-until-input"
          value={value.until || ''}
          onInput={(e: any) => setUntil(e.currentTarget.value || null)}
          disabled={disabled}
        />
        {value.until && (
          <Button
            variant="ghost"
            size="xs"
            className="btn-square"
            aria-label="Clear end date"
            onClick={() => setUntil(null)}
            disabled={disabled}
          >
            ✕
          </Button>
        )}
        {!value.until && (
          <span class="text-xs text-base-content/50">
            Leave empty to repeat indefinitely
          </span>
        )}
      </div>
    </div>
  );
}
