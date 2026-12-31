/**
 * frontend/src/components/presenters/DealTransactionTasksPanel.tsx
 *
 * Phase 5D.5: Transaction Coordinator structured tasks and closing readiness
 * integrated into the existing deal workflow surface. Renders server-provided
 * blockers vs warnings, closing responsibility/exception state, task creation,
 * completion/waiver/failure/cancel/reassignment/correction actions, and audit
 * history with permission gating.
 */

import { useState } from 'preact/hooks';
import { formatDateTime } from '../../lib/format';
import { useDealTransactionTasks } from '../../hooks/useDealTransactionTasks';
import type { DealTransactionTask } from '../../api/client';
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

const TASK_TYPE_LABELS: Record<string, string> = {
  earnest_money: 'Earnest money deposit',
  due_diligence: 'Due diligence',
  contingency: 'Contingency',
  title_coordination: 'Title coordination',
  document_collection: 'Document collection',
  required_signature: 'Required signature',
  seller_follow_up: 'Seller follow-up',
  buyer_follow_up: 'Buyer follow-up',
  assignment_deadline: 'Assignment deadline',
  closing_target: 'Closing target',
  closing_completion: 'Closing completion',
  funds_reconciliation: 'Funds reconciliation',
  failed_closing_resolution: 'Failed closing resolution',
  other: 'Other',
};

const DEPARTMENT_LABELS: Record<string, string> = {
  acquisitions: 'Acquisitions',
  dispositions: 'Dispositions',
  transaction_coordination: 'Transaction Coordination',
};

function toIsoOrNull(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function statusVariant(status: string): 'success' | 'info' | 'error' | 'neutral' | 'warning' {
  if (status === 'completed') return 'success';
  if (status === 'failed' || status === 'canceled') return 'error';
  if (status === 'waived') return 'neutral';
  return 'warning';
}

interface DealTransactionTasksPanelProps {
  dealId: string | null;
  onChanged?: () => void | Promise<void>;
  focusTaskId?: string | null;
}

export function DealTransactionTasksPanel({
  dealId,
  onChanged,
  focusTaskId = null,
}: DealTransactionTasksPanelProps) {
  const tt = useDealTransactionTasks(dealId, onChanged);

  const [taskType, setTaskType] = useState('earnest_money');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState('');
  const [responsibleOperatorId, setResponsibleOperatorId] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [actionDrafts, setActionDrafts] = useState<Record<string, {
    evidence: string; notes: string; reason: string; dueAt: string; department: string; operatorId: string; performedBy: string; status: string;
  }>>({});
  const [exceptionReason, setExceptionReason] = useState('');

  if (!dealId || tt.disabled) return null;
  if (tt.isLoading && !tt.tasksResponse) {
    return <LoadingBlock message="Loading transaction tasks and closing readiness..." />;
  }
  if (tt.error && !tt.tasksResponse) return <Alert variant="error">{tt.error}</Alert>;
  const data = tt.tasksResponse;
  const readiness = tt.readiness;
  if (!data || !readiness) return null;

  const perms = data.permissions;
  const operators = data.eligible_operators || [];
  const focusedTask = focusTaskId
    ? data.tasks.find((task) => task.id === focusTaskId) || null
    : null;
  const draftFor = (id: string) => actionDrafts[id] || {
    evidence: '', notes: '', reason: '', dueAt: '', department: '', operatorId: '', performedBy: '', status: '',
  };
  const patchDraft = (id: string, patch: Partial<ReturnType<typeof draftFor>>) => {
    setActionDrafts((prev) => ({ ...prev, [id]: { ...draftFor(id), ...patch } }));
  };

  const submitCreate = async () => {
    if (title.trim().length < 2) return;
    const result = await tt.createTask({
      task_type: taskType,
      title: title.trim(),
      description: description.trim() || null,
      responsible_department: (department || null) as any,
      responsible_operator_id: responsibleOperatorId || null,
      due_at: toIsoOrNull(dueAt) || null,
    });
    if (result) {
      setTitle('');
      setDescription('');
      setDueAt('');
      setResponsibleOperatorId('');
    }
  };

  const submitComplete = async (task: DealTransactionTask) => {
    const d = draftFor(task.id);
    if (!d.evidence.trim()) return;
    const payload: Record<string, any> = {
      status: 'completed',
      completion_evidence: d.evidence.trim(),
      completion_notes: d.notes.trim() || null,
    };
    if (d.performedBy) payload.performed_by_operator_id = d.performedBy;
    const res = await tt.updateTask(task.id, payload, 'Task completed with evidence recorded.');
    if (res) patchDraft(task.id, { evidence: '', notes: '', performedBy: '' });
  };

  const submitOutcome = async (task: DealTransactionTask, status: 'waived' | 'failed' | 'canceled') => {
    const d = draftFor(task.id);
    if (!d.reason.trim()) return;
    await tt.updateTask(
      task.id,
      { status, reason: d.reason.trim(), completion_notes: d.notes.trim() || null },
      `Task marked ${status}.`,
    );
  };

  const submitReopen = async (task: DealTransactionTask) => {
    const d = draftFor(task.id);
    if (!d.reason.trim()) return;
    await tt.updateTask(task.id, { status: 'pending', reason: d.reason.trim() }, 'Task reopened with audited reason.');
  };

  const submitReschedule = async (task: DealTransactionTask) => {
    const d = draftFor(task.id);
    const iso = toIsoOrNull(d.dueAt);
    if (!iso && d.dueAt.trim()) return;
    await tt.updateTask(
      task.id,
      { due_at: iso, ...(task.status !== 'pending' && d.reason.trim() ? { reason: d.reason.trim() } : {}) },
      'Task due date updated.',
    );
  };

  const submitReassign = async (task: DealTransactionTask) => {
    const d = draftFor(task.id);
    if (!d.reason.trim()) return;
    const payload: Record<string, any> = { reason: d.reason.trim() };
    if (d.department) payload.responsible_department = d.department;
    if (d.operatorId !== undefined && d.operatorId !== '') {
      payload.responsible_operator_id = d.operatorId || null;
    }
    await tt.updateTask(task.id, payload, 'Task reassigned with audit reason.');
  };

  const closingState = readiness.closing_responsibility || {};
  const exception = closingState.exception || {};

  return (
    <Card className="bg-base-100" testId="deal-transaction-tasks-panel">
      <CardBody class="gap-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Transaction Coordination tasks &amp; closing readiness</CardTitle>
            <p class="text-xs text-base-content/60">
              Track contractual deadlines across departments. Task completion records coordination evidence only;
              it never marks the deal closed or creates receipt/fund records.
            </p>
          </div>
          <Badge variant={readiness.ready_to_close ? 'success' : 'warning'} size="sm" data-testid="closing-readiness-status">
            {readiness.already_closed ? 'Closed' : readiness.ready_to_close ? 'Ready to close' : 'Not ready to close'}
          </Badge>
        </div>

        {tt.actionError && (
          <div data-testid="tasks-action-error"><Alert variant="error">{tt.actionError}</Alert></div>
        )}
        {tt.notice && (
          <div data-testid="tasks-notice"><Alert variant="success">{tt.notice}</Alert></div>
        )}

        {focusTaskId && (
          <div data-testid="deal-focused-task">
            {focusedTask ? (
              <Alert variant="info">
                <span class="text-xs">
                  Linked task <span class="font-mono">{focusedTask.id}</span> · {focusedTask.title} · status {focusedTask.status.replace(/_/g, ' ')}
                </span>
              </Alert>
            ) : (
              <Alert variant="warning">
                The linked task is unavailable or is not accessible for this deal.
              </Alert>
            )}
          </div>
        )}

        <div class="rounded-box border border-base-300 p-3" data-testid="closing-readiness">
          <div class="font-semibold text-sm">Closing readiness</div>
          <div class="mt-1 grid gap-1 text-xs text-base-content/70">
            <div>Transaction structure: {readiness.transaction_type || 'unknown'} · stage: {readiness.stage || '—'}</div>
            <div>Timezone: {readiness.organization_timezone}</div>
            <div data-testid="closing-responsibility-state">
              Closing responsibility:{' '}
              {closingState.accounted
                ? `accounted (${String(closingState.basis || '').replace(/_/g, ' ')})`
                : 'not accounted'}
              {closingState.responsibility?.operator_name
                ? ` · ${closingState.responsibility.operator_name}`
                : ''}
              {closingState.responsibility?.legacy_closing_coordinator
                ? ' · legacy closing coordinator record only'
                : ''}
            </div>
            {exception.recorded && (
              <div class="text-warning" data-testid="closing-exception-state">
                Audited exception: {exception.reason}
              </div>
            )}
          </div>

          <div class="mt-2 grid gap-2 md:grid-cols-2">
            <div data-testid="closing-blockers">
              <div class="text-xs font-semibold">Blockers ({readiness.blockers.length})</div>
              {readiness.blockers.length === 0 ? (
                <p class="text-xs text-base-content/60">No closing blockers.</p>
              ) : (
                <ul class="mt-1 list-disc pl-5 text-xs text-error">
                  {readiness.blockers.map((b: any) => (
                    <li key={b.code} data-testid={`closing-blocker-${b.code}`}>{b.message}</li>
                  ))}
                </ul>
              )}
            </div>
            <div data-testid="closing-warnings">
              <div class="text-xs font-semibold">Warnings ({readiness.warnings.length})</div>
              {readiness.warnings.length === 0 ? (
                <p class="text-xs text-base-content/60">No closing warnings.</p>
              ) : (
                <ul class="mt-1 list-disc pl-5 text-xs text-warning">
                  {readiness.warnings.map((w: any) => (
                    <li key={w.code} data-testid={`closing-warning-${w.code}`}>{w.message}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {readiness.permissions.can_record_exception && !exception.recorded && (
            <div class="mt-2 grid gap-2 border-t border-base-300 pt-2 md:grid-cols-3" data-testid="closing-exception-form">
              <div class="md:col-span-2">
                <FormField label="Audited closing responsibility exception reason">
                  <TextInput class="input-sm" value={exceptionReason}
                    data-testid="closing-exception-reason"
                    onInput={(e) => setExceptionReason((e.currentTarget as HTMLInputElement).value)} />
                </FormField>
              </div>
              <div class="flex items-end">
                <Button
                  size="sm" outline
                  disabled={Boolean(tt.busyAction) || exceptionReason.trim().length < 3}
                  data-testid="closing-exception-submit"
                  onClick={() => void tt.recordException(exceptionReason.trim())}
                >
                  Record audited exception
                </Button>
              </div>
            </div>
          )}
        </div>

        {perms.can_create_task && (
          <div class="rounded-box border border-base-300 p-3" data-testid="task-create-form">
            <div class="font-semibold text-sm">Add transaction task</div>
            <div class="mt-2 grid gap-2 md:grid-cols-3">
              <FormField label="Task type">
                <SelectInput value={taskType} data-testid="task-create-type"
                  onChange={(e) => setTaskType((e.currentTarget as HTMLSelectElement).value)}>
                  {data.task_types.map((t) => <option key={t} value={t}>{TASK_TYPE_LABELS[t] || t}</option>)}
                </SelectInput>
              </FormField>
              <FormField label="Title">
                <TextInput value={title} data-testid="task-create-title"
                  onInput={(e) => setTitle((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Due date/time (optional)">
                <TextInput type="datetime-local" value={dueAt} data-testid="task-create-due"
                  onInput={(e) => setDueAt((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Responsible department">
                <SelectInput value={department} data-testid="task-create-department"
                  onChange={(e) => setDepartment((e.currentTarget as HTMLSelectElement).value)}>
                  <option value="">Default for task type</option>
                  {data.responsible_departments.map((d) => <option key={d} value={d}>{DEPARTMENT_LABELS[d] || d}</option>)}
                </SelectInput>
              </FormField>
              <FormField label="Responsible operator (optional)">
                <SelectInput value={responsibleOperatorId} data-testid="task-create-operator"
                  disabled={!operators.length}
                  onChange={(e) => setResponsibleOperatorId((e.currentTarget as HTMLSelectElement).value)}>
                  <option value="">Department queue / unassigned</option>
                  {operators.map((op) => <option key={op.id} value={op.id}>{op.display_name}</option>)}
                </SelectInput>
              </FormField>
              <FormField label="Description (optional)">
                <TextInput value={description}
                  onInput={(e) => setDescription((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
            </div>
            <Button
              size="sm" variant="primary" className="mt-2"
              disabled={Boolean(tt.busyAction) || title.trim().length < 2}
              data-testid="task-create-submit"
              onClick={() => void submitCreate()}
            >
              Create task
            </Button>
            {!operators.length && (
              <p class="mt-1 text-xs text-base-content/60">
                Operator assignment list is available to TC/management coordinators; department-level accountability is always available.
              </p>
            )}
          </div>
        )}

        <div class="rounded-box border border-base-300 p-3" data-testid="transaction-tasks">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="font-semibold text-sm">
              Tasks ({data.counts.total}) · pending {data.counts.pending ?? 0} · overdue {data.counts.overdue ?? 0}
            </div>
            <span class="text-xs text-base-content/60">Stable task IDs are ready for commitments/calendar integration.</span>
          </div>
          {data.tasks.length === 0 ? (
            <EmptyState><div class="text-sm">No transaction tasks recorded for this deal yet.</div></EmptyState>
          ) : (
            <ul class="mt-2 grid gap-2">
              {data.tasks.map((task) => {
                const draft = draftFor(task.id);
                const tp = task.permissions || { can_update: false, can_complete: false, can_reassign: false, can_correct: false };
                const terminal = ['completed', 'waived', 'failed', 'canceled'].includes(task.status);
                return (
                  <li
                    key={task.id}
                    class={`rounded-box border p-3 ${task.id === focusTaskId ? 'border-primary ring-1 ring-primary/40' : 'border-base-300'}`}
                    data-testid={`task-${task.id}`}
                    data-focused={task.id === focusTaskId ? 'true' : undefined}
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-2">
                        <Badge variant={statusVariant(task.status)} size="sm">{task.status.replace(/_/g, ' ')}</Badge>
                        {task.is_overdue && <Badge variant="error" size="sm">overdue</Badge>}
                        <span class="font-medium text-sm">{task.title}</span>
                      </div>
                      <span class="text-xs text-base-content/60">{TASK_TYPE_LABELS[task.task_type] || task.task_type}</span>
                    </div>
                    <div class="mt-1 grid gap-1 text-xs text-base-content/70 md:grid-cols-2">
                      <div>Department: {task.responsible_department ? (DEPARTMENT_LABELS[task.responsible_department] || task.responsible_department) : '—'}</div>
                      <div>Responsible: {task.responsible_operator_name || 'Department queue'}</div>
                      <div>Due: {task.due_at ? formatDateTime(task.due_at) : 'Not set'}</div>
                      <div>Recorded by: {task.created_by_operator_name || '—'}</div>
                      {task.completed_at && (
                        <div data-testid={`task-${task.id}-completed`}>
                          {task.status === 'completed' ? 'Completed' : 'Outcome'} {formatDateTime(task.completed_at)}
                          {task.completed_by_operator_name ? ` by ${task.completed_by_operator_name}` : ''}
                        </div>
                      )}
                      {task.completion_evidence && <div>Evidence: {task.completion_evidence}</div>}
                      {task.completion_notes && <div>Notes: {task.completion_notes}</div>}
                    </div>
                    <Button size="xs" variant="ghost" className="mt-1"
                      data-testid={`task-history-${task.id}`} onClick={() => void tt.loadTaskDetail(task.id)}>
                      View history
                    </Button>

                    {tp.can_complete && !terminal && (
                      <div class="mt-2 grid gap-2 border-t border-base-300 pt-2 md:grid-cols-4" data-testid={`task-actions-${task.id}`}>
                        <FormField label="Completion evidence (required to complete)">
                          <TextInput class="input-sm" value={draft.evidence}
                            data-testid={`task-evidence-${task.id}`}
                            onInput={(e) => patchDraft(task.id, { evidence: (e.currentTarget as HTMLInputElement).value })} />
                        </FormField>
                        <FormField label="Completion notes">
                          <TextInput class="input-sm" value={draft.notes}
                            onInput={(e) => patchDraft(task.id, { notes: (e.currentTarget as HTMLInputElement).value })} />
                        </FormField>
                        {perms.can_manage_tasks && (
                          <FormField label="Actual performer (optional)">
                            <SelectInput class="select-sm" value={draft.performedBy}
                              onChange={(e) => patchDraft(task.id, { performedBy: (e.currentTarget as HTMLSelectElement).value })}>
                              <option value="">Recording actor</option>
                              {operators.map((op) => <option key={op.id} value={op.id}>{op.display_name}</option>)}
                            </SelectInput>
                          </FormField>
                        )}
                        <div class="flex items-end">
                          <Button size="sm" variant="primary"
                            disabled={Boolean(tt.busyAction) || !draft.evidence.trim()}
                            data-testid={`task-complete-${task.id}`}
                            onClick={() => void submitComplete(task)}>
                            Complete
                          </Button>
                        </div>
                        <div class="md:col-span-4 grid gap-2 border-t border-base-300 pt-2 md:grid-cols-3">
                          <FormField label="Reason for waive / fail / cancel / reopen">
                            <TextInput class="input-sm" value={draft.reason}
                              data-testid={`task-reason-${task.id}`}
                              onInput={(e) => patchDraft(task.id, { reason: (e.currentTarget as HTMLInputElement).value })} />
                          </FormField>
                          <div class="flex flex-wrap items-end gap-2 md:col-span-2">
                            {(['waived', 'failed', 'canceled'] as const).map((outcome) => (
                              <Button key={outcome} size="xs" variant="ghost"
                                disabled={Boolean(tt.busyAction) || !draft.reason.trim()}
                                data-testid={`task-${outcome}-${task.id}`}
                                onClick={() => void submitOutcome(task, outcome)}>
                                Mark {outcome}
                              </Button>
                            ))}
                          </div>
                        </div>
                        {tp.can_reassign && (
                          <div class="md:col-span-4 grid gap-2 border-t border-base-300 pt-2 md:grid-cols-4">
                            <FormField label="Reassign department">
                              <SelectInput class="select-sm" value={draft.department}
                                onChange={(e) => patchDraft(task.id, { department: (e.currentTarget as HTMLSelectElement).value })}>
                                <option value="">Keep current</option>
                                {data.responsible_departments.map((d) => <option key={d} value={d}>{DEPARTMENT_LABELS[d] || d}</option>)}
                              </SelectInput>
                            </FormField>
                            <FormField label="Reassign operator">
                              <SelectInput class="select-sm" value={draft.operatorId}
                                onChange={(e) => patchDraft(task.id, { operatorId: (e.currentTarget as HTMLSelectElement).value })}>
                                <option value="">Keep current</option>
                                {operators.map((op) => <option key={op.id} value={op.id}>{op.display_name}</option>)}
                              </SelectInput>
                            </FormField>
                            <FormField label="New due date/time">
                              <TextInput type="datetime-local" value={draft.dueAt}
                                onInput={(e) => patchDraft(task.id, { dueAt: (e.currentTarget as HTMLInputElement).value })} />
                            </FormField>
                            <div class="flex flex-wrap items-end gap-2">
                              <Button size="xs" variant="ghost"
                                disabled={Boolean(tt.busyAction) || !draft.reason.trim()}
                                data-testid={`task-reassign-${task.id}`}
                                onClick={() => void submitReassign(task)}>
                                Reassign
                              </Button>
                              <Button size="xs" variant="ghost"
                                disabled={Boolean(tt.busyAction) || (!toIsoOrNull(draft.dueAt) && Boolean(draft.dueAt.trim()))}
                                data-testid={`task-reschedule-${task.id}`}
                                onClick={() => void submitReschedule(task)}>
                                Reschedule
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {terminal && (tp.can_correct || tp.can_update) && (
                      <div class="mt-2 grid gap-2 border-t border-base-300 pt-2 md:grid-cols-3">
                        <FormField label="Correction / reopen reason">
                          <TextInput class="input-sm" value={draft.reason}
                            data-testid={`task-correction-reason-${task.id}`}
                            onInput={(e) => patchDraft(task.id, { reason: (e.currentTarget as HTMLInputElement).value })} />
                        </FormField>
                        <div class="flex items-end gap-2">
                          {tp.can_correct && (
                            <Button size="xs" variant="ghost"
                              disabled={Boolean(tt.busyAction) || !draft.reason.trim()}
                              data-testid={`task-reopen-${task.id}`}
                              onClick={() => void submitReopen(task)}>
                              Reopen task
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {tt.taskDetail && (
          <div class="rounded-box border border-base-300 p-3" data-testid="task-history">
            <div class="flex items-center justify-between gap-2">
              <div class="font-semibold text-sm">Task history: {tt.taskDetail.task.title}</div>
              <span class="text-xs text-base-content/60">ID: {tt.taskDetail.task.id}</span>
            </div>
            <ul class="mt-2 space-y-1 text-xs">
              {tt.taskDetail.events.map((event) => (
                <li key={event.id} class="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral" size="sm">{event.event_type.replace(/_/g, ' ')}</Badge>
                  <span class="text-base-content/60">{formatDateTime(event.created_at)}</span>
                  <span>{event.actor_operator_name || 'system'}</span>
                  {event.reason && <span class="text-base-content/60">· {event.reason}</span>}
                  {event.metadata?.performed_by_operator_id && (
                    <span class="text-base-content/60">· performer {event.metadata.performed_by_operator_id}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
