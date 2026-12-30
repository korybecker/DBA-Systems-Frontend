/**
 * frontend/src/components/presenters/AddEventModal.tsx
 *
 * Pure UI: DaisyUI modal for creating a new calendar event from the
 * Calendar page. Events are polymorphic (exactly one owner — a lead
 * follow-up, an agent meeting, or a buyer follow-up), so the form offers an
 * owner-type toggle and a debounced search-as-you-type picker for
 * leads/agents/buyers (there are hundreds of each — a flat select would be
 * unusable). Built on the unified ui/ design-system primitives.
 */

import { useEffect, useState } from 'preact/hooks';
import type { Lead, Agent, Buyer, EligibleHandoffRecipient } from '../../lib/types';
import type { OrgOperator } from '../../api/client';
import { useSearchOptions, type UseSearchOptionsResult } from '../../hooks/useSearchOptions';
import { nextOccurrence, type RecurrenceConfig } from '../../lib/recurrence';
import { Alert, Badge, Button, ButtonGroup, FormField, Modal, SelectInput, Spinner, TextArea, TextInput, Toggle } from '../ui';
import { RecurringSchedulePicker } from './RecurringSchedulePicker';

export interface AddEventModalProps {
  isOpen: boolean;
  /** Initial YYYY-MM-DD date the modal was opened for. */
  date: string;
  /**
   * Lead/agent/buyer search fetchers, injected by the owning container so this
   * presenter never imports the API client (PR 4 §8.5).
   */
  searchLeads: (search: string) => Promise<Lead[]>;
  searchAgents: (search: string) => Promise<Agent[]>;
  searchBuyers: (search: string) => Promise<Buyer[]>;
  /**
   * Owner domains the current operator may schedule for (Task 0.8). Omitted
   * = all three (legacy callers/tests). Mirrors backend event domain scoping.
   */
  allowedOwnerTypes?: EventOwnerType[];
  /** Active organization operators for the "Appointment for" picker. */
  assignees?: OrgOperator[];
  /** Default assignee for new events (the current operator). */
  defaultAssigneeId?: string | null;
  /** Phase 5C: eligible recipients for a contextual opportunity handoff. */
  handoffRecipients?: EligibleHandoffRecipient[];
  /**
   * Phase 5C: create an appointment + handoff atomically (the handoff
   * creation path books the new appointment assigned to the sender while
   * pending). When provided, a lead appointment may request a handoff.
   */
  onHandoffSubmit?: (
    leadId: string,
    eventTime: string,
    appointmentNotes: string,
    toOperatorId: string,
    requestNote: string,
  ) => Promise<boolean>;
  onClose: () => void;
  onSubmit: (
    leadId: string | null,
    agentId: string | null,
    buyerId: string | null,
    eventTime: string,
    notes: string,
    recurrence: RecurrenceConfig | null,
    assignedOperatorId: string | null,
    purpose?: 'follow_up' | 'appointment' | 'callback',
  ) => Promise<boolean>;
}

export type EventOwnerType = 'lead' | 'agent' | 'buyer';

const ALL_OWNER_TYPES: EventOwnerType[] = ['lead', 'agent', 'buyer'];

function leadLabel(lead: Lead): string {
  return lead.address || lead.owner_name || 'Unknown lead';
}

function agentLabel(agent: Agent): string {
  return agent.full_name;
}

function buyerLabel(buyer: Buyer): string {
  return buyer.full_name || buyer.email || 'Unknown buyer';
}

function SearchableOwnerField<T extends { id: string }>(props: {
  search: UseSearchOptionsResult<T>;
  getLabel: (item: T) => string;
  getDetail: (item: T) => string;
  placeholder: string;
  hint: string;
  testId: string;
}) {
  const { search, getLabel, getDetail, placeholder, hint, testId } = props;

  return (
    <div>
      <div class="relative">
        <TextInput
          type="text"
          placeholder={placeholder}
          data-testid={testId}
          value={search.query}
          onInput={(e: any) => search.setQuery(e.currentTarget.value)}
          onFocus={() => {
            if (search.results.length > 0) search.setShowDropdown(true);
          }}
          onBlur={() => {
            setTimeout(() => search.setShowDropdown(false), 200);
          }}
        />
        {search.searching && (
          <Spinner size="sm" className="absolute right-3 top-3" />
        )}
        {search.showDropdown && search.results.length > 0 && (
          <ul
            class="menu bg-base-100 rounded-box mt-1 max-h-60 overflow-y-auto absolute w-full z-30 shadow-lg border border-base-300"
            data-testid={`${testId}-results`}
          >
            {search.results.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  class="text-left"
                  onMouseDown={() => search.select(item)}
                >
                  {getLabel(item)}
                  {getDetail(item) && (
                    <span class="text-xs text-base-content/60 ml-2">{getDetail(item)}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {search.selected ? (
        <div class="mt-2 flex items-center gap-2">
          <Badge variant="outline" size="sm" testId={`${testId}-selected`}>
            {getLabel(search.selected)}
            {getDetail(search.selected) ? ` — ${getDetail(search.selected)}` : ''}
          </Badge>
          <Button
            variant="ghost"
            size="xs"
            className="btn-square"
            aria-label="Clear selection"
            onClick={() => search.select(null)}
          >
            ✕
          </Button>
        </div>
      ) : (
        !search.query && <p class="text-xs text-base-content/50 mt-1">{hint}</p>
      )}
    </div>
  );
}

export function AddEventModal(props: AddEventModalProps) {
  const {
    isOpen, date, searchLeads, searchAgents, searchBuyers, onClose, onSubmit,
    allowedOwnerTypes, assignees = [], defaultAssigneeId = null,
  } = props;

  const ownerTypes: EventOwnerType[] = allowedOwnerTypes && allowedOwnerTypes.length > 0
    ? allowedOwnerTypes
    : ALL_OWNER_TYPES;
  const defaultOwnerType = ownerTypes[0];

  const [ownerType, setOwnerType] = useState<EventOwnerType>(defaultOwnerType);
  const [eventDate, setEventDate] = useState(date);
  const [eventTime, setEventTime] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceConfig>({ weekdays: [], times: {}, until: null });
  const [assigneeId, setAssigneeId] = useState<string>(defaultAssigneeId ?? '');
  const [purpose, setPurpose] = useState<'follow_up' | 'appointment' | 'callback'>('follow_up');
  const [requestHandoff, setRequestHandoff] = useState(false);
  const [handoffTargetId, setHandoffTargetId] = useState('');
  const [handoffNote, setHandoffNote] = useState('');

  const leadSearch = useSearchOptions<Lead>(
    (q) => searchLeads(q),
    leadLabel,
  );
  const agentSearch = useSearchOptions<Agent>(
    (q) => searchAgents(q),
    agentLabel,
  );
  const buyerSearch = useSearchOptions<Buyer>(
    (q) => searchBuyers(q),
    buyerLabel,
  );

  // Reset the form every time the modal opens for a (new) day.
  useEffect(() => {
    if (isOpen) {
      setOwnerType(defaultOwnerType);
      setEventDate(date);
      setEventTime('');
      setNotes('');
      setSubmitError(null);
      setIsRecurring(false);
      setRecurrence({ weekdays: [], times: {}, until: null });
      setAssigneeId(defaultAssigneeId ?? '');
      setPurpose('follow_up');
      setRequestHandoff(false);
      setHandoffTargetId('');
      setHandoffNote('');
      leadSearch.reset();
      agentSearch.reset();
      buyerSearch.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, date, defaultAssigneeId]);

  if (!isOpen) return null;

  const selectedLead = leadSearch.selected;
  const selectedAgent = agentSearch.selected;
  const selectedBuyer = buyerSearch.selected;
  const ownerMissing =
    ownerType === 'lead'
      ? !selectedLead
      : ownerType === 'agent'
        ? !selectedAgent
        : !selectedBuyer;

  const handleSubmit = async () => {
    setSubmitError(null);
    if (ownerMissing) {
      setSubmitError(
        ownerType === 'lead'
          ? 'Select a lead for the follow-up.'
          : ownerType === 'agent'
            ? 'Select an agent for the meeting.'
            : 'Select a buyer for the follow-up.',
      );
      return;
    }
    if (!eventDate) {
      setSubmitError('Enter a date for the event.');
      return;
    }
    if (!isRecurring && !eventTime) {
      setSubmitError('Enter both a date and a time for the event.');
      return;
    }
    if (isRecurring && recurrence.weekdays.length === 0) {
      setSubmitError('Select at least one weekday for the recurring follow-up.');
      return;
    }

    const eventTimeValue = isRecurring
      ? nextOccurrence(eventDate, recurrence.times)
      : `${eventDate}T${eventTime}:00`;

    if (!eventTimeValue) {
      setSubmitError('Select at least one weekday with a time for the recurring follow-up.');
      return;
    }

    const canRequestHandoff = Boolean(
      props.onHandoffSubmit
      && ownerType === 'lead'
      && purpose === 'appointment'
      && !isRecurring
      && selectedLead
      && (props.handoffRecipients?.length || 0) > 0,
    );
    if (canRequestHandoff && requestHandoff) {
      if (!handoffTargetId) {
        setSubmitError('Select an eligible recipient for the handoff.');
        return;
      }
      if (!notes.trim()) {
        setSubmitError('Add notes to describe the appointment and handoff context.');
        return;
      }
    }

    setIsSubmitting(true);
    const ownerArgs: [
      string | null, string | null, string | null, string, string,
      RecurrenceConfig | null, string | null,
    ] = [
      ownerType === 'lead' ? selectedLead!.id : null,
      ownerType === 'agent' ? selectedAgent!.id : null,
      ownerType === 'buyer' ? selectedBuyer!.id : null,
      eventTimeValue,
      notes,
      isRecurring ? recurrence : null,
      assigneeId || defaultAssigneeId || null,
    ];
    // Preserve the legacy seven-argument call shape for follow-ups (default)
    // while explicitly passing appointment/callback categories.
    const ok = canRequestHandoff && requestHandoff && props.onHandoffSubmit
      ? await props.onHandoffSubmit(
          selectedLead!.id,
          eventTimeValue,
          notes.trim(),
          handoffTargetId,
          handoffNote.trim(),
        )
      : purpose === 'follow_up'
        ? await onSubmit(...ownerArgs)
        : await onSubmit(...ownerArgs, purpose);
    setIsSubmitting(false);
    if (!ok) {
      setSubmitError('Failed to add the event. Please try again.');
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={`Add Event — ${date}`}
      maxWidth="md"
      testId="add-event-modal"
      lockClose={isSubmitting}
      actions={
        <>
          <Button
            variant="ghost"
            data-testid="add-event-cancel-btn"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            data-testid="add-event-submit-btn"
            onClick={handleSubmit}
            loading={isSubmitting}
          >
            Add Event
          </Button>
        </>
      }
    >
      <div class="space-y-4">
        <FormField label="Event Type">
          <ButtonGroup<EventOwnerType>
            options={[
              { value: 'lead' as EventOwnerType, label: 'Lead Follow-up' },
              { value: 'agent' as EventOwnerType, label: 'Agent Meeting' },
              { value: 'buyer' as EventOwnerType, label: 'Buyer Follow-up' },
            ].filter((opt) => ownerTypes.includes(opt.value))}
            value={ownerType}
            onChange={setOwnerType}
            className="w-full"
          />
        </FormField>

        <FormField label="Category" hint="Appointments are counted in performance attendance metrics. Follow-ups and callbacks stay separate.">
          <SelectInput
            data-testid="add-event-purpose-select"
            value={purpose}
            onChange={(e: any) => setPurpose(e.currentTarget.value)}
          >
            <option value="appointment">Appointment</option>
            <option value="follow_up">Follow-up</option>
            <option value="callback">Callback</option>
          </SelectInput>
        </FormField>

        {/* Phase 5C: contextual acquisition handoff initiated while booking a
            property appointment. Pending handoff does not transfer
            responsibility; it is created atomically with the appointment. */}
        {props.onHandoffSubmit && ownerType === 'lead' && purpose === 'appointment' && !isRecurring && (
          <div class="rounded-box border border-base-300 p-3 space-y-2">
            <label class="label cursor-pointer justify-start gap-2 text-sm">
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={requestHandoff}
                disabled={!selectedLead}
                data-testid="add-event-request-handoff"
                onChange={(e: any) => {
                  setRequestHandoff(e.currentTarget.checked);
                  if (!e.currentTarget.checked) {
                    setHandoffTargetId('');
                    setHandoffNote('');
                  }
                }}
              />
              <span>Request opportunity handoff with this appointment</span>
            </label>
            {requestHandoff && selectedLead && (
              <>
                <SelectInput
                  value={handoffTargetId}
                  data-testid="add-event-handoff-recipient"
                  onChange={(e: any) => setHandoffTargetId(e.currentTarget.value)}
                >
                  <option value="">Select recipient…</option>
                  {(props.handoffRecipients || []).map((r) => (
                    <option key={r.operator_id} value={r.operator_id}>
                      {r.name}{r.recommended ? ' (Full-Cycle)' : ''}
                    </option>
                  ))}
                </SelectInput>
                <TextInput
                  type="text"
                  value={handoffNote}
                  placeholder="Handoff note (optional)"
                  data-testid="add-event-handoff-note"
                  onInput={(e: any) => setHandoffNote(e.currentTarget.value)}
                />
                <p class="text-xs text-base-content/60">
                  You remain accountable until the recipient accepts. The appointment is booked under your responsibility while the handoff is pending.
                </p>
              </>
            )}
          </div>
        )}

        <Toggle
          label="Recurring event"
          hint="Repeat weekly on selected days instead of creating one event."
          checked={isRecurring}
          onChange={setIsRecurring}
          testId="add-event-recurring-toggle"
        />

        {assignees.length > 0 && (
          <FormField label="Appointment for">
            <SelectInput
              data-testid="add-event-assignee-select"
              value={assigneeId || defaultAssigneeId || ''}
              onChange={(e: any) => setAssigneeId(e.currentTarget.value)}
            >
              {!(assigneeId || defaultAssigneeId) && (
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

        <FormField
          label={ownerType === 'lead' ? 'Lead' : ownerType === 'agent' ? 'Agent' : 'Buyer'}
          error={submitError !== null && ownerMissing ? submitError : undefined}
        >
          {ownerType === 'lead' ? (
            <SearchableOwnerField<Lead>
              search={leadSearch}
              getLabel={leadLabel}
              getDetail={(lead) =>
                [lead.owner_name, lead.owner_phone].filter(Boolean).join(' · ')
              }
              placeholder="Search leads by address, owner, or phone..."
              hint="Type at least 2 characters to search leads."
              testId="add-event-lead-search"
            />
          ) : ownerType === 'agent' ? (
            <SearchableOwnerField<Agent>
              search={agentSearch}
              getLabel={agentLabel}
              getDetail={(agent) => agent.phone}
              placeholder="Search agents by name..."
              hint="Type at least 2 characters to search agents."
              testId="add-event-agent-search"
            />
          ) : (
            <SearchableOwnerField<Buyer>
              search={buyerSearch}
              getLabel={buyerLabel}
              getDetail={(buyer) => [buyer.phone, buyer.email].filter(Boolean).join(' · ')}
              placeholder="Search buyers by name, phone, or email..."
              hint="Type at least 2 characters to search buyers."
              testId="add-event-buyer-search"
            />
          )}
        </FormField>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label={isRecurring ? 'Starts on' : 'Date'}>
            <TextInput
              type="date"
              data-testid="add-event-date-input"
              value={eventDate}
              onInput={(e: any) => setEventDate(e.currentTarget.value)}
            />
          </FormField>

          {!isRecurring && (
            <FormField label="Time">
              <TextInput
                type="time"
                data-testid="add-event-time-input"
                value={eventTime}
                onInput={(e: any) => setEventTime(e.currentTarget.value)}
              />
            </FormField>
          )}
        </div>

        {isRecurring && (
          <div>
            <FormField label="Repeats weekly on" className="mb-1">
              <RecurringSchedulePicker
                value={recurrence}
                onChange={setRecurrence}
                defaultTime={eventTime || '09:00'}
              />
            </FormField>
            <p class="text-xs text-base-content/50">
              First occurrence is the first selected weekday on or after the start date.
            </p>
          </div>
        )}

        <FormField label="Notes">
          <TextArea
            rows={3}
            data-testid="add-event-notes-textarea"
            value={notes}
            onInput={(e: any) => setNotes(e.currentTarget.value)}
          />
        </FormField>

        {submitError && (
          <Alert variant="error" className="text-sm py-2">
            {submitError}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
