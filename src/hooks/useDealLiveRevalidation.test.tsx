/**
 * frontend/src/hooks/useDealLiveRevalidation.test.tsx
 *
 * Phase 5E.6 integrity correction regression: individual deal responsibility,
 * collaboration, task assignment, reporting-line and revocation changes do not
 * change the workspace context scope key or available capability modules.
 * Mounted deal lists, authorized deal context and nested deal workflow panels
 * must revalidate on each bounded authoritative workspace context success
 * without request storms, and clear data that is no longer authorized.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, waitFor } from '@testing-library/preact';

const api = vi.hoisted(() => ({
  APIError: class APIError extends Error {
    status: number;
    constructor(message: string, status = 500) {
      super(message);
      this.status = status;
    }
  },
  apiListDeals: vi.fn(),
  apiGetDealByLead: vi.fn(),
  apiSearchDealBuyers: vi.fn(),
  apiGetOrgOperators: vi.fn(),
  apiUpdateDeal: vi.fn(),
  apiCreateBuyerEngagement: vi.fn(),
  apiUpdateBuyerEngagement: vi.fn(),
  apiRecordDealEmailReply: vi.fn(),
  apiCreateDealReceipt: vi.fn(),
  apiUpdateDealReceipt: vi.fn(),
  apiVoidDealReceipt: vi.fn(),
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

import { useDeals } from './useDeals';
import { useDealDetail } from './useDealDetail';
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
        { key: 'transaction_coordination.handoffs', label: 'Handoffs', description: '', href: '/work?view=deal_handoffs&department=transaction_coordination', workspace: 'transaction_coordination' },
        { key: 'transaction_coordination.tasks', label: 'Tasks', description: '', href: '/work?view=transaction_tasks', workspace: 'transaction_coordination' },
        { key: 'transaction_coordination.deals', label: 'Deals', description: '', href: '/deals?scope=mine&responsibility=transaction_coordination', workspace: 'transaction_coordination' },
        { key: 'transaction_coordination.closing_readiness', label: 'Closing', description: '', href: '/deals?scope=mine&responsibility=transaction_coordination', workspace: 'transaction_coordination' },
      ],
    },
  ],
  personal_modules: [
    { key: 'personal.deal_handoffs', label: 'Deal Handoffs', description: '', href: '/work?view=deal_handoffs', workspace: null },
  ],
};

function profile(overrides: Record<string, any> = {}) {
  return { ...PROFILE, ...overrides };
}

function setSession(token: string | null, overrides: Record<string, any> = {}) {
  (authState as any).value = token ? {
    isAuthenticated: true,
    token,
    username: PROFILE.username,
    profile: profile(overrides),
  } : null;
}

function seedWorkspaceContext(data: WorkspaceContextResponse = CONTEXT) {
  const scopeKey = workspaceContextScopeKey(profile(), TOKEN, false);
  const requestId = nextWorkspaceContextRequestId();
  markWorkspaceContextLoading(scopeKey, requestId, false);
  setWorkspaceContextData(scopeKey, requestId, data);
}

function revalidateWorkspaceContext(data: WorkspaceContextResponse = CONTEXT) {
  const state = workspaceContextState.value;
  const previous = state.lastSucceededAt ?? 0;
  const requestId = nextWorkspaceContextRequestId();
  markWorkspaceContextLoading(state.scopeKey!, requestId, true);
  setWorkspaceContextData(state.scopeKey!, requestId, data);
  const latest = workspaceContextState.value;
  if (latest.lastSucceededAt === previous) {
    workspaceContextState.value = { ...latest, lastSucceededAt: previous + 1 };
  }
}

function listPage() {
  return { items: [{ lead_id: 'lead-1', address: '1 Main St' }], total: 1, page: 1, per_page: 25, pages: 1 } as any;
}

function dealDetail(leadId: string) {
  return {
    lead: { id: leadId, address: `${leadId} St`, owner_name: 'Owner', city: 'City', state: 'TN', kanban_stage: 'Under Contract', offer_price: null, contract_signed_at: null },
    deal: { deal_id: `deal-${leadId}`, lead_id: leadId, deal_exists: true, stage: 'assignment_pending', stage_label: 'Assignment Pending', permissions: {} },
    permissions: { can_read: true, phase5d: true },
    receipts: [],
    engagements: [],
    email_replies: [],
    events: [],
    contributions: [],
  } as any;
}

function NestedPanelsHarness() {
  const wf = useDealWorkflow('deal-1');
  const tasks = useDealTransactionTasks('deal-1');
  const marketing = useDealMarketing('lead-1');
  const assignment = useDealAssignmentDisposition('deal-1');
  return (
    <div>
      <div data-testid="wf-state">{wf.workflow ? 'workflow-ready' : 'workflow-cleared'}</div>
      <div data-testid="tasks-state">{tasks.tasksResponse ? 'tasks-ready' : 'tasks-cleared'}</div>
      <div data-testid="marketing-state">{marketing.overview ? 'marketing-ready' : 'marketing-cleared'}</div>
      <div data-testid="assignment-state">{assignment.overview ? 'assignment-ready' : 'assignment-cleared'}</div>
    </div>
  );
}

describe('live deal responsibility revalidation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.history.replaceState(null, '', '/deals');
    (trainingContextActive as any).value = false;
    resetWorkspaceContext();
    setSession(TOKEN);
    seedWorkspaceContext();
    api.apiListDeals.mockResolvedValue(listPage());
    api.apiGetDealByLead.mockImplementation(async (leadId: string) => dealDetail(leadId));
    api.apiSearchDealBuyers.mockResolvedValue({ items: [] });
    api.apiGetOrgOperators.mockResolvedValue([]);
    api.apiGetDealReadiness.mockResolvedValue({ permissions: {}, checklist: [] } as any);
    api.apiGetDealWorkflow.mockResolvedValue({ transaction_type: 'assignment', handoffs: [], responsibilities: [] } as any);
    api.apiGetDealTasks.mockResolvedValue({ tasks: [], permissions: {} } as any);
    api.apiGetDealClosingReadiness.mockResolvedValue({ ready: false, permissions: {} } as any);
    api.apiGetDealMarketingOverview.mockResolvedValue({ blast: null, preview: null } as any);
    api.apiGetDealAssignmentOverview.mockResolvedValue({ agreements: [], permissions: {} } as any);
  });

  afterEach(() => {
    resetWorkspaceContext();
  });

  it('keeps same-record detail mounted and pending mutation ownership across background revalidation', async () => {
    api.apiGetDealByLead
      .mockResolvedValueOnce(dealDetail('lead-1'))
      .mockResolvedValueOnce({
        ...dealDetail('lead-1'),
        lead: { ...dealDetail('lead-1').lead, address: 'lead-1 background St' },
      });
    let resolveReceipt!: (value: any) => void;
    api.apiCreateDealReceipt.mockReturnValueOnce(new Promise((resolve) => { resolveReceipt = resolve; }));

    const { result } = renderHook(() => useDealDetail());
    await act(async () => { await result.current.loadDetail('lead-1'); });
    await waitFor(() => expect(result.current.detail?.lead.address).toBe('lead-1 St'));
    expect(result.current.detailLoading).toBe(false);

    let mutation!: Promise<boolean>;
    act(() => { mutation = result.current.createReceipt({ amount: 425 } as any); });
    expect(result.current.saving).toBe(true);

    await act(async () => { revalidateWorkspaceContext(); });
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.detail?.lead.address).toBe('lead-1 background St'));
    expect(result.current.detailLoading).toBe(false);
    expect(result.current.detailStatus).toBe('ready');
    expect(result.current.saving).toBe(true);
    expect(result.current.success).toBeNull();

    await act(async () => {
      resolveReceipt({
        ...dealDetail('lead-1'),
        lead: { ...dealDetail('lead-1').lead, address: 'lead-1 saved St' },
      });
      expect(await mutation).toBe(true);
    });
    expect(result.current.detail?.lead.address).toBe('lead-1 saved St');
    expect(result.current.saving).toBe(false);
    expect(result.current.success).not.toBeNull();
    expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2);
  });

  it('revalidates mounted list and authorized detail, clears revoked detail, and stays bounded', async () => {
    const { result } = renderHook(() => useDeals());
    await waitFor(() => expect(api.apiListDeals).toHaveBeenCalledTimes(1));
    await act(async () => {
      await result.current.loadDetail('lead-1');
    });
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(1));
    expect(result.current.detail?.deal?.deal_id).toBe('deal-lead-1');

    api.apiGetDealByLead.mockRejectedValueOnce(
      new api.APIError('You do not have access to this deal.', 403),
    );
    await act(async () => {
      revalidateWorkspaceContext();
    });

    await waitFor(() => expect(api.apiListDeals).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.detail).toBeNull());
    expect(result.current.detailStatus).toBe('forbidden');
    expect(result.current.saving).toBe(false);
    expect(result.current.success).toBeNull();
    await act(async () => { await Promise.resolve(); });
    expect(api.apiListDeals).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2);
  });

  it('revalidates every mounted nested workflow panel once per context success and clears revoked data', async () => {
    const { getByTestId } = render(<NestedPanelsHarness />);
    await waitFor(() => {
      expect(getByTestId('wf-state').textContent).toBe('workflow-ready');
      expect(getByTestId('tasks-state').textContent).toBe('tasks-ready');
      expect(getByTestId('marketing-state').textContent).toBe('marketing-ready');
      expect(getByTestId('assignment-state').textContent).toBe('assignment-ready');
    });
    expect(api.apiGetDealReadiness).toHaveBeenCalledTimes(1);
    expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(1);
    expect(api.apiGetDealTasks).toHaveBeenCalledTimes(1);
    expect(api.apiGetDealClosingReadiness).toHaveBeenCalledTimes(1);
    expect(api.apiGetDealMarketingOverview).toHaveBeenCalledTimes(1);
    expect(api.apiGetDealAssignmentOverview).toHaveBeenCalledTimes(1);

    await act(async () => {
      revalidateWorkspaceContext();
    });
    await waitFor(() => {
      expect(api.apiGetDealReadiness).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealTasks).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealClosingReadiness).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealMarketingOverview).toHaveBeenCalledTimes(2);
      expect(api.apiGetDealAssignmentOverview).toHaveBeenCalledTimes(2);
    });
    await act(async () => { await Promise.resolve(); });
    expect(api.apiGetDealReadiness).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealWorkflow).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealTasks).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealMarketingOverview).toHaveBeenCalledTimes(2);
    expect(api.apiGetDealAssignmentOverview).toHaveBeenCalledTimes(2);

    const denied = () => Promise.reject(new api.APIError('Access revoked', 403));
    api.apiGetDealReadiness.mockImplementation(denied);
    api.apiGetDealWorkflow.mockImplementation(denied);
    api.apiGetDealTasks.mockImplementation(denied);
    api.apiGetDealClosingReadiness.mockImplementation(denied);
    api.apiGetDealMarketingOverview.mockImplementation(denied);
    api.apiGetDealAssignmentOverview.mockImplementation(denied);

    await act(async () => {
      revalidateWorkspaceContext();
    });
    await waitFor(() => {
      expect(getByTestId('wf-state').textContent).toBe('workflow-cleared');
      expect(getByTestId('tasks-state').textContent).toBe('tasks-cleared');
      expect(getByTestId('marketing-state').textContent).toBe('marketing-cleared');
      expect(getByTestId('assignment-state').textContent).toBe('assignment-cleared');
    });
  });
});
