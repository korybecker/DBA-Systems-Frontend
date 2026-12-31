/**
 * frontend/src/components/presenters/TransactionTasksModulePresenter.tsx
 *
 * Personal transaction task module inside universal My Work. Lists the
 * operator's personal (scope=mine) tasks with counts, due/overdue state in the
 * organization timezone, explicit loading/empty/error/retry states and
 * URL-backed status/department/page filters.
 */

import { Link } from 'wouter-preact';
import type {
  DealWorkflowTask,
  DealWorkflowTaskListResponse,
} from '../../api/client';
import { formatCommitmentDue, isSafeInternalHref } from '../../lib/timeline';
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
  Pagination,
  SelectInput,
} from '../ui';

export const TASK_STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'due_today', label: 'Due today' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'completed', label: 'Completed' },
  { value: 'all', label: 'All' },
];

export const TASK_DEPARTMENT_OPTIONS = [
  { value: '', label: 'All departments' },
  { value: 'acquisitions', label: 'Acquisitions' },
  { value: 'dispositions', label: 'Dispositions' },
  { value: 'transaction_coordination', label: 'Transaction Coordination' },
];

export function taskStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: 'Pending',
    completed: 'Completed',
    waived: 'Waived',
    failed: 'Failed',
    canceled: 'Canceled',
  };
  return labels[status] || status;
}

function taskTone(task: DealWorkflowTask): 'error' | 'warning' | 'success' | 'ghost' {
  if (task.is_overdue) return 'error';
  if (task.status === 'pending') return 'warning';
  if (task.status === 'completed') return 'success';
  return 'ghost';
}

export interface TransactionTasksModulePresenterProps {
  tasks: DealWorkflowTask[];
  counts: DealWorkflowTaskListResponse['counts'] | null;
  isLoading: boolean;
  error: string | null;
  total: number;
  page: number;
  pages: number;
  timezone: string;
  status: string;
  department: string;
  canOpenDeal: boolean;
  onStatusChange: (value: string) => void;
  onDepartmentChange: (value: string) => void;
  onPageChange: (page: number) => void;
  onRefresh: () => void;
}

export function TransactionTasksModulePresenter(
  props: TransactionTasksModulePresenterProps,
) {
  const {
    tasks,
    counts,
    isLoading,
    error,
    total,
    page,
    pages,
    timezone,
    status,
    department,
    canOpenDeal,
    onStatusChange,
    onDepartmentChange,
    onPageChange,
    onRefresh,
  } = props;

  return (
    <Card testId="my-work-transaction-tasks">
      <CardBody class="gap-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Transaction tasks</CardTitle>
            <p class="text-xs text-base-content/60">
              Your personal transaction tasks. Due times use {timezone}.
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={onRefresh} loading={isLoading}>
            Refresh
          </Button>
        </div>

        {counts && (
          <div class="flex flex-wrap items-center gap-2 text-xs" data-testid="transaction-task-counts">
            <Badge variant={counts.pending > 0 ? 'warning' : 'ghost'} size="sm">
              Pending {counts.pending}
            </Badge>
            <Badge variant={counts.due_today > 0 ? 'warning' : 'ghost'} size="sm">
              Due today {counts.due_today}
            </Badge>
            <Badge variant={counts.overdue > 0 ? 'error' : 'ghost'} size="sm">
              Overdue {counts.overdue}
            </Badge>
            <Badge variant="ghost" size="sm">Upcoming {counts.upcoming}</Badge>
          </div>
        )}

        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label="Status">
            <SelectInput
              value={status}
              onChange={(e) => onStatusChange((e.currentTarget as HTMLSelectElement).value)}
              data-testid="transaction-task-status-filter"
            >
              {TASK_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </SelectInput>
          </FormField>
          <FormField label="Department">
            <SelectInput
              value={department}
              onChange={(e) => onDepartmentChange((e.currentTarget as HTMLSelectElement).value)}
              data-testid="transaction-task-department-filter"
            >
              {TASK_DEPARTMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </SelectInput>
          </FormField>
        </div>

        {error && (
          <div data-testid="transaction-tasks-error" class="space-y-2">
            <Alert variant="error">{error}</Alert>
            <Button size="xs" variant="ghost" outline onClick={onRefresh} data-testid="transaction-tasks-retry">
              Retry
            </Button>
          </div>
        )}

        {isLoading && tasks.length === 0 ? (
          <LoadingBlock message="Loading transaction tasks..." />
        ) : error ? null : tasks.length === 0 ? (
          <EmptyState>No transaction tasks match this view.</EmptyState>
        ) : (
          <>
            <ul class="space-y-2">
              {tasks.map((task) => {
                const href = isSafeInternalHref(task.href) ? task.href : null;
                return (
                  <li
                    key={task.id}
                    class="flex flex-wrap items-start justify-between gap-2 rounded-box border border-base-300 p-3"
                    data-testid={`transaction-task-${task.id}`}
                  >
                    <div class="min-w-0 space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <Badge variant={taskTone(task)} size="sm">
                          {task.is_overdue ? 'Overdue' : taskStatusLabel(task.status)}
                        </Badge>
                        <Badge variant="ghost" size="sm">
                          {task.task_type}
                        </Badge>
                        <span class="font-medium">{task.title}</span>
                      </div>
                      {task.description && (
                        <p class="text-xs text-base-content/70">{task.description}</p>
                      )}
                      <div class="text-xs text-base-content/60">
                        {[task.lead_address, task.lead_city, task.lead_state].filter(Boolean).join(', ') || 'Deal'}
                        {' · '}
                        {task.responsible_department || 'Unassigned department'}
                        {task.effective_responsible_operator_name
                          ? ` · ${task.effective_responsible_operator_name}`
                          : ''}
                        {' · '}
                        {task.due_at
                          ? formatCommitmentDue(task.due_at, timezone)
                          : 'No due date'}
                      </div>
                    </div>
                    {canOpenDeal && href && (
                      <Link
                        href={href}
                        class="btn btn-ghost btn-xs"
                        data-testid={`transaction-task-open-${task.id}`}
                      >
                        Open
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-base-content/60">
              <span>{total} task{total === 1 ? '' : 's'}</span>
              {pages > 1 && (
                <Pagination page={page} totalPages={pages} onPageChange={onPageChange} />
              )}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
