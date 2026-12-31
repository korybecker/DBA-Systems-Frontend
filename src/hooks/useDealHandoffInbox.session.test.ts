/**
 * frontend/src/hooks/useDealHandoffInbox.session.test.ts
 *
 * Departmental handoff inbox guards: a stale response from a prior session
 * scope (or rapid filter change) must not overwrite the current scope, and a
 * workspace revalidation refresh signal re-fetches without remounting.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

const { apiGetDealHandoffs, apiGetDealWorkflowEligibleOperators } = vi.hoisted(() => ({
  apiGetDealHandoffs: vi.fn(),
  apiGetDealWorkflowEligibleOperators: vi.fn(),
}));

vi.mock('../api/client', () => {
  class APIError extends Error {
    status = 500;
  }
  return {
    APIError,
    apiGetDealHandoffs,
    apiGetDealWorkflowEligibleOperators,
    apiAcceptDealHandoff: vi.fn(),
    apiClaimDealHandoff: vi.fn(),
    apiDeclineDealHandoff: vi.fn(),
    apiReassignDealHandoff: vi.fn(),
    apiReturnDealHandoff: vi.fn(),
    apiWithdrawDealHandoff: vi.fn(),
    apiGetMe: vi.fn(),
    apiLogin: vi.fn(),
  };
});

import { authState } from '../lib/auth';
import { useDealHandoffInbox } from './useDealHandoffInbox';

function setSession(token: string, username: string) {
  localStorage.setItem('access_token', token);
  authState.value = {
    isAuthenticated: true,
    token,
    username,
    profile: {
      id: `op-${username}`,
      username,
      email: null,
      first_name: 'Dispo',
      last_name: 'User',
      role: 'employee',
      manager_id: null,
      manager_name: null,
      prospect_dialer_access: false,
      agent_dialer_access: false,
      buyer_dialer_access: false,
      can_manage_dispositions: true,
      organization: { id: 'org-1', name: 'Org', is_approved: true },
    },
  } as never;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

function page(items: Array<{ id: string }>) {
  return { items, total: items.length, page: 1, per_page: 100, pages: 1 };
}

describe('useDealHandoffInbox scope and refresh guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setSession('token-a', 'dispo-a');
    apiGetDealHandoffs.mockResolvedValue(page([]));
  });

  it('ignores a stale response from a prior session that retains access', async () => {
    const stale = deferred<any>();
    const fresh = deferred<any>();
    apiGetDealHandoffs
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(fresh.promise);
    const { result, rerender } = renderHook(() => useDealHandoffInbox());
    await waitFor(() => expect(apiGetDealHandoffs).toHaveBeenCalledTimes(1));

    setSession('token-b', 'dispo-b');
    rerender();
    await waitFor(() => expect(apiGetDealHandoffs).toHaveBeenCalledTimes(2));

    await act(async () => { fresh.resolve(page([{ id: 'fresh-handoff' }])); });
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['fresh-handoff']));

    await act(async () => {
      stale.resolve(page([{ id: 'stale-handoff' }]));
      await Promise.resolve();
    });
    expect(result.current.items.map((i) => i.id)).toEqual(['fresh-handoff']);
  });

  it('re-fetches when the workspace revalidation refresh signal changes', async () => {
    const { rerender } = renderHook(
      ({ signal }) => useDealHandoffInbox(undefined, { refreshSignal: signal }),
      { initialProps: { signal: 1 } },
    );
    await waitFor(() => expect(apiGetDealHandoffs).toHaveBeenCalledTimes(1));

    rerender({ signal: 2 });
    await waitFor(() => expect(apiGetDealHandoffs).toHaveBeenCalledTimes(2));
  });
});
