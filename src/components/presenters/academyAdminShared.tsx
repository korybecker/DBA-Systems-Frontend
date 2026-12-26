/**
 * frontend/src/components/presenters/academyAdminShared.tsx
 *
 * Shared authoring widgets for Academy administration (Phase 2): the
 * completion-deadline fields, continuing-education publish impact notice,
 * compact overflow action menu and small draft helpers used by both the
 * program editor and the lesson authoring modal.
 */

import type { ComponentChildren } from 'preact';
import type { AcademyPublishImpact, DeadlineMode, RequirementType } from '../../lib/academy';
import { DEADLINE_MODE_LABELS } from '../../lib/academy';
import type { AcademyDeadlinePayload } from '../../lib/academy';
import { Alert, FormField, SelectInput, TextInput } from '../ui';

export function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const copy = [...items];
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item);
  return copy;
}

export function buildDeadlinePayload(
  mode: DeadlineMode,
  date: string,
  days: string,
  setError: (message: string) => void,
): AcademyDeadlinePayload | null {
  if (mode === 'none') return { deadline_mode: 'none', deadline_date: null, deadline_days: null };
  if (mode === 'fixed') {
    if (!date) {
      setError('Choose a fixed completion date.');
      return null;
    }
    return { deadline_mode: 'fixed', deadline_date: date, deadline_days: null };
  }
  const numDays = Number(days);
  if (!Number.isFinite(numDays) || numDays < 1) {
    setError('Enter a relative deadline of at least 1 day.');
    return null;
  }
  return { deadline_mode: 'relative', deadline_date: null, deadline_days: Math.floor(numDays) };
}

export function DeadlineFields({
  mode,
  onModeChange,
  date,
  onDateChange,
  days,
  onDaysChange,
  disabled,
  testPrefix,
  hint,
}: {
  mode: DeadlineMode;
  onModeChange: (mode: DeadlineMode) => void;
  date: string;
  onDateChange: (value: string) => void;
  days: string;
  onDaysChange: (value: string) => void;
  disabled?: boolean;
  testPrefix: string;
  hint?: string;
}) {
  return (
    <div class="space-y-2">
      <div class="flex flex-wrap items-end gap-3">
        <FormField label="Completion Deadline">
          <SelectInput
            value={mode}
            onChange={(e) => onModeChange((e.target as HTMLSelectElement).value as DeadlineMode)}
            disabled={disabled}
            data-testid={`${testPrefix}-mode`}
          >
            {(Object.keys(DEADLINE_MODE_LABELS) as DeadlineMode[]).map((option) => (
              <option key={option} value={option}>
                {DEADLINE_MODE_LABELS[option]}
              </option>
            ))}
          </SelectInput>
        </FormField>
        {mode === 'fixed' && (
          <FormField label="Fixed Completion Date">
            <TextInput
              type="date"
              value={date}
              onInput={(e) => onDateChange((e.target as HTMLInputElement).value)}
              disabled={disabled}
              data-testid={`${testPrefix}-date`}
            />
          </FormField>
        )}
        {mode === 'relative' && (
          <FormField label="Days After Assignment">
            <TextInput
              type="number"
              min={1}
              value={days}
              onInput={(e) => onDaysChange((e.target as HTMLInputElement).value)}
              disabled={disabled}
              data-testid={`${testPrefix}-days`}
            />
          </FormField>
        )}
      </div>
      {hint && <p class="text-xs text-base-content/60">{hint}</p>}
    </div>
  );
}

export function PublishImpactNotice({
  requirementType,
  impact,
  assigningToCurrent,
}: {
  requirementType: RequirementType;
  impact: AcademyPublishImpact | null;
  assigningToCurrent: boolean;
}) {
  const message =
    requirementType === 'qualification'
      ? 'This lesson will be required for future employee qualification. Previously qualified employees will retain their qualification and receive this lesson as continuing education if assigned.'
      : requirementType === 'continuing_education'
        ? 'This lesson will be mandatory continuing education. Overdue status never revokes production access.'
        : 'This optional lesson is supplementary and will not affect qualification or training compliance.';
  return (
    <div class="space-y-2" data-testid="publish-impact-notice">
      <Alert variant="warning" role="status">{message}</Alert>
      {impact && (
        <p class="text-xs text-base-content/60">
          Currently enrolled in “{impact.program_title}”: {impact.qualified_enrollees} qualified
          employee{impact.qualified_enrollees === 1 ? '' : 's'} (retain qualification) and{' '}
          {impact.unqualified_enrollees} unqualified employee
          {impact.unqualified_enrollees === 1 ? '' : 's'}.
          {requirementType === 'qualification'
            ? assigningToCurrent
              ? ' Qualified employees will receive this lesson as continuing education.'
              : ' Previously qualified employees are not assigned this lesson.'
            : assigningToCurrent
              ? ' Currently enrolled employees will receive this continuing education assignment.'
              : ' Currently enrolled employees are not assigned this continuing education lesson now.'}
        </p>
      )}
      {!impact && assigningToCurrent && (
        <p class="text-xs text-base-content/60">
          Currently enrolled employees in the program will receive this required lesson.
        </p>
      )}
    </div>
  );
}

export function ActionMenu({
  label = 'More actions',
  testId,
  children,
}: {
  label?: string;
  testId?: string;
  children: ComponentChildren;
}) {
  return (
    <details class="dropdown dropdown-end" data-testid={testId}>
      <summary
        class="btn btn-ghost btn-xs list-none"
        aria-label={label}
        title={label}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" class="w-4 h-4" fill="currentColor">
          <circle cx="5" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="19" cy="12" r="1.6" />
        </svg>
      </summary>
      <ul class="dropdown-content menu menu-sm z-40 mt-1 w-56 rounded-box bg-base-100 p-1 shadow-lg border border-base-300">
        {children}
      </ul>
    </details>
  );
}

export function MenuItem({
  children,
  onClick,
  disabled = false,
  testId,
}: {
  children: ComponentChildren;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <li>
      <button
        type="button"
        class="text-left"
        onClick={onClick}
        disabled={disabled}
        data-testid={testId}
      >
        {children}
      </button>
    </li>
  );
}
