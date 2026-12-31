/**
 * frontend/src/components/containers/LeadDealWorkflowPanel.test.tsx
 *
 * Phase 5E.7 deep-link targeting on the prospect-capable Lead Detail route:
 * authorized deal/task/handoff focus resolves to the canonical deal, while a
 * mismatched deal, deleted deal or revoked access never renders misleading
 * workflow actions or unrelated deal data.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';

const api = vi.hoisted(() => ({
  APIError: class APIError extends Error {
    status: number;
    constructor(message: string, status = 500) {
      super(message);
      this.status = status;
    }
  },
  apiGetDealByLead: vi.fn(),
}));

vi.mock('../../api/client', () => api);

vi.mock('../../lib/auth', async () => {
  const { signal } = await import('@preact/signals');
  return { authState: signal(null) };
});

vi.mock('../../lib/academy', async () => {
  const { signal } = await import('@preact/signals');
  return { trainingContextActive: signal(false) };
});

vi.mock('../presenters/DealWorkflowPanel', () => ({
  DealWorkflowPanel: (props: any) => (
    <div
      data-testid="workflow-panel"
      data-deal={String(props.dealId)}
      data-task={String(props.focusTaskId || '')}
      data-handoff={String(props.focusHandoffId || '')}
    >
      <input data-testid="workflow-draft" defaultValue="" />
    </div>
  ),
}));

import { LeadDealWorkflowPanel } from './LeadDealWorkflowPanel';
import { authState } from '../../lib/auth';
import {
  markWorkspaceContextLoading,
  nextWorkspaceContextRequestId,
  resetWorkspaceContext,
  setWorkspaceContextData,
  workspaceContextScopeKey,
  workspaceContextState,
} from '../../lib/workspaceContext';
import { trainingContextActive } from '../../lib/academy';
import type { WorkspaceContextResponse } from '../../api/client';

const PROFILE = {
  id: 'op-manager',
  username: 'qa-manager',
  role: 'manager',
  manager_id: null,
  prospect_dialer_access: true,
  organization: { id: 'org-qa', is_demo: false },
};
const TOKEN = 'token-qa';
const CONTEXT: WorkspaceContextResponse = {
  enabled: true,
  default_route: '/workspaces/team',
  primary_workspace_key: 'team_oversight',
  workspaces: [],
  personal_modules: [],
};

function seedRevalidation() {
  (trainingContextActive as any).value = false;
  (authState as any).value = { profile: PROFILE, token: TOKEN, isAuthenticated: true };
  const scopeKey = workspaceContextScopeKey(PROFILE as any, TOKEN, false);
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
  workspaceContextState.value = { ...latest, lastSucceededAt: previous + 1 };
}

describe('LeadDealWorkflowPanel deep-link targeting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWorkspaceContext();
    (authState as any).value = null;
    (trainingContextActive as any).value = false;
  });

  it('forwards matching deal, task and handoff focus to the resolved workflow panel', async () => {
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: true, deal_id: 'deal-1' },
    });
    render(
      <LeadDealWorkflowPanel
        leadId="lead-1"
        focusDealId="deal-1"
        focusTaskId="task-1"
        focusHandoffId="handoff-1"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('workflow-panel')).toBeInTheDocument());
    const panel = screen.getByTestId('workflow-panel');
    expect(panel.getAttribute('data-deal')).toBe('deal-1');
    expect(panel.getAttribute('data-task')).toBe('task-1');
    expect(panel.getAttribute('data-handoff')).toBe('handoff-1');
    expect(screen.queryByTestId('lead-deal-context-mismatch')).toBeNull();
  });

  it('does not render workflow actions or target details when the linked deal mismatches the lead deal', async () => {
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: true, deal_id: 'deal-1' },
    });
    render(
      <LeadDealWorkflowPanel
        leadId="lead-1"
        focusDealId="deal-other"
        focusTaskId="task-other"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('lead-deal-context-mismatch')).toBeInTheDocument());
    expect(screen.queryByTestId('workflow-panel')).toBeNull();
    expect(screen.getByTestId('lead-deal-context-mismatch').textContent).not.toContain('deal-1');
  });

  it('shows an unavailable target state without workflow panel for a missing/deleted deal', async () => {
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: false, deal_id: null },
    });
    render(<LeadDealWorkflowPanel leadId="lead-1" focusTaskId="task-1" />);
    await waitFor(() => expect(screen.getByTestId('lead-deal-unavailable')).toBeInTheDocument());
    expect(screen.queryByTestId('workflow-panel')).toBeNull();
  });

  it('shows an unavailable target state when access to the linked deal is revoked', async () => {
    api.apiGetDealByLead.mockRejectedValue(new Error('Forbidden'));
    render(
      <LeadDealWorkflowPanel
        leadId="lead-1"
        focusDealId="deal-1"
        focusHandoffId="handoff-1"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('lead-deal-unavailable')).toBeInTheDocument());
    expect(screen.queryByTestId('workflow-panel')).toBeNull();
    expect(screen.queryByTestId('lead-deal-context-mismatch')).toBeNull();
  });

  it('stays hidden for a lead with no deal when no deep-link target was requested', async () => {
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: false, deal_id: null },
    });
    const { container } = render(<LeadDealWorkflowPanel leadId="lead-1" />);
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.innerHTML).toBe(''));
    expect(screen.queryByTestId('workflow-panel')).toBeNull();
    expect(screen.queryByTestId('lead-deal-unavailable')).toBeNull();
  });

  it('preserves an unsaved workflow draft across same-lead background revalidation', async () => {
    seedRevalidation();
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: true, deal_id: 'deal-1' },
    });
    render(<LeadDealWorkflowPanel leadId="lead-1" />);
    await waitFor(() => expect(screen.getByTestId('workflow-panel')).toBeInTheDocument());
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: true, deal_id: 'deal-1' },
    });

    const draft = screen.getByTestId('workflow-draft') as HTMLInputElement;
    fireEvent.input(draft, { target: { value: 'unsaved evidence note' } });
    expect(draft.value).toBe('unsaved evidence note');

    await act(async () => { revalidateWorkspaceContext(); });
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2));
    const preserved = screen.getByTestId('workflow-draft') as HTMLInputElement;
    expect(preserved).toBe(draft);
    expect(preserved.value).toBe('unsaved evidence note');
  });

  it('clears the workflow panel and its draft when background revalidation revokes access', async () => {
    seedRevalidation();
    api.apiGetDealByLead.mockResolvedValueOnce({
      deal: { deal_exists: true, deal_id: 'deal-1' },
    });
    render(<LeadDealWorkflowPanel leadId="lead-1" />);
    await waitFor(() => expect(screen.getByTestId('workflow-panel')).toBeInTheDocument());
    const draft = screen.getByTestId('workflow-draft') as HTMLInputElement;
    fireEvent.input(draft, { target: { value: 'sensitive draft' } });

    api.apiGetDealByLead.mockRejectedValueOnce(new api.APIError('You do not have access to this deal.', 403));
    await act(async () => { revalidateWorkspaceContext(); });
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('workflow-panel')).toBeNull());
    expect(screen.queryByTestId('workflow-draft')).toBeNull();
    expect(screen.queryByDisplayValue('sensitive draft')).toBeNull();
  });
});
