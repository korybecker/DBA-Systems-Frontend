/**
 * frontend/src/components/presenters/DealHandoffInbox.tsx
 *
 * Phase 5D: My Work surface for shared departmental opportunities, directed
 * departmental handoff offers, incoming/outgoing history, and reassignment.
 */

import { useEffect, useState } from 'preact/hooks';
import { authState } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import {
  useDealHandoffInbox,
  type DealHandoffBox,
} from '../../hooks/useDealHandoffInbox';
import type { DealDepartment, DealWorkflowHandoff } from '../../api/client';
import {
  Alert, Badge, Button, Card, CardBody, CardTitle, EmptyState, FormField,
  LoadingBlock, SelectInput, TextInput,
} from '../ui';

const BOXES: Array<{ id: DealHandoffBox; label: string }> = [
  { id: 'queue', label: 'Department queues' },
  { id: 'incoming', label: 'Incoming offers' },
  { id: 'outgoing', label: 'Outgoing' },
  { id: 'all', label: 'All (management)' },
];

export function DealHandoffInbox({
  initialBox,
  initialDepartment,
  refreshSignal,
  lockBox = false,
  title = 'Departmental opportunities & handoffs',
}: {
  initialBox?: DealHandoffBox;
  initialDepartment?: DealDepartment | '';
  refreshSignal?: number;
  lockBox?: boolean;
  title?: string;
} = {}) {
  const profile = authState.value.profile;
  const myId = profile?.id || null;
  const canManage = profile?.role === 'admin' || profile?.role === 'manager';
  const inbox = useDealHandoffInbox(undefined, {
    initialBox,
    initialDepartment,
    refreshSignal,
  });
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [targets, setTargets] = useState<Record<string, string>>({});

  useEffect(() => {
    if (lockBox) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') !== 'deal_handoffs') return;
    const next = new URLSearchParams(params);
    if (inbox.box && inbox.box !== 'incoming') next.set('box', inbox.box);
    else next.delete('box');
    if (inbox.department) next.set('department', inbox.department);
    else next.delete('department');
    const query = next.toString();
    window.history.replaceState(null, '', `/work${query ? `?${query}` : ''}`);
  }, [inbox.box, inbox.department, lockBox]);

  if (inbox.disabled) return null;

  const reasonFor = (id: string) => reasons[id] || '';
  const setReason = (id: string, value: string) => setReasons((prev) => ({ ...prev, [id]: value }));

  const renderActions = (h: DealWorkflowHandoff) => {
    const isRecipient = h.to_operator_id === myId;
    const isSender = h.from_operator_id === myId || h.initiated_by_operator_id === myId;
    const reason = reasonFor(h.id).trim();
    return (
      <div class="flex flex-wrap items-end gap-2 mt-2">
        <TextInput
          class="input-sm w-48"
          placeholder="Reason (required for decline/withdraw/return/reassign)"
          value={reasonFor(h.id)}
          onInput={(e) => setReason(h.id, (e.currentTarget as HTMLInputElement).value)}
        />
        {!lockBox && inbox.box === 'queue' && h.queue_offer && h.status === 'pending' && (
          <Button size="sm" variant="primary" disabled={Boolean(inbox.busyAction)} data-testid={`inbox-claim-${h.id}`}
            onClick={() => inbox.claim(h.id)}>
            Claim
          </Button>
        )}
        {!lockBox && h.status === 'pending' && !h.queue_offer && isRecipient && (
          <>
            <Button size="sm" variant="primary" disabled={Boolean(inbox.busyAction)} data-testid={`inbox-accept-${h.id}`}
              onClick={() => inbox.accept(h.id)}>
              Accept
            </Button>
            <Button size="sm" variant="ghost" disabled={Boolean(inbox.busyAction) || reason.length < 2}
              onClick={() => inbox.decline(h.id, reason)}>
              Decline
            </Button>
          </>
        )}
        {h.status === 'pending' && (lockBox ? canManage : (isSender || canManage)) && (
          <Button size="sm" variant="ghost" disabled={Boolean(inbox.busyAction) || reason.length < 2}
            onClick={() => inbox.withdraw(h.id, reason)}>
            Withdraw
          </Button>
        )}
        {!lockBox && h.status === 'accepted' && isRecipient && (
          <Button size="sm" variant="ghost" disabled={Boolean(inbox.busyAction) || reason.length < 2}
            onClick={() => inbox.returnHandoff(h.id, reason)}>
            Return to queue
          </Button>
        )}
        {canManage && (h.status === 'pending' || h.status === 'accepted') && (
          <>
            <SelectInput
              class="select-sm w-44"
              value={targets[h.id] || ''}
              onClick={() => { if (!inbox.eligible.length) void inbox.loadEligible(h.department); }}
              onChange={(e) => setTargets((prev) => ({ ...prev, [h.id]: (e.currentTarget as HTMLSelectElement).value }))}
            >
              <option value="">Reassign target</option>
              {inbox.eligible.filter((op) => op.department === h.department).map((op) => (
                <option key={op.operator_id} value={op.operator_id}>{op.name}</option>
              ))}
            </SelectInput>
            <Button size="sm" outline
              disabled={Boolean(inbox.busyAction) || !targets[h.id] || reason.length < 2}
              onClick={() => inbox.reassign(h.id, targets[h.id], reason)}>
              Reassign
            </Button>
          </>
        )}
      </div>
    );
  };

  return (
    <Card className="bg-base-100" testId="deal-handoff-inbox">
      <CardBody class="gap-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{title}</CardTitle>
          {!lockBox && (
            <div class="flex flex-wrap gap-1">
              {BOXES.map((b) => (
                <Button key={b.id} size="xs" variant={inbox.box === b.id ? 'primary' : 'ghost'}
                  onClick={() => inbox.setBox(b.id)}>
                  {b.label}
                </Button>
              ))}
            </div>
          )}
        </div>
        <div class="flex flex-wrap items-end gap-2">
          <FormField label="Department" className="min-w-44">
            <SelectInput class="select-sm" value={inbox.department}
              onChange={(e) => inbox.setDepartment((e.currentTarget as HTMLSelectElement).value as DealDepartment | '')}>
              <option value="">All available departments</option>
              <option value="dispositions">Dispositions</option>
              <option value="transaction_coordination">Transaction Coordination</option>
            </SelectInput>
          </FormField>
          <Button size="sm" outline onClick={() => void inbox.refresh()}>Refresh</Button>
        </div>

        {inbox.actionError && (
          <Alert variant="error">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span>{inbox.actionError}</span>
              <Button size="xs" variant="ghost" onClick={inbox.clearActionError}>Dismiss</Button>
            </div>
          </Alert>
        )}
        {inbox.notice && (
          <Alert variant="success">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span>{inbox.notice}</span>
              <Button size="xs" variant="ghost" onClick={inbox.clearNotice}>Dismiss</Button>
            </div>
          </Alert>
        )}
        {inbox.error && (
          <div class="space-y-2" data-testid="deal-handoff-inbox-error">
            <Alert variant="error">{inbox.error}</Alert>
            <Button size="xs" variant="ghost" outline onClick={() => void inbox.refresh()} data-testid="deal-handoff-inbox-retry">
              Retry
            </Button>
          </div>
        )}
        {inbox.isLoading ? (
          <LoadingBlock message="Loading departmental handoffs..." />
        ) : inbox.items.length === 0 ? (
          <EmptyState>
            <div class="text-sm">No departmental handoffs in this view. Released deals appear in the shared Dispositions queue; directed offers appear under Incoming or Outgoing.</div>
          </EmptyState>
        ) : (
          <ul class="space-y-2">
            {inbox.items.map((h) => (
              <li key={h.id} class="rounded-box border border-base-300 p-3" data-testid={`deal-inbox-item-${h.id}`}>
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div class="font-medium text-sm">
                      {h.lead_address || h.lead_address === '' ? h.lead_address : ''}
                      {h.lead_address ? ' · ' : ''}
                      {h.department === 'dispositions' ? 'Dispositions' : 'Transaction Coordination'}
                    </div>
                    <div class="text-xs text-base-content/60">
                      {h.queue_offer && !h.to_operator_id
                        ? 'Shared departmental queue offer'
                        : `From ${h.from_operator?.name || 'Unknown'} to ${h.to_operator?.name || 'recipient'}`}
                      {' · '}created {formatDateTime(h.created_at)}
                      {h.request_note ? ` · ${h.request_note}` : ''}
                    </div>
                  </div>
                  <Badge variant={h.status === 'accepted' ? 'success' : h.status === 'pending' ? 'warning' : 'neutral'} size="sm">
                    {h.status}
                  </Badge>
                </div>
                {renderActions(h)}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
