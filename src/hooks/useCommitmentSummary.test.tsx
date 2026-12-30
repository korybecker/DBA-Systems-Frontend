/**
 * frontend/src/hooks/useCommitmentSummary.test.tsx
 *
 * Phase 5B dashboard summary hook: independent loading, error isolation and
 * authorization-scope reset/cancellation (stale responses ignored).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

const { apiGetCommitmentSummary } = vi.hoisted(() => ({
  apiGetCommitmentSummary: vi.fn(),
}));
vi.mock('../api/client', () => ({ apiGetCommitmentSummary }));

import { authState } from '../lib/auth';
import { useCommitmentSummary } from './useCommitmentSummary';

function setUser(id: string, organizationId = 'org-1', role = 'employee') {
  authState.value = {
    isAuthenticated: true,
    token: 'token',
    username: id,
    profile: {
      id,
      username: id,
      email: null,
      first_name: null,
      last_name: null,
      role,
      organization_id: organizationId,
      organization: { id: organizationId, name: 'Org', is_approved: true },
      agent_dialer_access: true,
      buyer_dialer_access: true,
      prospect_dialer_access: true,
      manager_id: null,
    } as never,
  } as never;
}

const summary = (operator_id: string) => ({
  operator_id,
  generated_at: '2026-12-29T12:00:00+00:00',
  timezone: 'UTC',
  definitions: {},
  due_today: 1,
  overdue: 0,
  total_open: 1,
  by_domain: { buyer: { due_today: 1, overdue: 0 } },
  domains: ['buyer'],
});

describe('useCommitmentSummary', () => {
  beforeEach(() => {
    setUser('op-1');
    apiGetCommitmentSummary.mockReset();
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('loads the canonical summary independently and exposes errors without throwing', async () => {
    apiGetCommitmentSummary.mockResolvedValueOnce(summary('op-1'));
    const { result } = renderHook(() => useCommitmentSummary());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.summary?.due_today).toBe(1);
    expect(result.current.error).toBeNull();

    apiGetCommitmentSummary.mockRejectedValueOnce(new Error('Commitments down'));
    await act(async () => {
      result.current.refresh();
    });
    await waitFor(() => expect(result.current.error).toBe('Commitments down'));
    expect(result.current.summary).toBeNull();
  });

  it('invalidates data on token change or logout even with the same profile', async () => {
    apiGetCommitmentSummary
      .mockResolvedValueOnce(summary('op-1'))
      .mockResolvedValueOnce(summary('op-1'));
    const { result, rerender } = renderHook(() => useCommitmentSummary());
    await waitFor(() => expect(result.current.summary?.operator_id).toBe('op-1'));
    const current = authState.value;
    authState.value = { ...(current as any), token: 'token-rotated' } as never;
    rerender();
    expect(result.current.summary).toBeNull();
    await waitFor(() => expect(result.current.summary?.operator_id).toBe('op-1'));
    expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(2);

    authState.value = { isAuthenticated: false, token: '', username: null, profile: null } as never;
    rerender();
    expect(result.current.summary).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(2);
  });

  it('clears previous-scope data and ignores a stale response after a scope change', async () => {
    let resolveA: (v: any) => void = () => {};
    let resolveB: (v: any) => void = () => {};
    apiGetCommitmentSummary
      .mockImplementationOnce(() => new Promise((res) => { resolveA = res; }))
      .mockImplementationOnce(() => new Promise((res) => { resolveB = res; }));
    const { result, rerender } = renderHook(() => useCommitmentSummary());
    expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(1);

    // Switch organization / identity while request A is still pending.
    setUser('op-2', 'org-2', 'admin');
    rerender();
    expect(result.current.summary).toBeNull();
    expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveB(summary('op-2'));
    });
    await waitFor(() => expect(result.current.summary?.operator_id).toBe('op-2'));

    // Late response for old scope must be ignored.
    await act(async () => {
      resolveA(summary('op-1'));
    });
    expect(result.current.summary?.operator_id).toBe('op-2');
  });
});
