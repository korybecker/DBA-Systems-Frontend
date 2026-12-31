/**
 * frontend/src/hooks/useWorkspaceContext.test.tsx
 *
 * Phase 5E.3 context lifecycle contracts: authoritative disabled vs request
 * failure, recoverable retry, preserved snapshot on revalidation failure,
 * bounded manual/forced revalidation, scope-based refetch, shared in-flight
 * dedupe, generation protection for A -> B -> A and resets, and isolated
 * training-context transitions.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';
import type { WorkspaceContextResponse } from '../api/client';

const { apiGetWorkspaceContext, apiGetMe, apiLogin } = vi.hoisted(() => ({
  apiGetWorkspaceContext: vi.fn(),
  apiGetMe: vi.fn(),
  apiLogin: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiGetWorkspaceContext,
  apiGetMe,
  apiLogin,
  APIError: class MockAPIError extends Error {
    status = 500;
  },
}));

import { authState, removeToken } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import {
  EMPTY_WORKSPACE_CONTEXT,
  resetWorkspaceContext,
  workspaceContextState,
} from '../lib/workspaceContext';
import { useWorkspaceContext } from './useWorkspaceContext';

function setUser(overrides: Record<string, unknown> = {}, token = 'token-1') {
  localStorage.setItem('access_token', token);
  authState.value = {
    isAuthenticated: true,
    token,
    username: 'rep',
    profile: {
      id: 'op-1',
      username: 'rep',
      email: null,
      first_name: 'Rep',
      last_name: 'One',
      role: 'employee',
      manager_id: null,
      manager_name: null,
      prospect_dialer_access: true,
      agent_dialer_access: false,
      buyer_dialer_access: false,
      organization_id: 'org-1',
      organization: { id: 'org-1', name: 'Org', is_approved: true },
      ...overrides,
    } as never,
  } as never;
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

function makeContext(
  primary: string,
  workspaceKey: string,
  workspaceLabel: string,
): WorkspaceContextResponse {
  return {
    enabled: true,
    default_route: '/dashboard',
    primary_workspace_key: primary,
    workspaces: [
      {
        key: workspaceKey,
        label: workspaceLabel,
        description: workspaceLabel,
        href: `/workspaces/${workspaceKey.replace(/_/g, '-')}`,
        scope: 'personal',
        modules: [],
      },
    ],
    personal_modules: [
      { key: 'personal.calendar', label: 'Calendar', description: 'Calendar', href: '/calendar', workspace: null },
    ],
  };
}

const ENABLED_CONTEXT = makeContext('acquisitions', 'acquisitions', 'Acquisitions');
const DISABLED_CONTEXT: WorkspaceContextResponse = {
  enabled: false,
  default_route: '/dashboard',
  primary_workspace_key: null,
  workspaces: [],
  personal_modules: [],
};

describe('useWorkspaceContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWorkspaceContext();
    trainingContextActive.value = false;
    localStorage.clear();
    setUser();
    apiGetMe.mockImplementation(async () => authState.value.profile);
  });

  it('loads the canonical context once across concurrent consumers', async () => {
    apiGetWorkspaceContext.mockResolvedValue(ENABLED_CONTEXT);

    const { result } = renderHook(() => ({
      first: useWorkspaceContext(),
      second: useWorkspaceContext(),
    }));

    await waitFor(() => expect(result.current.first.loaded).toBe(true));
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1);
    expect(result.current.first.status).toBe('ready');
    expect(result.current.first.hasData).toBe(true);
    expect(result.current.first.data.enabled).toBe(true);
    expect(result.current.second.data.primary_workspace_key).toBe('acquisitions');
  });

  it('never requests context for mandatory training-restricted sessions', async () => {
    setUser({ training_restricted: true, training_required: true });
    const { result } = renderHook(() => useWorkspaceContext());
    await act(async () => {
      await Promise.resolve();
    });
    expect(apiGetWorkspaceContext).not.toHaveBeenCalled();
    expect(result.current.loaded).toBe(false);
    expect(result.current.hasData).toBe(false);
    expect(result.current.data).toEqual(EMPTY_WORKSPACE_CONTEXT);
  });

  it('distinguishes an authoritative disabled response from a failed request', async () => {
    apiGetWorkspaceContext.mockResolvedValueOnce(DISABLED_CONTEXT);
    const { result } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.status).toBe('ready');
    expect(result.current.hasData).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.data.enabled).toBe(false);
  });

  it('enters a recoverable error state on initial failure and retries successfully', async () => {
    apiGetWorkspaceContext
      .mockRejectedValueOnce(new Error('Workspace context unavailable'))
      .mockResolvedValueOnce(ENABLED_CONTEXT);
    const { result } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.loaded).toBe(false);
    expect(result.current.hasData).toBe(false);
    expect(result.current.error).toBe('Workspace context unavailable');

    await act(async () => {
      await result.current.retry();
    });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.status).toBe('ready');
    expect(result.current.hasData).toBe(true);
    expect(result.current.data.enabled).toBe(true);
    expect(result.current.error).toBeNull();
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2);
  });

  it('preserves an authoritative snapshot when background revalidation fails', async () => {
    apiGetWorkspaceContext
      .mockResolvedValueOnce(ENABLED_CONTEXT)
      .mockRejectedValueOnce(new Error('Temporary outage'));
    const { result } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => {
      await result.current.revalidate({ force: true });
    });
    await waitFor(() => expect(result.current.error).toBe('Temporary outage'));
    expect(result.current.status).toBe('ready');
    expect(result.current.hasData).toBe(true);
    expect(result.current.data.enabled).toBe(true);
    expect(result.current.data.primary_workspace_key).toBe('acquisitions');
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2);
  });

  it('throttles bounded revalidation and allows forced refresh', async () => {
    apiGetWorkspaceContext.mockResolvedValue(ENABLED_CONTEXT);
    const { result } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.revalidate({ minIntervalMs: 60_000 });
    });
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.revalidate({ force: true });
    });
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2);
  });

  it('runs bounded interval/focus revalidation without polling storms', async () => {
    vi.useFakeTimers();
    try {
      apiGetWorkspaceContext.mockResolvedValue(ENABLED_CONTEXT);
      const { result } = renderHook(() => useWorkspaceContext({ revalidate: true }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(result.current.loaded).toBe(true);
      expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1);

      // Focus right after the initial request is throttled.
      await act(async () => {
        window.dispatchEvent(new Event('focus'));
        await Promise.resolve();
      });
      expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1);

      // The bounded interval triggers one revalidation after 60 seconds.
      await act(async () => {
        vi.advanceTimersByTime(60_000);
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('refreshes live profile permissions during bounded revalidation', async () => {
    vi.useFakeTimers();
    try {
      apiGetWorkspaceContext
        .mockResolvedValueOnce(ENABLED_CONTEXT)
        .mockResolvedValueOnce(makeContext('dispositions', 'dispositions', 'Dispositions'));
      apiGetMe.mockImplementationOnce(async () => ({
        ...((authState.value.profile as unknown) as Record<string, unknown>),
        can_view_deal_financials: true,
      }));
      const { result } = renderHook(() => useWorkspaceContext({ revalidate: true }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(result.current.data.primary_workspace_key).toBe('acquisitions');
      expect(apiGetMe).not.toHaveBeenCalled();

      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      vi.useRealTimers();
      await waitFor(() => expect(apiGetMe).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(result.current.data.primary_workspace_key).toBe('dispositions'),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('refetches when effective capability scope changes', async () => {
    apiGetWorkspaceContext
      .mockResolvedValueOnce(ENABLED_CONTEXT)
      .mockResolvedValueOnce(makeContext('dispositions', 'dispositions', 'Dispositions'));

    const { result, rerender } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.data.primary_workspace_key).toBe('acquisitions'));

    setUser({ can_view_deal_financials: true });
    rerender();
    expect(result.current.loaded).toBe(false);
    await waitFor(() => expect(result.current.data.primary_workspace_key).toBe('dispositions'));
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2);
  });

  it('ignores stale responses across scope A -> B -> A transitions', async () => {
    const callA1 = deferred<WorkspaceContextResponse>();
    const callB = deferred<WorkspaceContextResponse>();
    const callA2 = deferred<WorkspaceContextResponse>();
    apiGetWorkspaceContext
      .mockReturnValueOnce(callA1.promise)
      .mockReturnValueOnce(callB.promise)
      .mockReturnValueOnce(callA2.promise);

    const { result, rerender } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1));

    setUser({ can_view_deal_financials: true }, 'token-1');
    rerender();
    await waitFor(() => expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2));

    setUser({ can_view_deal_financials: false }, 'token-1');
    rerender();
    await waitFor(() => expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(3));

    await act(async () => {
      callA2.resolve(makeContext('transaction_coordination', 'transaction_coordination', 'Transaction Coordination'));
    });
    await waitFor(() =>
      expect(result.current.data.primary_workspace_key).toBe('transaction_coordination'),
    );

    await act(async () => {
      callA1.resolve(makeContext('dispositions', 'dispositions', 'Dispositions'));
      await Promise.resolve();
    });
    expect(result.current.data.primary_workspace_key).toBe('transaction_coordination');
    expect(result.current.status).toBe('ready');
  });

  it('clears context state when the token is removed and ignores prior responses', async () => {
    apiGetWorkspaceContext.mockResolvedValue(ENABLED_CONTEXT);
    const { result } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    act(() => {
      removeToken();
    });
    expect(workspaceContextState.value.loaded).toBe(false);
    expect(workspaceContextState.value.hasData).toBe(false);
    expect(workspaceContextState.value.data.enabled).toBe(false);
  });

  it('isolates the training exercise from production context and refetches on exit', async () => {
    const production = deferred<WorkspaceContextResponse>();
    const freshProduction = makeContext('dispositions', 'dispositions', 'Dispositions');
    apiGetWorkspaceContext
      .mockReturnValueOnce(production.promise)
      .mockResolvedValueOnce(freshProduction);

    const { result, rerender } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1));

    // Enter an isolated training exercise while production is still in flight.
    act(() => {
      trainingContextActive.value = true;
    });
    rerender();
    await waitFor(() => expect(result.current.isolated).toBe(true));
    expect(result.current.loaded).toBe(true);
    expect(result.current.hasData).toBe(true);
    expect(result.current.data.enabled).toBe(false);
    expect(result.current.data.workspaces).toEqual([]);
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1);

    // A late production response must not contaminate the training shell.
    await act(async () => {
      production.resolve(ENABLED_CONTEXT);
      await Promise.resolve();
    });
    expect(result.current.isolated).toBe(true);
    expect(result.current.data.enabled).toBe(false);
    expect(result.current.data.workspaces).toEqual([]);

    // Exiting starts from a fresh production fetch with no sandbox leakage.
    act(() => {
      trainingContextActive.value = false;
    });
    rerender();
    await waitFor(() =>
      expect(result.current.data.primary_workspace_key).toBe('dispositions'),
    );
    expect(result.current.isolated).toBe(false);
    expect(result.current.data.enabled).toBe(true);
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2);
  });

  it('keeps production state out of an isolated exercise entered after load', async () => {
    apiGetWorkspaceContext
      .mockResolvedValueOnce(ENABLED_CONTEXT)
      .mockResolvedValueOnce(ENABLED_CONTEXT);
    const { result, rerender } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.data.enabled).toBe(true));

    act(() => {
      trainingContextActive.value = true;
    });
    rerender();
    await waitFor(() => expect(result.current.isolated).toBe(true));
    expect(result.current.data.workspaces).toEqual([]);
    expect(result.current.data.personal_modules).toEqual([]);
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1);

    act(() => {
      trainingContextActive.value = false;
    });
    rerender();
    await waitFor(() => expect(result.current.isolated).toBe(false));
    await waitFor(() => expect(result.current.data.enabled).toBe(true));
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2);
  });
});

