/**
 * frontend/src/components/containers/UniversalWorkContainer.test.tsx
 *
 * Universal My Work composition: only context-authorized modules render,
 * only the selected module fetches, URL-backed selection navigates modules,
 * and invalid/hidden module URLs fall back to a valid default without
 * mounting the hidden module.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { WorkspaceContextResponse, WorkspaceModuleDescriptor } from '../../api/client';

const {
  apiGetCommitments,
  apiGetCommitmentSummary,
  apiGetDealHandoffs,
  apiGetHandoffs,
  apiClaimDealHandoff,
  apiAcceptDealHandoff,
  apiDeclineDealHandoff,
  apiWithdrawDealHandoff,
  apiReturnDealHandoff,
  apiReassignDealHandoff,
  apiGetDealWorkflowEligibleOperators,
  apiGetEligibleHandoffRecipients,
  apiAcceptHandoff,
  apiDeclineHandoff,
  apiWithdrawHandoff,
  apiReassignHandoff,
  navigateMock,
  state,
} = vi.hoisted(() => ({
  apiGetCommitments: vi.fn(),
  apiGetCommitmentSummary: vi.fn(),
  apiGetDealHandoffs: vi.fn(),
  apiGetHandoffs: vi.fn(),
  apiClaimDealHandoff: vi.fn(),
  apiAcceptDealHandoff: vi.fn(),
  apiDeclineDealHandoff: vi.fn(),
  apiWithdrawDealHandoff: vi.fn(),
  apiReturnDealHandoff: vi.fn(),
  apiReassignDealHandoff: vi.fn(),
  apiGetDealWorkflowEligibleOperators: vi.fn(),
  apiGetEligibleHandoffRecipients: vi.fn(),
  apiAcceptHandoff: vi.fn(),
  apiDeclineHandoff: vi.fn(),
  apiWithdrawHandoff: vi.fn(),
  apiReassignHandoff: vi.fn(),
  navigateMock: vi.fn(),
  state: { search: '' },
}));

vi.mock('../../api/client', () => ({
  apiGetCommitments,
  apiGetCommitmentSummary,
  apiGetDealHandoffs,
  apiGetHandoffs,
  apiClaimDealHandoff,
  apiAcceptDealHandoff,
  apiDeclineDealHandoff,
  apiWithdrawDealHandoff,
  apiReturnDealHandoff,
  apiReassignDealHandoff,
  apiGetDealWorkflowEligibleOperators,
  apiGetEligibleHandoffRecipients,
  apiAcceptHandoff,
  apiDeclineHandoff,
  apiWithdrawHandoff,
  apiReassignHandoff,
}));

vi.mock('wouter-preact', () => ({
  useSearch: () => state.search,
  useLocation: () => ['/work', navigateMock],
}));

const { workspaceStateMock } = vi.hoisted(() => ({
  workspaceStateMock: {
    revalidate: vi.fn().mockResolvedValue(undefined),
    loading: false,
    scopeKey: 'scope-a',
    lastSucceededAt: null as number | null,
  },
}));

vi.mock('../../hooks/useWorkspaceContext', () => ({
  useWorkspaceContext: () => ({
    revalidate: workspaceStateMock.revalidate,
    loading: workspaceStateMock.loading,
    scopeKey: workspaceStateMock.scopeKey,
    lastSucceededAt: workspaceStateMock.lastSucceededAt,
  }),
}));

import { authState } from '../../lib/auth';
import { UniversalWorkContainer } from './UniversalWorkContainer';

function mod(key: string, label: string, href: string): WorkspaceModuleDescriptor {
  return { key, label, description: `${label} description`, href, workspace: null };
}

const CONTEXT: WorkspaceContextResponse = {
  enabled: true,
  default_route: '/dashboard',
  primary_workspace_key: null,
  workspaces: [],
  personal_modules: [
    mod('personal.calendar', 'Calendar', '/calendar'),
    mod('personal.commitments', 'Commitments', '/work?view=commitments'),
    mod('personal.deal_handoffs', 'Deal handoffs', '/work?view=deal_handoffs'),
  ],
};

function setUser() {
  localStorage.setItem('access_token', 'token-a');
  authState.value = {
    isAuthenticated: true,
    token: 'token-a',
    username: 'dispo',
    profile: {
      id: 'op-dispo',
      username: 'dispo',
      email: null,
      first_name: 'Dispo',
      last_name: 'User',
      role: 'employee',
      manager_id: null,
      manager_name: null,
      prospect_dialer_access: false,
      agent_dialer_access: false,
      buyer_dialer_access: false,
      organization: { id: 'org-1', name: 'Org', is_approved: true },
    },
  } as never;
}

describe('UniversalWorkContainer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.search = '';
    workspaceStateMock.lastSucceededAt = null;
    workspaceStateMock.scopeKey = 'scope-a';
    setUser();
    apiGetCommitments.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      per_page: 25,
      pages: 0,
      timezone: 'America/New_York',
      domains: [],
      includes_deal_commitments: true,
      errors: [],
    });
    apiGetDealHandoffs.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      per_page: 20,
      pages: 0,
    });
    apiGetHandoffs.mockResolvedValue({ items: [], total: 0, page: 1, per_page: 20, pages: 0 });
  });

  it('defaults to the first authorized module and mounts only that module', async () => {
    state.search = '?view=buyer_work';
    render(<UniversalWorkContainer context={CONTEXT} />);

    expect(screen.getByTestId('my-work-module-commitments')).toBeInTheDocument();
    expect(screen.getByTestId('my-work-module-deal_handoffs')).toBeInTheDocument();
    expect(screen.queryByTestId('my-work-module-agent_work')).toBeNull();
    expect(screen.queryByTestId('my-work-module-buyer_work')).toBeNull();
    expect(screen.queryByTestId('my-work-module-acquisition_handoffs')).toBeNull();
    expect(screen.queryByTestId('my-work-module-transaction_tasks')).toBeNull();

    await waitFor(() => expect(apiGetCommitments).toHaveBeenCalledTimes(1));
    expect(apiGetDealHandoffs).not.toHaveBeenCalled();
    expect(apiGetHandoffs).not.toHaveBeenCalled();
    expect(screen.getByTestId('my-work-commitments')).toBeInTheDocument();
    // Invalid/hidden view canonicalizes to the valid default module URL.
    expect(window.location.search).toBe('?view=commitments');
  });

  it('navigates modules through the URL and fetches only the selected module', async () => {
    state.search = '?view=commitments';
    const { rerender } = render(<UniversalWorkContainer context={CONTEXT} />);
    await waitFor(() => expect(apiGetCommitments).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId('my-work-module-deal_handoffs'));
    expect(navigateMock).toHaveBeenCalledWith('/work?view=deal_handoffs');

    state.search = '?view=deal_handoffs&department=dispositions';
    rerender(<UniversalWorkContainer context={CONTEXT} />);

    await waitFor(() => expect(apiGetDealHandoffs).toHaveBeenCalledTimes(1));
    expect(apiGetCommitments).toHaveBeenCalledTimes(1);
    expect(apiGetDealHandoffs).toHaveBeenCalledWith(
      expect.objectContaining({ box: 'incoming', department: 'dispositions' }),
    );
    expect(screen.getByTestId('deal-handoff-inbox')).toBeInTheDocument();
    expect(screen.queryByTestId('my-work-commitments')).toBeNull();
  });

  it('applies external same-module URL filter changes (deep links/history)', async () => {
    state.search = '?view=commitments';
    const { rerender } = render(<UniversalWorkContainer context={CONTEXT} />);
    await waitFor(() => expect(apiGetCommitments).toHaveBeenCalledTimes(1));
    expect(apiGetCommitments).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'open', type: undefined, page: 1 }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    state.search = '?view=commitments&status=overdue&page=2';
    rerender(<UniversalWorkContainer context={CONTEXT} />);
    await waitFor(() => expect(apiGetCommitments).toHaveBeenCalledTimes(2));
    expect(apiGetCommitments).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'overdue', type: undefined, page: 2 }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('refreshes the selected module after workspace revalidation completes', async () => {
    state.search = '?view=commitments';
    workspaceStateMock.lastSucceededAt = 1000;
    const { rerender } = render(<UniversalWorkContainer context={CONTEXT} />);
    await waitFor(() => expect(apiGetCommitments).toHaveBeenCalledTimes(1));

    workspaceStateMock.lastSucceededAt = 2000;
    rerender(<UniversalWorkContainer context={CONTEXT} />);
    await waitFor(() => expect(apiGetCommitments).toHaveBeenCalledTimes(2));
  });

  it('removes a module after a live permission change and falls back safely', async () => {
    state.search = '?view=deal_handoffs';
    const { rerender } = render(<UniversalWorkContainer context={CONTEXT} />);
    await waitFor(() => expect(apiGetDealHandoffs).toHaveBeenCalledTimes(1));

    const reduced: WorkspaceContextResponse = {
      ...CONTEXT,
      personal_modules: [mod('personal.commitments', 'Commitments', '/work?view=commitments')],
    };
    state.search = '?view=commitments';
    rerender(<UniversalWorkContainer context={reduced} />);

    expect(screen.queryByTestId('my-work-module-deal_handoffs')).toBeNull();
    await waitFor(() => expect(apiGetCommitments).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('my-work-commitments')).toBeInTheDocument();
  });
});
