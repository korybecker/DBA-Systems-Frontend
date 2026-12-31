/**
 * frontend/src/components/presenters/DealWorkflowPanel.tsx
 *
 * Phase 5D.2: acquisition contract/release readiness and independent
 * departmental responsibilities (Dispositions / Transaction Coordination)
 * with handoffs, collaborators, management assignment, and inactive-owner
 * resolution. Server enforces authorization; this panel only reflects flags.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { authState } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import { useDealWorkflow } from '../../hooks/useDealWorkflow';
import { apiGetDealHandoff, type DealDepartment, type DealWorkflowHandoff } from '../../api/client';
import { DealMarketingPanel } from './DealMarketingPanel';
import { DealAssignmentLifecyclePanel } from './DealAssignmentLifecyclePanel';
import { DealTransactionTasksPanel } from './DealTransactionTasksPanel';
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
  SelectInput,
  TextInput,
} from '../ui';

const DEPARTMENTS: Array<{ id: DealDepartment; label: string }> = [
  { id: 'dispositions', label: 'Dispositions' },
  { id: 'transaction_coordination', label: 'Transaction Coordination' },
];

const TRANSACTION_TYPES = ['assignment', 'double_close', 'sub_to', 'creative_financing', 'other'];

interface DealWorkflowPanelProps {
  dealId: string | null;
  onChanged?: () => void | Promise<void>;
  canViewMarketing?: boolean;
  focusHandoffId?: string | null;
  focusTaskId?: string | null;
}

function statusBadge(status: string) {
  const variant = status === 'accepted' ? 'success'
    : status === 'pending' ? 'warning'
      : status === 'declined' || status === 'cancelled' ? 'error'
        : status === 'returned' ? 'info' : 'neutral';
  return <Badge variant={variant} size="sm">{status.replace('_', ' ')}</Badge>;
}

export function DealWorkflowPanel({
  dealId,
  onChanged,
  canViewMarketing = true,
  focusHandoffId = null,
  focusTaskId = null,
}: DealWorkflowPanelProps) {
  const profile = authState.value.profile;
  const myId = profile?.id || null;
  const roleCanManage = profile?.role === 'admin' || profile?.role === 'manager';
  const wf = useDealWorkflow(dealId, onChanged);

  const [evidenceType, setEvidenceType] = useState<'auto' | 'documenso' | 'external'>('auto');
  const [documentId, setDocumentId] = useState('');
  const [reference, setReference] = useState('');
  const [executedAt, setExecutedAt] = useState('');
  const [transactionType, setTransactionType] = useState('assignment');
  const [extraFocusedHandoff, setExtraFocusedHandoff] = useState<DealWorkflowHandoff | null>(null);
  const focusHandoffSeqRef = useRef(0);
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [releaseNote, setReleaseNote] = useState('');
  const [releaseToQueue, setReleaseToQueue] = useState(true);

  const [targets, setTargets] = useState<Record<DealDepartment, string>>({
    dispositions: '', transaction_coordination: '',
  });
  const [notes, setNotes] = useState<Record<DealDepartment, string>>({
    dispositions: '', transaction_coordination: '',
  });
  const [assignTarget, setAssignTarget] = useState<Record<DealDepartment, string>>({
    dispositions: '', transaction_coordination: '',
  });
  const [assignReason, setAssignReason] = useState<Record<DealDepartment, string>>({
    dispositions: '', transaction_coordination: '',
  });
  const [collabTarget, setCollabTarget] = useState('');
  const [actionReason, setActionReason] = useState('');
  const [checklistDrafts, setChecklistDrafts] = useState<Record<string, string>>({});
  const checklistBaselineRef = useRef<Record<string, string>>({});
  const checklistContextRef = useRef<string | null>(null);

  useEffect(() => {
    if (!wf.workflow?.transaction_type) return;
    setTransactionType(wf.workflow.transaction_type);
  }, [wf.workflow?.transaction_type]);

  useEffect(() => {
    const seq = ++focusHandoffSeqRef.current;
    setExtraFocusedHandoff(null);
    if (!focusHandoffId || !dealId || wf.isLoading || !wf.workflow) return;
    if (wf.workflow.handoffs.some((item) => item.id === focusHandoffId)) return;
    let active = true;
    void apiGetDealHandoff(focusHandoffId)
      .then((res) => {
        if (!active || seq !== focusHandoffSeqRef.current) return;
        const handoff = res?.handoff || null;
        setExtraFocusedHandoff(handoff && handoff.deal_id === dealId ? handoff : null);
      })
      .catch(() => {
        if (!active || seq !== focusHandoffSeqRef.current) return;
        setExtraFocusedHandoff(null);
      });
    return () => { active = false; };
  }, [focusHandoffId, dealId, wf.isLoading, wf.workflow]);

  useEffect(() => {
    const readiness = wf.readiness;
    if (!readiness || readiness.deal_id !== dealId) {
      checklistContextRef.current = null;
      checklistBaselineRef.current = {};
      setChecklistDrafts({});
      return;
    }
    const contextKey = `${dealId || ''}:${readiness.deal_id}`;
    const contextChanged = checklistContextRef.current !== contextKey;
    if (contextChanged) {
      checklistContextRef.current = contextKey;
      checklistBaselineRef.current = {};
    }
    const previousBaseline = contextChanged ? {} : checklistBaselineRef.current;
    const nextBaseline: Record<string, string> = {};
    for (const item of readiness.checklist || []) {
      nextBaseline[item.item_key] = item.status;
    }
    const canUpdate = Boolean(readiness.permissions?.can_update_readiness);
    checklistBaselineRef.current = nextBaseline;
    setChecklistDrafts((previousDrafts) => {
      if (!canUpdate) return {};
      const nextDrafts: Record<string, string> = {};
      for (const item of readiness.checklist || []) {
        const key = item.item_key;
        const authoritative = item.status;
        const previousAuthoritative = previousBaseline[key];
        const draft = previousDrafts[key];
        if (draft === undefined) continue;
        if (draft === authoritative) continue;
        if (previousAuthoritative !== undefined && draft === previousAuthoritative) {
          // Previously clean item: adopt any authoritative update.
          continue;
        }
        // Authorized, intentionally edited draft: preserve it across a
        // same-record readiness refresh even though the array identity changed.
        nextDrafts[key] = draft;
      }
      return nextDrafts;
    });
  }, [dealId, wf.readiness]);

  if (!dealId || wf.disabled) return null;
  if (wf.isLoading && !wf.readiness) return <LoadingBlock message="Loading acquisition release and departmental responsibilities..." />;

  const readiness = wf.readiness;
  const workflow = wf.workflow;
  if (wf.error && !readiness) {
    return <Alert variant="error">{wf.error}</Alert>;
  }
  if (!readiness || !workflow) return null;

  const responsibilities = new Map(workflow.responsibilities.map((r) => [r.department, r]));
  const pending = workflow.handoffs.find((h) => h.status === 'pending') || null;
  const acceptedHandoffs = workflow.handoffs.filter((h) => h.status === 'accepted');
  const workflowPermissions = (workflow.permissions || {}) as Record<string, boolean>;
  const canManage = 'can_manage_responsibilities' in workflowPermissions
    ? Boolean(workflowPermissions.can_manage_responsibilities)
    : roleCanManage;
  const canManageCollaborators = 'can_manage_collaborators' in workflowPermissions
    ? Boolean(workflowPermissions.can_manage_collaborators)
    : Boolean(roleCanManage || readiness.permissions.can_update_readiness);
  const canOperateWorkflow = Boolean(
    canManage || readiness.permissions.can_update_readiness || canManageCollaborators
  );
  const focusedHandoff = focusHandoffId
    ? workflow.handoffs.find((h) => h.id === focusHandoffId)
      || (extraFocusedHandoff?.id === focusHandoffId && extraFocusedHandoff.deal_id === dealId
        ? extraFocusedHandoff
        : null)
    : null;

  const departmentAvailable = (department: DealDepartment) =>
    department === 'dispositions' ? readiness.ready_for_dispositions : readiness.tc_available;

  const runHandoffAction = async (fn: () => Promise<unknown>) => {
    const ok = await fn();
    if (ok) setActionReason('');
  };

  const renderHandoffActions = (h: DealWorkflowHandoff, context: 'pending' | 'accepted') => {
    const isRecipient = h.to_operator_id === myId;
    const isSender = h.from_operator_id === myId || h.initiated_by_operator_id === myId;
    if (context === 'pending') {
      return (
        <div class="flex flex-wrap gap-2 mt-2">
          {h.queue_offer && !h.to_operator_id && (
            <Button size="sm" variant="primary" disabled={Boolean(wf.busyAction)} data-testid={`deal-handoff-claim-${h.id}`}
              onClick={() => runHandoffAction(() => wf.claim(h.id))}>
              Claim from queue
            </Button>
          )}
          {!h.queue_offer && isRecipient && (
            <>
              <Button size="sm" variant="primary" disabled={Boolean(wf.busyAction)} data-testid={`deal-handoff-accept-${h.id}`}
                onClick={() => runHandoffAction(() => wf.accept(h.id))}>
                Accept
              </Button>
              <Button size="sm" variant="ghost" disabled={Boolean(wf.busyAction) || actionReason.trim().length < 2}
                onClick={() => runHandoffAction(() => wf.decline(h.id, actionReason.trim()))}>
                Decline
              </Button>
            </>
          )}
          {(isSender || canManage) && (
            <Button size="sm" variant="ghost" disabled={Boolean(wf.busyAction) || actionReason.trim().length < 2}
              onClick={() => runHandoffAction(() => wf.withdraw(h.id, actionReason.trim()))}>
              Withdraw
            </Button>
          )}
          {(isSender || canManage) && targets[h.department] && (
            <Button size="sm" outline disabled={Boolean(wf.busyAction) || actionReason.trim().length < 2}
              onClick={() => runHandoffAction(() => wf.reassign(h.id, targets[h.department], actionReason.trim()))}>
              Reassign
            </Button>
          )}
        </div>
      );
    }
    if (isRecipient) {
      return (
        <div class="flex flex-wrap gap-2 mt-2">
          <Button size="sm" variant="ghost" disabled={Boolean(wf.busyAction) || actionReason.trim().length < 2}
            data-testid={`deal-handoff-return-${h.id}`}
            onClick={() => runHandoffAction(() => wf.returnHandoff(h.id, actionReason.trim()))}>
            Return to queue
          </Button>
        </div>
      );
    }
    return null;
  };

  return (
    <Card className="bg-base-100" testId="deal-workflow-panel">
      <CardBody class="gap-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Acquisition release &amp; departmental responsibilities</CardTitle>
            <p class="text-xs text-base-content/60">
              Acquisition opportunity owner is separate from Dispositions and Transaction Coordination responsibilities.
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Badge variant={readiness.contract_executed ? 'success' : 'outline'} size="sm">
              {readiness.contract_executed ? 'Contract executed' : 'Contract not executed'}
            </Badge>
            <Badge variant={readiness.ready_for_dispositions ? 'success' : 'warning'} size="sm">
              {readiness.ready_for_dispositions ? 'Released to Dispositions' : 'Not released'}
            </Badge>
            <Badge variant={readiness.tc_available ? 'info' : 'outline'} size="sm">
              {readiness.tc_available ? 'TC available' : 'TC unavailable'}
            </Badge>
          </div>
        </div>

        {wf.actionError && (
          <Alert variant="error">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span>{wf.actionError}</span>
              <Button size="xs" variant="ghost" onClick={wf.clearActionError}>Dismiss</Button>
            </div>
          </Alert>
        )}
        {wf.notice && (
          <Alert variant="success">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span>{wf.notice}</span>
              <Button size="xs" variant="ghost" onClick={wf.clearNotice}>Dismiss</Button>
            </div>
          </Alert>
        )}

        {focusHandoffId && (
          <div data-testid="deal-focused-handoff">
            {focusedHandoff ? (
              <Alert variant="info">
                <div class="text-xs">
                  Linked handoff <span class="font-mono">{focusedHandoff.id}</span> ·{' '}
                  {focusedHandoff.department.replace('_', ' ')} · status {focusedHandoff.status.replace('_', ' ')}
                  {focusedHandoff.to_operator?.name ? ` · ${focusedHandoff.to_operator.name}` : ''}
                </div>
              </Alert>
            ) : (
              <Alert variant="warning">
                The linked handoff is unavailable or is not part of this deal.
              </Alert>
            )}
          </div>
        )}

        <div class="grid gap-3 md:grid-cols-2">
          <div class="rounded-box border border-base-300 p-3" data-testid="deal-readiness-summary">
            <div class="font-semibold text-sm">Contract evidence &amp; readiness</div>
            <p class="text-xs text-base-content/70 mt-1">
              {readiness.evidence.recorded
                ? `${readiness.evidence.evidence_type === 'documenso' ? 'Documenso' : 'External'} evidence recorded ${formatDateTime(readiness.evidence.executed_at || '')}${readiness.evidence.reference ? ` · ${readiness.evidence.reference}` : ''}`
                : 'No verified executed acquisition contract evidence recorded yet.'}
            </p>
            {readiness.blockers.length > 0 && (
              <div class="mt-2" data-testid="deal-release-blockers">
                <Alert variant="error">
                  <ul class="list-disc pl-4 text-xs">
                    {readiness.blockers.map((b) => <li key={b.code}>{b.message}</li>)}
                  </ul>
                </Alert>
              </div>
            )}
            {readiness.warnings.length > 0 && (
              <div class="mt-2" data-testid="deal-readiness-warnings">
                <Alert variant="info">
                  <ul class="list-disc pl-4 text-xs">
                    {readiness.warnings.map((w) => <li key={w.code}>{w.message}</li>)}
                  </ul>
                </Alert>
              </div>
            )}
          </div>

          {readiness.permissions.can_record_evidence && (
            <div class="rounded-box border border-base-300 p-3" data-testid="deal-contract-evidence-form">
              <div class="font-semibold text-sm">Record executed contract evidence</div>
              <div class="grid gap-2 sm:grid-cols-2 mt-2">
                <FormField label="Evidence type">
                  <SelectInput value={evidenceType} onChange={(e) => setEvidenceType((e.currentTarget as HTMLSelectElement).value as any)}>
                    <option value="auto">Auto-detect</option>
                    <option value="external">External executed contract</option>
                    <option value="documenso">Documenso completed</option>
                  </SelectInput>
                </FormField>
                <FormField label="Executed at">
                  <TextInput type="datetime-local" value={executedAt} onInput={(e) => setExecutedAt((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <FormField label="Associated document id">
                  <TextInput value={documentId} placeholder="Document library id (optional)" onInput={(e) => setDocumentId((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <FormField label="Reference">
                  <TextInput value={reference} placeholder="External reference or Documenso id" onInput={(e) => setReference((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
                <FormField label="Transaction structure">
                  <SelectInput value={transactionType} onChange={(e) => setTransactionType((e.currentTarget as HTMLSelectElement).value)}>
                    {TRANSACTION_TYPES.map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
                  </SelectInput>
                </FormField>
                <FormField label="Notes">
                  <TextInput value={evidenceNotes} onInput={(e) => setEvidenceNotes((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
              </div>
              <Button
                size="sm" variant="primary" className="mt-2" data-testid="deal-record-evidence-btn"
                disabled={!executedAt || Boolean(wf.busyAction)}
                onClick={async () => {
                  const iso = new Date(executedAt).toISOString();
                  const ok = await wf.recordEvidence({
                    executed_at: iso,
                    reference: reference.trim() || null,
                    document_id: documentId.trim() || null,
                    evidence_type: evidenceType === 'auto' ? undefined : evidenceType,
                    transaction_type: transactionType || null,
                    notes: evidenceNotes.trim() || null,
                  });
                  if (ok) setEvidenceNotes('');
                }}
              >
                Save contract evidence
              </Button>
            </div>
          )}
        </div>

        <div class="rounded-box border border-base-300 p-3" data-testid="deal-readiness-checklist">
          <div class="font-semibold text-sm">Lightweight property readiness checklist</div>
          <p class="text-xs text-base-content/60 mb-2">Nonessential incomplete items are visible warnings and do not block release.</p>
          <div class="grid gap-2 sm:grid-cols-2">
            {readiness.checklist.map((item) => (
              <div key={item.item_key} class="flex flex-wrap items-end gap-2" data-testid={`readiness-item-${item.item_key}`}>
                <div class="text-xs min-w-32">
                  <div class="font-medium">{item.label || item.item_key}</div>
                  {item.notes && <div class="text-base-content/50">{item.notes}</div>}
                </div>
                <SelectInput
                  class="select-sm w-36"
                  disabled={!readiness.permissions.can_update_readiness || Boolean(wf.busyAction)}
                  value={checklistDrafts[item.item_key] ?? item.status}
                  onChange={(e) => setChecklistDrafts((prev) => ({ ...prev, [item.item_key]: (e.currentTarget as HTMLSelectElement).value }))}
                >
                  <option value="incomplete">Incomplete</option>
                  <option value="complete">Complete</option>
                  <option value="not_applicable">Not applicable</option>
                </SelectInput>
                {readiness.permissions.can_update_readiness
                  && checklistDrafts[item.item_key] !== undefined
                  && checklistDrafts[item.item_key] !== item.status && (
                  <Button size="xs" outline disabled={Boolean(wf.busyAction)}
                    onClick={async () => {
                      const key = item.item_key;
                      const value = (checklistDrafts[key] || 'incomplete') as any;
                      const ok = await wf.updateReadinessItem(key, value);
                      if (ok) {
                        setChecklistDrafts((prev) => {
                          if (prev[key] !== value) return prev;
                          const next = { ...prev };
                          delete next[key];
                          return next;
                        });
                      }
                    }}>
                    Save
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>

        {readiness.permissions.can_release && (
          <div class="rounded-box border border-primary/40 p-3" data-testid="deal-release-form">
            <div class="font-semibold text-sm">Release to Dispositions</div>
            <p class="text-xs text-base-content/60">
              Requires verified executed contract evidence, acquisition economics, transaction structure, and property identity.
              A buyer-facing asking price and marketing materials are not required for release.
            </p>
            <div class="flex flex-wrap items-end gap-2 mt-2">
              <FormField label="Release note" className="min-w-64">
                <TextInput value={releaseNote} onInput={(e) => setReleaseNote((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <label class="label cursor-pointer gap-2">
                <input type="checkbox" class="checkbox checkbox-sm" checked={releaseToQueue} onChange={(e) => setReleaseToQueue((e.currentTarget as HTMLInputElement).checked)} />
                <span class="label-text text-xs">Add to shared Dispositions queue</span>
              </label>
              <Button size="sm" variant="primary" disabled={Boolean(wf.busyAction)} data-testid="deal-release-btn"
                onClick={() => wf.releaseDeal(releaseNote.trim() || null, releaseToQueue)}>
                Release to Dispositions
              </Button>
            </div>
          </div>
        )}

        <div class="grid gap-3 md:grid-cols-2">
          {DEPARTMENTS.map((dept) => {
            const current = responsibilities.get(dept.id);
            const available = departmentAvailable(dept.id);
            const options = wf.eligible[dept.id] || [];
            const deptPending = pending?.department === dept.id ? pending : null;
            return (
              <div key={dept.id} class="rounded-box border border-base-300 p-3" data-testid={`deal-department-${dept.id}`}>
                <div class="flex items-center justify-between gap-2">
                  <div class="font-semibold text-sm">{dept.label}</div>
                  <Badge variant={available ? 'success' : 'warning'} size="sm">
                    {available ? 'Available' : dept.id === 'dispositions' ? 'Awaiting release' : 'Awaiting executed contract'}
                  </Badge>
                </div>
                <div class="text-sm mt-2" data-testid={`deal-responsibility-${dept.id}`}>
                  {current ? (
                    <>
                      <div class="font-medium">{current.operator_name || 'Unknown operator'}</div>
                      <div class="text-xs text-base-content/60">
                        {current.assignment_source.replace(/_/g, ' ')}
                        {current.accepted_at ? ` · accepted ${formatDateTime(current.accepted_at)}` : ' · assigned by management (not employee acceptance)'}
                      </div>
                      {!current.operator_active && <Badge variant="error" size="sm">Inactive owner</Badge>}
                    </>
                  ) : (
                    <span class="text-base-content/60">Unassigned</span>
                  )}
                </div>

                {deptPending && (
                  <div class="mt-2 rounded-box bg-base-200/40 p-2" data-testid={`deal-pending-handoff-${dept.id}`}>
                    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span>
                        {deptPending.queue_offer && !deptPending.to_operator_id
                          ? 'Shared queue offer'
                          : `Directed offer to ${deptPending.to_operator?.name || 'operator'}`}
                      </span>
                      {statusBadge(deptPending.status)}
                    </div>
                    {deptPending.request_note && <p class="text-xs text-base-content/60 mt-1">{deptPending.request_note}</p>}
                    {renderHandoffActions(deptPending, 'pending')}
                  </div>
                )}

                {acceptedHandoffs.filter((h) => h.department === dept.id && h.to_operator_id === myId).map((h) => (
                  <div key={h.id} class="mt-2 rounded-box bg-base-200/40 p-2" data-testid={`deal-accepted-handoff-${dept.id}`}>
                    <div class="text-xs">Accepted {formatDateTime(h.resolved_at || h.updated_at)}</div>
                    {renderHandoffActions(h, 'accepted')}
                  </div>
                ))}

                {canOperateWorkflow && (
                  <div class="mt-3 border-t border-base-300 pt-2 grid gap-2">
                    <div class="text-xs font-medium">Handoff / assignment</div>
                    <div class="flex flex-wrap items-end gap-2">
                      <FormField label="Target" className="min-w-44">
                        <SelectInput
                          class="select-sm"
                          value={targets[dept.id]}
                          onClick={() => { if (!options.length) void wf.loadEligible(dept.id); }}
                          onChange={(e) => setTargets((prev) => ({ ...prev, [dept.id]: (e.currentTarget as HTMLSelectElement).value }))}
                        >
                          <option value="">Shared departmental queue</option>
                          {options.map((op) => <option key={op.operator_id} value={op.operator_id}>{op.name}</option>)}
                        </SelectInput>
                      </FormField>
                      <FormField label="Note" className="min-w-40">
                        <TextInput class="input-sm" value={notes[dept.id]} onInput={(e) => setNotes((prev) => ({ ...prev, [dept.id]: (e.currentTarget as HTMLInputElement).value }))} />
                      </FormField>
                      <Button
                        size="sm" variant="primary" disabled={!available || Boolean(wf.busyAction)}
                        data-testid={`deal-create-handoff-${dept.id}`}
                        onClick={() => wf.createHandoff(dept.id, targets[dept.id] || null, notes[dept.id].trim() || null)}
                      >
                        Create handoff
                      </Button>
                    </div>

                    {canManage && (
                      <div class="flex flex-wrap items-end gap-2" data-testid={`deal-management-assign-${dept.id}`}>
                        <FormField label="Direct management assignment" className="min-w-44">
                          <SelectInput
                            class="select-sm"
                            value={assignTarget[dept.id]}
                            onClick={() => { if (!options.length) void wf.loadEligible(dept.id); }}
                            onChange={(e) => setAssignTarget((prev) => ({ ...prev, [dept.id]: (e.currentTarget as HTMLSelectElement).value }))}
                          >
                            <option value="">Clear responsibility</option>
                            {options.map((op) => <option key={op.operator_id} value={op.operator_id}>{op.name}</option>)}
                          </SelectInput>
                        </FormField>
                        <FormField label="Reason" className="min-w-40">
                          <TextInput class="input-sm" value={assignReason[dept.id]} onInput={(e) => setAssignReason((prev) => ({ ...prev, [dept.id]: (e.currentTarget as HTMLInputElement).value }))} />
                        </FormField>
                        <Button
                          size="sm" outline
                          disabled={!available || Boolean(wf.busyAction) || assignReason[dept.id].trim().length < 2}
                          data-testid={`deal-assign-btn-${dept.id}`}
                          onClick={() => wf.assignResponsibility(dept.id, assignTarget[dept.id] || null, assignReason[dept.id].trim())}
                        >
                          Assign
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div class="grid gap-3 md:grid-cols-2">
          <div class="rounded-box border border-base-300 p-3" data-testid="deal-collaborators">
            <div class="font-semibold text-sm">Named Dispositions collaborators</div>
            {workflow.collaborators.length === 0 ? (
              <p class="text-xs text-base-content/60 mt-1">No named collaborators. Collaborators are additional helpers, never the primary accountable owner.</p>
            ) : (
              <ul class="mt-2 space-y-1">
                {workflow.collaborators.map((c) => (
                  <li key={c.id} class="flex items-center justify-between gap-2 text-xs">
                    <span>{c.operator_name || c.operator_id}</span>
                    {canManageCollaborators && (
                      <Button size="xs" variant="ghost" disabled={Boolean(wf.busyAction)}
                        onClick={() => wf.removeCollaborator(c.operator_id, 'Removed by authorized user')}>
                        Remove
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canManageCollaborators && (
              <div class="flex flex-wrap items-end gap-2 mt-2">
                <FormField label="Add disposition collaborator" className="min-w-44">
                  <SelectInput class="select-sm" value={collabTarget}
                    onClick={() => { if (!wf.eligible.dispositions.length) void wf.loadEligible('dispositions'); }}
                    onChange={(e) => setCollabTarget((e.currentTarget as HTMLSelectElement).value)}>
                    <option value="">Select operator</option>
                    {(wf.eligible.dispositions || []).map((op) => <option key={op.operator_id} value={op.operator_id}>{op.name}</option>)}
                  </SelectInput>
                </FormField>
                <Button size="sm" outline disabled={!collabTarget || !readiness.ready_for_dispositions || Boolean(wf.busyAction)}
                  onClick={() => wf.addCollaborator(collabTarget)}>
                  Add collaborator
                </Button>
              </div>
            )}
          </div>

          {canManage && (
            <div class="rounded-box border border-base-300 p-3" data-testid="deal-inactive-owners">
              <div class="flex items-center justify-between gap-2">
                <div class="font-semibold text-sm">Inactive responsibility owners</div>
                <Button size="xs" outline onClick={() => void wf.loadInactive()}>Check inactive owners</Button>
              </div>
              {wf.inactive.filter((row) => row.deal_id === workflow.deal_id).length === 0 ? (
                <p class="text-xs text-base-content/60 mt-1">No inactive owners recorded for this deal (or not checked yet).</p>
              ) : (
                <ul class="mt-2 space-y-1 text-xs">
                  {wf.inactive.filter((row) => row.deal_id === workflow.deal_id).map((row) => (
                    <li key={row.id} class="flex flex-wrap items-center gap-2">
                      <span>{row.department.replace('_', ' ')}: {row.operator_name || row.operator_id} (inactive)</span>
                      <Button size="xs" outline disabled={Boolean(wf.busyAction) || assignReason[row.department].trim().length < 2}
                        onClick={() => wf.assignResponsibility(row.department, assignTarget[row.department] || null, assignReason[row.department].trim())}>
                        Resolve with selected target
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div class="rounded-box border border-base-300 p-3" data-testid="deal-responsibility-history">
          <div class="font-semibold text-sm">Responsibility history</div>
          {workflow.history.length === 0 ? (
            <EmptyState><div class="text-sm">No responsibility history yet. Assignments, handoffs, returns, and management changes will be audited here.</div></EmptyState>
          ) : (
            <ul class="mt-2 space-y-1 text-xs">
              {workflow.history.slice(0, 10).map((h) => (
                <li key={h.id} class="flex flex-wrap items-center gap-2">
                  {statusBadge(h.action)}
                  <span>{h.department.replace('_', ' ')}</span>
                  <span>{h.previous_operator_name || 'Unassigned'} → {h.new_operator_name || 'Unassigned'}</span>
                  <span class="text-base-content/50">{h.assignment_source.replace(/_/g, ' ')}{h.changed_by_name ? ` by ${h.changed_by_name}` : ''} · {formatDateTime(h.created_at)}</span>
                  {h.reason && <span class="text-base-content/60">· {h.reason}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div class="text-xs text-base-content/60" data-testid="deal-workflow-ownership">
          Acquisition opportunity owner: {workflow.acquisition_owner_operator_id || 'Unassigned'} · Relationship ownership: {workflow.relationship_owner_operator_id || 'Unassigned'} (preserved through release and departmental assignment)
        </div>

        {canViewMarketing && (
          <DealMarketingPanel leadId={workflow.lead_id} onChanged={onChanged} />
        )}
        <DealAssignmentLifecyclePanel dealId={dealId} onChanged={onChanged} />
        <DealTransactionTasksPanel dealId={dealId} onChanged={onChanged} focusTaskId={focusTaskId} />
      </CardBody>
    </Card>
  );
}
