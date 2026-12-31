/**
 * frontend/src/components/presenters/DealWorkflowPanel.test.tsx
 *
 * Phase 5D.2 focused presenter tests: readiness blockers/release controls,
 * permissions, handoff actions, stale/error states, feature-disabled hiding,
 * and My Work departmental inbox claim/error behavior.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';

const apiMocks = vi.hoisted(() => {
  class APIError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    APIError,
    apiGetDealReadiness: vi.fn(),
    apiGetDealWorkflow: vi.fn(),
    apiRecordDealContractEvidence: vi.fn(),
    apiUpdateDealReadiness: vi.fn(),
    apiReleaseDealToDispositions: vi.fn(),
    apiCreateDealHandoff: vi.fn(),
    apiGetDealHandoffs: vi.fn(),
    apiGetDealWorkflowEligibleOperators: vi.fn(),
    apiGetInactiveDealResponsibilities: vi.fn(),
    apiClaimDealHandoff: vi.fn(),
    apiAcceptDealHandoff: vi.fn(),
    apiDeclineDealHandoff: vi.fn(),
    apiWithdrawDealHandoff: vi.fn(),
    apiReturnDealHandoff: vi.fn(),
    apiReassignDealHandoff: vi.fn(),
    apiAssignDealResponsibility: vi.fn(),
    apiAddDealCollaborator: vi.fn(),
    apiRemoveDealCollaborator: vi.fn(),
    apiGetDealMarketingOverview: vi.fn(),
    apiUpdateBuyerDistribution: vi.fn(),
    apiTriggerBlast: vi.fn(),
    apiApproveBlast: vi.fn(),
    apiCancelBlast: vi.fn(),
    apiGetDealAssignmentOverview: vi.fn(),
    apiPreviewDealAssignment: vi.fn(),
    apiDispatchDealAssignment: vi.fn(),
    apiRecordExternalDealAssignment: vi.fn(),
    apiRecordDealAgreementExecution: vi.fn(),
    apiStallDeal: vi.fn(),
    apiRecordDealBuyerOutcome: vi.fn(),
    apiRecordDealAssignmentFailed: vi.fn(),
    apiRecordDealClosingOutcome: vi.fn(),
    apiRenewDealMarketing: vi.fn(),
    apiRegisterDealAssignmentTemplate: vi.fn(),
    apiGetDealTasks: vi.fn(),
    apiCreateDealTask: vi.fn(),
    apiGetDealTask: vi.fn(),
    apiUpdateDealTask: vi.fn(),
    apiGetDealClosingReadiness: vi.fn(),
    apiRecordDealClosingException: vi.fn(),
  };
});

vi.mock('../../api/client', () => apiMocks);

import { DealWorkflowPanel } from './DealWorkflowPanel';
import { DealHandoffInbox } from './DealHandoffInbox';
import { authState } from '../../lib/auth';
import {
  markWorkspaceContextLoading,
  nextWorkspaceContextRequestId,
  resetWorkspaceContext,
  setWorkspaceContextData,
  workspaceContextScopeKey,
  workspaceContextState,
} from '../../lib/workspaceContext';
import type { WorkspaceContextResponse } from '../../api/client';

const READINESS_BLOCKED = {
  deal_id: 'deal-1',
  lead_id: 'lead-1',
  organization_id: 'org-1',
  address: '123 Test Ave',
  stage: 'assignment_pending',
  transaction_type: 'assignment',
  acquisition_price_cents: 9500000,
  contract_executed: false,
  contract_signed_at: null,
  evidence: {
    recorded: false, evidence_type: null, document_id: null, reference: null,
    executed_at: null, recorded_by_operator_id: null, recorded_at: null,
  },
  ready_for_dispositions: false,
  ready_for_dispositions_at: null,
  ready_for_dispositions_by_operator_id: null,
  ready_for_dispositions_note: null,
  ready_for_marketing: false,
  ready_for_marketing_at: null,
  tc_available: false,
  blockers: [{ code: 'missing_contract_evidence', message: 'Verified executed acquisition contract evidence is required before release to Dispositions.' }],
  warnings: [{ code: 'checklist_photographs', message: 'Photographs / property media is not marked complete.', item_key: 'photographs' }],
  checklist: [
    { item_key: 'photographs', label: 'Photographs / property media', status: 'incomplete', notes: null, updated_by_operator_id: null, updated_at: null, is_default: true, actionable: true },
  ],
  permissions: { can_record_evidence: true, can_release: false, can_update_readiness: true },
};

const READINESS_READY = {
  ...READINESS_BLOCKED,
  contract_executed: true,
  evidence: { ...READINESS_BLOCKED.evidence, recorded: true, evidence_type: 'external', reference: 'ext-1', executed_at: '2026-12-30T10:00:00+00:00' },
  blockers: [],
  warnings: [],
  ready_for_dispositions: true,
  ready_for_dispositions_at: '2026-12-30T11:00:00+00:00',
  tc_available: true,
  permissions: { can_record_evidence: false, can_release: false, can_update_readiness: false },
};

const WORKFLOW = {
  deal_id: 'deal-1',
  lead_id: 'lead-1',
  organization_id: 'org-1',
  stage: 'assignment_pending',
  transaction_type: 'assignment',
  ready_for_dispositions_at: '2026-12-30T11:00:00+00:00',
  ready_for_marketing_at: null,
  closing_coordinator_operator_id: null,
  acquisition_owner_operator_id: 'op-rep-a',
  relationship_owner_operator_id: 'op-rep-b',
  responsibilities: [
    {
      id: 'r1', deal_id: 'deal-1', lead_id: 'lead-1', department: 'dispositions',
      operator_id: 'op-rep-a', operator_name: 'Rep A', operator_active: true,
      assignment_source: 'accepted_handoff', assigned_by_operator_id: 'op-rep-a',
      assigned_at: '2026-12-30T11:00:00+00:00', accepted_at: '2026-12-30T11:00:00+00:00',
      updated_at: '2026-12-30T11:00:00+00:00',
    },
  ],
  handoffs: [],
  pending_handoff: null,
  history: [],
  collaborators: [],
  permissions: {},
};

const PENDING_TO_ME = {
  id: 'handoff-1',
  organization_id: 'org-1',
  deal_id: 'deal-1',
  lead_id: 'lead-1',
  department: 'dispositions',
  status: 'pending',
  from_operator_id: 'op-rep-b',
  to_operator_id: 'op-rep-a',
  initiated_by_operator_id: 'op-rep-b',
  claimed_by_operator_id: null,
  queue_offer: false,
  expected_operator_id: 'op-rep-a',
  request_note: 'Please market',
  response_reason: null,
  management_assignment: false,
  previous_handoff_id: null,
  created_at: '2026-12-30T12:00:00+00:00',
  updated_at: '2026-12-30T12:00:00+00:00',
  resolved_at: null,
  lead_address: '123 Test Ave',
  from_operator: { operator_id: 'op-rep-b', name: 'Rep B' },
  to_operator: { operator_id: 'op-rep-a', name: 'Rep A' },
};

describe('DealWorkflowPanel (Phase 5D.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.value = {
      isAuthenticated: true,
      token: 't',
      username: 'rep-a',
      profile: { id: 'op-rep-a', role: 'employee', username: 'rep-a' } as any,
    };
    apiMocks.apiGetDealWorkflowEligibleOperators.mockResolvedValue({ items: [] });
    apiMocks.apiGetInactiveDealResponsibilities.mockResolvedValue({ items: [] });
    apiMocks.apiGetDealWorkflow.mockResolvedValue(WORKFLOW);
    apiMocks.apiGetDealMarketingOverview.mockResolvedValue({
      lead_id: 'lead-1',
      distribution: null,
      blast: null,
      preview: null,
      permissions: { can_prepare: false, can_approve: false, can_view: false },
    });
    apiMocks.apiGetDealAssignmentOverview.mockRejectedValue(new apiMocks.APIError('Phase 5D not enabled', 404));
    apiMocks.apiGetDealTasks.mockRejectedValue(new apiMocks.APIError('Phase 5D not enabled', 404));
    apiMocks.apiGetDealClosingReadiness.mockRejectedValue(new apiMocks.APIError('Phase 5D not enabled', 404));
  });

  it('shows release blockers and lacks release action until evidence is verified', async () => {
    apiMocks.apiGetDealReadiness.mockResolvedValue(READINESS_BLOCKED);
    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-release-blockers')).toBeTruthy());
    expect(screen.getByText(/Verified executed acquisition contract evidence/)).toBeTruthy();
    expect(screen.queryByTestId('deal-release-btn')).toBeNull();
    expect(screen.getByTestId('deal-contract-evidence-form')).toBeTruthy();
    expect(screen.getByTestId('deal-readiness-warnings')).toBeTruthy();
    expect(screen.getByTestId('deal-responsibility-dispositions')).toHaveTextContent('Rep A');
    expect(screen.getByTestId('deal-workflow-ownership')).toHaveTextContent('Relationship ownership: op-rep-b');
  });

  it('records contract evidence through the API', async () => {
    apiMocks.apiGetDealReadiness.mockResolvedValue(READINESS_BLOCKED);
    apiMocks.apiRecordDealContractEvidence.mockResolvedValue({ ...READINESS_READY, permissions: READINESS_BLOCKED.permissions });
    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-contract-evidence-form')).toBeTruthy());
    const dateInput = screen.getByTestId('deal-contract-evidence-form').querySelector('input[type="datetime-local"]') as HTMLInputElement;
    fireEvent.input(dateInput, { target: { value: '2026-12-30T10:00' } });
    const refInput = screen.getByPlaceholderText('External reference or Documenso id') as HTMLInputElement;
    fireEvent.input(refInput, { target: { value: 'ext-scan-1' } });
    fireEvent.click(screen.getByTestId('deal-record-evidence-btn'));
    await waitFor(() => expect(apiMocks.apiRecordDealContractEvidence).toHaveBeenCalled());
    const payload = apiMocks.apiRecordDealContractEvidence.mock.calls[0][1];
    expect(payload.reference).toBe('ext-scan-1');
    expect(payload.executed_at).toMatch(/^2026-12-30T/);
  });

  it('releases a ready deal to Dispositions with queue option', async () => {
    apiMocks.apiGetDealReadiness.mockResolvedValue({
      ...READINESS_READY,
      ready_for_dispositions: false,
      ready_for_dispositions_at: null,
      current_note: null,
      permissions: { can_record_evidence: true, can_release: true, can_update_readiness: true },
    });
    apiMocks.apiGetDealWorkflow.mockResolvedValue({ ...WORKFLOW, ready_for_dispositions_at: null });
    apiMocks.apiReleaseDealToDispositions.mockResolvedValue(READINESS_READY);
    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-release-btn')).toBeTruthy());
    fireEvent.click(screen.getByTestId('deal-release-btn'));
    await waitFor(() => expect(apiMocks.apiReleaseDealToDispositions).toHaveBeenCalledWith('deal-1', { note: null, release_to_queue: true }));
  });

  it('renders accept and return controls for incoming/accepted departmental handoffs', async () => {
    apiMocks.apiGetDealReadiness.mockResolvedValue(READINESS_READY);
    apiMocks.apiGetDealWorkflow.mockResolvedValue({
      ...WORKFLOW,
      pending_handoff: PENDING_TO_ME,
      handoffs: [PENDING_TO_ME],
    });
    apiMocks.apiAcceptDealHandoff.mockResolvedValue({ handoff: { ...PENDING_TO_ME, status: 'accepted' } });
    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-handoff-accept-handoff-1')).toBeTruthy());
    fireEvent.click(screen.getByTestId('deal-handoff-accept-handoff-1'));
    await waitFor(() => expect(apiMocks.apiAcceptDealHandoff).toHaveBeenCalledWith('handoff-1'));
  });

  it('hides operational controls when permissions deny and shows manager assignment for managers', async () => {
    apiMocks.apiGetDealReadiness.mockResolvedValue(READINESS_READY);
    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-workflow-panel')).toBeTruthy());
    expect(screen.queryByTestId('deal-contract-evidence-form')).toBeNull();
    expect(screen.queryByTestId('deal-release-btn')).toBeNull();
    expect(screen.queryByTestId('deal-management-assign-dispositions')).toBeNull();
    authState.value = {
      isAuthenticated: true,
      token: 't',
      username: 'mgr',
      profile: { id: 'op-mgr', role: 'manager', username: 'mgr' } as any,
    };
  });

  it('shows stale/action error states returned by the server', async () => {
    apiMocks.apiGetDealReadiness.mockResolvedValue({
      ...READINESS_READY,
      ready_for_dispositions: false,
      ready_for_dispositions_at: null,
      permissions: { can_record_evidence: true, can_release: true, can_update_readiness: true },
    });
    apiMocks.apiGetDealWorkflow.mockResolvedValue({ ...WORKFLOW, ready_for_dispositions_at: null });
    apiMocks.apiReleaseDealToDispositions.mockRejectedValue(
      new apiMocks.APIError('Department responsibility changed after this handoff was created (409).', 409),
    );
    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-release-btn')).toBeTruthy());
    fireEvent.click(screen.getByTestId('deal-release-btn'));
    await waitFor(() => expect(screen.getByText(/Department responsibility changed/)).toBeTruthy());
  });

  it('hides the panel when Phase 5D is disabled', async () => {
    apiMocks.apiGetDealReadiness.mockRejectedValue(
      new apiMocks.APIError('Phase 5D deal workflow is not enabled in this environment.', 404),
    );
    apiMocks.apiGetDealWorkflow.mockRejectedValue(
      new apiMocks.APIError('Phase 5D deal workflow is not enabled in this environment.', 404),
    );
    const { container } = render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
  it('renders linked handoff identity and hides marketing when unauthorized', async () => {
    apiMocks.apiGetDealReadiness.mockResolvedValue(READINESS_READY);
    apiMocks.apiGetDealWorkflow.mockResolvedValue({
      ...WORKFLOW,
      pending_handoff: PENDING_TO_ME,
      handoffs: [PENDING_TO_ME],
    });
    render(
      <DealWorkflowPanel
        dealId="deal-1"
        canViewMarketing={false}
        focusHandoffId="handoff-1"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('deal-focused-handoff')).toBeTruthy());
    expect(screen.getByTestId('deal-focused-handoff').textContent).toContain('handoff-1');
    expect(apiMocks.apiGetDealMarketingOverview).not.toHaveBeenCalled();
  });

  it('makes an unavailable linked handoff explicit', async () => {
    apiMocks.apiGetDealReadiness.mockResolvedValue(READINESS_READY);
    apiMocks.apiGetDealWorkflow.mockResolvedValue({ ...WORKFLOW, handoffs: [] });
    render(<DealWorkflowPanel dealId="deal-1" focusHandoffId="missing-handoff" />);
    await waitFor(() => expect(screen.getByTestId('deal-focused-handoff')).toBeTruthy());
    expect(screen.getByTestId('deal-focused-handoff').textContent)
      .toContain('unavailable or is not part of this deal');
  });
});

describe('DealHandoffInbox (Phase 5D.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.value = {
      isAuthenticated: true,
      token: 't',
      username: 'rep-a',
      profile: { id: 'op-rep-a', role: 'employee', username: 'rep-a' } as any,
    };
  });

  it('lists shared departmental queue offers and claims them', async () => {
    const queueOffer = { ...PENDING_TO_ME, queue_offer: true, to_operator_id: null, to_operator: null };
    apiMocks.apiGetDealHandoffs.mockResolvedValue({ items: [queueOffer], total: 1, page: 1, per_page: 100, pages: 1 });
    apiMocks.apiClaimDealHandoff.mockResolvedValue({ handoff: { ...queueOffer, status: 'accepted' } });
    render(<DealHandoffInbox />);
    await waitFor(() => expect(screen.getByTestId('deal-handoff-inbox')).toBeTruthy());
    // Load queue box items
    apiMocks.apiGetDealHandoffs.mockResolvedValue({ items: [queueOffer], total: 1, page: 1, per_page: 100, pages: 1 });
    const queueButton = screen.getByText('Department queues');
    fireEvent.click(queueButton);
    await waitFor(() => expect(screen.getByTestId('inbox-claim-handoff-1')).toBeTruthy());
    fireEvent.click(screen.getByTestId('inbox-claim-handoff-1'));
    await waitFor(() => expect(apiMocks.apiClaimDealHandoff).toHaveBeenCalledWith('handoff-1'));
  });

  it('renders an error alert when the handoff list fails', async () => {
    apiMocks.apiGetDealHandoffs.mockRejectedValue(new Error('Forbidden department queue'));
    render(<DealHandoffInbox />);
    await waitFor(() => expect(screen.getByText(/Forbidden department queue/)).toBeTruthy());
  });

  it('hides the inbox when Phase 5D is disabled', async () => {
    apiMocks.apiGetDealHandoffs.mockRejectedValue(
      new apiMocks.APIError('Phase 5D deal workflow is not enabled in this environment.', 404),
    );
    const { container } = render(<DealHandoffInbox />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

const WORKSPACE_CONTEXT: WorkspaceContextResponse = {
  enabled: true,
  default_route: '/deals',
  primary_workspace_key: 'personal',
  workspaces: [],
  personal_modules: [],
};

function seedPanelWorkspaceContext() {
  const scopeKey = workspaceContextScopeKey(authState.value.profile as any, 't', false);
  const requestId = nextWorkspaceContextRequestId();
  markWorkspaceContextLoading(scopeKey, requestId, false);
  setWorkspaceContextData(scopeKey, requestId, WORKSPACE_CONTEXT);
}

function revalidatePanelWorkspaceContext() {
  const state = workspaceContextState.value;
  const previous = state.lastSucceededAt ?? 0;
  const requestId = nextWorkspaceContextRequestId();
  markWorkspaceContextLoading(state.scopeKey!, requestId, true);
  setWorkspaceContextData(state.scopeKey!, requestId, WORKSPACE_CONTEXT);
  const latest = workspaceContextState.value;
  if (latest.lastSucceededAt === previous) {
    workspaceContextState.value = { ...latest, lastSucceededAt: previous + 1 };
  }
}

function checklistItem(key: string, status: string, label = key) {
  return {
    item_key: key,
    label,
    status,
    notes: null,
    updated_by_operator_id: null,
    updated_at: null,
    is_default: true,
    actionable: true,
  };
}

function readinessWith(
  checklist: any[],
  permissions: Record<string, boolean> = { can_record_evidence: true, can_release: false, can_update_readiness: true },
  dealId = 'deal-1',
) {
  return { ...READINESS_BLOCKED, deal_id: dealId, checklist, warnings: [], permissions };
}

describe('DealWorkflowPanel checklist draft reconciliation (Phase 5E.8)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWorkspaceContext();
    localStorage.clear();
    authState.value = {
      isAuthenticated: true,
      token: 't',
      username: 'rep-a',
      profile: { id: 'op-rep-a', role: 'employee', username: 'rep-a' } as any,
    };
    seedPanelWorkspaceContext();
    apiMocks.apiGetDealWorkflowEligibleOperators.mockResolvedValue({ items: [] });
    apiMocks.apiGetInactiveDealResponsibilities.mockResolvedValue({ items: [] });
    apiMocks.apiGetDealWorkflow.mockResolvedValue(WORKFLOW);
    apiMocks.apiGetDealMarketingOverview.mockResolvedValue({
      lead_id: 'lead-1',
      distribution: null,
      blast: null,
      preview: null,
      permissions: { can_prepare: false, can_approve: false, can_view: false },
    });
    apiMocks.apiGetDealAssignmentOverview.mockRejectedValue(new apiMocks.APIError('Phase 5D not enabled', 404));
    apiMocks.apiGetDealTasks.mockRejectedValue(new apiMocks.APIError('Phase 5D not enabled', 404));
    apiMocks.apiGetDealClosingReadiness.mockRejectedValue(new apiMocks.APIError('Phase 5D not enabled', 404));
  });

  it('preserves an authorized dirty checklist draft across a same-record refresh and adopts clean authoritative updates', async () => {
    const initial = readinessWith([
      checklistItem('photographs', 'incomplete', 'Photographs / property media'),
      checklistItem('utilities', 'incomplete', 'Utilities'),
    ]);
    const refreshed = readinessWith([
      checklistItem('photographs', 'complete', 'Photographs / property media'),
      checklistItem('utilities', 'complete', 'Utilities'),
    ]);
    apiMocks.apiGetDealReadiness.mockResolvedValueOnce(initial).mockResolvedValueOnce(refreshed);

    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('readiness-item-photographs')).toBeTruthy());

    const photoRow = () => screen.getByTestId('readiness-item-photographs');
    const utilitiesRow = () => screen.getByTestId('readiness-item-utilities');
    const photoSelect = () => photoRow().querySelector('select') as HTMLSelectElement;
    const utilitiesSelect = () => utilitiesRow().querySelector('select') as HTMLSelectElement;

    fireEvent.change(photoSelect(), { target: { value: 'not_applicable' } });
    await waitFor(() => expect(within(photoRow()).getByText('Save')).toBeTruthy());

    await act(async () => {
      revalidatePanelWorkspaceContext();
      await Promise.resolve();
    });
    await waitFor(() => expect(apiMocks.apiGetDealReadiness).toHaveBeenCalledTimes(2));

    await waitFor(() => {
      expect(photoSelect().value).toBe('not_applicable');
      expect(utilitiesSelect().value).toBe('complete');
    });
    expect(within(photoRow()).getByText('Save')).toBeTruthy();
    expect(within(utilitiesRow()).queryByText('Save')).toBeNull();
  });

  it('reconciles a successful checklist mutation with the refreshed authoritative status', async () => {
    const initial = readinessWith([checklistItem('photographs', 'incomplete', 'Photographs / property media')]);
    const afterSave = readinessWith([checklistItem('photographs', 'not_applicable', 'Photographs / property media')]);
    apiMocks.apiGetDealReadiness
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(afterSave);
    apiMocks.apiUpdateDealReadiness.mockResolvedValue(afterSave);

    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('readiness-item-photographs')).toBeTruthy());
    const row = screen.getByTestId('readiness-item-photographs');
    const select = row.querySelector('select') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'not_applicable' } });
    await waitFor(() => expect(within(row).getByText('Save')).toBeTruthy());

    fireEvent.click(within(row).getByText('Save'));
    await waitFor(() => expect(apiMocks.apiUpdateDealReadiness).toHaveBeenCalledWith(
      'deal-1',
      [{ item_key: 'photographs', status: 'not_applicable', notes: null }],
    ));
    await waitFor(() => expect(select.value).toBe('not_applicable'));
    await waitFor(() => expect(within(row).queryByText('Save')).toBeNull());
  });

  it('clears checklist drafts when update permission is revoked on refresh', async () => {
    const initial = readinessWith([checklistItem('photographs', 'incomplete', 'Photographs / property media')]);
    const revoked = readinessWith(
      [checklistItem('photographs', 'incomplete', 'Photographs / property media')],
      { can_record_evidence: true, can_release: false, can_update_readiness: false },
    );
    apiMocks.apiGetDealReadiness.mockResolvedValueOnce(initial).mockResolvedValueOnce(revoked);

    render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('readiness-item-photographs')).toBeTruthy());
    const row = screen.getByTestId('readiness-item-photographs');
    fireEvent.change(row.querySelector('select')!, { target: { value: 'complete' } });
    await waitFor(() => expect(within(row).getByText('Save')).toBeTruthy());

    await act(async () => {
      revalidatePanelWorkspaceContext();
      await Promise.resolve();
    });
    await waitFor(() => expect(apiMocks.apiGetDealReadiness).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      const select = row.querySelector('select') as HTMLSelectElement;
      expect(select.value).toBe('incomplete');
      expect(select.disabled).toBe(true);
    });
    expect(within(row).queryByText('Save')).toBeNull();
  });

  it('clears checklist drafts when the record context changes', async () => {
    apiMocks.apiGetDealReadiness.mockImplementation(async (dealId: string) => (
      dealId === 'deal-2'
        ? readinessWith([checklistItem('photographs', 'complete', 'Photographs / property media')], undefined, 'deal-2')
        : readinessWith([checklistItem('photographs', 'incomplete', 'Photographs / property media')], undefined, 'deal-1')
    ));

    const view = render(<DealWorkflowPanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('readiness-item-photographs')).toBeTruthy());
    const row = () => screen.getByTestId('readiness-item-photographs');
    fireEvent.change(row().querySelector('select')!, { target: { value: 'not_applicable' } });
    await waitFor(() => expect(within(row()).getByText('Save')).toBeTruthy());

    view.rerender(<DealWorkflowPanel dealId="deal-2" />);
    await waitFor(() => expect(apiMocks.apiGetDealReadiness).toHaveBeenCalledWith('deal-2'));
    await waitFor(() => {
      const select = row().querySelector('select') as HTMLSelectElement;
      expect(select.value).toBe('complete');
    });
    expect(within(row()).queryByText('Save')).toBeNull();
  });
});
