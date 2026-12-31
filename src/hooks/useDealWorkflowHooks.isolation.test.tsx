/**
 * frontend/src/hooks/useDealWorkflowHooks.isolation.test.tsx
 *
 * Phase 5E.6 integrity correction regression for the shared deal workflow
 * hooks (release/responsibility, transaction tasks, buyer marketing and
 * assignment/disposition lifecycle): deal/lead selection changes and live
 * workspace revalidation invalidate stale action loading, success/error
 * notices and returned state while completed server actions remain durable and
 * are reconciled against authoritative state.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/preact';

const api = vi.hoisted(() => ({
  APIError: class APIError extends Error {
    status: number;
    constructor(message: string, status = 500) {
      super(message);
      this.status = status;
    }
  },
  apiGetDealReadiness: vi.fn(),
  apiGetDealWorkflow: vi.fn(),
  apiGetDealWorkflowEligibleOperators: vi.fn(),
  apiGetInactiveDealResponsibilities: vi.fn(),
  apiRecordDealContractEvidence: vi.fn(),
  apiUpdateDealReadiness: vi.fn(),
  apiReleaseDealToDispositions: vi.fn(),
  apiCreateDealHandoff: vi.fn(),
  apiClaimDealHandoff: vi.fn(),
  apiAcceptDealHandoff: vi.fn(),
  apiDeclineDealHandoff: vi.fn(),
  apiWithdrawDealHandoff: vi.fn(),
  apiReturnDealHandoff: vi.fn(),
  apiReassignDealHandoff: vi.fn(),
  apiAssignDealResponsibility: vi.fn(),
  apiAddDealCollaborator: vi.fn(),
  apiRemoveDealCollaborator: vi.fn(),
  apiGetDealTasks: vi.fn(),
  apiGetDealClosingReadiness: vi.fn(),
  apiGetDealTask: vi.fn(),
  apiCreateDealTask: vi.fn(),
  apiUpdateDealTask: vi.fn(),
  apiRecordDealClosingException: vi.fn(),
  apiGetDealMarketingOverview: vi.fn(),
  apiUpdateBuyerDistribution: vi.fn(),
  apiTriggerBlast: vi.fn(),
  apiApproveBlast: vi.fn(),
  apiCancelBlast: vi.fn(),
  apiGetDealAssignmentOverview: vi.fn(),
  apiPreviewDealAssignment: vi.fn(),
  apiDispatchDealAssignment: vi.fn(),
  apiRecordDealAgreementExecution: vi.fn(),
  apiRecordExternalDealAssignment: vi.fn(),
  apiStallDeal: vi.fn(),
  apiRecordDealBuyerOutcome: vi.fn(),
  apiRecordDealAssignmentFailed: vi.fn(),
  apiRecordDealClosingOutcome: vi.fn(),
  apiRenewDealMarketing: vi.fn(),
  apiRegisterDealAssignmentTemplate: vi.fn(),
}));

vi.mock('../api/client', () => api);

vi.mock('../lib/auth', async () => {
  const { signal } = await import('@preact/signals');
  return {
    authState: signal(null),
    canAccessBuyers: signal(false),
  };
});

vi.mock('../lib/academy', async () => {
  const { signal } = await import('@preact/signals');
  return { trainingContextActive: signal(false) };
});

import { useDealWorkflow } from './useDealWorkflow';
import { useDealTransactionTasks } from './useDealTransactionTasks';
import { useDealMarketing } from './useDealMarketing';
import { useDealAssignmentDisposition } from './useDealAssignmentDisposition';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import {
  markWorkspaceContextLoading,
  nextWorkspaceContextRequestId,
  resetWorkspaceContext,
  setWorkspaceContextData,
  workspaceContextScopeKey,
  workspaceContextState,
} from '../lib/workspaceContext';
import type { WorkspaceContextResponse } from '../api/client';

const PROFILE = {
  id: 'op-tc',
  username: 'phase5.qa.tcowner',
  email: null,
  first_name: 'Coordinator',
  last_name: 'QA',
  role: 'employee',
  manager_id: null,
  manager_name: null,
  prospect_dialer_access: false,
  agent_dialer_access: false,
  buyer_dialer_access: false,
  can_coordinate_transactions: true,
  organization: { id: 'org-driven-by-assets', name: 'Org', is_demo: false },
};

const TOKEN = 'token-a';

const CONTEXT: WorkspaceContextResponse = {
  enabled: true,
  default_route: '/workspaces/transaction-coordination',
  primary_workspace_key: 'transaction_coordination',
  workspaces: [
    {
      key: 'transaction_coordination',
      label: 'Transaction Coordination',
      description: 'TC',
      href: '/workspaces/transaction-coordination',
      scope: 'personal',
      modules: [
        { key: 'transaction_coordination.tasks', label: 'Tasks', description: '', href: '/work?view=transaction_tasks', workspace: 'transaction_coordination' },
      ],
    },
  ],
  personal_modules: [],
};

function setSession() {
  (authState as any).value = {
    isAuthenticated: true,
    token: TOKEN,
    username: PROFILE.username,
    profile: PROFILE,
  };
}

function seedWorkspaceContext() {
  const scopeKey = workspaceContextScopeKey(PROFILE, TOKEN, false);
  const requestId = nextWorkspaceContextRequestId();
  markWorkspaceContextLoading(scopeKey, requestId, false);
  setWorkspaceContextData(scopeKey, requestId, CONTEXT);
}

function revalidateWorkspaceContext() {
  const state = workspaceContextState.value;
  const previous = state.lastSucceededAt ?? 0;
  const requestId = nextWorkspaceContextRequestId();
  markWorkspaceContextLoading(state.scopeKey!, requestId, true);
  setWorkspaceContextData(state.scopeKey!, requestId, CONTEXT);
  const latest = workspaceContextState.value;
  if (latest.lastSucceededAt === previous) {
    workspaceContextState.value = { ...latest, lastSucceededAt: previous + 1 };
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let captured: any = null;

function Harness({ id }: { id: string }) {
  const wf = useDealWorkflow(id);
  const tasks = useDealTransactionTasks(id);
  const marketing = useDealMarketing(id);
  const assignment = useDealAssignmentDisposition(id);
  captured = { wf, tasks, marketing, assignment };
  return <div data-testid="harness-id">{id}</div>;
}

describe('shared deal workflow hook mutation isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    captured = null;
    localStorage.clear();
    (trainingContextActive as any).value = false;
    resetWorkspaceContext();
    setSession();
    api.apiGetDealReadiness.mockResolvedValue({ permissions: {}, checklist: [] } as any);
    api.apiGetDealWorkflow.mockResolvedValue({ transaction_type: 'assignment', handoffs: [], responsibilities: [] } as any);
    api.apiGetDealTasks.mockResolvedValue({ tasks: [], permissions: {} } as any);
    api.apiGetDealClosingReadiness.mockResolvedValue({ ready: false, permissions: {} } as any);
    api.apiGetDealMarketingOverview.mockResolvedValue({ blast: null, preview: null } as any);
    api.apiGetDealAssignmentOverview.mockResolvedValue({ agreements: [], permissions: {} } as any);
  });

  it('drops stale success UI from A after switching to B without cancelling durable actions or refreshing B', async () => {
    const handoff = deferred<any>();
    const createTask = deferred<any>();
    const blast = deferred<any>();
    const stall = deferred<any>();
    api.apiCreateDealHandoff.mockReturnValueOnce(handoff.promise);
    api.apiCreateDealTask.mockReturnValueOnce(createTask.promise);
    api.apiTriggerBlast.mockReturnValueOnce(blast.promise);
    api.apiStallDeal.mockReturnValueOnce(stall.promise);

    const { rerender } = render(<Harness id="deal-a" />);
    await waitFor(() => {
      expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(1);
      expect(api.apiGetDealTasks).toHaveBeenCalledTimes(1);
      expect(api.apiGetDealMarketingOverview).toHaveBeenCalledTimes(1);
      expect(api.apiGetDealAssignmentOverview).toHaveBeenCalledTimes(1);
    });

    let wfAction!: Promise<boolean>;
    let taskAction!: Promise<any>;
    let marketingAction!: Promise<boolean>;
    let assignmentAction!: Promise<boolean>;
    act(() => {
      wfAction = captured.wf.createHandoff('transaction_coordination', 'op-target');
      taskAction = captured.tasks.createTask({ title: 'Task A' } as any);
      marketingAction = captured.marketing.queueBlast();
      assignmentAction = captured.assignment.stall({ stalled: true, reason: 'A stall' });
    });
    expect(captured.wf.busyAction).not.toBeNull();
    expect(captured.tasks.busyAction).not.toBeNull();
    expect(captured.marketing.busyAction).not.toBeNull();
    expect(captured.assignment.busyAction).not.toBeNull();

    rerender(<Harness id="deal-b" />);
    await waitFor(() => {
      expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealTasks).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealMarketingOverview).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealAssignmentOverview).toHaveBeenCalledTimes(2);
    });
    expect(captured.wf.busyAction).toBeNull();
    expect(captured.tasks.busyAction).toBeNull();
    expect(captured.marketing.busyAction).toBeNull();
    expect(captured.assignment.busyAction).toBeNull();
    expect(captured.wf.notice).toBeNull();
    expect(captured.tasks.notice).toBeNull();
    expect(captured.marketing.notice).toBeNull();
    expect(captured.assignment.notice).toBeNull();

    await act(async () => {
      handoff.resolve({});
      createTask.resolve({});
      blast.resolve({});
      stall.resolve({});
      await Promise.all([wfAction, taskAction, marketingAction, assignmentAction]);
    });

    expect(captured.wf.notice).toBeNull();
    expect(captured.tasks.notice).toBeNull();
    expect(captured.marketing.notice).toBeNull();
    expect(captured.assignment.notice).toBeNull();
    expect(captured.wf.actionError).toBeNull();
    expect(captured.tasks.actionError).toBeNull();
    expect(captured.marketing.actionError).toBeNull();
    expect(captured.assignment.actionError).toBeNull();
    expect(captured.wf.busyAction).toBeNull();
    expect(captured.tasks.busyAction).toBeNull();
    expect(captured.marketing.busyAction).toBeNull();
    expect(captured.assignment.busyAction).toBeNull();
    expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealTasks).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealMarketingOverview).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealAssignmentOverview).toHaveBeenCalledTimes(2);
    expect(api.apiCreateDealHandoff).toHaveBeenCalledTimes(1);
    expect(api.apiCreateDealTask).toHaveBeenCalledTimes(1);
    expect(api.apiTriggerBlast).toHaveBeenCalledTimes(1);
    expect(api.apiStallDeal).toHaveBeenCalledTimes(1);
  });

  it('drops stale action errors from A after switching to B', async () => {
    const handoff = deferred<any>();
    const createTask = deferred<any>();
    const blast = deferred<any>();
    const stall = deferred<any>();
    api.apiCreateDealHandoff.mockReturnValueOnce(handoff.promise);
    api.apiCreateDealTask.mockReturnValueOnce(createTask.promise);
    api.apiTriggerBlast.mockReturnValueOnce(blast.promise);
    api.apiStallDeal.mockReturnValueOnce(stall.promise);

    const { rerender } = render(<Harness id="deal-a" />);
    await waitFor(() => expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(1));

    let wfAction!: Promise<boolean>;
    let taskAction!: Promise<any>;
    let marketingAction!: Promise<boolean>;
    let assignmentAction!: Promise<boolean>;
    act(() => {
      wfAction = captured.wf.createHandoff('transaction_coordination', 'op-target');
      taskAction = captured.tasks.createTask({ title: 'Task A' } as any);
      marketingAction = captured.marketing.queueBlast();
      assignmentAction = captured.assignment.stall({ stalled: true, reason: 'A stall' });
    });

    rerender(<Harness id="deal-b" />);
    await waitFor(() => {
      expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealTasks).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealMarketingOverview).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealAssignmentOverview).toHaveBeenCalledTimes(2);
    });

    await act(async () => {
      handoff.reject(new Error('A handoff failed'));
      createTask.reject(new Error('A task failed'));
      blast.reject(new Error('A blast failed'));
      stall.reject(new Error('A stall failed'));
      await Promise.all([wfAction, taskAction, marketingAction, assignmentAction]);
    });

    expect(captured.wf.actionError).toBeNull();
    expect(captured.tasks.actionError).toBeNull();
    expect(captured.marketing.actionError).toBeNull();
    expect(captured.assignment.actionError).toBeNull();
    expect(captured.wf.notice).toBeNull();
    expect(captured.tasks.notice).toBeNull();
    expect(captured.marketing.notice).toBeNull();
    expect(captured.assignment.notice).toBeNull();
    expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealTasks).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealMarketingOverview).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealAssignmentOverview).toHaveBeenCalledTimes(2);
  });

  it('keeps pending action ownership across live workspace revalidation and reconciles success', async () => {
    seedWorkspaceContext();
    const handoff = deferred<any>();
    api.apiCreateDealHandoff.mockReturnValueOnce(handoff.promise);

    render(<Harness id="deal-a" />);
    await waitFor(() => expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(1));

    let action!: Promise<boolean>;
    act(() => {
      action = captured.wf.createHandoff('transaction_coordination', 'op-target');
    });
    expect(captured.wf.busyAction).not.toBeNull();

    await act(async () => { revalidateWorkspaceContext(); });
    await waitFor(() => expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(2));
    // Same-deal background refresh must not steal busy ownership or clear UI.
    expect(captured.wf.busyAction).toBe('create:transaction_coordination');
    expect(captured.wf.notice).toBeNull();
    expect(captured.wf.actionError).toBeNull();

    await act(async () => {
      handoff.resolve({});
      await action;
    });
    await waitFor(() => expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(3));
    expect(captured.wf.notice).toBe('Directed departmental handoff offer created.');
    expect(captured.wf.actionError).toBeNull();
    expect(captured.wf.busyAction).toBeNull();
    expect(api.apiCreateDealHandoff).toHaveBeenCalledTimes(1);
  });
});
