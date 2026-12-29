/**
 * frontend/src/components/presenters/CallbackActionModals.tsx
 *
 * Pure modal forms for Phase 2C callback actions: schedule/reschedule,
 * assign/delegate, dismiss, resolve, contact association/correction, contact
 * creation, and persistent phone classification. All mutations are passed in
 * as props from useCallbackWorkspace.
 */

import { useState } from 'preact/hooks';
import type { CallCandidate } from '../../lib/calls';
import { DISMISSAL_REASON_LABELS } from '../../lib/calls';
import type { UseCallbackWorkspaceResult } from '../../hooks/useCallbackWorkspace';
import { useCallbackSmsEvidence } from '../../hooks/useCallbackSmsEvidence';
import { formatDateTimeShort } from '../../lib/format';
import {
  Alert,
  Button,
  FormField,
  Modal,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';

function localInputValue(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 60 * 60 * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function CallbackActionModals({
  callbacks,
  candidates,
}: {
  callbacks: UseCallbackWorkspaceResult;
  candidates: CallCandidate[];
}) {
  const modal = callbacks.modal;
  if (!modal) return null;
  return (
    <>
      {modal.type === 'schedule' && (
        <ScheduleModal
          callbacks={callbacks}
          item={modal.item}
          reschedule={modal.reschedule}
          successfulContact={modal.successfulContact}
          initialNote={modal.initialNote}
          successfulContactCallSid={modal.successfulContactCallSid || null}
        />
      )}
      {modal.type === 'assign' && <AssignModal callbacks={callbacks} item={modal.item} />}
      {modal.type === 'dismiss' && <DismissModal callbacks={callbacks} item={modal.item} />}
      {modal.type === 'resolve' && <ResolveModal callbacks={callbacks} item={modal.item} />}
      {modal.type === 'associate' && (
        <AssociateModal callbacks={callbacks} item={modal.item} candidates={candidates} />
      )}
      {modal.type === 'create_contact' && <CreateContactModal callbacks={callbacks} item={modal.item} />}
      {modal.type === 'classify' && <ClassifyModal callbacks={callbacks} item={modal.item} />}
    </>
  );
}

function ModalActions({
  callbacks,
  submitLabel,
  onSubmit,
  disabled = false,
}: {
  callbacks: UseCallbackWorkspaceResult;
  submitLabel: string;
  onSubmit: () => void;
  disabled?: boolean;
}) {
  return (
    <>
      <Button variant="ghost" onClick={callbacks.closeModal} disabled={callbacks.actionBusy}>
        Cancel
      </Button>
      <Button
        variant="primary"
        onClick={onSubmit}
        loading={callbacks.actionBusy}
        disabled={disabled || callbacks.actionBusy}
        data-testid="callback-modal-submit"
      >
        {submitLabel}
      </Button>
    </>
  );
}

function ScheduleModal({
  callbacks,
  item,
  reschedule,
  successfulContact,
  initialNote,
  successfulContactCallSid,
}: {
  callbacks: UseCallbackWorkspaceResult;
  item: any;
  reschedule: boolean;
  successfulContact: boolean;
  initialNote?: string;
  successfulContactCallSid?: string | null;
}) {
  // scheduled_for is the authoritative UTC deadline. Convert it into the
  // viewing employee's local timezone for forms; never prefer naive event_time
  // (which is wall-clock for the scheduling employee and would shift across
  // timezones when resubmitted unchanged).
  const [localValue, setLocalValue] = useState(
    localInputValue(item.scheduled_for || item.scheduled_event_time),
  );
  const [notes, setNotes] = useState(
    initialNote && initialNote.trim()
      ? initialNote
      : (item.scheduled_event_notes || ''),
  );
  const [selectedEventId, setSelectedEventId] = useState('');
  const [assignee, setAssignee] = useState(item.assigned_operator_id || '');
  const [markSuccessful, setMarkSuccessful] = useState(Boolean(successfulContact));
  const timezone = browserTimezone();
  const needsContact = !item.contact_type || !item.contact_id;
  const canAssign = Boolean(item.permissions?.can_assign);

  const submit = () => {
    if (!localValue) return;
    const date = new Date(localValue);
    if (Number.isNaN(date.getTime())) return;
    callbacks.schedule(
      item,
      {
        scheduled_for: date.toISOString(),
        timezone,
        event_id: selectedEventId || null,
        notes: notes.trim() || null,
        assigned_operator_id: canAssign ? assignee || null : null,
        successful_contact: markSuccessful || undefined,
        successful_contact_call_sid:
          markSuccessful && successfulContactCallSid ? successfulContactCallSid : null,
      },
      reschedule,
    );
  };

  return (
    <Modal
      open
      onClose={callbacks.closeModal}
      lockClose={callbacks.actionBusy}
      title={reschedule ? 'Reschedule callback' : 'Schedule callback'}
      maxWidth="lg"
      testId="callback-schedule-modal"
      actions={<ModalActions callbacks={callbacks} submitLabel={reschedule ? 'Reschedule' : 'Schedule'} onSubmit={submit} disabled={needsContact || !localValue} />}
    >
      <div class="space-y-3">
        {callbacks.actionError && <Alert variant="error">{callbacks.actionError}</Alert>}
        {needsContact ? (
          <Alert variant="warning">
            Associate this caller with an existing contact or create a contact before scheduling a
            Calendar-linked callback. Use the contact actions in the details panel first.
          </Alert>
        ) : (
          <div class="text-sm">
            <span class="font-medium">{item.contact_name}</span>
            <span class="text-base-content/60"> · {item.contact_type_label} · {item.contact_phone || item.phone_key}</span>
          </div>
        )}
        <FormField label={`Callback deadline (shown in ${timezone})`}>
          <TextInput
            type="datetime-local"
            value={localValue}
            step={60}
            onInput={(e: any) => setLocalValue(e.currentTarget.value)}
            data-testid="callback-schedule-time"
          />
        </FormField>
        <div class="text-xs text-base-content/60">
          The UTC deadline is derived from your browser timezone ({timezone}) and stored as the
          authoritative instant. Calendar displays the corresponding local wall-clock time.
        </div>
        {!reschedule && (
          <FormField label="Existing pending follow-up (optional)">
            <SelectInput
              value={selectedEventId}
              onChange={(e: any) => setSelectedEventId(e.currentTarget.value)}
              data-testid="callback-schedule-event"
            >
              <option value="">Create a new callback follow-up</option>
              {callbacks.pendingScheduleEvents.map((ev: any) => (
                <option key={ev.id} value={ev.id}>
                  {ev.event_time} · {ev.assigned_operator_name || ev.outcome_notes || 'Pending follow-up'}
                </option>
              ))}
            </SelectInput>
            {callbacks.scheduleEventsError && <div class="text-xs text-warning mt-1">{callbacks.scheduleEventsError}</div>}
            {callbacks.pendingScheduleEvents.length === 0 && !callbacks.scheduleEventsError && (
              <div class="text-xs text-base-content/60 mt-1">
                No compatible pending follow-ups; a new event will be created.
              </div>
            )}
          </FormField>
        )}
        {canAssign && (
          <FormField label="Responsible employee">
            <SelectInput
              value={assignee}
              onChange={(e: any) => setAssignee(e.currentTarget.value)}
              data-testid="callback-schedule-assignee"
            >
              <option value="">Current / acting employee</option>
              {callbacks.operators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.name}
                </option>
              ))}
            </SelectInput>
          </FormField>
        )}
        <FormField label="Follow-up notes">
          <TextArea
            rows={2}
            value={notes}
            onInput={(e: any) => setNotes(e.currentTarget.value)}
            data-testid="callback-schedule-notes"
          />
        </FormField>
        <label class="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            class="checkbox checkbox-sm"
            checked={markSuccessful}
            onChange={(e: any) => setMarkSuccessful(e.currentTarget.checked)}
            data-testid="callback-schedule-successful-contact"
          />
          I spoke with the contact (successful human contact confirmed)
        </label>
      </div>
    </Modal>
  );
}

function AssignModal({ callbacks, item }: { callbacks: UseCallbackWorkspaceResult; item: any }) {
  const [operatorId, setOperatorId] = useState(item.assigned_operator_id || '');
  const [note, setNote] = useState('');
  const options = callbacks.operators.filter((op) => op.id !== item.assigned_operator_id);
  return (
    <Modal
      open
      onClose={callbacks.closeModal}
      lockClose={callbacks.actionBusy}
      title={item.assigned_operator_id ? 'Delegate or reassign callback' : 'Assign callback'}
      testId="callback-assign-modal"
      actions={
        <ModalActions
          callbacks={callbacks}
          submitLabel={item.assigned_operator_id ? 'Delegate / Reassign' : 'Assign'}
          onSubmit={() => callbacks.assign(item, operatorId, note.trim() || undefined)}
          disabled={!operatorId}
        />
      }
    >
      <div class="space-y-3">
        {callbacks.actionError && <Alert variant="error">{callbacks.actionError}</Alert>}
        <div class="text-sm text-base-content/70">
          Current responsibility: <strong>{item.assigned_operator_name || 'Unassigned'}</strong>.
          Delegation never transfers relationship ownership.
        </div>
        <FormField label="Responsible employee">
          <SelectInput
            value={operatorId}
            onChange={(e: any) => setOperatorId(e.currentTarget.value)}
            data-testid="callback-assign-operator"
          >
            <option value="">Select an eligible employee…</option>
            {options.map((op) => (
              <option key={op.id} value={op.id}>
                {op.name}{op.role ? ` (${op.role})` : ''}
              </option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Optional handoff note">
          <TextArea rows={2} value={note} onInput={(e: any) => setNote(e.currentTarget.value)} />
        </FormField>
      </div>
    </Modal>
  );
}

function DismissModal({ callbacks, item }: { callbacks: UseCallbackWorkspaceResult; item: any }) {
  const [reason, setReason] = useState('already_handled');
  const [notes, setNotes] = useState('');
  return (
    <Modal
      open
      onClose={callbacks.closeModal}
      lockClose={callbacks.actionBusy}
      title="Dismiss callback"
      testId="callback-dismiss-modal"
      actions={
        <ModalActions
          callbacks={callbacks}
          submitLabel="Dismiss callback"
          onSubmit={() => callbacks.dismiss(item, reason, notes.trim() || null)}
          disabled={reason === 'other' && !notes.trim()}
        />
      }
    >
      <div class="space-y-3">
        {callbacks.actionError && <Alert variant="error">{callbacks.actionError}</Alert>}
        <Alert variant="warning">
          Dismissing ends callback responsibility for this matter. A dismissal reason is required;
          the activity remains in history and can be reopened.
        </Alert>
        <FormField label="Dismissal reason">
          <SelectInput
            value={reason}
            onChange={(e: any) => setReason(e.currentTarget.value)}
            data-testid="callback-dismiss-reason"
          >
            {Object.entries(DISMISSAL_REASON_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label={reason === 'other' ? 'Notes (required)' : 'Notes'}>
          <TextArea
            rows={3}
            value={notes}
            onInput={(e: any) => setNotes(e.currentTarget.value)}
            data-testid="callback-dismiss-notes"
          />
        </FormField>
      </div>
    </Modal>
  );
}

function ResolveModal({ callbacks, item }: { callbacks: UseCallbackWorkspaceResult; item: any }) {
  const [channel, setChannel] = useState<'manual' | 'call' | 'sms' | 'email' | 'in_person' | 'other'>('manual');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [successfulContact, setSuccessfulContact] = useState(false);
  const [confirmedFuture, setConfirmedFuture] = useState(false);
  const smsEvidence = useCallbackSmsEvidence(sourceType === 'sms_message', {
    contact_type: item.contact_type || null,
    contact_id: item.contact_id || null,
    phone_key: item.phone_key || null,
  });
  const selectedSmsEvidence = smsEvidence.items.find((m) => m.id === sourceId) || null;
  const evidenceContactLine = [
    item.contact_name || item.contact_phone || item.phone_key || 'this contact',
    item.phone_key ? `phone key ${item.phone_key}` : null,
  ].filter(Boolean).join(' · ');
  const futureScheduled = item.state === 'scheduled' && item.scheduled_for && new Date(item.scheduled_for).getTime() > Date.now();
  const submit = () =>
    callbacks.resolve(item, {
      channel,
      reason: reason.trim() || null,
      note: note.trim() || null,
      source_type: sourceType ? (sourceType as 'call_log' | 'sms_message') : null,
      source_id: sourceType && sourceId.trim() ? sourceId.trim() : null,
      successful_contact: successfulContact,
    });
  return (
    <Modal
      open
      onClose={callbacks.closeModal}
      lockClose={callbacks.actionBusy}
      title="Resolve callback"
      maxWidth="lg"
      testId="callback-resolve-modal"
      actions={
        <ModalActions
          callbacks={callbacks}
          submitLabel="Resolve"
          onSubmit={submit}
          disabled={Boolean(futureScheduled) && !confirmedFuture}
        />
      }
    >
      <div class="space-y-3">
        {callbacks.actionError && <Alert variant="error">{callbacks.actionError}</Alert>}
        {futureScheduled && (
          <div class="rounded-box bg-warning/10 border border-warning/40 p-3 text-sm">
            <label class="flex items-start gap-2">
              <input
                type="checkbox"
                class="checkbox checkbox-sm mt-0.5"
                checked={confirmedFuture}
                onChange={(e: any) => setConfirmedFuture(e.currentTarget.checked)}
                data-testid="callback-resolve-confirm-future"
              />
              <span>
                This callback has a future scheduled follow-up. Resolving will{' '}
                {successfulContact ? 'complete' : 'cancel'} that linked Calendar event.
              </span>
            </label>
          </div>
        )}
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Resolution channel">
            <SelectInput value={channel} onChange={(e: any) => setChannel(e.currentTarget.value)} data-testid="callback-resolve-channel">
              <option value="manual">Manual / no specific channel</option>
              <option value="call">Phone call</option>
              <option value="sms">SMS / text</option>
              <option value="email">Email</option>
              <option value="in_person">In person</option>
              <option value="internal">Internal</option>
              <option value="other">Other</option>
            </SelectInput>
          </FormField>
          <label class="flex items-center gap-2 text-sm mt-6">
            <input
              type="checkbox"
              class="checkbox checkbox-sm"
              checked={successfulContact}
              onChange={(e: any) => setSuccessfulContact(e.currentTarget.checked)}
            />
            Successful human contact confirmed
          </label>
        </div>
        <FormField label="Resolution summary / reason">
          <TextInput value={reason} onInput={(e: any) => setReason(e.currentTarget.value)} data-testid="callback-resolve-reason" />
        </FormField>
        <FormField label="Internal note (optional)">
          <TextArea rows={2} value={note} onInput={(e: any) => setNote(e.currentTarget.value)} data-testid="callback-resolve-note" />
        </FormField>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Supporting communication type (optional)">
            <SelectInput
              value={sourceType}
              onChange={(e: any) => {
                setSourceType(e.currentTarget.value);
                setSourceId('');
              }}
              data-testid="callback-resolve-source-type"
            >
              <option value="">None</option>
              <option value="call_log">Call log (ID or CallSid)</option>
              <option value="sms_message">SMS message (choose from contact)</option>
            </SelectInput>
          </FormField>
          {sourceType === 'sms_message' ? (
            <div class="text-xs text-base-content/65 flex items-center sm:justify-end">
              Contact: <strong class="ml-1">{evidenceContactLine}</strong>
            </div>
          ) : (
            <FormField label="Supporting communication ID">
              <TextInput
                value={sourceId}
                disabled={!sourceType}
                placeholder={sourceType === 'call_log' ? 'Call ID or CallSid' : 'Select a type first'}
                onInput={(e: any) => setSourceId(e.currentTarget.value)}
                data-testid="callback-resolve-source-id"
              />
            </FormField>
          )}
        </div>
        {sourceType === 'sms_message' && (
          <div data-testid="callback-resolve-sms-picker">
            <div class="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-1">
              Contact-scoped SMS evidence
            </div>
            <div class="rounded-box border border-base-300 bg-base-200/40 max-h-56 overflow-y-auto">
              {smsEvidence.loading ? (
                <div class="p-3 text-sm text-base-content/60 flex items-center gap-2">
                  <span class="loading loading-spinner loading-xs" /> Loading messages for this contact…
                </div>
              ) : smsEvidence.error ? (
                <div class="p-3 text-sm text-error flex flex-wrap items-center gap-2">
                  {smsEvidence.error}
                  <button type="button" class="btn btn-ghost btn-xs" onClick={smsEvidence.reload}>Retry</button>
                </div>
              ) : smsEvidence.items.length === 0 ? (
                <div class="p-3 text-sm text-base-content/55 italic">
                  No SMS messages match this callback's contact/phone. Use another evidence type or leave evidence empty.
                </div>
              ) : (
                <ul class="menu menu-sm p-1 w-full">
                  {smsEvidence.items.map((msg) => {
                    const selected = sourceId === msg.id;
                    return (
                      <li key={msg.id}>
                        <button
                          type="button"
                          class={selected ? 'active' : ''}
                          onClick={() => setSourceId(msg.id)}
                          data-testid={`callback-sms-evidence-${msg.id}`}
                        >
                          <div class="flex flex-col items-start gap-0.5 min-w-0 w-full">
                            <span class="flex items-center gap-1.5 flex-wrap text-[11px]">
                              <span class={`badge badge-xs ${msg.direction === 'inbound' ? 'badge-info' : 'badge-primary'}`}>
                                {msg.direction === 'inbound' ? 'Inbound' : 'Outbound'}
                              </span>
                              <span class="text-base-content/55">{msg.created_at ? formatDateTimeShort(msg.created_at) : ''}</span>
                              {msg.direction === 'outbound' && (
                                <span class="text-base-content/70">
                                  Sent by {msg.operator_name || msg.operator_id || 'employee'}
                                </span>
                              )}
                              {selected && <span class="badge badge-xs badge-success">Selected</span>}
                            </span>
                            <span class="text-sm whitespace-pre-wrap break-words">
                              {(msg.body || '(no text)').slice(0, 220)}
                            </span>
                            {(msg.contact_name || msg.contact_phone || msg.to_phone || msg.from_phone) && (
                              <span class="text-[11px] text-base-content/50">
                                {msg.contact_name || msg.contact_phone || ''}
                                {msg.direction === 'inbound'
                                  ? (msg.to_phone ? ` · to ${msg.to_phone}` : '')
                                  : (msg.to_phone ? ` · to ${msg.to_phone}` : '')}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {selectedSmsEvidence && (
              <div class="text-xs text-base-content/70 mt-1" data-testid="callback-resolve-sms-selected">
                Selected message: {selectedSmsEvidence.direction === 'inbound' ? 'Inbound' : 'Outbound'}
                {' · '}{selectedSmsEvidence.created_at ? formatDateTimeShort(selectedSmsEvidence.created_at) : ''}
                {selectedSmsEvidence.direction === 'outbound' && selectedSmsEvidence.operator_name
                  ? ` · ${selectedSmsEvidence.operator_name}` : ''}
              </div>
            )}
          </div>
        )}
        {sourceType === 'sms_message' && sourceId && !selectedSmsEvidence && (
          <div class="text-xs text-error">Selected message is not in the current list. Choose a message above.</div>
        )}
        <div class="text-xs text-base-content/60">
          Linking a supporting communication preserves the channel evidence without creating a Phase
          2D business-outcome record.
        </div>
      </div>
    </Modal>
  );
}

function AssociateModal({
  callbacks,
  item,
  candidates,
}: {
  callbacks: UseCallbackWorkspaceResult;
  item: any;
  candidates: CallCandidate[];
}) {
  const [contactType, setContactType] = useState<string>(item.contact_type || candidates[0]?.entity_type || 'lead');
  const [contactId, setContactId] = useState(item.contact_id || candidates[0]?.entity_id || '');
  const [persist, setPersist] = useState(false);
  const [label, setLabel] = useState('');
  const [confirmCorrection, setConfirmCorrection] = useState(false);
  const [removePrevious, setRemovePrevious] = useState(false);
  const correction = Boolean(item.contact_type && item.contact_id && (item.contact_type !== contactType || item.contact_id !== contactId));
  const submitDisabled = !contactId || (correction && !confirmCorrection);
  return (
    <Modal
      open
      onClose={callbacks.closeModal}
      lockClose={callbacks.actionBusy}
      title={item.contact_type ? 'Correct contact association' : 'Associate contact'}
      maxWidth="lg"
      testId="callback-associate-modal"
      actions={
        <ModalActions
          callbacks={callbacks}
          submitLabel={item.contact_type ? 'Save correction' : 'Associate contact'}
          onSubmit={() =>
            callbacks.associateContact(item, {
              contact_type: contactType as any,
              contact_id: contactId,
              persist_phone_association: persist,
              label: label.trim() || null,
              confirm_correction: correction ? confirmCorrection : false,
              remove_previous_phone_association: removePrevious,
            })
          }
          disabled={submitDisabled}
        />
      }
    >
      <div class="space-y-3">
        {callbacks.actionError && <Alert variant="error">{callbacks.actionError}</Alert>}
        <div class="text-sm">
          Caller: <strong>{item.contact_phone || item.phone_key}</strong>. Association applies to this
          obligation and its linked source calls only; unrelated historical calls are not rewritten.
        </div>
        {candidates.length > 0 && (
          <FormField label="Matching candidates">
            <SelectInput
              value={candidates.some((c) => c.entity_type === contactType && c.entity_id === contactId) ? `${contactType}:${contactId}` : ''}
              onChange={(e: any) => {
                const value = e.currentTarget.value;
                if (!value) return;
                const [t, ...rest] = value.split(':');
                setContactType(t);
                setContactId(rest.join(':'));
              }}
              data-testid="callback-associate-candidate"
            >
              <option value="">Select a candidate or enter manually…</option>
              {candidates.map((c) => (
                <option key={c.context_key} value={c.context_key}>
                  {c.name || 'Unnamed'} · {c.entity_type} · {c.phone || ''}{c.relationship_status ? ` · ${c.relationship_status}` : ''}
                </option>
              ))}
            </SelectInput>
          </FormField>
        )}
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <FormField label="Contact type">
            <SelectInput value={contactType} onChange={(e: any) => setContactType(e.currentTarget.value)} data-testid="callback-associate-type">
              <option value="lead">Seller prospect</option>
              <option value="agent">Agent</option>
              <option value="buyer">Buyer</option>
            </SelectInput>
          </FormField>
          <FormField label="Contact ID" className="sm:col-span-2">
            <TextInput value={contactId} onInput={(e: any) => setContactId(e.currentTarget.value)} data-testid="callback-associate-id" />
          </FormField>
        </div>
        {correction && (
          <div class="rounded-box bg-warning/10 border border-warning/40 p-3 text-sm space-y-2">
            <label class="flex items-start gap-2">
              <input
                type="checkbox"
                class="checkbox checkbox-sm mt-0.5"
                checked={confirmCorrection}
                onChange={(e: any) => setConfirmCorrection(e.currentTarget.checked)}
                data-testid="callback-associate-confirm-correction"
              />
              <span>I confirm replacing the existing confirmed association. This correction is audited.</span>
            </label>
            <label class="flex items-start gap-2">
              <input
                type="checkbox"
                class="checkbox checkbox-sm mt-0.5"
                checked={removePrevious}
                onChange={(e: any) => setRemovePrevious(e.currentTarget.checked)}
              />
              <span>Also remove the previous contact's manual persistent phone association, if any.</span>
            </label>
          </div>
        )}
        <label class="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            class="checkbox checkbox-sm mt-0.5"
            checked={persist}
            onChange={(e: any) => setPersist(e.currentTarget.checked)}
            data-testid="callback-associate-persist"
          />
          <span>Save a persistent phone association for future call identification (not retroactive).</span>
        </label>
        {persist && (
          <FormField label="Association label (optional)">
            <TextInput value={label} onInput={(e: any) => setLabel(e.currentTarget.value)} />
          </FormField>
        )}
      </div>
    </Modal>
  );
}

function CreateContactModal({ callbacks, item }: { callbacks: UseCallbackWorkspaceResult; item: any }) {
  const [contactType, setContactType] = useState<'lead' | 'agent' | 'buyer'>('lead');
  const [fullName, setFullName] = useState(item.contact_name && item.contact_name !== 'Unknown caller' ? item.contact_name : '');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [brokerage, setBrokerage] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [city, setCity] = useState('');
  const [nationwide, setNationwide] = useState(false);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const valid =
    (contactType !== 'lead' || address.trim().length > 0) &&
    (contactType === 'lead' || fullName.trim().length > 0) &&
    (contactType !== 'buyer' || nationwide || (stateCode.trim().length === 2 && city.trim().length > 0));
  const submit = () =>
    callbacks.createContact(item, {
      contact_type: contactType,
      full_name: fullName.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      lead_source: contactType === 'lead' ? 'Other' : null,
      brokerage: brokerage.trim() || null,
      is_nationwide: nationwide,
      markets:
        contactType === 'buyer' && !nationwide
          ? [{ city: city.trim() || null, state: stateCode.trim().toUpperCase() }]
          : [],
      confirm_duplicate: confirmDuplicate,
    });
  return (
    <Modal
      open
      onClose={callbacks.closeModal}
      lockClose={callbacks.actionBusy}
      title="Create contact from callback"
      maxWidth="lg"
      testId="callback-create-contact-modal"
      actions={
        <ModalActions
          callbacks={callbacks}
          submitLabel="Create and associate"
          onSubmit={submit}
          disabled={!valid}
        />
      }
    >
      <div class="space-y-3">
        {callbacks.actionError && <Alert variant="error">{callbacks.actionError}</Alert>}
        <div class="text-sm text-base-content/70">
          Caller phone: <strong>{item.contact_phone || item.phone_key}</strong>. Existing contact creation
          permissions and duplicate checks apply; inbound acquisition evidence is preserved.
        </div>
        <FormField label="Contact type">
          <SelectInput value={contactType} onChange={(e: any) => setContactType(e.currentTarget.value)} data-testid="callback-create-type">
            <option value="lead">Seller prospect</option>
            <option value="agent">Agent</option>
            <option value="buyer">Buyer</option>
          </SelectInput>
        </FormField>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormField label="Full name">
            <TextInput value={fullName} onInput={(e: any) => setFullName(e.currentTarget.value)} data-testid="callback-create-name" />
          </FormField>
          <FormField label="Email (optional)">
            <TextInput type="email" value={email} onInput={(e: any) => setEmail(e.currentTarget.value)} />
          </FormField>
        </div>
        {contactType === 'lead' && (
          <FormField label="Property address">
            <TextInput value={address} placeholder="Street, City, State" onInput={(e: any) => setAddress(e.currentTarget.value)} data-testid="callback-create-address" />
          </FormField>
        )}
        {contactType === 'agent' && (
          <FormField label="Brokerage (optional)">
            <TextInput value={brokerage} onInput={(e: any) => setBrokerage(e.currentTarget.value)} />
          </FormField>
        )}
        {contactType === 'buyer' && (
          <div class="space-y-2">
            <label class="flex items-center gap-2 text-sm">
              <input type="checkbox" class="checkbox checkbox-sm" checked={nationwide} onChange={(e: any) => setNationwide(e.currentTarget.checked)} />
              Nationwide buyer
            </label>
            {!nationwide && (
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="Market city">
                  <TextInput value={city} onInput={(e: any) => setCity(e.currentTarget.value)} />
                </FormField>
                <FormField label="State (2 letters)">
                  <TextInput value={stateCode} maxLength={2} onInput={(e: any) => setStateCode(e.currentTarget.value)} />
                </FormField>
              </div>
            )}
          </div>
        )}
        <label class="flex items-start gap-2 text-sm">
          <input type="checkbox" class="checkbox checkbox-sm mt-0.5" checked={confirmDuplicate} onChange={(e: any) => setConfirmDuplicate(e.currentTarget.checked)} data-testid="callback-create-confirm-duplicate" />
          <span>Create even if another contact already uses this phone number (only after duplicate review).</span>
        </label>
      </div>
    </Modal>
  );
}

function ClassifyModal({ callbacks, item }: { callbacks: UseCallbackWorkspaceResult; item: any }) {
  const [classification, setClassification] = useState<'spam' | 'vendor' | 'wrong_number' | 'unrelated'>('spam');
  const [notes, setNotes] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [persistUnrelated, setPersistUnrelated] = useState(false);
  const [dismissCurrent, setDismissCurrent] = useState(true);
  const persist = classification === 'unrelated' ? persistUnrelated : true;
  const wrongNumberBlocked = classification === 'wrong_number' && (!item.contact_type || !item.contact_id);
  const submitDisabled = Boolean(wrongNumberBlocked) || (persist && !confirm);
  const submit = () =>
    callbacks.classify(item, {
      classification,
      notes: notes.trim() || null,
      confirm,
      persist,
      dismiss_current: classification === 'unrelated' ? dismissCurrent : dismissCurrent,
    });
  return (
    <Modal
      open
      onClose={callbacks.closeModal}
      lockClose={callbacks.actionBusy}
      title="Classify caller phone"
      maxWidth="lg"
      testId="callback-classify-modal"
      actions={
        <ModalActions
          callbacks={callbacks}
          submitLabel="Apply classification"
          onSubmit={submit}
          disabled={submitDisabled}
        />
      }
    >
      <div class="space-y-3">
        {callbacks.actionError && <Alert variant="error">{callbacks.actionError}</Alert>}
        <Alert variant="warning">
          Persistent classifications affect future prospecting/callback behavior. They require explicit
          confirmation, authorization, and are recorded in audit history.
        </Alert>
        <FormField label="Classification">
          <SelectInput value={classification} onChange={(e: any) => setClassification(e.currentTarget.value)} data-testid="callback-classify-type">
            <option value="spam">Spam — exclude prospecting; no actionable callback creation</option>
            <option value="vendor">Vendor — non-sales review, excluded from ordinary prospecting</option>
            <option value="wrong_number">Wrong number — invalidate only this contact-number association</option>
            <option value="unrelated">Unrelated — dismiss current matter</option>
          </SelectInput>
        </FormField>
        {wrongNumberBlocked && (
          <Alert variant="warning">
            Wrong-number classification is association-specific. Associate the caller with the contact
            first, or dismiss this callback with reason Wrong number without persistent classification.
          </Alert>
        )}
        {classification === 'unrelated' && (
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" class="checkbox checkbox-sm" checked={persistUnrelated} onChange={(e: any) => setPersistUnrelated(e.currentTarget.checked)} />
            Also persist the Unrelated classification for audit/history (does not suppress future calls)
          </label>
        )}
        {classification !== 'unrelated' && (
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" class="checkbox checkbox-sm" checked={confirm} onChange={(e: any) => setConfirm(e.currentTarget.checked)} data-testid="callback-classify-confirm" />
            I confirm this persistent classification is deliberate and correct.
          </label>
        )}
        <label class="flex items-center gap-2 text-sm">
          <input type="checkbox" class="checkbox checkbox-sm" checked={dismissCurrent} onChange={(e: any) => setDismissCurrent(e.currentTarget.checked)} />
          Also dismiss the current callback where applicable
        </label>
        <FormField label="Classification notes">
          <TextArea rows={2} value={notes} onInput={(e: any) => setNotes(e.currentTarget.value)} data-testid="callback-classify-notes" />
        </FormField>
      </div>
    </Modal>
  );
}
