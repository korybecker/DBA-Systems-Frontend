/**
 * frontend/src/hooks/useDashboard.ts
 *
 * Dashboard data loading: KPI metrics first (so the metrics section renders
 * before calendar/leads arrive), then today's follow-ups, recent activity,
 * and daily/monthly/yearly analytics in the background.
 */

import { useState, useEffect } from 'preact/hooks';
import {
  apiGetDashboardMetrics,
  apiGetCalendar,
  apiGetLeads,
  apiGetAnalyticsActivity,
  type AnalyticsActivityResponse,
  type MetricsResponse,
} from '../api/client';
import type { CalendarDayItem, Lead } from '../lib/types';

export type Timeframe = 'daily' | 'monthly' | 'yearly';

export function useDashboard() {
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [timeframe, setTimeframe] = useState<Timeframe>('daily');
  const [todaysFollowUps, setTodaysFollowUps] = useState<CalendarDayItem[] | null>(null);
  const [recentActivity, setRecentActivity] = useState<Lead[] | null>(null);
  const [activityByPeriod, setActivityByPeriod] = useState<
    Record<Timeframe, AnalyticsActivityResponse | null>
  >({ daily: null, monthly: null, yearly: null });

  useEffect(() => {
    let cancelled = false;

    const fetchDashboardData = async () => {
      try {
        // Step 1: Fetch metrics first so the metrics section renders
        // before calendar/leads data arrives. This prevents the existing
        // tests' findyByText(/3/) from matching multiple elements when
        // "123 Battle St" (address contains "3") and "10:30" (time)
        // later appear in the Battle Plan section.
        const metricsData = await apiGetDashboardMetrics();
        if (cancelled) return;
        setData(metricsData);
        setIsLoading(false);

        // Step 2: Fetch calendar, leads, and one activity response per
        // dashboard timeframe in the background. The buckets are cached so
        // switching the timeframe buttons only re-selects state.
        const [calendarRes, leadsRes, dailyAct, monthlyAct, yearlyAct] = await Promise.all([
          apiGetCalendar(new Date().getFullYear(), new Date().getMonth() + 1),
          apiGetLeads(5),
          apiGetAnalyticsActivity('daily').catch(() => null),
          apiGetAnalyticsActivity('monthly').catch(() => null),
          apiGetAnalyticsActivity('yearly').catch(() => null),
        ]);
        if (cancelled) return;

        // Derive today's date string in UTC (YYYY-MM-DD)
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        // Extract today's follow-ups from calendar response
        const todaysItems = calendarRes.days[todayStr] ?? [];
        setTodaysFollowUps(todaysItems);

        // Store recent leads and the per-timeframe activity buckets
        setRecentActivity(leadsRes.items);
        setActivityByPeriod({ daily: dailyAct, monthly: monthlyAct, yearly: yearlyAct });
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'An error occurred');
          setIsLoading(false);
        }
      }
    };

    fetchDashboardData();
    return () => {
      cancelled = true;
    };
  }, []);

  const activity = activityByPeriod[timeframe];

  return {
    data,
    error,
    isLoading,
    timeframe,
    setTimeframe,
    todaysFollowUps,
    recentActivity,
    activity,
  };
}
