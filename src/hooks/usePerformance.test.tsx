/**
 * frontend/src/hooks/usePerformance.test.tsx
 *
 * Focused regression tests for lazy tab requests, role-based default tabs,
 * redundant request de-duplication, and stale-response cancellation.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

vi.mock('../api/client', () => ({
  apiGetPerformance: vi.fn(),
  apiGetAnalyticsRegistry: vi.fn(),
  apiGetPerformanceDrilldown: vi.fn(),
  apiGetCampaigns: vi.fn(),
  apiGetCohorts: vi.fn(),
  apiUpdateAnalyticsSettings: vi.fn(),
}));

import {
  apiGetPerformance,
  apiGetAnalyticsRegistry,
  apiGetCampaigns,
  apiGetCohorts,
  apiGetPerformanceDrilldown,
} from '../api/client';
import type { DrilldownResponse, PerformanceResponse } from '../api/client';
import { authState, removeToken } from '../lib/auth';
import {
  analyticsCacheSize,
  getQuerySnapshot,
  seedQueryData,
} from '../lib/analyticsQueryCache';
import {
  performanceCacheKey,
  performanceScopeKey,
  seedScorecardsFromDashboardCache,
} from '../lib/performanceQueries';
import { resetPerformanceCaches, usePerformance } from './usePerformance';

function setRole(role: 'admin' | 'manager' | 'employee', id = 'op-self') {
  authState.value = {
    isAuthenticated: true,
    token: 'test-token',
    username: `${role}-user`,
    profile: { id, role, username: `${role}-user` } as never,
  };
}

function stubResponse(tag = 'resp') {
  return {
    phase4: true,
    generated_at: new Date().toISOString(),
    period: { key: 'this_month', label: 'This Month', timezone: 'America/New_York', start: '', end: '', start_date: '2026-12-01', end_date: '2026-12-31', is_complete: false },
    settings: { timezone: 'America/New_York', ranking_thresholds: {}, workload_thresholds: {}, cohort_windows: [30, 60, 90] },
    scope: { is_admin: false, is_manager: false, visible_operator_ids: [], person_count: 0 },
    people: [],
    my_scorecard: null,
    aggregate: { metrics: {}, raw_counts: {} },
    team: null,
    company: null,
    unattributed: {},
    data_quality: { notes: [], metrics: {} },
    __tag: tag,
  } as unknown as PerformanceResponse;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('usePerformance lazy loading and staleness corrections', () => {
  beforeEach(() => {
    resetPerformanceCaches();
    vi.mocked(apiGetPerformance).mockReset();
    vi.mocked(apiGetAnalyticsRegistry).mockReset().mockResolvedValue({
      categories: [], metrics: [], metrics_by_key: {}, role_families: [], threshold_labels: {}, basis_labels: {},
    });
    vi.mocked(apiGetCampaigns).mockReset();
    vi.mocked(apiGetCohorts).mockReset();
    vi.mocked(apiGetPerformanceDrilldown).mockReset();
  });

  it('defaults admin to company, manager to team, employee to personal', async () => {
    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse());
    for (const [role, expected] of [['admin', 'company'], ['manager', 'team'], ['employee', 'personal']] as const) {
      setRole(role);
      const { result, unmount } = renderHook(() => usePerformance());
      await waitFor(() => expect(apiGetPerformance).toHaveBeenCalled());
      expect(result.current.tab).toBe(expected);
      unmount();
    }
  });

  it('requests only the active tab view/sections and reuses cached tab data', async () => {
    setRole('employee', 'emp-1');
    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse());
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalledTimes(1));
    const firstQuery = vi.mocked(apiGetPerformance).mock.calls[0][0];
    expect(firstQuery).toMatchObject({ period: 'this_month', view: 'detail', sections: 'scorecards', operator_id: 'emp-1' });
    expect(apiGetCampaigns).not.toHaveBeenCalled();
    expect(apiGetCohorts).not.toHaveBeenCalled();

    act(() => result.current.setTab('workload'));
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalledTimes(2));
    const secondQuery = vi.mocked(apiGetPerformance).mock.calls[1][0];
    expect(secondQuery).toMatchObject({ view: 'team', sections: 'workload,relationships' });
    const detailCalls = vi.mocked(apiGetPerformance).mock.calls.length;
    act(() => result.current.setTab('personal'));
    // Personal detail was cached within TTL; no duplicate request.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(vi.mocked(apiGetPerformance).mock.calls.length).toBe(detailCalls);
  });

  it('ignores stale out-of-order responses after rapid tab changes', async () => {
    setRole('admin', 'admin-1');
    const company = deferred<PerformanceResponse>();
    const team = deferred<PerformanceResponse>();
    vi.mocked(apiGetPerformance)
      .mockReturnValueOnce(company.promise)
      .mockReturnValueOnce(team.promise);
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalledTimes(1));
    expect(result.current.tab).toBe('company');
    act(() => result.current.setTab('team'));
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalledTimes(2));
    // Team response arrives first, then earlier Company response resolves late.
    await act(async () => { team.resolve(stubResponse('team-latest')); });
    await waitFor(() => expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('team-latest'));
    await act(async () => { company.resolve(stubResponse('company-stale')); });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('team-latest');
  });

  it('loads campaigns and cohorts only on their admin tabs', async () => {
    setRole('admin', 'admin-1');
    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse());
    vi.mocked(apiGetCampaigns).mockResolvedValue({ phase4: true, period: {}, domain: 'all', summary: {}, sources: [], campaigns: [], markets: [], org_totals: { contacts: 0, leads: 0, agents: 0, buyers: 0 }, non_additive_markets: true, notes: [] } as never);
    vi.mocked(apiGetCohorts).mockResolvedValue({ phase4: true, period: {}, window_days: 30, allowed_windows: [30, 60, 90], cohort_start_date: '', cohort_end_date: '', observe_until: '', matured: false, immature: true, partially_matured: false, elapsed_days: 0, cohort_immature: true, pending_outcomes: '', domains: {}, totals: { acquired: 0, matured_contacts: 0, immature_contacts: 0, by_domain: {} }, notes: [] } as never);
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalled());
    expect(apiGetCampaigns).not.toHaveBeenCalled();
    act(() => result.current.setTab('campaigns'));
    await waitFor(() => expect(apiGetCampaigns).toHaveBeenCalledTimes(1));
    expect(apiGetCohorts).not.toHaveBeenCalled();
    act(() => result.current.setTab('cohorts'));
    await waitFor(() => expect(apiGetCohorts).toHaveBeenCalledTimes(1));
  });

  it('allows managers to load team detail but never requests company view for employees', async () => {
    setRole('employee', 'emp-2');
    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse());
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalled());
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.tab).toBe('personal');
    for (const query of vi.mocked(apiGetPerformance).mock.calls) {
      expect(query[0]?.view).not.toBe('company');
    }
  });

  it('keeps the cache across navigation (unmount/remount) and reuses equivalent data', async () => {
    setRole('employee', 'emp-cache');
    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse('cached'));
    const first = renderHook(() => usePerformance());
    await waitFor(() => expect(first.result.current.data).not.toBeNull());
    expect(apiGetPerformance).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = renderHook(() => usePerformance());
    await waitFor(() => expect(second.result.current.data).not.toBeNull());
    expect((second.result.current.data as unknown as { __tag: string }).__tag).toBe('cached');
    expect(apiGetPerformance).toHaveBeenCalledTimes(1);
  });

  it('cancels superseded tab requests and never renders stale responses', async () => {
    setRole('admin', 'admin-cancel');
    const company = deferred<PerformanceResponse>();
    const team = deferred<PerformanceResponse>();
    let companySignal: AbortSignal | undefined;
    vi.mocked(apiGetPerformance).mockImplementation((query, options) => {
      if (query?.view === 'company') {
        companySignal = options?.signal;
        return company.promise;
      }
      return team.promise;
    });
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(companySignal).toBeDefined());
    expect(companySignal?.aborted).toBe(false);
    act(() => result.current.setTab('team'));
    await waitFor(() => expect(companySignal?.aborted).toBe(true));
    await act(async () => { team.resolve(stubResponse('team-fresh')); });
    await waitFor(() => expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('team-fresh'));
    await act(async () => { company.resolve(stubResponse('company-late')); });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('team-fresh');
  });

  it('keeps stale data visible while revalidating and shows updating state', async () => {
    setRole('employee', 'emp-swr');
    const next = deferred<PerformanceResponse>();
    vi.mocked(apiGetPerformance)
      .mockResolvedValueOnce(stubResponse('old'))
      .mockReturnValueOnce(next.promise);
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('old'));
    act(() => result.current.refresh());
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalledTimes(2));
    expect(result.current.isUpdating).toBe(true);
    expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('old');
    await act(async () => { next.resolve(stubResponse('fresh')); });
    await waitFor(() => expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('fresh'));
    expect(result.current.isUpdating).toBe(false);
  });

  it('never displays another period while the new period is loading', async () => {
    setRole('employee', 'emp-period');
    const lastMonth = deferred<PerformanceResponse>();
    vi.mocked(apiGetPerformance).mockImplementation((query) => {
      if (query?.period === 'last_month') return lastMonth.promise;
      return Promise.resolve(stubResponse('this-month'));
    });
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('this-month'));
    act(() => result.current.setPeriod('last_month'));
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await act(async () => { lastMonth.resolve(stubResponse('last-month')); });
    await waitFor(() => expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('last-month'));
    expect(vi.mocked(apiGetPerformance).mock.calls.some((call) => call[0]?.period === 'last_month')).toBe(true);
  });

  it('serializes campaign and cohort loads without a scorecards request', async () => {
    setRole('admin', 'admin-secondary');
    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse());
    vi.mocked(apiGetCampaigns).mockResolvedValue({ phase4: true, period: {}, domain: 'all', summary: {}, sources: [], campaigns: [], markets: [], org_totals: { contacts: 0, leads: 0, agents: 0, buyers: 0 }, non_additive_markets: true, notes: [] } as never);
    vi.mocked(apiGetCohorts).mockResolvedValue({ phase4: true, period: {}, window_days: 30, allowed_windows: [30, 60, 90], cohort_start_date: '', cohort_end_date: '', observe_until: '', matured: false, immature: true, partially_matured: false, elapsed_days: 0, cohort_immature: true, pending_outcomes: '', domains: {}, totals: { acquired: 0, matured_contacts: 0, immature_contacts: 0, by_domain: {} }, notes: [] } as never);
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(apiGetPerformance).toHaveBeenCalledTimes(1));
    act(() => result.current.setTab('campaigns'));
    await waitFor(() => expect(apiGetCampaigns).toHaveBeenCalledTimes(1));
    expect(apiGetPerformance).toHaveBeenCalledTimes(1);
    act(() => result.current.setTab('cohorts'));
    await waitFor(() => expect(apiGetCohorts).toHaveBeenCalledTimes(1));
    expect(apiGetPerformance).toHaveBeenCalledTimes(1);
  });

  it('separates employee detail cache/signals by period and aborts closed requests', async () => {
    setRole('manager', 'mgr-detail');
    const detailByPeriod = new Map<string, ReturnType<typeof deferred<PerformanceResponse>>>();
    const signalsByPeriod = new Map<string, AbortSignal | undefined>();
    vi.mocked(apiGetPerformance).mockImplementation((query, options) => {
      if (query?.view === 'detail') {
        const period = query.period ?? 'this_month';
        const pending = deferred<PerformanceResponse>();
        detailByPeriod.set(period, pending);
        signalsByPeriod.set(period, options?.signal);
        return pending.promise;
      }
      return Promise.resolve(stubResponse('team'));
    });
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(result.current.data).not.toBeNull());
    act(() => { void result.current.loadOperatorDetail('emp-x'); });
    await waitFor(() => expect(detailByPeriod.has('this_month')).toBe(true));
    const thisMonthSignal = signalsByPeriod.get('this_month');
    act(() => result.current.setPeriod('last_month'));
    expect(thisMonthSignal?.aborted).toBe(true);
    expect(result.current.operatorDetail).toBeNull();
    act(() => { void result.current.loadOperatorDetail('emp-x'); });
    await waitFor(() => expect(detailByPeriod.has('last_month')).toBe(true));
    const lastMonthDeferred = detailByPeriod.get('last_month');
    await act(async () => {
      lastMonthDeferred?.resolve({
        ...stubResponse('detail'),
        people: [],
        my_scorecard: { operator_id: 'emp-x', name: 'Employee X', current_role_labels: [], role_scorecards: {}, metrics: null } as never,
      } as PerformanceResponse);
    });
    await waitFor(() => expect(result.current.operatorDetail?.operator_id).toBe('emp-x'));
    expect(vi.mocked(apiGetPerformance).mock.calls.filter((call) => call[0]?.view === 'detail').length).toBeGreaterThanOrEqual(2);

    let pendingSignal: AbortSignal | undefined;
    act(() => {
      void result.current.loadOperatorDetail('emp-y');
      pendingSignal = signalsByPeriod.get('last_month');
    });
    act(() => result.current.clearOperatorDetail());
    expect(pendingSignal?.aborted).toBe(true);
    expect(result.current.operatorDetail).toBeNull();
  });

  it('aborts closed and period-stale drilldown requests without overwriting state', async () => {
    setRole('admin', 'admin-drill');
    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse());
    const first = deferred<DrilldownResponse>();
    const second = deferred<DrilldownResponse>();
    let firstSignal: AbortSignal | undefined;
    let secondSignal: AbortSignal | undefined;
    vi.mocked(apiGetPerformanceDrilldown)
      .mockImplementationOnce((_metric, _params, options) => {
        firstSignal = options?.signal;
        return first.promise;
      })
      .mockImplementationOnce((_metric, _params, options) => {
        secondSignal = options?.signal;
        return second.promise;
      });
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(result.current.data).not.toBeNull());

    act(() => { void result.current.openDrilldown({ key: 'valid_attempts' } as never); });
    await waitFor(() => expect(firstSignal).toBeDefined());
    act(() => result.current.closeDrilldown());
    expect(firstSignal?.aborted).toBe(true);
    await act(async () => {
      first.resolve({
        metric: 'valid_attempts', label: '', description: '', basis: '',
        period: {} as never, items: [], total: 0, limit: 100, offset: 0, people: [],
      });
    });
    expect(result.current.drilldown).toBeNull();

    act(() => { void result.current.openDrilldown({ key: 'valid_attempts' } as never); });
    await waitFor(() => expect(secondSignal).toBeDefined());
    act(() => result.current.setPeriod('last_month'));
    expect(secondSignal?.aborted).toBe(true);
    await act(async () => {
      second.resolve({
        metric: 'valid_attempts', label: '', description: '', basis: '',
        period: {} as never, items: [], total: 0, limit: 100, offset: 0, people: [],
      });
    });
    expect(result.current.drilldown).toBeNull();
    expect(result.current.drilldownLoading).toBe(false);
  });

  it('reuses the Dashboard scorecards+workload cache for a scorecards-only request', async () => {
    setRole('employee', 'emp-shared');
    const profile = authState.value.profile;
    const scopeKey = performanceScopeKey(profile as never);
    const full = {
      ...stubResponse('dashboard'),
      sections: ['scorecards', 'workload'],
      aggregate: {
        metrics: {
          activity: { valid_attempts: { key: 'valid_attempts', value: 1 } },
          results: { contracts_signed: { key: 'contracts_signed', value: 0 } },
          workload: { overdue_commitments_total: { key: 'overdue_commitments_total', value: 0 } },
        },
        raw_counts: {},
      },
      people: [{
        operator_id: 'emp-shared',
        name: 'Employee',
        current_roles: [],
        current_role_labels: [],
        role_history_coverage: true,
        role_scorecards: {},
        metrics: {
          activity: { valid_attempts: { key: 'valid_attempts', value: 1 } },
          results: { contracts_signed: { key: 'contracts_signed', value: 0 } },
          workload: { overdue_commitments_total: { key: 'overdue_commitments_total', value: 0 } },
        },
        raw_counts: null,
      }],
      my_scorecard: null,
    } as never;
    const dashboardQuery = { period: 'this_month' as const, view: 'detail' as const, sections: 'scorecards,workload', operator_id: 'emp-shared' };
    seedQueryData(
      performanceCacheKey(scopeKey, dashboardQuery),
      full,
      Date.now(),
      () => Promise.resolve(full),
    );
    const exactQuery = { period: 'this_month' as const, view: 'detail' as const, sections: 'scorecards', operator_id: 'emp-shared' };
    const exactKey = performanceCacheKey(scopeKey, exactQuery);
    seedScorecardsFromDashboardCache(scopeKey, exactQuery, exactKey, () => Promise.resolve(full));
    const seeded = getQuerySnapshot<never>(exactKey).data as never as { sections: string[]; aggregate: { metrics: Record<string, unknown> }; people: { metrics: Record<string, unknown> }[] };
    expect(seeded.sections).toEqual(['scorecards']);
    expect(seeded.aggregate.metrics).toHaveProperty('activity');
    expect(seeded.aggregate.metrics).not.toHaveProperty('workload');
    expect(seeded.people[0].metrics).not.toHaveProperty('workload');

    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse('should-not-fetch'));
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(apiGetPerformance).not.toHaveBeenCalled();
    expect((result.current.data as unknown as { aggregate: { metrics: Record<string, unknown> } }).aggregate.metrics).not.toHaveProperty('workload');
  });

  it('reopens cached employee role cards and rebinds them to the current context identity', async () => {
    setRole('manager', 'mgr-reopen');
    const person = { operator_id: 'emp-reopen', name: 'Reopen Employee', role_scorecards: {}, metrics: null };
    vi.mocked(apiGetPerformance).mockImplementation((query) => {
      if (query?.view === 'detail') {
        return Promise.resolve({
          ...stubResponse('detail'),
          people: [person as never],
          my_scorecard: person as never,
        });
      }
      return Promise.resolve(stubResponse('team'));
    });
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(result.current.data).not.toBeNull());
    await act(async () => { await result.current.loadOperatorDetail('emp-reopen'); });
    await waitFor(() => expect(result.current.operatorDetail?.operator_id).toBe('emp-reopen'));
    expect(vi.mocked(apiGetPerformance).mock.calls.filter((call) => call[0]?.view === 'detail')).toHaveLength(1);

    act(() => result.current.clearOperatorDetail());
    expect(result.current.operatorDetail).toBeNull();
    await act(async () => { await result.current.loadOperatorDetail('emp-reopen'); });
    await waitFor(() => expect(result.current.operatorDetail?.operator_id).toBe('emp-reopen'));
    // Cached hit must not make a second detail request and must render.
    expect(vi.mocked(apiGetPerformance).mock.calls.filter((call) => call[0]?.view === 'detail')).toHaveLength(1);
  });

  it('prevents a slower previous employee detail request from overwriting the current selection', async () => {
    setRole('manager', 'mgr-detail-race');
    const pending = new Map<string, ReturnType<typeof deferred<PerformanceResponse>>>();
    const signals = new Map<string, AbortSignal | undefined>();
    vi.mocked(apiGetPerformance).mockImplementation((query, options) => {
      if (query?.view === 'detail') {
        const id = String(query.operator_id);
        const d = deferred<PerformanceResponse>();
        pending.set(id, d);
        signals.set(id, options?.signal);
        return d.promise;
      }
      return Promise.resolve(stubResponse('team'));
    });
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(result.current.data).not.toBeNull());
    act(() => { void result.current.loadOperatorDetail('emp-a'); });
    await waitFor(() => expect(pending.has('emp-a')).toBe(true));
    act(() => { void result.current.loadOperatorDetail('emp-b'); });
    await waitFor(() => expect(pending.has('emp-b')).toBe(true));
    expect(signals.get('emp-a')?.aborted).toBe(true);

    const personB = { operator_id: 'emp-b', name: 'Employee B', role_scorecards: {}, metrics: null };
    const personA = { operator_id: 'emp-a', name: 'Employee A', role_scorecards: {}, metrics: null };
    await act(async () => {
      pending.get('emp-b')?.resolve({ ...stubResponse('detail-b'), people: [personB as never], my_scorecard: personB as never });
    });
    await waitFor(() => expect(result.current.operatorDetail?.operator_id).toBe('emp-b'));
    await act(async () => {
      pending.get('emp-a')?.resolve({ ...stubResponse('detail-a'), people: [personA as never], my_scorecard: personA as never });
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(result.current.operatorDetail?.operator_id).toBe('emp-b');
  });

  it('isolates cached analytics when organization or effective permission scope changes', async () => {
    setRole('employee', 'emp-scope');
    vi.mocked(apiGetPerformance)
      .mockResolvedValueOnce(stubResponse('org-one'))
      .mockResolvedValueOnce(stubResponse('org-two'));
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('org-one'));

    act(() => {
      authState.value = {
        ...authState.value,
        profile: {
          ...(authState.value.profile as never as Record<string, unknown>),
          organization: { id: 'org-2', name: 'Org Two', is_approved: true },
          prospect_dialer_access: true,
        } as never,
      };
    });
    expect(result.current.data).toBeNull();
    await waitFor(() => expect((result.current.data as unknown as { __tag: string })?.__tag).toBe('org-two'));
    expect(apiGetPerformance).toHaveBeenCalledTimes(2);
  });

  it('clears sensitive analytics cache on logout', async () => {
    setRole('admin', 'admin-logout');
    vi.mocked(apiGetPerformance).mockResolvedValue(stubResponse());
    const { result } = renderHook(() => usePerformance());
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(analyticsCacheSize()).toBeGreaterThan(0);
    act(() => removeToken());
    expect(analyticsCacheSize()).toBe(0);
  });
});

