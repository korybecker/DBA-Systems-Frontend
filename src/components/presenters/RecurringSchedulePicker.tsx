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
                <div class="relative w-full">
                  {/* Explicit clock affordance — without it the tiny native
                      time icon is the only clickable part and the input reads
                      as a second button. The icon is decorative; click anywhere
                      in the field opens the picker (showPicker below). */}
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    aria-hidden="true"
                    class="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-60"
                  >
                    <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clip-rule="evenodd" />
                  </svg>
                  <TextInput
                    type="time"
                    class="input-xs pl-7 text-left"
                    data-testid={`recurring-time-${iso}`}
                    value={value.times[String(iso)] || ''}
                    onInput={(e: any) => setDayTime(iso, e.currentTarget.value)}
                    onClick={(e: any) => {
                      // Whole-field click opens the native picker instead of
                      // making the user hunt for the clock icon.
                      try {
                        e.currentTarget.showPicker?.();
                      } catch {
                        // NotSupportedError / gesture-restricted — typing still works.
                      }
                    }}
                    disabled={disabled}
                    aria-label={`${label} time`}
                  />
                </div>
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
