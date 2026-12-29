/**
 * frontend/src/hooks/useDashboard.test.tsx
 *
 * Dashboard data-loading contract:
 *   1. metrics resolve first (staged fetch), then calendar/leads/activity;
 *   2. daily, monthly, and yearly activity are fetched once each;
 *   3. the exposed `activity` follows `timeframe` without another API call.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/preact';

import type { AnalyticsActivityResponse, MetricsResponse } from '../api/client';

vi.mock('../api/client', () => ({
  apiGetDashboardMetrics: vi.fn(),
  apiGetCalendar: vi.fn(),
  apiGetLeads: vi.fn(),
  apiGetAnalyticsActivity: vi.fn(),
}));

import {
  apiGetAnalyticsActivity,
  apiGetCalendar,
  apiGetDashboardMetrics,
  apiGetLeads,
} from '../api/client';
import { useDashboard } from './useDashboard';

const METRICS: MetricsResponse = {
  offers: {
    daily: { count: 0, target: 1, progress_percent: 0 },
    monthly: { count: 0, target: 1, progress_percent: 0 },
    yearly: { count: 0, target: 1, progress_percent: 0 },
  },
  contracts: {
    daily: { count: 0, target: 1, progress_percent: 0 },
    monthly: { count: 0, target: 1, progress_percent: 0 },
    yearly: { count: 0, target: 1, progress_percent: 0 },
  },
  reset_at: '2026-10-19T00:00:00Z',
};

function activity(period: 'daily' | 'monthly' | 'yearly', dials: number): AnalyticsActivityResponse {
  return {
    period,
    period_start: '2026-01-01T00:00:00Z',
    period_end: '2026-10-18T15:00:00Z',
    calls: {
      total_dials: dials,
      prospect_dials: dials,
      agent_dials: 0,
      conversations: 0,
      contact_rate: 0,
      avg_conversation_seconds: 0,
      inbound_calls: 0,
      missed_inbound: 0,
      vm_drops: 0,
    },
    offers: {
      offers_submitted: 0,
      drafts_sent: 0,
      offers_sent: 0,
      contracts_signed: 0,
    },
    sourcing: {
      agents_scraped: 0,
      prospects_imported: 0,
      sms_sent: 0,
      sms_failed: 0,
    },
    scheduling: {
      followups_scheduled: 0,
      followups_completed: 0,
      followups_overdue: 0,
    },
  };
}

const DAILY = activity('daily', 1);
const MONTHLY = activity('monthly', 2);
const YEARLY = activity('yearly', 3);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function renderDashboardHook() {
  const ref: { current: ReturnType<typeof useDashboard> | null } = { current: null };
  function Harness() {
    ref.current = useDashboard();
    return null;
  }
  render(<Harness />);
  return ref;
}

beforeEach(() => {
  vi.mocked(apiGetDashboardMetrics).mockReset();
  vi.mocked(apiGetCalendar).mockReset();
  vi.mocked(apiGetLeads).mockReset();
  vi.mocked(apiGetAnalyticsActivity).mockReset();

  vi.mocked(apiGetCalendar).mockResolvedValue({
    year: 2026,
    month: 10,
    days: {},
    total_count: 0,
    day_counts: {},
  });
  vi.mocked(apiGetLeads).mockResolvedValue({ items: [], total: 0, page: 1, per_page: 5, pages: 0 });
  vi.mocked(apiGetAnalyticsActivity).mockImplementation(async (period) => {
    if (period === 'yearly') return YEARLY;
    if (period === 'monthly') return MONTHLY;
    return DAILY;
  });
});

describe('useDashboard', () => {
  it('fetches daily, monthly, and yearly activity and selects by timeframe', async () => {
    vi.mocked(apiGetDashboardMetrics).mockResolvedValue(METRICS);
    const hook = renderDashboardHook();

    await waitFor(() => expect(hook.current?.activity).toEqual(DAILY));

    expect(apiGetAnalyticsActivity).toHaveBeenCalledTimes(3);
    expect(apiGetAnalyticsActivity).toHaveBeenCalledWith('daily');
    expect(apiGetAnalyticsActivity).toHaveBeenCalledWith('monthly');
    expect(apiGetAnalyticsActivity).toHaveBeenCalledWith('yearly');

    act(() => hook.current!.setTimeframe('yearly'));

    expect(hook.current!.activity).toEqual(YEARLY);
    expect(apiGetAnalyticsActivity).toHaveBeenCalledTimes(3);
  });

  it('keeps the staged fetch contract: metrics resolve before activity loads', async () => {
    const metricsDeferred = deferred<MetricsResponse>();
    vi.mocked(apiGetDashboardMetrics).mockReturnValue(metricsDeferred.promise);
    renderDashboardHook();

    await waitFor(() => expect(apiGetDashboardMetrics).toHaveBeenCalledTimes(1));
    expect(apiGetAnalyticsActivity).not.toHaveBeenCalled();
    expect(apiGetCalendar).not.toHaveBeenCalled();

    await act(async () => {
      metricsDeferred.resolve(METRICS);
      await metricsDeferred.promise;
    });

    await waitFor(() => expect(apiGetAnalyticsActivity).toHaveBeenCalledTimes(3));
    expect(apiGetCalendar).toHaveBeenCalledTimes(1);
  });

  it('loads calendar reminders and recent leads even when analytics metrics fail', async () => {
    vi.mocked(apiGetDashboardMetrics).mockRejectedValue(new Error('analytics unavailable'));
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const reminder = {
      id: 'evt-reminder', event_time: now.toISOString(), status: 'Pending',
      event_purpose: 'appointment', notes: 'Call seller',
    } as unknown as import('../lib/types').CalendarDayItem;
    vi.mocked(apiGetCalendar).mockResolvedValue({
      year: now.getFullYear(), month: now.getMonth() + 1,
      days: { [todayStr]: [reminder] }, total_count: 1, day_counts: { [todayStr]: 1 },
    });
    vi.mocked(apiGetLeads).mockResolvedValue({
      items: [{ id: 'lead-1', address: '123 Main St' } as unknown as import('../lib/types').Lead],
      total: 1, page: 1, per_page: 5, pages: 1,
    });
    const hook = renderDashboardHook();
    await waitFor(() => expect(hook.current?.recentActivity?.length).toBe(1));
    expect(hook.current?.todaysFollowUps?.length).toBe(1);
    expect(hook.current?.data).toBeNull();
    expect(hook.current?.error).toContain('analytics unavailable');
  });
});
