/**
 * frontend/src/components/containers/HandoffInbox.tsx
 *
 * Phase 5C: Incoming / Outgoing / Team handoffs inbox embedded in My Work.
 * Pending handoffs are shown separately from confirmed appointment commitments.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import {
  apiAcceptHandoff,
  apiDeclineHandoff,
  apiGetEligibleHandoffRecipients,
  apiGetHandoffs,
  apiReassignHandoff,
  apiWithdrawHandoff,
} from '../../api/client';
import { authState } from '../../lib/auth';
import { trainingContextActive } from '../../lib/academy';
import { workspaceContextScopeKey } from '../../lib/workspaceContext';
import { formatDateTime } from '../../lib/format';
import type { EligibleHandoffRecipient, OpportunityHandoff } from '../../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  EmptyState,
  FormField,
  LoadingBlock,
  Modal,
  SelectInput,
  TextArea,
} from '../ui';

type Box = 'incoming' | 'outgoing' | 'managed';

function badgeFor(status: string) {
  const map: Record<string, 'warning' | 'success' | 'error' | 'neutral' | 'info'> = {
    pending: 'warning',
    accepted: 'success',
    declined: 'error',
    withdrawn: 'neutral',
    returned: 'info',
    reassigned: 'neutral',
  };
  return <Badge variant={map[status] || 'neutral'} size="sm">{status}</Badge>;
}

export function HandoffInbox({
  refreshSignal,
  initialBox,
  lockBox = false,
  title = 'Acquisitions Handoffs',
}: {
  refreshSignal?: number;
  initialBox?: Box;
  lockBox?: boolean;
  title?: string;
} = {}) {
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const scopeKey = profile
    ? workspaceContextScopeKey(profile, token, trainingContextActive.value)
    : '';
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const requestSeqRef = useRef(0);
  const myId = profile?.id || null;
  const isManagerOrAdmin = profile?.role === 'admin' || profile?.role === 'manager';
  const [box, setBox] = useState<Box>(initialBox || 'incoming');
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState<OpportunityHandoff[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [modal, setModal] = useState<null | { action: 'decline' | 'withdraw' | 'reassign'; handoff: OpportunityHandoff }>(null);
  const [reason, setReason] = useState('');
  const [targetId, setTargetId] = useState('');
  const [recipients, setRecipients] = useState<EligibleHandoffRecipient[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    const requestScope = scopeRef.current;
    if (!requestScope) {
      setItems([]);
      setTotal(0);
      setPages(0);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiGetHandoffs({
        box,
        status: statusFilter || null,
        page,
        per_page: 20,
      });
      if (requestSeqRef.current !== seq || scopeRef.current !== requestScope) return;
      setItems(res.items || []);
      setTotal(res.total);
      setPages(res.pages);
    } catch (err) {
      if (requestSeqRef.current !== seq || scopeRef.current !== requestScope) return;
      setError(err instanceof Error ? err.message : 'Failed to load handoffs');
    } finally {
      if (requestSeqRef.current === seq && scopeRef.current === requestScope) {
        setIsLoading(false);
      }
    }
  }, [box, statusFilter, page, scopeKey]);

  useEffect(() => {
    setItems([]);
    setError(null);
    void load();
  }, [load]);

  const lastRefreshSignalRef = useRef(refreshSignal);
  useEffect(() => {
    if (refreshSignal === undefined) return;
    if (lastRefreshSignalRef.current === refreshSignal) return;
    lastRefreshSignalRef.current = refreshSignal;
    void load();
  }, [refreshSignal, load]);

  const openModal = async (
    action: 'decline' | 'withdraw' | 'reassign',
    handoff: OpportunityHandoff,
  ) => {
    setModal({ action, handoff });
    setReason('');
    setTargetId('');
    setFormError(null);
    if (action === 'reassign') {
      try {
        const res = await apiGetEligibleHandoffRecipients();
        setRecipients(res.items || []);
      } catch {
        setRecipients([]);
      }
    }
  };

  const accept = async (id: string) => {
    setBusy('accept:' + id);
    setError(null);
    try {
      await apiAcceptHandoff(id);
      setNotice('Handoff accepted. Opportunity responsibility transferred.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept handoff');
    } finally {
      setBusy(null);
    }
  };

  const submitModal = async () => {
    if (!modal) return;
    setFormError(null);
    if (reason.trim().length < 3) {
      setFormError('Enter a meaningful reason (at least 3 characters).');
      return;
    }
    if (modal.action === 'reassign' && !targetId) {
      setFormError('Select a recipient.');
      return;
    }
    setBusy(modal.action);
    setError(null);
    try {
      if (modal.action === 'decline') {
        await apiDeclineHandoff(modal.handoff.id, reason.trim());
        setNotice('Handoff declined. The scheduled appointment was not cancelled.');
      } else if (modal.action === 'withdraw') {
        await apiWithdrawHandoff(modal.handoff.id, reason.trim());
        setNotice('Handoff withdrawn. The scheduled appointment was not cancelled.');
      } else {
        await apiReassignHandoff(modal.handoff.id, targetId, reason.trim());
        setNotice('Handoff reassigned.');
      }
      setModal(null);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(null);
    }
  };

  const boxes: { key: Box; label: string }[] = [
    { key: 'incoming', label: 'Incoming Handoffs' },
    { key: 'outgoing', label: 'Outgoing Handoffs' },
  ];
  if (isManagerOrAdmin) boxes.push({ key: 'managed', label: 'Team Handoffs' });

  return (
    <Card testId="handoff-inbox">
      <CardBody class="p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <CardTitle size="lg">{title}</CardTitle>
          <div class="flex flex-wrap items-center gap-2">
            {!lockBox && (
              <div role="tablist" class="tabs tabs-boxed tabs-sm">
                {boxes.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    role="tab"
                    class={`tab ${box === b.key ? 'tab-active' : ''}`}
                    data-testid={`handoff-box-${b.key}`}
                    onClick={() => { setBox(b.key); setPage(1); }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            )}
            <select
              class="select select-bordered select-sm"
              value={statusFilter}
              data-testid="handoff-status-filter"
              onChange={(e: any) => { setStatusFilter(e.currentTarget.value); setPage(1); }}
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="declined">Declined</option>
              <option value="withdrawn">Withdrawn</option>
              <option value="returned">Returned</option>
              <option value="reassigned">Reassigned</option>
            </select>
          </div>
        </div>

        {notice && <Alert variant="success">{notice}</Alert>}
        {error && (
          <div class="space-y-2" data-testid="handoff-inbox-error">
            <Alert variant="error">{error}</Alert>
            <Button size="xs" variant="ghost" outline onClick={() => void load()} data-testid="handoff-inbox-retry">
              Retry
            </Button>
          </div>
        )}

        {isLoading ? (
          <LoadingBlock height="h-20" message="Loading handoffs..." />
        ) : error && items.length === 0 ? null : items.length === 0 ? (
          <EmptyState>
            <div class="text-sm text-base-content/60" data-testid="handoff-inbox-empty">
              No handoffs in this view.
            </div>
          </EmptyState>
        ) : (
          <div class="space-y-2" data-testid="handoff-inbox-list">
            {items.map((h) => {
              const isIncoming = h.to_operator_id === myId;
              const isSender = h.from_operator_id === myId;
              return (
                <div key={h.id} class="rounded-box border border-base-300 p-3" data-testid={`handoff-row-${h.status}`}>
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="font-semibold text-sm flex flex-wrap items-center gap-2">
                        <Link href={`/leads/${encodeURIComponent(h.lead_id)}`} class="link link-hover">
                          {h.lead_address || h.lead_id}
                        </Link>
                        {badgeFor(h.status)}
                        {h.time_sensitive && <Badge variant="warning" size="sm">Time-sensitive</Badge>}
                        {h.needs_management_reassignment && (
                          <Badge variant="error" size="sm">Needs management reassignment</Badge>
                        )}
                        {h.is_agent_originated && <Badge variant="outline" size="sm">Direct-to-Agent</Badge>}
                        {!h.is_agent_originated && <Badge variant="outline" size="sm">Direct-to-Seller</Badge>}
                      </div>
                      <div class="text-xs text-base-content/70 mt-1 space-y-0.5">
                        <div>
                          {h.from_operator?.name || 'Unknown'} → {h.to_operator?.name || 'Unknown'}
                          {' · '}Requested {formatDateTime(h.created_at)}
                          {h.status === 'pending' && h.pending_age_hours !== null ? ` · pending ${h.pending_age_hours}h` : ''}
                        </div>
                        {h.appointment_id && (
                          <div>
                            Appointment: {h.appointment_time ? formatDateTime(h.appointment_time) : 'Scheduled'}
                            {' · '}{h.appointment_status || 'Pending'}
                            {' · '}Current responsible: {h.appointment_assignee?.name || 'Unassigned'}
                            {h.status === 'pending' && h.to_operator_id === myId && h.appointment_assignee?.operator_id !== myId
                              ? ' · Proposed incoming appointment'
                              : ''}
                          </div>
                        )}
                        {h.request_note && <div>Note: {h.request_note}</div>}
                        {h.response_reason && <div>Reason: {h.response_reason}</div>}
                        {h.manager_assignment && <div>Recorded as a managerial action.</div>}
                      </div>
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                      <Link href={`/leads/${encodeURIComponent(h.lead_id)}`}>
                        <Button variant="ghost" size="xs" outline>Open Opportunity</Button>
                      </Link>
                      {!lockBox && h.status === 'pending' && isIncoming && (
                        <>
                          <Button
                            variant="success"
                            size="xs"
                            loading={busy === 'accept:' + h.id}
                            disabled={busy !== null}
                            data-testid="inbox-handoff-accept"
                            onClick={() => void accept(h.id)}
                          >
                            Accept
                          </Button>
                          <Button
                            variant="error"
                            size="xs"
                            outline
                            disabled={busy !== null}
                            data-testid="inbox-handoff-decline"
                            onClick={() => void openModal('decline', h)}
                          >
                            Decline
                          </Button>
                        </>
                      )}
                      {!lockBox && h.status === 'pending' && isSender && (
                        <Button
                          variant="ghost"
                          size="xs"
                          outline
                          disabled={busy !== null}
                          data-testid="inbox-handoff-withdraw"
                          onClick={() => void openModal('withdraw', h)}
                        >
                          Withdraw
                        </Button>
                      )}
                      {isManagerOrAdmin && (h.status === 'pending' || h.status === 'accepted') && (
                        <Button
                          variant="ghost"
                          size="xs"
                          outline
                          disabled={busy !== null}
                          data-testid="inbox-handoff-reassign"
                          onClick={() => void openModal('reassign', h)}
                        >
                          Reassign
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {pages > 1 && (
          <div class="flex items-center justify-between text-xs">
            <span class="text-base-content/60">{total} handoffs</span>
            <div class="flex gap-2">
              <Button size="xs" variant="ghost" outline disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span class="py-1">{page} / {pages}</span>
              <Button size="xs" variant="ghost" outline disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </div>
        )}
      </CardBody>

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={
          modal?.action === 'decline'
            ? 'Decline Handoff'
            : modal?.action === 'withdraw'
              ? 'Withdraw Handoff'
              : 'Reassign Handoff'
        }
        maxWidth="md"
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => setModal(null)} disabled={busy !== null}>Cancel</Button>
            <Button variant="primary" size="sm" loading={busy === modal?.action} data-testid="inbox-handoff-submit" onClick={() => void submitModal()}>
              Confirm
            </Button>
          </>
        }
      >
        <div class="space-y-3">
          {formError && <Alert variant="error">{formError}</Alert>}
          {modal?.action === 'decline' && (
            <Alert variant="info">Declining does not cancel the externally scheduled appointment.</Alert>
          )}
          {modal?.action === 'reassign' && (
            <FormField label="New Recipient">
              <SelectInput
                value={targetId}
                data-testid="inbox-handoff-recipient"
                onChange={(e: any) => setTargetId(e.currentTarget.value)}
              >
                <option value="">Select recipient…</option>
                {recipients.map((r) => (
                  <option key={r.operator_id} value={r.operator_id}>
                    {r.name}{r.recommended ? ' (Full-Cycle)' : ''}
                  </option>
                ))}
              </SelectInput>
            </FormField>
          )}
          <FormField label="Reason">
            <TextArea
              rows={3}
              value={reason}
              data-testid="inbox-handoff-reason"
              onInput={(e: any) => setReason(e.currentTarget.value)}
            />
          </FormField>
        </div>
      </Modal>
    </Card>
  );
}
