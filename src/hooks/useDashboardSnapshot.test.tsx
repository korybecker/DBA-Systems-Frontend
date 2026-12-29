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

  it('isolates Calendar and Recent Activity across authorization scope changes and ignores obsolete responses', async () => {
    const calPending: Array<ReturnType<typeof deferred<{ days: Record<string, unknown[]> }>>> = [];
    const leadsPending: Array<ReturnType<typeof deferred<{ items: unknown[] }>>> = [];
    const calSignals: Array<AbortSignal | undefined> = [];
    const leadSignals: Array<AbortSignal | undefined> = [];
    apiGetCalendar.mockImplementation((_year: number, _month: number, options?: { signal?: AbortSignal }) => {
      const d = deferred<{ days: Record<string, unknown[]> }>();
      calPending.push(d);
      calSignals.push(options?.signal);
      return d.promise;
    });
    apiGetLeads.mockImplementation((_perPage?: number, options?: { signal?: AbortSignal }) => {
      const d = deferred<{ items: unknown[] }>();
      leadsPending.push(d);
      leadSignals.push(options?.signal);
      return d.promise;
    });
    apiGetPerformance.mockResolvedValue(response('perf'));

    const { result } = renderHook(() => useDashboardSnapshot());
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    expect(apiGetLeads).toHaveBeenCalledTimes(1);

    act(() => {
      authState.value = {
        ...authState.value,
        profile: {
          ...(authState.value.profile as never as Record<string, unknown>),
          organization: { id: 'org-2', name: 'Org Two', is_approved: true },
        } as never,
      };
    });
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(2));
    expect(apiGetLeads).toHaveBeenCalledTimes(2);
    expect(calSignals[0]?.aborted).toBe(true);
    expect(leadSignals[0]?.aborted).toBe(true);
    expect(result.current.todaysFollowUps).toEqual([]);
    expect(result.current.recentActivity).toEqual([]);

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    // Resolve the obsolete first-scope responses late: they must be ignored.
    await act(async () => {
      calPending[0].resolve({ days: { [todayStr]: [{ id: 'old-event' }] } });
      leadsPending[0].resolve({ items: [{ id: 'old-lead' }] });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current.todaysFollowUps).toEqual([]);
    expect(result.current.recentActivity).toEqual([]);

    await act(async () => {
      calPending[1].resolve({ days: { [todayStr]: [{ id: 'new-event' }] } });
      leadsPending[1].resolve({ items: [{ id: 'new-lead' }] });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => expect(result.current.todaysFollowUps).toEqual([{ id: 'new-event' }]));
    await waitFor(() => expect(result.current.recentActivity).toEqual([{ id: 'new-lead' }]));
  });

  it('keeps Calendar and Recent Activity loading when Performance analytics fails', async () => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    apiGetPerformance.mockRejectedValue(new Error('analytics unavailable'));
    apiGetCalendar.mockResolvedValue({ days: { [todayStr]: [{ id: 'calendar-event' }] } });
    apiGetLeads.mockResolvedValue({ items: [{ id: 'recent-lead' }] });

    const { result } = renderHook(() => useDashboardSnapshot());
    await waitFor(() => expect(result.current.error).toContain('analytics unavailable'));
    await waitFor(() => expect(result.current.todaysFollowUps).toEqual([{ id: 'calendar-event' }]));
    await waitFor(() => expect(result.current.recentActivity).toEqual([{ id: 'recent-lead' }]));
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
