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
      let metricsError: unknown = null;
      // Step 1: metrics resolve first (staged fetch contract). A metrics
      // failure must never block calendar reminders or recent activity.
      try {
        const metricsData = await apiGetDashboardMetrics();
        if (cancelled) return;
        setData(metricsData);
      } catch (err) {
        metricsError = err;
      } finally {
        if (!cancelled) setIsLoading(false);
      }

      // Step 2: calendar, leads, and activity are loaded independently.
      const [calendarRes, leadsRes, dailyAct, monthlyAct, yearlyAct] = await Promise.all([
        apiGetCalendar(new Date().getFullYear(), new Date().getMonth() + 1).catch(() => null),
        apiGetLeads(5).catch(() => null),
        apiGetAnalyticsActivity('daily').catch(() => null),
        apiGetAnalyticsActivity('monthly').catch(() => null),
        apiGetAnalyticsActivity('yearly').catch(() => null),
      ]);
      if (cancelled) return;
      if (calendarRes) {
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        setTodaysFollowUps(calendarRes.days[todayStr] ?? []);
      } else {
        setTodaysFollowUps([]);
      }
      setRecentActivity(leadsRes ? leadsRes.items : []);
      setActivityByPeriod({ daily: dailyAct, monthly: monthlyAct, yearly: yearlyAct });
      if (metricsError) {
        setError(metricsError instanceof Error ? metricsError.message : 'An error occurred');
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
