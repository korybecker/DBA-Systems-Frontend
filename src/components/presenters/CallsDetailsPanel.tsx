/**
 * frontend/src/components/presenters/CallsDetailsPanel.tsx
 *
 * Contextual details panel for the Calls workspace. Read-only in Phase 2B:
 * shows call metadata, contact candidates/context, authorized recording
 * playback, existing notes, linked callback work, recent activity, and links
 * to associated contacts / Messages. Callback resolution and post-call
 * outcomes belong to later milestones.
 */

import type { ComponentChildren } from 'preact';
import { Link } from 'wouter-preact';
import type {
  CallContactContext,
  CallDetail,
  CallItem,
  ObligationDetail,
} from '../../lib/calls';
import {
  callStateLabel,
  contactPath,
  contactTypeLabel,
  formatCallDuration,
  formatTimestamp,
  messagesPath,
  resultBadgeVariant,
} from '../../lib/calls';
import { CallButton } from '../common/CallButton';
import { RecordingPlayer } from '../common/CallHistory';
import { Alert, Badge, Button, Card, CardBody, EmptyState, LoadingBlock } from '../ui';

export interface CallsDetailsPanelProps {
  callDetail: CallDetail | null;
  obligationDetail: ObligationDetail | null;
  loading: boolean;
  error: string | null;
  restricted: boolean;
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
  onSelectCall: (callId: string) => void;
  onClose: () => void;
  onReviewForwarded?: (
    callId: string,
    action: 'confirm_handling' | 'create_callback',
    notes?: string,
  ) => Promise<void>;
  forwardActionBusy?: boolean;
  onRecordOutcome?: (call: CallItem) => void;
  onCorrectOutcome?: (call: CallItem) => void;
}

function DirectionBadge({ direction }: { direction: 'inbound' | 'outbound' }) {
  return (
    <Badge variant={direction === 'inbound' ? 'info' : 'primary'} size="xs">
      {direction === 'inbound' ? 'Inbound' : 'Outbound'}
    </Badge>
  );
}

function ResultBadge({ item }: { item: CallItem }) {
  return (
    <Badge variant={resultBadgeVariant(item.result_code)} size="xs">
      {item.result_label}
    </Badge>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ComponentChildren;
}) {
  return (
    <div>
      <dt class="text-[11px] uppercase tracking-wide text-base-content/50">{label}</dt>
      <dd class="text-sm mt-0.5 break-words">{children}</dd>
    </div>
  );
}

function SectionTitle({ children }: { children: ComponentChildren }) {
  return (
    <h3 class="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-2">
      {children}
    </h3>
  );
}

function callActions(item: CallItem, contact: CallContactContext) {
  const contactHref = contactPath(contact.contact_type, contact.contact_id);
  const textHref = messagesPath(
    contact.contact_type,
    contact.contact_id,
    contact.name,
    contact.phone ?? item.contact_phone,
  );
  const phone = item.contact_phone || contact.phone;
  const metadata =
    contact.contact_type === 'agent'
      ? { agentId: contact.contact_id }
      : contact.contact_type === 'buyer'
        ? { buyerId: contact.contact_id }
        : contact.contact_type === 'lead'
          ? { leadId: contact.contact_id }
          : undefined;
  return { contactHref, textHref, phone, metadata };
}

function ContactCandidates({ contact }: { contact: CallContactContext }) {
  if (contact.candidates.length === 0) return null;
  const ambiguous = contact.resolution === 'ambiguous' || contact.shared_line;
  return (
    <div class="mt-2">
      <div class="text-xs text-base-content/60 mb-1.5">
        {ambiguous
          ? 'This number matches multiple contacts. Select the correct context in the source record.'
          : contact.resolution === 'context'
            ? 'Contact candidates for this number'
            : 'Matched contact'}
      </div>
      <ul class="space-y-1.5">
        {contact.candidates.map((candidate) => {
          const href = contactPath(candidate.entity_type, candidate.entity_id);
          return (
            <li
              key={candidate.context_key}
              class="flex items-center justify-between gap-2 rounded-box bg-base-200/60 px-2 py-1.5"
            >
              <div class="min-w-0">
                <div class="text-sm font-medium truncate">
                  {candidate.name || 'Unnamed contact'}
                </div>
                <div class="text-xs text-base-content/60 flex flex-wrap items-center gap-1">
                  <span>{contactTypeLabel(candidate.entity_type)}</span>
                  {candidate.phone && <span>· {candidate.phone}</span>}
                  {candidate.relationship_status && <span>· {candidate.relationship_status}</span>}
                  {candidate.match_sources.includes('manual_association') && (
                    <Badge variant="secondary" size="xs">Associated</Badge>
                  )}
                  {candidate.match_sources.includes('secondary') && (
                    <Badge variant="secondary" size="xs">Secondary phone</Badge>
                  )}
                </div>
              </div>
              {href && (
                <Link href={href} class="btn btn-ghost btn-xs shrink-0">
                  Open
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CallDetailPanel({
  detail,
  createRecordingAudioUrl,
  onSelectCall,
  onReviewForwarded,
  forwardActionBusy,
  onRecordOutcome,
  onCorrectOutcome,
}: {
  detail: CallDetail;
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
  onSelectCall: (callId: string) => void;
  onReviewForwarded?: (
    callId: string,
    action: 'confirm_handling' | 'create_callback',
    notes?: string,
  ) => Promise<void>;
  forwardActionBusy?: boolean;
  onRecordOutcome?: (call: CallItem) => void;
  onCorrectOutcome?: (call: CallItem) => void;
}) {
  const { call, contact } = detail;
  const linked = detail.linked_actions;
  const { contactHref, textHref, phone, metadata } = callActions(call, contact);
  const associatedEntries = Object.entries(detail.associated_context).filter(
    ([, value]) => value !== null && value !== undefined && value !== '',
  );

  return (
    <div class="space-y-4" data-testid="call-detail-panel">
      <div>
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <h2 class="text-lg font-bold truncate" data-testid="call-detail-contact">
              {contact.name}
            </h2>
            <div class="text-sm text-base-content/70">{contact.phone || call.contact_phone || 'No phone number'}</div>
          </div>
          <div class="flex flex-col items-end gap-1 shrink-0">
            <DirectionBadge direction={call.direction} />
            <ResultBadge item={call} />
          </div>
        </div>
        <div class="text-xs text-base-content/60 mt-1">
          {formatTimestamp(call.created_at)} · {formatCallDuration(call.duration)}
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        {phone && (
          <CallButton
            phoneNumber={phone}
            label="Call"
            size="sm"
            metadata={metadata}
          />
        )}
        {textHref && (
          <Link href={textHref} class="btn btn-primary btn-sm">
            Text
          </Link>
        )}
        {contactHref && (
          <Link href={contactHref} class="btn btn-ghost btn-sm">
            Open contact
          </Link>
        )}
        {textHref && (
          <Link href={textHref} class="btn btn-ghost btn-sm">
            View in Messages
          </Link>
        )}
        {call.can_record_outcome && onRecordOutcome && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onRecordOutcome(call)}
            data-testid="call-record-outcome"
          >
            Record outcome
          </Button>
        )}
        {call.can_correct_outcome && onCorrectOutcome && (
          <Button
            variant="ghost"
            outline
            size="sm"
            onClick={() => onCorrectOutcome(call)}
            data-testid="call-correct-outcome"
          >
            Correct outcome
          </Button>
        )}
      </div>

      {contact.restricted && (
        <Alert variant="warning">
          Contact details are restricted by your access scope. You can see your own call
          activity without unrestricted access to this contact's private information.
        </Alert>
      )}

      {call.inbound_handling === 'forwarded_unconfirmed' && (
        <Alert variant="warning" testId="forwarded-unconfirmed-alert">
          <div class="font-semibold">Forwarded — Handling Unconfirmed</div>
          <div class="text-xs mt-1">
            The provider reported this forwarded call as completed, but no internal employee accepted
            it. It is not attributed, not counted as a meaningful conversation, and does not resolve
            callback obligations. Review whether someone handled it or create callback work.
          </div>
          {onReviewForwarded && (
            <div class="flex flex-wrap gap-2 mt-2">
              <Button
                variant="secondary"
                size="xs"
                disabled={forwardActionBusy}
                onClick={() => onReviewForwarded(call.id, 'confirm_handling')}
              >
                Confirm Handling
              </Button>
              <Button
                variant="primary"
                size="xs"
                disabled={forwardActionBusy}
                onClick={() => onReviewForwarded(call.id, 'create_callback')}
              >
                Create Callback Work
              </Button>
            </div>
          )}
        </Alert>
      )}
      {call.inbound_handling === 'forwarded_confirmed' && (
        <Alert variant="info">Forwarded — Handling Confirmed by review.</Alert>
      )}

      <div>
        <SectionTitle>Call details</SectionTitle>
        <dl class="grid grid-cols-2 gap-x-4 gap-y-3">
          <Field label="Type">{call.contact_type_label}</Field>
          <Field label="Employee">{call.employee_name || 'Not attributed'}</Field>
          <Field label="Call result">{call.result_label}</Field>
          <Field label="Duration">{formatCallDuration(call.duration)}</Field>
          <Field label="Relationship status">{contact.relationship_status || '—'}</Field>
          <Field label="Relationship owner">{contact.relationship_owner_name || '—'}</Field>
          <Field label="Business outcome">{call.business_outcome_label || 'Not recorded'}</Field>
          <Field label="Outcome state">
            {call.outcome_state === 'required'
              ? 'Outcome required'
              : call.outcome_state === 'recorded'
                ? 'Recorded'
                : 'Not required'}
            {call.business_outcome_source ? ` · ${call.business_outcome_source}` : ''}
          </Field>
          {call.outcome_recorded_at && (
            <Field label="Outcome recorded">
              {call.outcome_recorded_by_name || 'System'} · {formatTimestamp(call.outcome_recorded_at)}
            </Field>
          )}
          <Field label="Call context">{call.call_context}</Field>
        </dl>
        <details class="mt-3 text-sm" data-testid="call-admin-details">
          <summary class="cursor-pointer text-xs font-semibold uppercase tracking-wide text-base-content/50 select-none">
            Administrative &amp; technical details
          </summary>
          <dl class="grid grid-cols-2 gap-x-4 gap-y-3 mt-2">
            <Field label="Provider status">{call.provider_status || '—'}</Field>
            {(call.inbound_handling || call.recording_duration) && (
              <Field label="Call handling">
                {call.inbound_handling === 'forwarded_unconfirmed'
                  ? 'Forwarded — Handling Unconfirmed'
                  : call.inbound_handling === 'forwarded_confirmed'
                    ? 'Forwarded — Handling Confirmed'
                    : call.inbound_handling || '—'}
                {call.recording_duration ? ` · recording ${formatCallDuration(call.recording_duration)}` : ''}
              </Field>
            )}
            <Field label="Meaningful interaction">{call.meaningful_interaction ? 'Yes' : 'No'}</Field>
            {call.legacy_disposition && (
              <Field label="Legacy disposition">{call.legacy_disposition}</Field>
            )}
          </dl>
        </details>
      </div>

      {!contact.restricted && (
        <div>
          <SectionTitle>Contact context</SectionTitle>
          {contact.relationship_owner_name && (
            <div class="text-sm mb-1">
              Owned by <span class="font-medium">{contact.relationship_owner_name}</span>
              {contact.relationship_status ? (
                <Badge variant="secondary" size="xs" className="ml-2">
                  {contact.relationship_status}
                </Badge>
              ) : null}
            </div>
          )}
          <ContactCandidates contact={contact} />
          {associatedEntries.length > 0 && (
            <dl class="grid grid-cols-2 gap-x-4 gap-y-2 mt-3">
              {associatedEntries.map(([key, value]) => (
                <Field key={key} label={key.replace(/_/g, ' ')}>
                  {String(value)}
                </Field>
              ))}
            </dl>
          )}
        </div>
      )}

      <div>
        <SectionTitle>Recording</SectionTitle>
        {call.recording_authorized && call.recording_sid ? (
          <RecordingPlayer
            recordingSid={call.recording_sid}
            createRecordingAudioUrl={createRecordingAudioUrl}
          />
        ) : call.recording_available ? (
          <div class="text-sm text-base-content/60">
            A recording exists but is restricted by organization, domain, or operator permissions.
          </div>
        ) : (
          <div class="text-sm text-base-content/60">No recording available.</div>
        )}
      </div>

      {linked && (
        <div data-testid="call-linked-actions">
          <SectionTitle>Outcome attribution &amp; linked actions</SectionTitle>
          <div class="space-y-2 text-sm">
            {linked.events.length > 0 && (
              <div>
                <div class="text-xs font-semibold text-base-content/60 mb-1">
                  Follow-ups &amp; appointments
                </div>
                <ul class="space-y-1.5">
                  {linked.events.map((ev) => (
                    <li key={ev.id} class="rounded-box bg-base-200/60 p-2">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <Badge variant="info" size="xs">
                          {ev.event_purpose === 'appointment'
                            ? 'Appointment'
                            : ev.event_purpose === 'callback'
                              ? 'Callback'
                              : 'Follow-up'}
                        </Badge>
                        <Badge
                          variant={
                            ev.status === 'Completed'
                              ? 'success'
                              : ev.status === 'No Show'
                                ? 'error'
                                : ev.status === 'Canceled'
                                  ? 'ghost'
                                  : 'warning'
                          }
                          size="xs"
                        >
                          {ev.status}
                        </Badge>
                        <span class="text-xs text-base-content/60">
                          {formatTimestamp(ev.event_time)}
                        </span>
                      </div>
                      <div class="text-xs text-base-content/70 mt-1">
                        Booked by {ev.booked_by_operator_name || '—'}
                        {' · '}Assigned to {ev.assigned_operator_name || 'Unassigned'}
                        {ev.completed_by_operator_id
                          ? ` · Completed ${formatTimestamp(ev.completed_at)}`
                          : ''}
                        {ev.no_show_at ? ` · No show ${formatTimestamp(ev.no_show_at)}` : ''}
                        {ev.reschedule_count
                          ? ` · Rescheduled ${ev.reschedule_count}× (last ${formatTimestamp(ev.rescheduled_at)})`
                          : ''}
                      </div>
                      {ev.notes && (
                        <div class="text-xs text-base-content/60 mt-1 break-words">{ev.notes}</div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {linked.relationship_changes.length > 0 && (
              <div>
                <div class="text-xs font-semibold text-base-content/60 mb-1">
                  Relationship changes
                </div>
                <ul class="space-y-1">
                  {linked.relationship_changes.map((change) => (
                    <li key={change.id} class="rounded-box bg-base-200/60 p-2 text-xs">
                      <span class="font-medium">
                        {change.previous_status || '—'} → {change.new_status || '—'}
                      </span>
                      {change.reason ? ` · ${change.reason}` : ''}
                      {change.changed_by_name ? ` · by ${change.changed_by_name}` : ''}
                      {change.notes ? (
                        <div class="text-base-content/60 mt-0.5">{change.notes}</div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {linked.suppressions.length > 0 && (
              <div>
                <div class="text-xs font-semibold text-base-content/60 mb-1">
                  Do Not Contact suppression
                </div>
                <ul class="space-y-1">
                  {linked.suppressions.map((s) => (
                    <li key={s.id} class="rounded-box bg-base-200/60 p-2 text-xs">
                      Channel: {s.channel} · Scope: {s.scope}
                      {s.reason ? ` · ${s.reason}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {linked.outcome_submissions.length > 0 && (
              <div>
                <div class="text-xs font-semibold text-base-content/60 mb-1">Outcome history</div>
                <ul class="space-y-1">
                  {linked.outcome_submissions.map((sub) => (
                    <li key={sub.id} class="rounded-box bg-base-200/60 p-2 text-xs">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="font-medium">
                          {sub.submission_type === 'correction' ? 'Correction' : 'Recorded'}:
                          {' '}
                          {sub.previous_outcome
                            ? `${sub.previous_outcome.replace(/_/g, ' ')} → `
                            : ''}
                          {sub.business_outcome.replace(/_/g, ' ')}
                        </span>
                        <span class="text-base-content/50">{formatTimestamp(sub.created_at)}</span>
                      </div>
                      <div class="text-base-content/60 mt-0.5">
                        {sub.actor_name || 'System'}
                        {sub.correction_reason ? ` · ${sub.correction_reason}` : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {linked.meaningful_interaction && (
              <div class="text-xs text-base-content/70">
                Meaningful interaction recorded
                {linked.meaningful_interaction.occurred_at
                  ? ` · ${formatTimestamp(linked.meaningful_interaction.occurred_at)}`
                  : ''}
              </div>
            )}
            {linked.events.length === 0 &&
              linked.relationship_changes.length === 0 &&
              linked.suppressions.length === 0 &&
              linked.outcome_submissions.length === 0 &&
              !linked.meaningful_interaction && (
                <div class="text-sm text-base-content/60">
                  No outcome-linked actions recorded for this call.
                </div>
              )}
          </div>
        </div>
      )}

      {detail.obligations.length > 0 && (
        <div>
          <SectionTitle>Callback obligation</SectionTitle>
          <div class="space-y-2">
            {detail.obligations.map((ob) => (
              <div key={ob.id} class="rounded-box bg-base-200/60 p-3 text-sm">
                <div class="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={ob.state === 'needs_callback' ? 'warning' : ob.state === 'scheduled' ? 'info' : 'ghost'}
                    size="xs"
                  >
                    {callStateLabel(ob.state)}
                  </Badge>
                  {ob.is_overdue && <Badge variant="error" size="xs">Overdue</Badge>}
                  <span class="text-xs text-base-content/60">
                    {ob.source_count} missed call{ob.source_count === 1 ? '' : 's'}
                  </span>
                </div>
                <div class="mt-1 text-xs text-base-content/70">
                  Responsible: {ob.assigned_operator_name || 'Unassigned'}
                  {ob.attempt_count > 0 ? ` · ${ob.attempt_count} attempt${ob.attempt_count === 1 ? '' : 's'}` : ''}
                </div>
                <div class="text-xs text-base-content/60 mt-0.5">
                  First missed {formatTimestamp(ob.first_source_at || ob.first_required_attention_at)}
                  {ob.last_source_at ? ` · Most recent ${formatTimestamp(ob.last_source_at)}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <SectionTitle>Communication notes</SectionTitle>
        {detail.notes.length === 0 ? (
          <div class="text-sm text-base-content/60">No communication notes yet.</div>
        ) : (
          <ul class="space-y-2">
            {detail.notes.map((note) => (
              <li key={note.id} class="rounded-box bg-base-200/60 p-2.5">
                <div class="text-sm whitespace-pre-wrap break-words">{note.body}</div>
                <div class="text-xs text-base-content/50 mt-1">
                  {note.author_name || 'System'} · {formatTimestamp(note.created_at)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {detail.recent_messages.length > 0 && (
        <div>
          <SectionTitle>Recent messages</SectionTitle>
          <ul class="space-y-2">
            {detail.recent_messages.map((msg) => (
              <li key={msg.id} class="rounded-box bg-base-200/60 p-2.5">
                <div class="text-xs text-base-content/50 flex items-center justify-between gap-2">
                  <span>{msg.direction === 'inbound' ? 'Inbound' : 'Outbound'}</span>
                  <span>{formatTimestamp(msg.created_at)}</span>
                </div>
                <div class="text-sm mt-0.5 break-words line-clamp-3">{msg.body || '—'}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {detail.recent_calls.length > 0 && (
        <div>
          <SectionTitle>Recent calls</SectionTitle>
          <ul class="space-y-1.5">
            {detail.recent_calls.map((recent) => (
              <li key={recent.id}>
                <button
                  type="button"
                  class="w-full text-left rounded-box bg-base-200/60 hover:bg-base-300/60 px-2.5 py-2 transition-colors"
                  onClick={() => onSelectCall(recent.id)}
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm font-medium">{recent.result_label}</span>
                    <span class="text-xs text-base-content/60">{formatTimestamp(recent.created_at)}</span>
                  </div>
                  <div class="text-xs text-base-content/60">
                    {recent.direction === 'inbound' ? 'Inbound' : 'Outbound'} · {recent.employee_name || 'Unattributed'} · {formatCallDuration(recent.duration)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ObligationDetailPanel({
  detail,
  onSelectCall,
}: {
  detail: ObligationDetail;
  onSelectCall: (callId: string) => void;
}) {
  const ob = detail.obligation;
  return (
    <div class="space-y-4" data-testid="obligation-detail-panel">
      <div>
        <div class="text-[11px] uppercase tracking-wide text-base-content/50">Grouped callback</div>
        <h2 class="text-lg font-bold truncate">{ob.contact_name}</h2>
        <div class="text-sm text-base-content/70">{ob.contact_phone || ob.phone_key}</div>
        <div class="flex flex-wrap items-center gap-2 mt-2">
          <Badge variant={ob.state === 'needs_callback' ? 'warning' : 'info'} size="xs">
            {callStateLabel(ob.state)}
          </Badge>
          <Badge variant="secondary" size="xs">{ob.contact_type_label}</Badge>
          {ob.is_overdue && <Badge variant="error" size="xs">Overdue</Badge>}
        </div>
      </div>

      <Alert variant="info">
        Callback assignment and resolution actions are scheduled for the Callback management
        milestone. This view is read-only.
      </Alert>

      <dl class="grid grid-cols-2 gap-x-4 gap-y-3">
        <Field label="Missed calls">{ob.source_count}</Field>
        <Field label="Attempts">{ob.attempt_count}</Field>
        <Field label="First missed">{formatTimestamp(ob.first_missed_at || ob.first_required_attention_at)}</Field>
        <Field label="Most recent missed">{formatTimestamp(ob.last_missed_at || ob.last_activity_at)}</Field>
        <Field label="Responsible">{ob.assigned_operator_name || 'Unassigned'}</Field>
        <Field label="Last attempt">{formatTimestamp(ob.last_attempt_at)}</Field>
        <Field label="Relationship owner">{ob.relationship_owner_name || '—'}</Field>
        <Field label="Relationship status">{ob.relationship_status || '—'}</Field>
        {ob.scheduled_for && (
          <Field label="Scheduled for">{formatTimestamp(ob.scheduled_for)}</Field>
        )}
        {ob.legacy_source_list_id && (
          <Field label="Legacy source list">{ob.legacy_source_list_id}</Field>
        )}
      </dl>

      <div>
        <SectionTitle>Missed calls</SectionTitle>
        {detail.calls.length === 0 ? (
          <div class="text-sm text-base-content/60">
            No visible underlying calls for your access scope.
          </div>
        ) : (
          <ul class="space-y-1.5">
            {detail.calls.map((call) => (
              <li key={call.id}>
                <button
                  type="button"
                  class="w-full text-left rounded-box bg-base-200/60 hover:bg-base-300/60 px-2.5 py-2 transition-colors"
                  onClick={() => onSelectCall(call.id)}
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm font-medium">{call.result_label}</span>
                    <span class="text-xs text-base-content/60">{formatTimestamp(call.created_at)}</span>
                  </div>
                  <div class="text-xs text-base-content/60">
                    {call.direction === 'inbound' ? 'Inbound' : 'Outbound'} · {call.contact_phone || 'No phone'} · {formatCallDuration(call.duration)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {detail.notes.length > 0 && (
        <div>
          <SectionTitle>Communication notes</SectionTitle>
          <ul class="space-y-2">
            {detail.notes.map((note) => (
              <li key={note.id} class="rounded-box bg-base-200/60 p-2.5">
                <div class="text-sm whitespace-pre-wrap break-words">{note.body}</div>
                <div class="text-xs text-base-content/50 mt-1">
                  {note.author_name || 'System'} · {formatTimestamp(note.created_at)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function CallsDetailsPanel({
  callDetail,
  obligationDetail,
  loading,
  error,
  restricted,
  createRecordingAudioUrl,
  onSelectCall,
  onClose,
  onReviewForwarded,
  forwardActionBusy,
  onRecordOutcome,
  onCorrectOutcome,
}: CallsDetailsPanelProps) {
  return (
    <Card className="h-fit xl:sticky xl:top-20" testId="calls-details-card">
      <CardBody className="p-4">
        <div class="flex items-center justify-between gap-2 mb-2">
          <div class="text-sm font-semibold">Details</div>
          {(callDetail || obligationDetail || error) && (
            <Button variant="ghost" size="xs" onClick={onClose} aria-label="Close details">
              Close
            </Button>
          )}
        </div>
        {loading ? (
          <LoadingBlock height="h-48" size="md" />
        ) : restricted ? (
          <Alert variant="error">{error || 'You are not authorized to view this detail.'}</Alert>
        ) : error ? (
          <Alert variant="error">{error}</Alert>
        ) : callDetail ? (
          <CallDetailPanel
            detail={callDetail}
            createRecordingAudioUrl={createRecordingAudioUrl}
            onSelectCall={onSelectCall}
            onReviewForwarded={onReviewForwarded}
            forwardActionBusy={forwardActionBusy}
            onRecordOutcome={onRecordOutcome}
            onCorrectOutcome={onCorrectOutcome}
          />
        ) : obligationDetail ? (
          <ObligationDetailPanel detail={obligationDetail} onSelectCall={onSelectCall} />
        ) : (
          <EmptyState testId="calls-details-empty">
            Select a call or callback group to see details.
          </EmptyState>
        )}
      </CardBody>
    </Card>
  );
}
