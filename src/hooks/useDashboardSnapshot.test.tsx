/**
 * frontend/src/hooks/useDashboardSnapshot.test.tsx
 *
 * Deterministic cache tests for the Dashboard snapshot: explicit Refresh must
 * revalidate its active analytics cache entry even inside the TTL while keeping
 * stale data visible, and shared scope helpers must isolate organizations,
 * users, roles and effective permissions.
 */

import { act, renderHook, waitFor } from '@testing-library/preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGetPerformance = vi.hoisted(() => vi.fn());
const apiGetCalendar = vi.hoisted(() => vi.fn());
const apiGetLeads = vi.hoisted(() => vi.fn());

vi.mock('../api/client', () => ({
  apiGetPerformance,
  apiGetCalendar,
  apiGetLeads,
}));

import { authState } from '../lib/auth';
import { clearAnalyticsQueryCache } from '../lib/analyticsQueryCache';
import { performanceScopeKey } from '../lib/performanceQueries';
import type { PerformanceResponse } from '../api/client';
import { useDashboardSnapshot } from './useDashboardSnapshot';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function setRole(role: 'admin' | 'manager' | 'employee', id: string) {
  authState.value = {
    isAuthenticated: true,
    token: 'test-token',
    username: id,
    profile: {
      username: id,
      id,
      email: null,
      first_name: null,
      last_name: null,
      role,
      manager_id: null,
      manager_name: null,
      prospect_dialer_access: true,
      agent_dialer_access: true,
      buyer_dialer_access: true,
      receives_inbound_calls: false,
      organization: { id: 'org-1', name: 'Org One', is_approved: true },
    },
  };
}

function response(tag: string): PerformanceResponse {
  return {
    phase4: true,
    generated_at: '2026-12-29T00:00:00+00:00',
    view: 'team',
    sections: ['scorecards', 'workload'],
    period: { key: 'this_month', label: 'This Month', start: '2026-12-01', end: '2027-01-01', timezone: 'UTC' },
    settings: {},
    scope: {},
    people: [],
    my_scorecard: null,
    aggregate: { metrics: {}, raw_counts: {} },
    team: { people_count: 0, metrics: {} },
    company: null,
    unattributed: {},
    data_quality: { notes: [], metrics: null },
    __tag: tag,
  } as unknown as PerformanceResponse;
}

describe('useDashboardSnapshot cache behavior', () => {
  beforeEach(() => {
    clearAnalyticsQueryCache();
    apiGetPerformance.mockReset();
    apiGetCalendar.mockReset().mockResolvedValue({ days: {} });
    apiGetLeads.mockReset().mockResolvedValue({ items: [] });
    setRole('admin', 'admin-1');
  });

  it('explicit Refresh revalidates the active cached analytics entry inside the TTL', async () => {
    const second = deferred<PerformanceResponse>();
    apiGetPerformance
      .mockResolvedValueOnce(response('first'))
      .mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useDashboardSnapshot());
    await waitFor(() => expect((result.current.performance as unknown as { __tag: string })?.__tag).toBe('first'));
    expect(apiGetPerformance).toHaveBeenCalledTimes(1);

    act(() => result.current.refresh());
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalledTimes(2));
    expect(result.current.isUpdating).toBe(true);
    expect((result.current.performance as unknown as { __tag: string })?.__tag).toBe('first');

    await act(async () => { second.resolve(response('second')); });
    await waitFor(() => expect((result.current.performance as unknown as { __tag: string })?.__tag).toBe('second'));
    expect(result.current.isUpdating).toBe(false);
  });

  it('isolates cache scope by organization, user, role and effective permissions', () => {
    const base = authState.value.profile as never;
    const baseKey = performanceScopeKey(base);
    authState.value = {
      ...authState.value,
      profile: {
        ...(authState.value.profile as never as Record<string, unknown>),
        organization: { id: 'org-2', name: 'Org Two', is_approved: true },
      } as never,
    };
    expect(performanceScopeKey(authState.value.profile as never)).not.toBe(baseKey);
    setRole('admin', 'admin-2');
    expect(performanceScopeKey(authState.value.profile as never)).not.toBe(performanceScopeKey(base));
    setRole('manager', 'admin-1');
    const managerKey = performanceScopeKey(authState.value.profile as never);
    authState.value = {
      ...authState.value,
      profile: {
        ...(authState.value.profile as never as Record<string, unknown>),
        prospect_dialer_access: false,
      } as never,
    };
    expect(performanceScopeKey(authState.value.profile as never)).not.toBe(managerKey);
  });
});
