/**
 * frontend/src/components/presenters/DealTransactionTasksPanel.test.tsx
 *
 * Phase 5D.5 focused presenter tests: closing readiness blockers vs warnings,
 * closing responsibility/exception, task creation, completion evidence,
 * waiver/cancel reason, reassignment/correction/reopen permission gating, task
 * history, and permissions-hidden controls.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

const apiMocks = vi.hoisted(() => ({
  apiGetDealTasks: vi.fn(),
  apiCreateDealTask: vi.fn(),
  apiGetDealTask: vi.fn(),
  apiUpdateDealTask: vi.fn(),
  apiGetDealClosingReadiness: vi.fn(),
  apiRecordDealClosingException: vi.fn(),
}));

vi.mock('../../api/client', () => ({
  APIError: class APIError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  ...apiMocks,
}));

import { DealTransactionTasksPanel } from './DealTransactionTasksPanel';

const TASK_PENDING = {
  id: 'task-1',
  deal_id: 'deal-1',
  lead_id: 'lead-1',
  task_type: 'closing_completion',
  title: 'Coordinate closing signing',
  description: null,
  responsible_department: 'transaction_coordination',
  responsible_operator_id: 'op-tc',
  responsible_operator_name: 'TC Owner',
  due_at: '2027-01-15T15:00:00+00:00',
  status: 'pending',
  completion_evidence: null,
  completion_notes: null,
  completed_at: null,
  completed_by_operator_id: null,
  completed_by_operator_name: null,
  created_by_operator_id: 'op-tc',
  created_by_operator_name: 'TC Owner',
  updated_by_operator_id: 'op-tc',
  updated_by_operator_name: 'TC Owner',
  created_at: '2026-12-30T10:00:00Z',
  updated_at: '2026-12-30T10:00:00Z',
  is_overdue: true,
  organization_timezone: 'America/New_York',
  permissions: { can_update: true, can_complete: true, can_reassign: true, can_correct: true },
};

function tasksResponse(overrides: Record<string, any> = {}) {
  return {
    deal_id: 'deal-1',
    lead_id: 'lead-1',
    organization_timezone: 'America/New_York',
    server_time: '2026-12-30T10:00:00Z',
    tasks: [TASK_PENDING],
    items: [TASK_PENDING],
    counts: { total: 1, pending: 1, overdue: 1, completed: 0, waived: 0, failed: 0, canceled: 0 },
    closing_responsibility: {
      accounted: false,
      basis: null,
      exception: { recorded: false, reason: null },
      responsibility: { present: false, legacy_closing_coordinator: false },
    },
    permissions: {
      can_manage_tasks: true,
      can_correct_tasks: true,
      can_create_task: true,
      department_authority: ['transaction_coordination'],
      is_tc_owner: true,
      is_dispositions_owner: false,
      is_acquisitions_owner: false,
    },
    eligible_operators: [{ id: 'op-tc', display_name: 'TC Owner', role: 'employee' }],
    task_types: ['closing_completion', 'earnest_money', 'other'],
    responsible_departments: ['acquisitions', 'dispositions', 'transaction_coordination'],
    ...overrides,
  };
}

function readinessResponse(overrides: Record<string, any> = {}) {
  return {
    deal_id: 'deal-1',
    lead_id: 'lead-1',
    stage: 'assignment_signed',
    transaction_type: 'assignment',
    already_closed: false,
    ready_to_close: false,
    blockers: [
      { code: 'missing_closing_responsibility', message: 'Closing responsibility must be accepted/authorized or an audited exception recorded.' },
    ],
    warnings: [
      { code: 'overdue_tasks', message: '1 open transaction task(s) are overdue.' },
      { code: 'closing_completion_task_pending', message: 'The closing completion coordination task is still pending.' },
    ],
    closing_responsibility: {
      accounted: false,
      basis: null,
      exception: { recorded: false, reason: null },
      responsibility: { present: false, legacy_closing_coordinator: false },
    },
    tasks: [TASK_PENDING],
    task_counts: { total: 1, pending: 1, overdue: 1, completed: 0 },
    organization_timezone: 'America/New_York',
    server_time: '2026-12-30T10:00:00Z',
    permissions: { can_close: true, can_manage_tasks: true, can_correct_tasks: true, can_record_exception: true },
    ...overrides,
  };
}

describe('DealTransactionTasksPanel (Phase 5D.5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.apiGetDealTasks.mockResolvedValue(tasksResponse());
    apiMocks.apiGetDealClosingReadiness.mockResolvedValue(readinessResponse());
    apiMocks.apiCreateDealTask.mockResolvedValue({ task: TASK_PENDING, events: [] });
    apiMocks.apiUpdateDealTask.mockResolvedValue({ task: { ...TASK_PENDING, status: 'completed' }, events: [] });
    apiMocks.apiRecordDealClosingException.mockResolvedValue(readinessResponse({
      ready_to_close: true,
      blockers: [],
      closing_responsibility: {
        accounted: true,
        basis: 'audited_exception',
        exception: { recorded: true, reason: 'Legacy closing transition' },
        responsibility: { present: false, legacy_closing_coordinator: false },
      },
    }));
    apiMocks.apiGetDealTask.mockResolvedValue({
      task: TASK_PENDING,
      events: [
        { id: 'e1', task_id: 'task-1', deal_id: 'deal-1', event_type: 'created', actor_operator_id: 'op-tc', actor_operator_name: 'TC Owner', from_status: null, to_status: 'pending', reason: null, metadata: {}, created_at: '2026-12-30T10:00:00Z' },
      ],
      permissions: tasksResponse().permissions,
      organization_timezone: 'America/New_York',
    });
  });

  it('distinguishes closing blockers from warnings and records an audited exception', async () => {
    render(<DealTransactionTasksPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('closing-readiness')).toBeTruthy());
    expect(screen.getByTestId('closing-blocker-missing_closing_responsibility')).toBeTruthy();
    expect(screen.getByTestId('closing-warning-overdue_tasks')).toBeTruthy();
    expect(screen.getByTestId('closing-responsibility-state').textContent).toContain('not accounted');
    expect(screen.getByTestId('closing-readiness-status').textContent).toContain('Not ready');

    fireEvent.input(screen.getByTestId('closing-exception-reason'), { target: { value: 'Legacy closing transition' } });
    fireEvent.click(screen.getByTestId('closing-exception-submit'));
    await waitFor(() => expect(apiMocks.apiRecordDealClosingException).toHaveBeenCalledWith('deal-1', { reason: 'Legacy closing transition' }));
  });

  it('creates tasks and requires evidence to complete a task', async () => {
    render(<DealTransactionTasksPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('task-create-form')).toBeTruthy());
    fireEvent.input(screen.getByTestId('task-create-title'), { target: { value: 'Order title update' } });
    fireEvent.click(screen.getByTestId('task-create-submit'));
    await waitFor(() => expect(apiMocks.apiCreateDealTask).toHaveBeenCalledWith('deal-1', expect.objectContaining({
      task_type: 'earnest_money',
      title: 'Order title update',
    })));

    const completeBtn = screen.getByTestId('task-complete-task-1') as HTMLButtonElement;
    expect(completeBtn.disabled).toBe(true);
    fireEvent.input(screen.getByTestId('task-evidence-task-1'), { target: { value: 'Closing package signed' } });
    await waitFor(() => expect((screen.getByTestId('task-complete-task-1') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('task-complete-task-1'));
    await waitFor(() => expect(apiMocks.apiUpdateDealTask).toHaveBeenCalledWith('deal-1', 'task-1', expect.objectContaining({
      status: 'completed',
      completion_evidence: 'Closing package signed',
    })));
  });

  it('requires a reason for waiver/cancellation/reassignment/reopen and loads task history', async () => {
    render(<DealTransactionTasksPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('task-task-1')).toBeTruthy());
    expect((screen.getByTestId('task-canceled-task-1') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('task-reassign-task-1') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.input(screen.getByTestId('task-reason-task-1'), { target: { value: 'Duplicate request' } });
    fireEvent.click(screen.getByTestId('task-canceled-task-1'));
    await waitFor(() => expect(apiMocks.apiUpdateDealTask).toHaveBeenCalledWith('deal-1', 'task-1', expect.objectContaining({
      status: 'canceled',
      reason: 'Duplicate request',
    })));

    fireEvent.click(screen.getByTestId('task-history-task-1'));
    await waitFor(() => expect(screen.getByTestId('task-history')).toBeTruthy());
    expect(screen.getByTestId('task-history').textContent).toContain('TC Owner');
    expect(screen.getByTestId('task-history').textContent).toContain('task-1');
  });

  it('highlights a linked task and makes an unavailable linked task explicit', async () => {
    apiMocks.apiGetDealTasks.mockResolvedValue(tasksResponse());
    apiMocks.apiGetDealClosingReadiness.mockResolvedValue(readinessResponse());
    const { rerender } = render(
      <DealTransactionTasksPanel dealId="deal-1" focusTaskId="task-1" />,
    );
    await waitFor(() => expect(screen.getByTestId('deal-focused-task')).toBeTruthy());
    expect(screen.getByTestId('deal-focused-task').textContent).toContain('Coordinate closing signing');
    expect(screen.getByTestId('task-task-1').getAttribute('data-focused')).toBe('true');

    rerender(<DealTransactionTasksPanel dealId="deal-1" focusTaskId="missing-task" />);
    await waitFor(() => expect(screen.getByTestId('deal-focused-task').textContent)
      .toContain('unavailable or is not accessible for this deal'));
  });

  it('hides create and exception controls when server permissions are absent', async () => {
    const lockedTask = { ...TASK_PENDING, permissions: { can_update: false, can_complete: false, can_reassign: false, can_correct: false } };
    apiMocks.apiGetDealTasks.mockResolvedValue(tasksResponse({
      tasks: [lockedTask],
      items: [lockedTask],
      permissions: {
        can_manage_tasks: false,
        can_correct_tasks: false,
        can_create_task: false,
        department_authority: ['acquisitions'],
        is_tc_owner: false,
        is_dispositions_owner: false,
        is_acquisitions_owner: true,
      },
    }));
    apiMocks.apiGetDealClosingReadiness.mockResolvedValue(readinessResponse({
      permissions: { can_close: false, can_manage_tasks: false, can_correct_tasks: false, can_record_exception: false },
    }));
    render(<DealTransactionTasksPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('transaction-tasks')).toBeTruthy());
    expect(screen.queryByTestId('task-create-form')).toBeNull();
    expect(screen.queryByTestId('closing-exception-form')).toBeNull();
    expect(screen.queryByTestId('task-actions-task-1')).toBeNull();
  });
});
