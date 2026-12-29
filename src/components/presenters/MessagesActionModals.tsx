/**
 * frontend/src/components/presenters/MessagesActionModals.tsx
 *
 * Pure modal forms for Phase 2E Messages actions: resolve, dismiss, schedule,
 * associate/create contact, classify, DNC confirmation, and admin response
 * settings. Mutations are supplied by useMessagesWorkspace.
 */

import { useEffect, useState } from 'preact/hooks';
import type { UseMessagesWorkspaceResult } from '../../hooks/useMessagesWorkspace';
import type { SmsContactSearchItem } from '../../api/client';
import {
  Alert,
  Button,
  FormField,
  Modal,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';
import {
  DISMISS_REASON_LABELS,
  minutesToTimeInput,
  RESOLVE_REASON_LABELS,
  SCHEDULE_TYPE_LABELS,
  timeInputToMinutes,
} from '../../lib/messages';

export interface ResolveEvidence {
  source_type: string;
  source_id: string;
  label: string;
}

export type MessagesModal =
  | { type: 'resolve'; evidence?: ResolveEvidence; defaultReason?: string; defaultChannel?: string }
  | { type: 'dismiss' }
  | { type: 'schedule' }
  | { type: 'associate' }
  | { type: 'classify' }
  | { type: 'dnc' }
  | { type: 'settings' }
  | null;

const DAY_LABELS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 7, label: 'Sun' },
];

function localInputValue(offsetMinutes = 60): string {
  const date = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function MessagesActionModals({
  modal,
  workspace,
  onClose,
}: {
  modal: MessagesModal;
  workspace: UseMessagesWorkspaceResult;
  onClose: () => void;
}) {
  if (!modal) return null;
  return (
    <>
      {modal.type === 'resolve' && (
        <ResolveModal
          workspace={workspace}
          onClose={onClose}
          evidence={modal.evidence}
          defaultReason={modal.defaultReason}
          defaultChannel={modal.defaultChannel}
        />
      )}
      {modal.type === 'dismiss' && <DismissModal workspace={workspace} onClose={onClose} />}
      {modal.type === 'schedule' && <ScheduleModal workspace={workspace} onClose={onClose} />}
      {modal.type === 'associate' && <AssociateModal workspace={workspace} onClose={onClose} />}
      {modal.type === 'classify' && <ClassifyModal workspace={workspace} onClose={onClose} />}
      {modal.type === 'dnc' && <DncModal workspace={workspace} onClose={onClose} />}
      {modal.type === 'settings' && <SettingsModal workspace={workspace} onClose={onClose} />}
    </>
  );
}

function ResolveModal({
  workspace,
  onClose,
  evidence,
  defaultReason,
  defaultChannel,
}: {
  workspace: UseMessagesWorkspaceResult;
  onClose: () => void;
  evidence?: ResolveEvidence;
  defaultReason?: string;
  defaultChannel?: string;
}) {
  const [reason, setReason] = useState(defaultReason || 'mark_addressed');
  const [notes, setNotes] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const submit = async () => {
    if (reason === 'other' && !notes.trim()) {
      setLocalError('Notes are required when the reason is Other.');
      return;
    }
    const inferredChannel = reason === 'phone_call' ? 'call'
      : reason === 'appointment_booked' || reason === 'meeting' ? 'in_person'
      : reason === 'callback_resolved' ? 'call'
      : 'manual';
    const channel = evidence && defaultChannel ? defaultChannel : inferredChannel;
    try {
      await workspace.resolveObligation({
        reason,
        channel,
        source_type: evidence ? evidence.source_type : 'manual',
        source_id: evidence?.source_id,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch {
      // hook surfaces error on the workspace
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Mark conversation addressed"
      testId="messages-resolve-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={workspace.actionBusy}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} loading={workspace.actionBusy} testId="messages-resolve-submit">
            Mark addressed
          </Button>
        </>
      }
    >
      <p class="text-sm text-base-content/70 mb-3">
        This closes the current response cycle as resolved. Reading a conversation alone never addresses it.
      </p>
      {evidence && (
        <Alert variant="info" className="mb-3 text-sm" testId="messages-resolve-evidence">
          Resolving with linked evidence: {evidence.label}
        </Alert>
      )}
      {localError && <Alert variant="error" className="mb-3 text-sm">{localError}</Alert>}
      <div class="flex flex-col gap-3">
        <FormField label="Resolution reason">
          <SelectInput
            value={reason}
            onChange={(e: any) => setReason(e.currentTarget.value)}
            data-testid="messages-resolve-reason"
          >
            {Object.entries(RESOLVE_REASON_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Notes (optional)">
          <TextArea
            rows={3}
            value={notes}
            onInput={(e: any) => setNotes(e.currentTarget.value)}
            placeholder="What was done? Evidence is preserved with the obligation."
            data-testid="messages-resolve-notes"
          />
        </FormField>
      </div>
    </Modal>
  );
}

function DismissModal({ workspace, onClose }: { workspace: UseMessagesWorkspaceResult; onClose: () => void }) {
  const [reason, setReason] = useState('no_action_required');
  const [notes, setNotes] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const submit = async () => {
    if (reason === 'other' && !notes.trim()) {
      setLocalError('Notes are required when the reason is Other.');
      return;
    }
    try {
      await workspace.dismissObligation({ reason, notes: notes.trim() || undefined });
      onClose();
    } catch {
      // hook error
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Dismiss conversation response"
      testId="messages-dismiss-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={workspace.actionBusy}>Cancel</Button>
          <Button variant="error" onClick={() => void submit()} loading={workspace.actionBusy} testId="messages-dismiss-submit">
            Dismiss
          </Button>
        </>
      }
    >
      <p class="text-sm text-base-content/70 mb-3">
        Dismiss when the message needs no customer-facing reply. The reason is recorded.
      </p>
      {localError && <Alert variant="error" className="mb-3 text-sm">{localError}</Alert>}
      <div class="flex flex-col gap-3">
        <FormField label="Dismissal reason">
          <SelectInput value={reason} onChange={(e: any) => setReason(e.currentTarget.value)} data-testid="messages-dismiss-reason">
            {Object.entries(DISMISS_REASON_LABELS).filter(([value]) => value !== 'do_not_contact').map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Notes (optional)">
          <TextArea rows={3} value={notes} onInput={(e: any) => setNotes(e.currentTarget.value)} data-testid="messages-dismiss-notes" />
        </FormField>
      </div>
    </Modal>
  );
}

function ScheduleModal({ workspace, onClose }: { workspace: UseMessagesWorkspaceResult; onClose: () => void }) {
  const [kind, setKind] = useState<'follow_up' | 'callback' | 'appointment'>('follow_up');
  const [when, setWhen] = useState(localInputValue(60));
  const [notes, setNotes] = useState('');
  const [assigned, setAssigned] = useState('');
  const [markAddressed, setMarkAddressed] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const submit = async () => {
    if (!when) {
      setLocalError('Choose a date and time.');
      return;
    }
    const parsed = new Date(when);
    if (Number.isNaN(parsed.getTime())) {
      setLocalError('Enter a valid date and time.');
      return;
    }
    try {
      await workspace.scheduleCommitment({
        commitment_type: kind,
        scheduled_for: parsed.toISOString(),
        notes: notes.trim() || undefined,
        assigned_operator_id: assigned || undefined,
        mark_addressed: markAddressed,
      });
      onClose();
    } catch {
      // hook error
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Schedule follow-up"
      testId="messages-schedule-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={workspace.actionBusy}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} loading={workspace.actionBusy} testId="messages-schedule-submit">
            Schedule
          </Button>
        </>
      }
    >
      <p class="text-sm text-base-content/70 mb-3">
        Scheduling does not automatically satisfy the text response. Use the checkbox when this scheduling reply is the response.
      </p>
      {localError && <Alert variant="error" className="mb-3 text-sm">{localError}</Alert>}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label="Type">
          <SelectInput value={kind} onChange={(e: any) => setKind(e.currentTarget.value)} data-testid="messages-schedule-type">
            {Object.entries(SCHEDULE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Date & time">
          <TextInput type="datetime-local" value={when} onInput={(e: any) => setWhen(e.currentTarget.value)} data-testid="messages-schedule-when" />
        </FormField>
        <FormField label="Assign to" className="sm:col-span-2">
          <SelectInput value={assigned} onChange={(e: any) => setAssigned(e.currentTarget.value)} data-testid="messages-schedule-assignee">
            <option value="">Responsible employee / queue</option>
            {workspace.operators.map((op) => (
              <option key={op.id} value={op.id}>{op.display_name || op.username}</option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Notes" className="sm:col-span-2">
          <TextArea rows={2} value={notes} onInput={(e: any) => setNotes(e.currentTarget.value)} data-testid="messages-schedule-notes" />
        </FormField>
      </div>
      <label class="label cursor-pointer justify-start gap-2 mt-3">
        <input
          type="checkbox"
          class="checkbox checkbox-sm checkbox-primary"
          checked={markAddressed}
          onChange={(e: any) => setMarkAddressed(e.currentTarget.checked)}
          data-testid="messages-schedule-mark-addressed"
        />
        <span class="label-text text-sm">Also mark this text addressed (combined scheduling + resolution)</span>
      </label>
    </Modal>
  );
}

function AssociateModal({ workspace, onClose }: { workspace: UseMessagesWorkspaceResult; onClose: () => void }) {
  const currentConv = workspace.selectedConversation;
  const initialKind = currentConv?.entity_kind === 'agent' || currentConv?.entity_kind === 'buyer'
    ? currentConv.entity_kind
    : 'prospect';
  const [action, setAction] = useState<'create' | 'associate'>('associate');
  const [kind, setKind] = useState<'prospect' | 'agent' | 'buyer'>(initialKind as any);
  const [searchKind, setSearchKind] = useState<'all' | 'prospect' | 'agent' | 'buyer'>('all');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SmsContactSearchItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedContact, setSelectedContact] = useState<SmsContactSearchItem | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [confirmMerge, setConfirmMerge] = useState(false);
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (action !== 'associate') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      setSearchError(null);
      workspace.searchAssociationContacts(
        query.trim(),
        searchKind === 'all' ? undefined : searchKind,
      )
        .then((items) => {
          if (!cancelled) setResults(items);
        })
        .catch((err) => {
          if (!cancelled) {
            setResults([]);
            setSearchError(err instanceof Error ? err.message : 'Contact search failed.');
          }
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }, query.trim() ? 220 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [action, query, searchKind, workspace]);

  const submit = async () => {
    if (action === 'create' && !name.trim()) {
      setLocalError('A contact name is required.');
      return;
    }
    if (action === 'associate' && !selectedContact) {
      setLocalError('Search and select an existing contact.');
      return;
    }
    try {
      await workspace.associateContact({
        action,
        entity_kind: action === 'associate' ? selectedContact!.entity_kind : kind,
        entity_id: action === 'associate' ? selectedContact!.entity_id : undefined,
        name: action === 'create' ? name.trim() : undefined,
        address: action === 'create' ? address.trim() || undefined : undefined,
        confirm_merge: confirmMerge,
        reason: reason.trim() || undefined,
      });
      onClose();
    } catch {
      // hook error (e.g. merge confirmation required) remains visible on page
    }
  };

  const kindLabel = (k: string) => k === 'agent' ? 'Agent' : k === 'buyer' ? 'Buyer' : 'Seller prospect';

  return (
    <Modal
      open
      onClose={onClose}
      title="Associate sender"
      testId="messages-associate-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={workspace.actionBusy}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} loading={workspace.actionBusy} testId="messages-associate-submit">
            {action === 'create' ? 'Create & link contact' : 'Associate selected contact'}
          </Button>
        </>
      }
    >
      <p class="text-sm text-base-content/70 mb-3">
        Messages are never merged by phone alone. Search authorized contacts by name, brokerage/company, property address, or phone; creation/association is explicit and audited.
      </p>
      {localError && <Alert variant="error" className="mb-3 text-sm">{localError}</Alert>}
      <div class="flex flex-col gap-3">
        <div role="tablist" class="tabs tabs-boxed tabs-sm">
          <button type="button" role="tab" class={`tab ${action === 'create' ? 'tab-active' : ''}`} onClick={() => setAction('create')}>
            Create new contact
          </button>
          <button type="button" role="tab" class={`tab ${action === 'associate' ? 'tab-active' : ''}`} onClick={() => setAction('associate')}>
            Associate existing
          </button>
        </div>
        {action === 'create' ? (
          <>
            <FormField label="Contact type">
              <SelectInput value={kind} onChange={(e: any) => setKind(e.currentTarget.value)} data-testid="messages-associate-kind">
                <option value="prospect">Seller prospect</option>
                <option value="agent">Agent</option>
                <option value="buyer">Buyer</option>
              </SelectInput>
            </FormField>
            <FormField label="Full name">
              <TextInput value={name} onInput={(e: any) => setName(e.currentTarget.value)} data-testid="messages-associate-name" />
            </FormField>
            <FormField label="Property address (optional)">
              <TextInput value={address} onInput={(e: any) => setAddress(e.currentTarget.value)} data-testid="messages-associate-address" />
            </FormField>
          </>
        ) : (
          <>
            <div class="grid grid-cols-1 sm:grid-cols-[1fr_10rem] gap-2">
              <FormField label="Search contacts">
                <TextInput
                  value={query}
                  onInput={(e: any) => setQuery(e.currentTarget.value)}
                  placeholder="Name, brokerage/company, address, or phone…"
                  data-testid="messages-associate-search"
                />
              </FormField>
              <FormField label="Type">
                <SelectInput
                  value={searchKind}
                  onChange={(e: any) => setSearchKind(e.currentTarget.value)}
                  data-testid="messages-associate-search-kind"
                >
                  <option value="all">All types</option>
                  <option value="prospect">Seller prospects</option>
                  <option value="agent">Agents</option>
                  <option value="buyer">Buyers</option>
                </SelectInput>
              </FormField>
            </div>
            <div class="rounded-box border border-base-300 bg-base-200/40 max-h-64 overflow-y-auto" data-testid="messages-associate-results">
              {searchLoading ? (
                <div class="p-3 text-sm text-base-content/60 flex items-center gap-2">
                  <span class="loading loading-spinner loading-xs" /> Searching contacts…
                </div>
              ) : searchError ? (
                <div class="p-3 text-sm text-error">{searchError}</div>
              ) : results.length === 0 ? (
                <div class="p-3 text-sm text-base-content/55 italic">
                  No matching authorized contacts. Try another search or create a new contact.
                </div>
              ) : (
                <ul class="menu menu-sm p-1 w-full">
                  {results.map((item) => {
                    const selected = selectedContact?.entity_kind === item.entity_kind
                      && selectedContact?.entity_id === item.entity_id;
                    return (
                      <li key={`${item.entity_kind}:${item.entity_id}`}>
                        <button
                          type="button"
                          class={selected ? 'active' : ''}
                          onClick={() => {
                            setSelectedContact(item);
                            setKind(item.entity_kind);
                            setLocalError(null);
                          }}
                          data-testid={`messages-associate-result-${item.entity_kind}-${item.entity_id}`}
                        >
                          <div class="flex flex-col items-start gap-0.5 min-w-0 w-full">
                            <span class="flex items-center gap-1.5 flex-wrap">
                              <span class="font-semibold">{item.name}</span>
                              <span class="badge badge-xs badge-outline">{kindLabel(item.entity_kind)}</span>
                              {item.suggested && <span class="badge badge-xs badge-primary">Suggested · phone match</span>}
                              {selected && <span class="badge badge-xs badge-success">Selected</span>}
                            </span>
                            <span class="text-xs text-base-content/65 truncate max-w-full">
                              {item.subtitle}{item.phone ? ` · ${item.phone}` : ''}
                            </span>
                            {item.existing_conversation_id && (
                              <span class="text-[11px] text-warning">
                                Existing conversation — manager/admin merge confirmation required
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
            {selectedContact && (
              <div class="text-xs text-base-content/70" data-testid="messages-associate-selected">
                Selected: <strong>{selectedContact.name}</strong> ({kindLabel(selectedContact.entity_kind)})
                {selectedContact.phone ? ` · ${selectedContact.phone}` : ''}
              </div>
            )}
            <label class="label cursor-pointer justify-start gap-2">
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={confirmMerge}
                onChange={(e: any) => setConfirmMerge(e.currentTarget.checked)}
                data-testid="messages-associate-confirm-merge"
              />
              <span class="label-text text-sm">Manager/admin: confirm merge if that contact already has a conversation</span>
            </label>
          </>
        )}
        <FormField label="Reason / note (optional)">
          <TextInput value={reason} onInput={(e: any) => setReason(e.currentTarget.value)} />
        </FormField>
      </div>
    </Modal>
  );
}

function ClassifyModal({ workspace, onClose }: { workspace: UseMessagesWorkspaceResult; onClose: () => void }) {
  const [classification, setClassification] = useState<'spam' | 'wrong_number' | 'vendor' | 'unrelated'>('wrong_number');
  const [notes, setNotes] = useState('');
  const [clear, setClear] = useState(false);

  const submit = async () => {
    try {
      await workspace.classifyConversation({ classification, notes: notes.trim() || undefined, clear });
      onClose();
    } catch {
      // hook error
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Classify sender phone"
      testId="messages-classify-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={workspace.actionBusy}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} loading={workspace.actionBusy} testId="messages-classify-submit">
            {clear ? 'Clear classification' : 'Apply classification'}
          </Button>
        </>
      }
    >
      <div class="flex flex-col gap-3">
        <FormField label="Classification">
          <SelectInput value={classification} onChange={(e: any) => setClassification(e.currentTarget.value)} data-testid="messages-classify-value">
            <option value="wrong_number">Wrong number</option>
            <option value="spam">Spam</option>
            <option value="vendor">Vendor / sales</option>
            <option value="unrelated">Unrelated</option>
          </SelectInput>
        </FormField>
        <FormField label="Notes (optional)">
          <TextArea rows={2} value={notes} onInput={(e: any) => setNotes(e.currentTarget.value)} />
        </FormField>
        <label class="label cursor-pointer justify-start gap-2">
          <input type="checkbox" class="checkbox checkbox-sm" checked={clear} onChange={(e: any) => setClear(e.currentTarget.checked)} />
          <span class="label-text text-sm">Clear this classification instead (manager/admin)</span>
        </label>
      </div>
    </Modal>
  );
}

function DncModal({ workspace, onClose }: { workspace: UseMessagesWorkspaceResult; onClose: () => void }) {
  const [notes, setNotes] = useState('');
  const submit = async () => {
    try {
      await workspace.applyDnc(notes.trim() || undefined);
      onClose();
    } catch {
      // hook error
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Apply Do Not Contact"
      testId="messages-dnc-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={workspace.actionBusy}>Cancel</Button>
          <Button variant="error" onClick={() => void submit()} loading={workspace.actionBusy} testId="messages-dnc-submit">
            Apply DNC
          </Button>
        </>
      }
    >
      <Alert variant="warning" className="mb-3 text-sm">
        This blocks all texting and calling for this contact across the organization and closes the conversation. Inbound history is preserved.
      </Alert>
      <FormField label="Reason / note (optional)">
        <TextArea rows={2} value={notes} onInput={(e: any) => setNotes(e.currentTarget.value)} />
      </FormField>
    </Modal>
  );
}

function SettingsModal({ workspace, onClose }: { workspace: UseMessagesWorkspaceResult; onClose: () => void }) {
  const current = workspace.responseSettings;
  const [timezone, setTimezone] = useState(current?.timezone || 'America/New_York');
  const [days, setDays] = useState<number[]>(current?.business_days?.length ? current.business_days : [1, 2, 3, 4, 5]);
  const [start, setStart] = useState(minutesToTimeInput(current?.business_start_minutes ?? 540));
  const [end, setEnd] = useState(minutesToTimeInput(current?.business_end_minutes ?? 1020));
  const [threshold, setThreshold] = useState(String(current?.response_threshold_minutes ?? 120));
  const [monitoring, setMonitoring] = useState(current?.overdue_monitoring_enabled ?? true);
  const [localError, setLocalError] = useState<string | null>(null);

  const toggleDay = (day: number) => {
    setDays((cur) => (cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort()));
  };

  const submit = async () => {
    const thresholdNum = Number(threshold);
    if (!Number.isFinite(thresholdNum) || thresholdNum < 1) {
      setLocalError('Threshold must be at least 1 minute.');
      return;
    }
    const startMin = timeInputToMinutes(start);
    const endMin = timeInputToMinutes(end);
    if (endMin <= startMin) {
      setLocalError('End time must be after start time.');
      return;
    }
    if (days.length === 0) {
      setLocalError('Select at least one business day.');
      return;
    }
    try {
      await workspace.saveResponseSettings({
        organization_id: current?.organization_id || '',
        overdue_monitoring_enabled: monitoring,
        timezone: timezone.trim(),
        business_days: days,
        business_start_minutes: startMin,
        business_end_minutes: endMin,
        response_threshold_minutes: Math.round(thresholdNum),
      });
      onClose();
    } catch {
      // hook error shown on page
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="SMS response deadlines"
      testId="messages-settings-modal"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={workspace.actionBusy}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} loading={workspace.actionBusy} data-testid="messages-settings-submit">
            Save settings
          </Button>
        </>
      }
    >
      <p class="text-sm text-base-content/70 mb-3">
        Deadlines count only open business hours. Scheduled commitments are overdue 15 minutes after their time.
      </p>
      {localError && <Alert variant="error" className="mb-3 text-sm">{localError}</Alert>}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label="IANA timezone">
          <TextInput value={timezone} onInput={(e: any) => setTimezone(e.currentTarget.value)} placeholder="America/New_York" />
        </FormField>
        <FormField label="Response threshold (business minutes)">
          <TextInput type="number" min={1} max={10080} value={threshold} onInput={(e: any) => setThreshold(e.currentTarget.value)} />
        </FormField>
        <FormField label="Business day start">
          <TextInput type="time" value={start} onInput={(e: any) => setStart(e.currentTarget.value)} />
        </FormField>
        <FormField label="Business day end">
          <TextInput type="time" value={end} onInput={(e: any) => setEnd(e.currentTarget.value)} />
        </FormField>
      </div>
      <div class="mt-3">
        <div class="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-1">Business days</div>
        <div class="flex flex-wrap gap-2">
          {DAY_LABELS.map((day) => (
            <label key={day.value} class="label cursor-pointer gap-1 p-0">
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={days.includes(day.value)}
                onChange={() => toggleDay(day.value)}
              />
              <span class="label-text text-sm">{day.label}</span>
            </label>
          ))}
        </div>
      </div>
      <label class="label cursor-pointer justify-start gap-2 mt-3">
        <input type="checkbox" class="toggle toggle-sm toggle-primary" checked={monitoring} onChange={(e: any) => setMonitoring(e.currentTarget.checked)} />
        <span class="label-text text-sm">Enable overdue monitoring and notifications</span>
      </label>
    </Modal>
  );
}
