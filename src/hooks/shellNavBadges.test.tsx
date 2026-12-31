/**
 * frontend/src/hooks/shellNavBadges.test.tsx
 *
 * Shell-only SMS/calls badge hooks must not call their endpoints for roles
 * without the corresponding domain/call access, and stale in-flight responses
 * must not populate badges after scope/enabled transitions.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

const { apiGetSmsWorkspaceSummary, apiGetCallbackSummary } = vi.hoisted(() => ({
  apiGetSmsWorkspaceSummary: vi.fn(),
  apiGetCallbackSummary: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiGetSmsWorkspaceSummary,
  apiGetCallbackSummary,
}));

import { useSmsNavBadge } from './useSmsNavBadge';
import { useCallsNavBadge } from './useCallsNavBadge';
import { authState } from '../lib/auth';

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
      first_name: null,
      last_name: null,
      role: 'employee',
      manager_id: null,
      manager_name: null,
      prospect_dialer_access: true,
      agent_dialer_access: true,
      buyer_dialer_access: false,
      organization: { id: 'org-1', name: 'Org', is_approved: true },
    },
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

describe('shell navigation badge hooks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setSession('token-1', 'rep');
    apiGetSmsWorkspaceSummary.mockResolvedValue({ counts: { badge: 3 } });
    apiGetCallbackSummary.mockResolvedValue({ badge: 2 });
  });

  it('skips SMS summary when messages are not accessible', async () => {
    const { result } = renderHook(() => useSmsNavBadge(false));
    await waitFor(() => expect(result.current).toBe(0));
    expect(apiGetSmsWorkspaceSummary).not.toHaveBeenCalled();
  });

  it('loads SMS summary when messages are accessible', async () => {
    const { result } = renderHook(() => useSmsNavBadge(true));
    await waitFor(() => expect(result.current).toBe(3));
    expect(apiGetSmsWorkspaceSummary).toHaveBeenCalledTimes(1);
  });

  it('skips callback summary when calls are not accessible', async () => {
    const { result } = renderHook(() => useCallsNavBadge(false));
    await waitFor(() => expect(result.current.badge).toBe(0));
    expect(apiGetCallbackSummary).not.toHaveBeenCalled();
  });

  it('loads callback summary when calls are accessible', async () => {
    const { result } = renderHook(() => useCallsNavBadge(true));
    await waitFor(() => expect(result.current.badge).toBe(2));
    expect(apiGetCallbackSummary).toHaveBeenCalledTimes(1);
  });

  it('does not display a stale SMS response after access is revoked', async () => {
    const pending = deferred<{ counts: { badge: number } }>();
    apiGetSmsWorkspaceSummary.mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderHook(({ enabled }) => useSmsNavBadge(enabled), {
      initialProps: { enabled: true },
    });
    await waitFor(() => expect(apiGetSmsWorkspaceSummary).toHaveBeenCalledTimes(1));

    rerender({ enabled: false });
    expect(result.current).toBe(0);
    await act(async () => {
      pending.resolve({ counts: { badge: 7 } });
      await Promise.resolve();
    });
    expect(result.current).toBe(0);
  });

  it('does not display a stale callback response after access is revoked', async () => {
    const pending = deferred<{ badge: number }>();
    apiGetCallbackSummary.mockReturnValueOnce(pending.promise);
    const { result, rerender } = renderHook(({ enabled }) => useCallsNavBadge(enabled), {
      initialProps: { enabled: true },
    });
    await waitFor(() => expect(apiGetCallbackSummary).toHaveBeenCalledTimes(1));

    rerender({ enabled: false });
    expect(result.current.badge).toBe(0);
    await act(async () => {
      pending.resolve({ badge: 9 });
      await Promise.resolve();
    });
    expect(result.current.badge).toBe(0);
  });

  it('applies only the latest in-flight badge response across rapid toggles', async () => {
    const first = deferred<{ counts: { badge: number } }>();
    const second = deferred<{ counts: { badge: number } }>();
    apiGetSmsWorkspaceSummary
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook(({ enabled }) => useSmsNavBadge(enabled), {
      initialProps: { enabled: true },
    });
    await waitFor(() => expect(apiGetSmsWorkspaceSummary).toHaveBeenCalledTimes(1));

    rerender({ enabled: false });
    rerender({ enabled: true });
    await waitFor(() => expect(apiGetSmsWorkspaceSummary).toHaveBeenCalledTimes(2));

    await act(async () => {
      second.resolve({ counts: { badge: 4 } });
    });
    await waitFor(() => expect(result.current).toBe(4));

    await act(async () => {
      first.resolve({ counts: { badge: 99 } });
      await Promise.resolve();
    });
    expect(result.current).toBe(4);
  });

  it('ignores stale SMS badge responses from a prior session when access is retained', async () => {
    const pending = deferred<{ counts: { badge: number } }>();
    apiGetSmsWorkspaceSummary
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ counts: { badge: 5 } });
    const { result, rerender } = renderHook(() => useSmsNavBadge(true));
    await waitFor(() => expect(apiGetSmsWorkspaceSummary).toHaveBeenCalledTimes(1));

    setSession('token-2', 'other-rep');
    rerender();
    await waitFor(() => expect(apiGetSmsWorkspaceSummary).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current).toBe(5));

    await act(async () => {
      pending.resolve({ counts: { badge: 77 } });
      await Promise.resolve();
    });
    expect(result.current).toBe(5);
  });

  it('ignores stale calls badge responses from a prior session when access is retained', async () => {
    const pending = deferred<{ badge: number }>();
    apiGetCallbackSummary
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ badge: 4 });
    const { result, rerender } = renderHook(() => useCallsNavBadge(true));
    await waitFor(() => expect(apiGetCallbackSummary).toHaveBeenCalledTimes(1));

    setSession('token-2', 'other-rep');
    rerender();
    await waitFor(() => expect(apiGetCallbackSummary).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.badge).toBe(4));

    await act(async () => {
      pending.resolve({ badge: 88 });
      await Promise.resolve();
    });
    expect(result.current.badge).toBe(4);
  });
});
