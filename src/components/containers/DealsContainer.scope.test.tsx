/**
 * frontend/src/components/containers/DealsContainer.scope.test.tsx
 *
 * Phase 5E.6 scope-option visibility mirrors backend authorization (admin:
 * mine/company, manager: mine/team, employee: mine) and URL-backed deal
 * selection clears the detail when the lead query param is removed.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/preact';

const dealsMock = vi.hoisted(() => ({
  loadDetail: vi.fn(async () => {}),
  clearDetail: vi.fn(),
}));

vi.mock('../../hooks/useDeals', () => ({
  useDeals: () => ({
    list: null,
    page: 1,
    setPage: vi.fn(),
    stageFilter: '',
    setStageFilter: vi.fn(),
    selectedLeadId: 'lead-1',
    detail: null,
    buyers: [],
    operators: [],
    isLoading: false,
    detailLoading: false,
    saving: false,
    error: null,
    success: null,
    loadList: vi.fn(),
    loadDetail: dealsMock.loadDetail,
    clearDetail: dealsMock.clearDetail,
    saveDeal: vi.fn(),
    addEngagement: vi.fn(),
    updateEngagement: vi.fn(),
    recordEmailReply: vi.fn(),
    createReceipt: vi.fn(),
    updateReceipt: vi.fn(),
    voidReceipt: vi.fn(),
  }),
}));

vi.mock('../presenters/DealsPresenter', () => ({
  DealsPresenter: ({ availableScopes }: { availableScopes: string[] }) => (
    <div data-testid="scopes">{availableScopes.join(',')}</div>
  ),
}));

import { DealsContainer } from './DealsContainer';
import { authState } from '../../lib/auth';

function setRole(role: string) {
  authState.value = {
    isAuthenticated: true,
    token: 'token',
    username: 'user',
    profile: {
      id: 'op-1',
      username: 'user',
      email: null,
      first_name: 'A',
      last_name: 'B',
      role,
      manager_id: null,
      manager_name: null,
      prospect_dialer_access: false,
      agent_dialer_access: false,
      buyer_dialer_access: false,
      organization: { id: 'org-1', name: 'Org', is_approved: true },
    },
  } as never;
}

describe('DealsContainer scope visibility and lead query lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/deals');
  });

  it('shows only backend-authorized scope choices per role', () => {
    setRole('admin');
    const { rerender } = render(<DealsContainer />);
    expect(screen.getByTestId('scopes')).toHaveTextContent('mine,company');

    setRole('manager');
    rerender(<DealsContainer />);
    expect(screen.getByTestId('scopes')).toHaveTextContent('mine,team');

    setRole('employee');
    rerender(<DealsContainer />);
    expect(screen.getByTestId('scopes')).toHaveTextContent('mine');
  });

  it('loads a linked deal once and clears it when the lead param is removed', async () => {
    setRole('manager');
    window.history.replaceState(null, '', '/deals?lead=lead-1');
    render(<DealsContainer />);
    await waitFor(() => expect(dealsMock.loadDetail).toHaveBeenCalledTimes(1));
    expect(dealsMock.loadDetail).toHaveBeenCalledWith('lead-1');

    act(() => {
      window.history.pushState(null, '', '/deals?scope=mine');
    });
    await waitFor(() => expect(window.location.search).toBe('?scope=mine'));
    await waitFor(() => expect(dealsMock.clearDetail).toHaveBeenCalledTimes(1));
    expect(dealsMock.loadDetail).toHaveBeenCalledTimes(1);
  });
});
