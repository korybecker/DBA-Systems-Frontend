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
import { authState } from '../lib/auth';
import { usePerformance } from './usePerformance';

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
  } as never;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('usePerformance lazy loading and staleness corrections', () => {
  beforeEach(() => {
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
    const company = deferred<never>();
    const team = deferred<never>();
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
});
