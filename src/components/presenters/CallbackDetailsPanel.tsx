/**
 * frontend/src/components/presenters/CallbackDetailsPanel.tsx
 *
 * Phase 2C contextual callback details panel: identity/contact evidence,
 * responsibility vs relationship ownership, schedule, restrictions,
 * permissions-driven actions, linked source communications, attempt and audit
 * timelines, and internal notes. All mutations/props flow from
 * useCallbackWorkspace; this component is pure UI.
 */

import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import type { UseCallbackWorkspaceResult } from '../../hooks/useCallbackWorkspace';
import {
  CALLBACK_SOURCE_ROLE_LABELS,
  DISMISSAL_REASON_LABELS,
  callStateLabel,
  contactTypeLabel,
  formatCallDuration,
  formatElapsedSince,
  formatTimestamp,
} from '../../lib/calls';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  LoadingBlock,
  TextArea,
} from '../ui';

function SectionTitle({ children }: { children: any }) {
  return (
    <h3 class="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-2">
      {children}
    </h3>
  );
}

function Field({ label, children }: { label: string; children: any }) {
  return (
    <div>
      <dt class="text-[11px] uppercase tracking-wide text-base-content/50">{label}</dt>
      <dd class="text-sm mt-0.5 break-words">{children}</dd>
    </div>
  );
}

function eventSummary(event: any): string {
  const type = event.event_type as string;
  if (type === 'assigned' || type === 'reassigned') {
    const prev = event.previous_assignee_name || 'Unassigned';
    const next = event.new_assignee_name || 'Unassigned';
    return `${prev} → ${next}`;
  }
  if (type === 'released') return `${event.previous_assignee_name || 'Unassigned'} → Unassigned`;
  if (type === 'source_linked') return event.reason || 'Source linked';
  if (type === 'scheduled' || type === 'rescheduled') {
    const meta = typeof event.metadata === 'string' ? safeJson(event.metadata) : event.metadata || {};
    return meta.scheduled_for ? `Deadline ${formatTimestamp(meta.scheduled_for)}` : type;
  }
  if (type === 'merged') return 'Obligation history merged';
  return event.reason || type.replace(/_/g, ' ');
}

function safeJson(value: string): any {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

export function CallbackDetailsPanel({ workspace }: { workspace: UseCallbackWorkspaceResult }) {
  const { detail, timeline, detailLoading, detailError, selectedId } = workspace;
  const [noteDraft, setNoteDraft] = useState('');
  const item = detail?.obligation;
  const perms = item?.permissions;

  useEffect(() => {
    setNoteDraft('');
  }, [selectedId]);

  const addNote = async () => {
    if (!item || !noteDraft.trim()) return;
    await workspace.addNote(item, noteDraft.trim());
    setNoteDraft('');
  };

  return (
    <Card className="h-fit xl:sticky xl:top-20" testId="callback-details-card">
      <CardBody className="p-4">
        <div class="flex items-center justify-between gap-2 mb-2">
          <div class="text-sm font-semibold">Callback details</div>
          {(detail || detailError) && (
            <Button variant="ghost" size="xs" onClick={workspace.clearSelection} aria-label="Close callback details">
              Close
            </Button>
          )}
        </div>

        {workspace.actionSuccess && (
          <Alert variant="success" className="mb-3" testId="callback-action-success">
            {workspace.actionSuccess}
          </Alert>
        )}
        {workspace.actionError && (
          <Alert variant="error" className="mb-3" testId="callback-action-error">
            {workspace.actionError}
          </Alert>
        )}

        {detailLoading ? (
          <LoadingBlock height="h-48" size="md" />
        ) : detailError ? (
          <Alert variant="error">{detailError}</Alert>
        ) : !item ? (
          <EmptyState testId="callback-details-empty">
            Select a callback row to inspect its history and available actions.
          </EmptyState>
        ) : (
          <div class="space-y-4" data-testid="callback-detail-panel">
            <div>
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <h2 class="text-lg font-bold truncate">{item.contact_name}</h2>
                  <div class="text-sm text-base-content/70">
                    {item.contact_phone || item.phone_key}
                    {item.phone_key && item.contact_phone && item.contact_phone !== item.phone_key ? ` · ${item.phone_key}` : ''}
                  </div>
                </div>
                <div class="flex flex-col items-end gap-1 shrink-0">
                  <Badge variant={item.state === 'needs_callback' ? 'warning' : item.state === 'scheduled' ? 'info' : 'ghost'} size="xs">
                    {callStateLabel(item.state)}
                  </Badge>
                  {item.is_overdue && <Badge variant="error" size="xs">Overdue</Badge>}
                  {item.is_restricted && <Badge variant="error" size="xs">Contact Restricted</Badge>}
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 mt-2">
                <Badge variant="secondary" size="xs">{contactTypeLabel(item.contact_type)}</Badge>
                {item.identity_uncertain && <Badge variant="warning" size="xs">Identity uncertain</Badge>}
                {item.identity_uncertain && (
                  <span class="text-xs text-base-content/60">Review candidates before associating.</span>
                )}
              </div>
            </div>

            {item.is_restricted && (
              <Alert variant="warning" testId="callback-restricted-alert">
                <div class="font-semibold">Contact Restricted</div>
                <div class="text-xs mt-1">
                  Prohibited outbound communication actions are disabled. Review the restriction or
                  dismiss this callback; inbound activity never revokes DNC/suppression automatically.
                </div>
                {(item.restriction_details?.length ?? 0) > 0 && (
                  <ul class="list-disc pl-5 text-xs mt-1">
                    {item.restriction_details!.filter(Boolean).map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                )}
                {(item.restriction_reasons?.length ?? 0) > 0 && (
                  <div class="text-xs mt-1 opacity-80">{item.restriction_reasons!.join(' · ')}</div>
                )}
              </Alert>
            )}

            <div class="flex flex-wrap gap-2">
              {perms?.can_call && (
                <Button variant="primary" size="sm" onClick={() => workspace.callBack(item)} loading={workspace.actionBusy} disabled={workspace.actionBusy} data-testid="detail-call-back">
                  Call Back
                </Button>
              )}
              {perms?.can_claim && (
                <Button variant="primary" size="sm" onClick={() => workspace.claim(item)} disabled={workspace.actionBusy} data-testid="detail-claim">
                  Claim
                </Button>
              )}
              {perms?.can_schedule && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    workspace.openModal({
                      type: 'schedule',
                      item,
                      reschedule: item.state === 'scheduled',
                      successfulContact: false,
                    })
                  }
                  disabled={workspace.actionBusy}
                  data-testid="detail-schedule"
                >
                  {item.state === 'scheduled' ? 'Reschedule' : 'Schedule'}
                </Button>
              )}
              {item.state === 'scheduled' && perms?.can_schedule && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (window.confirm('Cancel this callback schedule and return it to Needs Callback?')) {
                      workspace.cancelSchedule(item);
                    }
                  }}
                  disabled={workspace.actionBusy}
                >
                  Cancel schedule
                </Button>
              )}
              {perms?.can_assign && (
                <Button variant="secondary" size="sm" onClick={() => workspace.openModal({ type: 'assign', item })} disabled={workspace.actionBusy}>
                  {item.assigned_operator_id ? 'Delegate / Reassign' : 'Assign'}
                </Button>
              )}
              {perms?.can_release && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (window.confirm('Release this callback back to the authorized queue?')) {
                      workspace.release(item);
                    }
                  }}
                  disabled={workspace.actionBusy}
                >
                  Release
                </Button>
              )}
              {perms?.can_resolve && (
                <Button variant="success" size="sm" onClick={() => workspace.openModal({ type: 'resolve', item })} disabled={workspace.actionBusy} data-testid="detail-resolve">
                  Resolve
                </Button>
              )}
              {perms?.can_dismiss && (
                <Button variant="warning" size="sm" onClick={() => workspace.openModal({ type: 'dismiss', item })} disabled={workspace.actionBusy} data-testid="detail-dismiss">
                  Dismiss…
                </Button>
              )}
              {perms?.can_reopen && (
                <Button variant="primary" size="sm" onClick={() => workspace.reopen(item)} disabled={workspace.actionBusy}>
                  Reopen
                </Button>
              )}
            </div>

            <div class="flex flex-wrap gap-2">
              {perms?.can_associate && (
                <Button variant="ghost" size="xs" onClick={() => workspace.openModal({ type: 'associate', item })} disabled={workspace.actionBusy}>
                  {item.contact_type ? 'Correct Contact' : 'Associate Contact'}
                </Button>
              )}
              {perms?.can_create_contact && (
                <Button variant="ghost" size="xs" onClick={() => workspace.openModal({ type: 'create_contact', item })} disabled={workspace.actionBusy}>
                  Create Contact
                </Button>
              )}
              {perms?.can_classify && (
                <Button variant="ghost" size="xs" onClick={() => workspace.openModal({ type: 'classify', item })} disabled={workspace.actionBusy}>
                  Classify Phone
                </Button>
              )}
              <Link
                href={`/calls?view=all&q=${encodeURIComponent(item.contact_phone || item.phone_key || '')}`}
                class="btn btn-ghost btn-xs"
              >
                View Communication History
              </Link>
            </div>

            <dl class="grid grid-cols-2 gap-x-4 gap-y-3">
              <Field label="Responsible employee">{item.assigned_operator_name || 'Unassigned'}</Field>
              <Field label="Relationship owner">{item.relationship_owner_name || '—'}</Field>
              <Field label="Missed calls">{item.source_count}</Field>
              <Field label="Attempts">{item.attempt_count}</Field>
              <Field label="Outstanding age">
                {formatElapsedSince(item.first_missed_at || item.first_required_attention_at)}
              </Field>
              <Field label="First missed">{formatTimestamp(item.first_missed_at || item.first_required_attention_at)}</Field>
              <Field label="Most recent missed">{formatTimestamp(item.last_missed_at || item.last_activity_at)}</Field>
              <Field label="First addressed">{formatTimestamp(item.first_addressed_at)}</Field>
              <Field label="First successful contact">{formatTimestamp(item.first_successful_contact_at)}</Field>
              <Field label="Last attempt">{formatTimestamp(item.last_attempt_at)}</Field>
              <Field label="Relationship status">{item.relationship_status || '—'}</Field>
              {item.scheduled_for && <Field label="Scheduled for">{formatTimestamp(item.scheduled_for)}</Field>}
              {item.scheduled_event_notes && <Field label="Follow-up notes">{item.scheduled_event_notes}</Field>}
              {item.resolved_at && <Field label="Resolved">{formatTimestamp(item.resolved_at)} · {item.resolution_channel || 'manual'}</Field>}
              {item.resolution_reason && <Field label="Resolution reason">{item.resolution_reason}</Field>}
              {item.dismissed_at && (
                <Field label="Dismissed">
                  {formatTimestamp(item.dismissed_at)} · {DISMISSAL_REASON_LABELS[item.dismissal_reason || ''] || item.dismissal_reason || '—'}
                </Field>
              )}
              {item.dismissal_notes && <Field label="Dismissal notes">{item.dismissal_notes}</Field>}
              {(item.reopened_count ?? 0) > 0 && <Field label="Reopened">{item.reopened_count} time(s)</Field>}
              {item.merged_into_obligation_id && <Field label="Merged into">{item.merged_into_obligation_id}</Field>}
              {item.legacy_source_list_id && <Field label="Legacy source list">{item.legacy_source_list_id}</Field>}
            </dl>

            {detail?.candidates && detail.candidates.length > 0 && (
              <div>
                <SectionTitle>Contact candidates</SectionTitle>
                <ul class="space-y-1.5">
                  {detail.candidates.map((candidate) => (
                    <li key={candidate.context_key} class="rounded-box bg-base-200/60 px-2.5 py-2 text-sm">
                      <div class="font-medium">{candidate.name || 'Unnamed contact'}</div>
                      <div class="text-xs text-base-content/60">
                        {contactTypeLabel(candidate.entity_type)} · {candidate.phone || 'No phone'}
                        {candidate.relationship_status ? ` · ${candidate.relationship_status}` : ''}
                        {candidate.match_sources?.includes('manual_association') ? ' · Manual association' : ''}
                        {candidate.match_sources?.includes('secondary') ? ' · Secondary phone' : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(item.classifications?.length ?? 0) > 0 && (
              <div>
                <SectionTitle>Active phone classifications</SectionTitle>
                <ul class="space-y-1.5">
                  {item.classifications!.map((cls: any, idx: number) => (
                    <li key={idx} class="flex flex-wrap items-center justify-between gap-2 rounded-box bg-base-200/60 px-2.5 py-2">
                      <div class="text-sm">
                        <Badge variant="warning" size="xs">{String(cls.classification)}</Badge>
                        {cls.notes && <span class="text-xs text-base-content/60 ml-2">{cls.notes}</span>}
                      </div>
                      {perms?.can_classify && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            if (!window.confirm(`Clear the ${cls.classification} classification for this number?`)) return;
                            workspace.clearClassification(item, {
                              classification: cls.classification,
                              notes: 'Corrected from Calls workspace',
                              contact_type: item.contact_type,
                              contact_id: item.contact_id,
                            });
                          }}
                        >
                          Correct / Clear
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <SectionTitle>Add internal note</SectionTitle>
              {perms?.can_note ? (
                <div class="space-y-2">
                  <TextArea
                    rows={2}
                    value={noteDraft}
                    placeholder="Internal callback note (not sent to the contact)"
                    onInput={(e: any) => setNoteDraft(e.currentTarget.value)}
                    data-testid="callback-note-input"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={addNote}
                    loading={workspace.actionBusy}
                    disabled={!noteDraft.trim() || workspace.actionBusy}
                    data-testid="callback-note-save"
                  >
                    Add Note
                  </Button>
                </div>
              ) : (
                <div class="text-xs text-base-content/60">You do not have permission to add notes.</div>
              )}
            </div>

            <div>
              <SectionTitle>Callback activity timeline</SectionTitle>
              {!timeline ? (
                <div class="text-xs text-base-content/60">No timeline data loaded.</div>
              ) : (
                <div class="space-y-4">
                  <div>
                    <div class="text-xs font-semibold text-base-content/60 mb-1">Linked communications</div>
                    {timeline.sources.length === 0 ? (
                      <div class="text-xs text-base-content/60">No linked sources.</div>
                    ) : (
                      <ul class="space-y-1.5">
                        {timeline.sources.map((src) => (
                          <li key={src.id} class="rounded-box bg-base-200/60 px-2.5 py-2 text-xs">
                            <div class="flex items-center justify-between gap-2">
                              <span class="font-medium text-sm">
                                {CALLBACK_SOURCE_ROLE_LABELS[src.source_role] || src.source_role}
                              </span>
                              <span class="text-base-content/60">{formatTimestamp(src.occurred_at || src.created_at)}</span>
                            </div>
                            <div class="text-base-content/60 mt-0.5">
                              {src.source_type}
                              {src.direction ? ` · ${src.direction}` : ''}
                              {src.result_label ? ` · ${src.result_label}` : src.inbound_handling ? ` · ${src.inbound_handling}` : ''}
                              {src.duration ? ` · ${formatCallDuration(Number(src.duration))}` : ''}
                              {src.initiated_by_name ? ` · initiated by ${src.initiated_by_name}` : ''}
                              {src.answered_by_name ? ` · answered by ${src.answered_by_name}` : ''}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {timeline.notes.length > 0 && (
                    <div>
                      <div class="text-xs font-semibold text-base-content/60 mb-1">Internal notes</div>
                      <ul class="space-y-1.5">
                        {timeline.notes.map((note) => (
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

                  <div>
                    <div class="text-xs font-semibold text-base-content/60 mb-1">Audit history</div>
                    <ul class="space-y-1.5">
                      {timeline.events.map((ev) => (
                        <li key={ev.id} class="rounded-box bg-base-200/40 px-2.5 py-1.5 text-xs">
                          <div class="flex items-center justify-between gap-2">
                            <span class="font-medium text-sm capitalize">{(ev.event_type || '').replace(/_/g, ' ')}</span>
                            <span class="text-base-content/60">{formatTimestamp(ev.created_at)}</span>
                          </div>
                          <div class="text-base-content/70 mt-0.5">
                            {eventSummary(ev)}
                            {ev.actor_name ? ` · ${ev.actor_name}` : ''}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
