/**
 * frontend/src/components/presenters/FollowUpModal.tsx
 *
 * DaisyUI modal for scheduling a follow-up on a lead or agent.
 * Real-time day agenda fetching and 30-minute conflict detection live in
 * hooks/useFollowUpAgenda.ts — this component owns only the form inputs.
 * Supports weekly recurring follow-ups: the date becomes the series start
 * date and a RecurringSchedulePicker selects days + per-day times (the
 * pattern starts on the first selected weekday at or after the start date).
 * Built on the unified ui/ design-system primitives.
 */

import { useState, useEffect, useRef } from 'preact/hooks';
import { useFollowUpAgenda } from '../../hooks/useFollowUpAgenda';
import { formatTime } from '../../lib/format';
import { nextOccurrence, type RecurrenceConfig } from '../../lib/recurrence';
import type { OrgOperator } from '../../api/client';
import { Alert, Button, FormField, Modal, SelectInput, Spinner, TextArea, TextInput, Toggle } from '../ui';
import { RecurringSchedulePicker } from './RecurringSchedulePicker';

export interface FollowUpModalProps {
  isOpen: boolean;
  leadId: string | null;
  agentId?: string | null;
  buyerId?: string | null;
  initialDate?: string;
  initialTime?: string;
  initialNotes?: string;
  /**
   * When rescheduling, the id of the event being edited. Excluded from the
   * agenda's conflict detection so the event does not conflict with itself.
   */
  editingEventId?: string | null;
  /** Permit creating a weekly recurring series. Disabled when rescheduling. */
  allowRecurring?: boolean;
  /**
   * Active organization operators for the "Appointment for" picker (chosen at
   * creation only; immutable when rescheduling). Omitted = picker hidden.
   */
  assignees?: OrgOperator[];
  /** Default assignee for new appointments (the current operator). */
  defaultAssigneeId?: string | null;
  /** Existing assignee of the event being rescheduled (read-only display + agenda scope). */
  initialAssigneeId?: string | null;
  initialAssigneeName?: string | null;
  /** Follow-up attribution for rescheduled events (migration 089). */
  initialAssignedByName?: string | null;
  initialCreatedByName?: string | null;
  initialCompletedByName?: string | null;
  onClose: () => void;
  onSchedule: (
    leadId: string | null,
    agentId: string | null,
    buyerId: string | null,
    datetime: string,
    notes: string,
    recurrence: RecurrenceConfig | null,
    assignedOperatorId: string | null,
    purpose?: 'follow_up' | 'appointment' | 'callback',
  ) => void;
}

export function FollowUpModal(props: FollowUpModalProps) {
  const {
    isOpen, leadId, agentId, buyerId = null, initialDate = '', initialTime = '', initialNotes = '',
    editingEventId = null, allowRecurring = true, assignees = [], defaultAssigneeId = null,
    initialAssigneeId = null, initialAssigneeName = null,
  initialAssignedByName = null, initialCreatedByName = null, initialCompletedByName = null,
  onClose, onSchedule,
  } = props;

  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [notes, setNotes] = useState(initialNotes);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceConfig>({ weekdays: [], times: {}, until: null });
  const [formError, setFormError] = useState<string | null>(null);
  const [assigneeId, setAssigneeId] = useState<string>(defaultAssigneeId ?? '');
  const [purpose, setPurpose] = useState<'follow_up' | 'appointment' | 'callback'>('follow_up');

  const selectedAssigneeId = editingEventId
    ? (initialAssigneeId ?? '')
    : (assigneeId || defaultAssigneeId || '');
  const effectiveAssigneeId = selectedAssigneeId || null;

  // Real-time conflict & agenda state (fetch + derivation in the hook). The
  // agenda/conflict check is scoped to the appointment's assignee.
  const { dayEvents, conflictWarning, isLoadingAgenda } = useFollowUpAgenda(
    isOpen, date, time, editingEventId, effectiveAssigneeId,
  );

  const dateValRef = useRef(initialDate);
  const timeValRef = useRef(initialTime);
  const notesValRef = useRef(initialNotes);

  useEffect(() => {
    setDate(initialDate);
    setTime(initialTime);
    setNotes(initialNotes);
    setIsRecurring(false);
    setRecurrence({ weekdays: [], times: {}, until: null });
    setFormError(null);
    setAssigneeId(editingEventId ? (initialAssigneeId ?? '') : (defaultAssigneeId ?? ''));
    setPurpose('follow_up');
    dateValRef.current = initialDate;
    timeValRef.current = initialTime;
    notesValRef.current = initialNotes;
  }, [isOpen, initialDate, initialTime, initialNotes, editingEventId, initialAssigneeId, defaultAssigneeId]);

  if (!isOpen || (!leadId && !agentId && !buyerId)) {
    return null;
  }

  const handleConfirm = () => {
    const finalDate = dateValRef.current;
    const finalNotes = notesValRef.current;
    setFormError(null);

    if (!finalDate) {
      setFormError('Pick a date for the follow-up.');
      return;
    }

    if (isRecurring) {
      if (recurrence.weekdays.length === 0) {
        setFormError('Select at least one weekday for the recurring follow-up.');
        return;
      }
      const followUpAt = nextOccurrence(finalDate, recurrence.times);
      if (!followUpAt) {
        setFormError('Select at least one weekday with a time for the recurring follow-up.');
        return;
      }
      const baseArgs: [
        string | null, string | null, string | null, string, string,
        RecurrenceConfig | null, string | null,
      ] = [
        leadId || null, agentId || null, buyerId || null, followUpAt,
        finalNotes, recurrence, editingEventId ? null : (selectedAssigneeId || null),
      ];
      if (!editingEventId && purpose !== 'follow_up') {
        onSchedule(...baseArgs, purpose);
      } else {
        onSchedule(...baseArgs);
      }
      return;
    }

    const finalTime = timeValRef.current;
    const followUpAt = finalDate && finalTime ? `${finalDate}T${finalTime}:00` : '';
    if (followUpAt) {
      const baseArgs: [
        string | null, string | null, string | null, string, string,
        RecurrenceConfig | null, string | null,
      ] = [
        leadId || null, agentId || null, buyerId || null, followUpAt,
        finalNotes, null, editingEventId ? null : (selectedAssigneeId || null),
      ];
      if (!editingEventId && purpose !== 'follow_up') {
        onSchedule(...baseArgs, purpose);
      } else {
        onSchedule(...baseArgs);
      }
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={isRecurring ? 'Schedule Recurring Follow-up' : 'Schedule Follow-up'}
      maxWidth="2xl"
      testId="follow-up-modal"
      actionsClassName="mt-4"
      actions={
        <>
          <Button
            variant="ghost"
            data-testid="follow-up-cancel-btn"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            data-testid="follow-up-confirm-btn"
            onClick={handleConfirm}
          >
            {isRecurring ? 'Confirm & Schedule Series' : 'Confirm & Schedule'}
          </Button>
        </>
      }
    >
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left Column: Inputs */}
        <div>
          {allowRecurring && (
            <Toggle
              label="Recurring follow-up"
              hint="Repeat weekly on selected days instead of scheduling one event."
              checked={isRecurring}
              onChange={setIsRecurring}
              className="mb-3"
              testId="follow-up-recurring-toggle"
            />
          )}

          {!editingEventId && (
            <FormField label="Category" className="mb-3">
              <SelectInput
                data-testid="follow-up-purpose-select"
                value={purpose}
                onChange={(e: any) => setPurpose(e.currentTarget.value)}
              >
                <option value="appointment">Appointment</option>
                <option value="follow_up">Follow-up</option>
                <option value="callback">Callback</option>
              </SelectInput>
            </FormField>
          )}

          {/* Assignee is chosen only at creation; rescheduling shows the
              existing assignee read-only (decision 3). */}
          {!editingEventId && assignees.length > 0 && (
            <FormField label="Appointment for" className="mb-3">
              <SelectInput
                data-testid="follow-up-assignee-select"
                value={selectedAssigneeId}
                onChange={(e: any) => setAssigneeId(e.currentTarget.value)}
              >
                {!selectedAssigneeId && (
                  <option value="" disabled>Select operator...</option>
                )}
                {assignees.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.display_name}
                  </option>
                ))}
              </SelectInput>
            </FormField>
          )}
          {editingEventId && initialAssigneeName && (
            <FormField label="Appointment for" className="mb-3">
              <div
                class="input input-bordered w-full flex items-center gap-1 bg-base-200 text-sm"
                data-testid="follow-up-assignee-readonly"
              >
                <span>⚑ {initialAssigneeName}</span>
              </div>
            </FormField>
          )}
          {editingEventId && (initialAssignedByName || initialCreatedByName || initialCompletedByName) && (
            <div class="text-xs text-base-content/60 -mt-2 mb-3 space-y-0.5" data-testid="follow-up-attribution">
              {initialAssignedByName && (
                <p data-testid="follow-up-assigned-by">Assigned by {initialAssignedByName}</p>
              )}
              {initialCreatedByName && (
                <p data-testid="follow-up-created-by">Created by {initialCreatedByName}</p>
              )}
              {initialCompletedByName && (
                <p data-testid="follow-up-completed-by">Completed by {initialCompletedByName}</p>
              )}
            </div>
          )}

          <FormField label={isRecurring ? 'Starts on' : 'Date'} className="mb-3">
            <TextInput
              type="date"
              data-testid="follow-up-date-input"
              value={date}
              onInput={(e: any) => {
                dateValRef.current = e.currentTarget.value;
                setDate(e.currentTarget.value);
              }}
            />
          </FormField>

          {!isRecurring && (
            <FormField label="Time" className="mb-3">
              <TextInput
                type="time"
                data-testid="follow-up-time-input"
                value={time}
                onInput={(e: any) => {
                  timeValRef.current = e.currentTarget.value;
                  setTime(e.currentTarget.value);
                }}
              />
            </FormField>
          )}

          {isRecurring && (
            <div class="mb-3">
              <FormField label="Repeats weekly on" className="mb-1">
                <RecurringSchedulePicker
                  value={recurrence}
                  onChange={setRecurrence}
                  defaultTime={time || '09:00'}
                />
              </FormField>
              <p class="text-xs text-base-content/50">
                First occurrence is the first selected weekday on or after the start date.
              </p>
            </div>
          )}

          <FormField label="Notes" className="mb-4">
            <TextArea
              rows={3}
              data-testid="follow-up-notes-textarea"
              value={notes}
              onInput={(e: any) => {
                notesValRef.current = e.currentTarget.value;
                setNotes(e.currentTarget.value);
              }}
            />
          </FormField>

          {formError && (
            <Alert variant="error" className="text-sm py-2 mb-3">
              {formError}
            </Alert>
          )}
        </div>

        {/* Right Column: Day's Agenda Sidebar */}
        <div class="bg-base-200 p-3 rounded-lg flex flex-col justify-between min-h-[220px]">
          <div>
            <h4 class="font-bold text-sm mb-2 text-base-content/80">
              📅 Agenda for {date || 'Selected Date'}
            </h4>

            {isLoadingAgenda ? (
              <div class="flex justify-center py-6">
                <Spinner size="sm" />
              </div>
            ) : dayEvents.length === 0 ? (
              <p class="text-xs text-base-content/50 py-4 text-center">
                {date ? 'No existing events for this day.' : 'Select a date to view agenda.'}
              </p>
            ) : (
              <ul class="space-y-2 max-h-48 overflow-y-auto pr-1">
                {dayEvents.map((ev) => {
                  return (
                    <li key={ev.id} class="bg-base-100 p-2 rounded border border-base-300 text-xs">
                      <span class="font-bold text-primary mr-2">{formatTime(ev.event_time)}</span>
                      {ev.buyer_id != null && (
                        <span class="badge badge-outline badge-xs mr-1">Buyer</span>
                      )}
                      <span class="text-base-content/80">{ev.notes || 'Follow-up'}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Clear Slot Indicator */}
          {!isRecurring && time && !conflictWarning && date && (
            <div class="mt-2 text-xs font-semibold text-success flex items-center gap-1 bg-success/10 p-2 rounded">
              <span>✅ Time slot is open.</span>
            </div>
          )}
          {isRecurring && date && recurrence.weekdays.length > 0 && (
            <div class="mt-2 text-xs font-semibold text-success flex items-center gap-1 bg-success/10 p-2 rounded">
              <span>✅ Recurring series ready.</span>
            </div>
          )}
        </div>
      </div>

      {/* Conflict Warning Banner */}
      {!isRecurring && conflictWarning && (
        <Alert variant="warning" icon={false} className="text-xs mt-3 py-2 font-semibold">
          {conflictWarning}
        </Alert>
      )}
    </Modal>
  );
}
