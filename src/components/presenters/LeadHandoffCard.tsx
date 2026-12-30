/**
 * frontend/src/components/presenters/LeadHandoffCard.tsx
 *
 * Phase 5C: Opportunity Responsibility + Acquisitions Handoff card for
 * Lead/Property Detail. Separately labels relationship ownership, opportunity
 * responsibility and appointment responsibility.
 */

import { useEffect, useState } from 'preact/hooks';
import { formatDateTime } from '../../lib/format';
import { authState } from '../../lib/auth';
import { useLeadHandoffs } from '../../hooks/useLeadHandoffs';
import type { Lead, OpportunityHandoff } from '../../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  EmptyState,
  FormField,
  Modal,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';

interface LeadHandoffCardProps {
  lead: Lead;
  onLeadChanged?: () => void | Promise<void>;
}

type ModalState =
  | { type: 'create' }
  | {
      type: 'action';
      action: 'decline' | 'withdraw' | 'return' | 'reassign' | 'manager-assign';
      handoffId?: string;
    }
  | null;

function statusBadge(status: string) {
  const map: Record<string, { variant: 'warning' | 'success' | 'error' | 'neutral' | 'info'; label: string }> = {
    pending: { variant: 'warning', label: 'Pending acceptance' },
    accepted: { variant: 'success', label: 'Accepted' },
    declined: { variant: 'error', label: 'Declined' },
    withdrawn: { variant: 'neutral', label: 'Withdrawn' },
    returned: { variant: 'info', label: 'Returned' },
    reassigned: { variant: 'neutral', label: 'Reassigned' },
  };
  const entry = map[status] || { variant: 'neutral' as const, label: status };
  return <Badge variant={entry.variant} size="sm">{entry.label}</Badge>;
}

function generateKey(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return `handoff-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function appointmentLabel(h: OpportunityHandoff): string | null {
  if (!h.appointment_id) return null;
  const when = h.appointment_time ? formatDateTime(h.appointment_time) : 'Scheduled appointment';
  const status = h.appointment_status || 'Pending';
  return `${when} · ${status}`;
}

export function LeadHandoffCard({ lead, onLeadChanged }: LeadHandoffCardProps) {
  const profile = authState.value.profile;
  const myId = profile?.id || null;
  const isManagerOrAdmin = profile?.role === 'admin' || profile?.role === 'manager';
  const isSellerLead = !lead.agent_id;
  const {
    handoffs,
    historyHandoffs,
    recipients,
    appointments,
    isLoading,
    error,
    actionError,
    notice,
    busyAction,
    isLoadingRecipients,
    loadRecipients,
    loadAppointments,
    createHandoff,
    accept,
    decline,
    withdraw,
    returnHandoff,
    reassign,
    selfAssign,
    managerAssign,
    clearActionError,
    clearNotice,
  } = useLeadHandoffs(lead.id, onLeadChanged);

  const [modal, setModal] = useState<ModalState>(null);
  const [reason, setReason] = useState('');
  const [targetId, setTargetId] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [appointmentMode, setAppointmentMode] = useState<'none' | 'new' | 'existing'>('none');
  const [appointmentTime, setAppointmentTime] = useState('');
  const [appointmentNotes, setAppointmentNotes] = useState('');
  const [existingAppointmentId, setExistingAppointmentId] = useState('');
  const [transferRelationship, setTransferRelationship] = useState(isSellerLead);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const pending = handoffs.find((h) => h.status === 'pending') || null;
  const active = handoffs;
  const history = historyHandoffs.filter((h) => h.status !== 'pending' && h.status !== 'accepted');
  const needsManagementReassignment = Boolean(lead.opportunity_reassignment_required);
  const ownerName =
    lead.opportunity_owner_name ||
    (lead.opportunity_owner_operator_id && lead.opportunity_owner_operator_id === myId
      ? 'You'
      : needsManagementReassignment
        ? 'Needs management reassignment'
        : 'Unassigned');
  const relationshipOwnerName = lead.agent_id
    ? lead.agent_owner_name || 'Agent relationship owner'
    : lead.assigned_representative_name || 'Unassigned';

  const closeModal = () => {
    setModal(null);
    setReason('');
    setTargetId('');
    setFormError(null);
    clearActionError();
  };

  const openCreate = () => {
    setModal({ type: 'create' });
    setRequestNote('');
    setAppointmentMode('none');
    setAppointmentTime('');
    setAppointmentNotes('');
    setExistingAppointmentId('');
    setTransferRelationship(isSellerLead);
    setIdempotencyKey(generateKey());
    setFormError(null);
    clearActionError();
    clearNotice();
    setTargetId('');
    void loadRecipients();
    void loadAppointments();
  };

  const openAction = (
    action: 'decline' | 'withdraw' | 'return' | 'reassign' | 'manager-assign',
    handoffId?: string,
  ) => {
    setModal({ type: 'action', action, handoffId });
    setReason('');
    setTargetId('');
    setTransferRelationship(false);
    setFormError(null);
    clearActionError();
    if (action === 'reassign' || action === 'manager-assign') {
      void loadRecipients();
    }
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => clearNotice(), 6000);
    return () => window.clearTimeout(timer);
  }, [notice, clearNotice]);

  // Contextual initiation: appointment completion / deep links can request
  // ?handoff=new. Open the handoff form once and clean the URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('handoff') === 'new') {
      params.delete('handoff');
      const qs = params.toString();
      window.history.replaceState(
        null,
        '',
        `/leads/${encodeURIComponent(lead.id)}${qs ? `?${qs}` : ''}`,
      );
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id]);

  const submitCreate = async () => {
    setFormError(null);
    if (!targetId) {
      setFormError('Select an eligible recipient.');
      return;
    }
    if (appointmentMode === 'new' && (!appointmentTime || !appointmentNotes.trim())) {
      setFormError('Enter the new appointment time and a note explaining the appointment.');
      return;
    }
    if (appointmentMode === 'existing' && !existingAppointmentId) {
      setFormError('Select an existing appointment on this property.');
      return;
    }
    const payload = {
      lead_id: lead.id,
      to_operator_id: targetId,
      request_note: requestNote.trim() || null,
      transfer_relationship: isSellerLead ? transferRelationship : false,
      ...(appointmentMode === 'new'
        ? {
            appointment_event_time: new Date(appointmentTime).toISOString(),
            appointment_notes: appointmentNotes.trim(),
          }
        : appointmentMode === 'existing'
          ? { appointment_id: existingAppointmentId }
          : {}),
    };
    const ok = await createHandoff(payload, idempotencyKey);
    if (ok) {
      setModal(null);
    }
  };

  const submitAction = async () => {
    if (!modal || modal.type !== 'action') return;
    setFormError(null);
    if (reason.trim().length < 3) {
      setFormError('Enter a meaningful reason (at least 3 characters).');
      return;
    }
    if ((modal.action === 'reassign' || modal.action === 'manager-assign') && !targetId) {
      setFormError('Select a recipient.');
      return;
    }
    let ok = false;
    if (modal.action === 'decline' && modal.handoffId) {
      ok = await decline(modal.handoffId, reason.trim());
    } else if (modal.action === 'withdraw' && modal.handoffId) {
      ok = await withdraw(modal.handoffId, reason.trim());
    } else if (modal.action === 'return' && modal.handoffId) {
      ok = await returnHandoff(modal.handoffId, reason.trim());
    } else if (modal.action === 'reassign' && modal.handoffId) {
      ok = await reassign(modal.handoffId, targetId, reason.trim());
    } else if (modal.action === 'manager-assign') {
      ok = await managerAssign(targetId, reason.trim(), isSellerLead ? transferRelationship : false);
    }
    if (ok) setModal(null);
  };

  const recommendedRecipients = recipients.filter((r) => r.recommended);
  const otherRecipients = recipients.filter((r) => !r.recommended);
  const actionBusy = busyAction !== null;

  const renderRecipientOptions = () => (
    <>
      <option value="">Select recipient…</option>
      {recommendedRecipients.length > 0 && (
        <optgroup label="Recommended — Full-Cycle Acquisitions">
          {recommendedRecipients.map((r) => (
            <option key={r.operator_id} value={r.operator_id}>
              {r.name}
            </option>
          ))}
        </optgroup>
      )}
      {otherRecipients.length > 0 && (
        <optgroup label="Other eligible representatives">
          {otherRecipients.map((r) => (
            <option key={r.operator_id} value={r.operator_id}>
              {r.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );

  return (
    <Card>
      <CardBody>
        <div class="flex flex-wrap items-start justify-between gap-2 mb-3">
          <CardTitle size="lg">Opportunity Responsibility</CardTitle>
          <Badge variant="outline" size="sm" testId="lead-origin-type-badge">
            {lead.agent_id ? 'Direct-to-Agent' : 'Direct-to-Seller'}
          </Badge>
        </div>

        {notice && (
          <Alert variant="success" className="mb-3">
            {notice}
          </Alert>
        )}
        {actionError && (
          <Alert variant="error" className="mb-3">
            {actionError}
          </Alert>
        )}
        {error && (
          <Alert variant="error" className="mb-3">
            {error}
          </Alert>
        )}

        <div class="space-y-2 text-sm">
          <div class="flex justify-between gap-4 items-center" data-testid="lead-opportunity-responsible-row">
            <span class="text-base-content/60">Responsible Acquisitions Rep:</span>
            <span class="font-semibold flex items-center gap-2" data-testid="lead-opportunity-responsible">
              {ownerName}
              {needsManagementReassignment && (
                <Badge variant="error" size="xs" testId="lead-needs-management-reassignment">Needs Management Reassignment</Badge>
              )}
              {lead.opportunity_owner_operator_id && lead.opportunity_owner_operator_id === myId && (
                <Badge variant="primary" size="xs">You</Badge>
              )}
            </span>
          </div>
          <div class="flex justify-between gap-4 items-center" data-testid="lead-relationship-owner-row">
            <span class="text-base-content/60">
              {lead.agent_id ? 'Agent Relationship Owner:' : 'Seller Relationship Owner:'}
            </span>
            <span class="font-semibold" data-testid="lead-relationship-owner">
              {relationshipOwnerName}
            </span>
          </div>
        </div>

        <div class="flex flex-wrap gap-2 mt-3">
          {!lead.opportunity_owner_operator_id && !needsManagementReassignment && (
            <Button
              variant="primary"
              size="sm"
              loading={busyAction === 'self-assign'}
              disabled={actionBusy}
              data-testid="lead-self-assign-opportunity"
              onClick={() => void selfAssign()}
            >
              Assign to me
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            outline
            disabled={pending !== null || actionBusy || needsManagementReassignment}
            data-testid="lead-open-handoff-modal"
            onClick={openCreate}
            title={
              needsManagementReassignment
                ? 'Resolve management reassignment before requesting a handoff'
                : pending
                  ? 'Resolve the pending handoff first'
                  : 'Hand off this property opportunity'
            }
          >
            Request Handoff
          </Button>
          {isManagerOrAdmin && (
            <Button
              variant="ghost"
              size="sm"
              outline
              disabled={pending !== null || actionBusy}
              data-testid="lead-open-manager-assign"
              onClick={() => openAction('manager-assign')}
              title={pending ? 'Resolve the pending handoff first' : 'Assign opportunity responsibility directly'}
            >
              Manager Assign
            </Button>
          )}
        </div>

        <div class="divider my-3" />

        {isLoading ? (
          <div class="text-sm text-base-content/60">Loading handoffs…</div>
        ) : active.length === 0 ? (
          <EmptyState>
            <div class="text-sm text-base-content/60" data-testid="lead-handoffs-empty">
              No active handoff. Full-cycle representatives can progress this opportunity directly when they are responsible.
            </div>
          </EmptyState>
        ) : (
          <div class="space-y-3">
            {active.map((h) => {
              const isIncoming = h.to_operator_id === myId;
              const isSender = h.from_operator_id === myId;
              const appt = appointmentLabel(h);
              const isCurrentOwner = lead.opportunity_owner_operator_id === myId;
              return (
                <div
                  key={h.id}
                  class="rounded-box border border-base-300 p-3 space-y-2"
                  data-testid={`lead-handoff-active-${h.status}`}
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-semibold text-sm flex items-center gap-2">
                      {h.from_operator?.name || 'Unknown'} → {h.to_operator?.name || 'Unknown'}
                    </span>
                    <div class="flex items-center gap-2">
                      {h.time_sensitive && (
                        <Badge variant="warning" size="sm">Time-sensitive</Badge>
                      )}
                      {h.needs_management_reassignment && (
                        <Badge variant="error" size="sm">Needs management reassignment</Badge>
                      )}
                      {statusBadge(h.status)}
                    </div>
                  </div>
                  <div class="text-xs text-base-content/70 space-y-1">
                    <div>
                      Requested {formatDateTime(h.created_at)}
                      {h.status === 'pending' && h.pending_age_hours !== null
                        ? ` · pending ${h.pending_age_hours}h`
                        : ''}
                    </div>
                    {h.initiated_by?.operator_id && h.initiated_by.operator_id !== h.from_operator_id && (
                      <div data-testid="lead-handoff-initiator">
                        Initiated administratively by {h.initiated_by.name}
                        {h.previous_responsible?.name ? ` on behalf of ${h.previous_responsible.name}` : ''}
                      </div>
                    )}
                    <div>
                      {h.transfer_relationship
                        ? 'Seller relationship ownership transfers on acceptance.'
                        : 'Relationship ownership stays with its current owner.'}
                    </div>
                    {h.request_note && <div>Note: {h.request_note}</div>}
                    {h.response_reason && <div>Reason: {h.response_reason}</div>}
                    {appt && (
                      <div data-testid="lead-handoff-appointment-context">
                        Appointment: {appt}
                        {h.status === 'pending' && (
                          <>
                            {' '}· Current responsible:{' '}
                            {h.appointment_assignee?.name || 'Unassigned'}
                            {h.appointment_assignee?.operator_id === myId && ' (you)'}
                            {isIncoming && h.appointment_assignee?.operator_id !== myId
                              ? ' · Proposed incoming appointment'
                              : ''}
                          </>
                        )}
                      </div>
                    )}
                    {h.appointment_overdue && h.status === 'pending' && (
                      <div class="text-warning">The linked appointment is overdue but remains with its current responsible employee until resolved.</div>
                    )}
                  </div>
                  <div class="flex flex-wrap gap-2">
                    {h.status === 'pending' && isIncoming && (
                      <>
                        <Button
                          variant="success"
                          size="xs"
                          loading={busyAction === 'accept:' + h.id}
                          disabled={actionBusy}
                          data-testid="handoff-accept-btn"
                          onClick={() => void accept(h.id)}
                        >
                          Accept
                        </Button>
                        <Button
                          variant="error"
                          size="xs"
                          outline
                          disabled={actionBusy}
                          data-testid="handoff-decline-btn"
                          onClick={() => openAction('decline', h.id)}
                        >
                          Decline
                        </Button>
                      </>
                    )}
                    {h.status === 'pending' && isSender && (
                      <Button
                        variant="ghost"
                        size="xs"
                        outline
                        disabled={actionBusy}
                        data-testid="handoff-withdraw-btn"
                        onClick={() => openAction('withdraw', h.id)}
                      >
                        Withdraw
                      </Button>
                    )}
                    {h.status === 'accepted' && isIncoming && isCurrentOwner && (
                      <Button
                        variant="warning"
                        size="xs"
                        outline
                        disabled={actionBusy}
                        data-testid="handoff-return-btn"
                        onClick={() => openAction('return', h.id)}
                      >
                        Return
                      </Button>
                    )}
                    {isManagerOrAdmin && (
                      <Button
                        variant="ghost"
                        size="xs"
                        outline
                        disabled={actionBusy}
                        data-testid="handoff-reassign-btn"
                        onClick={() => openAction('reassign', h.id)}
                      >
                        Reassign
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {history.length > 0 && (
          <details class="mt-3" data-testid="lead-handoff-history">
            <summary class="cursor-pointer text-sm font-semibold">
              Handoff History ({history.length})
            </summary>
            <div class="mt-2 space-y-2">
              {history.map((h) => (
                <div key={h.id} class="text-xs border-l-2 border-base-300 pl-2 space-y-0.5">
                  <div class="flex flex-wrap items-center gap-2">
                    {statusBadge(h.status)}
                    <span class="font-semibold">
                      {h.from_operator?.name || 'Unknown'} → {h.to_operator?.name || 'Unknown'}
                    </span>
                    <span class="text-base-content/50">{formatDateTime(h.closed_at || h.updated_at)}</span>
                  </div>
                  {h.response_reason && <div>Reason: {h.response_reason}</div>}
                  {h.request_note && <div>Request: {h.request_note}</div>}
                  {appointmentLabel(h) && <div>Appointment: {appointmentLabel(h)}</div>}
                </div>
              ))}
            </div>
          </details>
        )}
      </CardBody>

      {/* Create handoff modal */}
      <Modal
        open={modal?.type === 'create'}
        onClose={closeModal}
        title="Request Opportunity Handoff"
        maxWidth="lg"
        lockClose={busyAction === 'create'}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={closeModal} disabled={busyAction === 'create'}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={busyAction === 'create'}
              data-testid="handoff-create-submit"
              onClick={() => void submitCreate()}
            >
              Send Handoff Request
            </Button>
          </>
        }
      >
        <div class="space-y-3">
          {formError && <Alert variant="error">{formError}</Alert>}
          <Alert variant="info">
            Pending handoffs do not transfer responsibility. You remain accountable until the recipient accepts.
            {isSellerLead
              ? ' For Direct-to-Seller opportunities, accepting transfers both opportunity responsibility and seller relationship ownership by default.'
              : ' For Direct-to-Agent opportunities, accepting transfers only the property opportunity; the agent relationship owner is preserved.'}
          </Alert>
          <FormField label="Recipient" hint="Preset recommendations are for guidance; all eligible active representatives with prospect access can be selected.">
            <SelectInput
              value={targetId}
              disabled={isLoadingRecipients}
              data-testid="handoff-recipient-select"
              onChange={(e: any) => setTargetId(e.currentTarget.value)}
            >
              {renderRecipientOptions()}
            </SelectInput>
          </FormField>
          <FormField label="Handoff Note">
            <TextArea
              rows={3}
              value={requestNote}
              data-testid="handoff-request-note"
              placeholder="Qualification context, motivation, next steps…"
              onInput={(e: any) => setRequestNote(e.currentTarget.value)}
            />
          </FormField>
          {isSellerLead && (
            <label class="label cursor-pointer justify-start gap-2 text-sm">
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={transferRelationship}
                data-testid="handoff-transfer-relationship"
                onChange={(e: any) => setTransferRelationship(e.currentTarget.checked)}
              />
              <span>Also transfer seller relationship ownership on acceptance</span>
            </label>
          )}
          <FormField label="Appointment" hint="Appointments can be added to a handoff or the opportunity can be handed off without one.">
            <SelectInput
              value={appointmentMode}
              data-testid="handoff-appointment-mode"
              onChange={(e: any) => setAppointmentMode(e.currentTarget.value)}
            >
              <option value="none">No appointment</option>
              <option value="new">Book a new appointment with this handoff</option>
              <option value="existing">Link an existing appointment on this property</option>
            </SelectInput>
          </FormField>
          {appointmentMode === 'new' && (
            <>
              <FormField label="Appointment Date &amp; Time">
                <TextInput
                  type="datetime-local"
                  value={appointmentTime}
                  data-testid="handoff-new-appointment-time"
                  onInput={(e: any) => setAppointmentTime(e.currentTarget.value)}
                />
              </FormField>
              <FormField label="Appointment Note" hint="Required. The appointment remains yours as the responsible employee until acceptance.">
                <TextArea
                  rows={2}
                  value={appointmentNotes}
                  data-testid="handoff-new-appointment-notes"
                  onInput={(e: any) => setAppointmentNotes(e.currentTarget.value)}
                />
              </FormField>
            </>
          )}
          {appointmentMode === 'existing' && (
            <FormField label="Existing Appointment" hint="Only appointments linked to this property lead are shown.">
              <SelectInput
                value={existingAppointmentId}
                data-testid="handoff-existing-appointment-select"
                onChange={(e: any) => setExistingAppointmentId(e.currentTarget.value)}
              >
                <option value="">Select appointment…</option>
                {appointments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatDateTime(a.event_time)} · {a.status || 'Pending'}
                    {a.assigned_operator_name ? ` · ${a.assigned_operator_name}` : ''}
                  </option>
                ))}
              </SelectInput>
            </FormField>
          )}
        </div>
      </Modal>

      {/* Action modal (decline / withdraw / return / reassign / manager assign) */}
      <Modal
        open={modal?.type === 'action'}
        onClose={closeModal}
        title={
          modal?.type === 'action'
            ? {
                decline: 'Decline Handoff',
                withdraw: 'Withdraw Handoff',
                return: 'Return Opportunity Handoff',
                reassign: 'Reassign Handoff',
                'manager-assign': 'Manager Assign Responsibility',
              }[modal.action]
            : ''
        }
        maxWidth="md"
        lockClose={actionBusy}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={closeModal} disabled={actionBusy}>
              Cancel
            </Button>
            <Button
              variant={modal?.type === 'action' && modal.action === 'return' ? 'warning' : 'primary'}
              size="sm"
              loading={actionBusy}
              data-testid="handoff-action-submit"
              onClick={() => void submitAction()}
            >
              Confirm
            </Button>
          </>
        }
      >
        <div class="space-y-3">
          {formError && <Alert variant="error">{formError}</Alert>}
          {modal?.type === 'action' && modal.action === 'return' && (
            <Alert variant="info">
              Returning changes operational responsibility only. Lead stages, underwriting, offers, documents, contracts and history are preserved. Completed or terminal appointments are not reopened.
            </Alert>
          )}
          {modal?.type === 'action' && modal.action === 'decline' && (
            <Alert variant="info">
              Declining does not cancel the externally scheduled appointment. It remains with its current responsible employee until explicitly reassigned, rescheduled, canceled or completed.
            </Alert>
          )}
          {modal?.type === 'action' && modal.action === 'manager-assign' && (
            <Alert variant="info">
              Management direct assignment is recorded as a managerial action; it does not fabricate employee acceptance or consent.
            </Alert>
          )}
          {modal?.type === 'action' && (modal.action === 'reassign' || modal.action === 'manager-assign') && (
            <>
              <FormField label="New Recipient">
                <SelectInput
                  value={targetId}
                  disabled={isLoadingRecipients}
                  data-testid="handoff-action-recipient-select"
                  onChange={(e: any) => setTargetId(e.currentTarget.value)}
                >
                  {renderRecipientOptions()}
                </SelectInput>
              </FormField>
              {modal.action === 'manager-assign' && isSellerLead && (
                <label class="label cursor-pointer justify-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    class="checkbox checkbox-sm"
                    checked={transferRelationship}
                    data-testid="manager-assign-transfer-relationship"
                    onChange={(e: any) => setTransferRelationship(e.currentTarget.checked)}
                  />
                  <span>Also transfer seller relationship ownership</span>
                </label>
              )}
            </>
          )}
          <FormField label="Reason" hint="Required for decline, return and consequential reassignment/withdrawal.">
            <TextArea
              rows={3}
              value={reason}
              data-testid="handoff-action-reason"
              placeholder="Explain the decision…"
              onInput={(e: any) => setReason(e.currentTarget.value)}
            />
          </FormField>
        </div>
      </Modal>
    </Card>
  );
}
