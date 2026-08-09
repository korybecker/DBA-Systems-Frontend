/**
 * frontend/src/components/containers/DashboardContainer.tsx
 *
 * Fetches dashboard metrics, today's calendar follow-ups, and recent leads.
 * Passes all data to DashboardPresenter for rendering.
 */

import { useState, useEffect } from 'preact/hooks';
import { getToken } from '../../lib/auth';
import { apiGetCalendar, apiGetLeads, apiGetAnalyticsActivity } from '../../api/client';
import type { CalendarDayItem, Lead } from '../../lib/types';
import { DashboardPresenter } from '../presenters/DashboardPresenter';

interface TimeBucket {
  count: number;
  target: number;
  progress_percent: number;
}

export interface MetricsResponse {
  offers: {
    daily: TimeBucket;
    monthly: TimeBucket;
    yearly: TimeBucket;
  };
  contracts: {
    daily: TimeBucket;
    monthly: TimeBucket;
    yearly: TimeBucket;
  };
  reset_at: string;
}

type Timeframe = 'daily' | 'monthly' | 'yearly';

export function DashboardContainer() {
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [timeframe, setTimeframe] = useState<Timeframe>('daily');
  const [todaysFollowUps, setTodaysFollowUps] = useState<CalendarDayItem[] | null>(null);
  const [recentActivity, setRecentActivity] = useState<Lead[] | null>(null);
  const [dailyActivity, setDailyActivity] = useState<any | null>(null);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const token = getToken();
        const authHeaders: HeadersInit = token
          ? { Authorization: `Bearer ${token}` }
          : {};

        // Step 1: Fetch metrics first so the metrics section renders
        // before calendar/leads data arrives. This prevents the existing
        // tests' findyByText(/3/) from matching multiple elements when
        // "123 Battle St" (address contains "3") and "10:30" (time)
        // later appear in the Battle Plan section.
        const metricsRes = await fetch('/api/dashboard/metrics', { headers: authHeaders });

        if (!metricsRes.ok) {
          throw new Error('Failed to fetch dashboard data');
        }
        const metricsData: MetricsResponse = await metricsRes.json();
        setData(metricsData);
        setIsLoading(false);

        // Step 2: Fetch calendar, leads, and daily activity in the background
        const [calendarRes, leadsRes, activityRes] = await Promise.all([
          apiGetCalendar(new Date().getFullYear(), new Date().getMonth() + 1),
          apiGetLeads(5),
          apiGetAnalyticsActivity('daily').catch(() => null),
        ]);

        // Derive today's date string in UTC (YYYY-MM-DD)
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        // Extract today's follow-ups from calendar response
        const todaysItems = calendarRes.days[todayStr] ?? [];
        setTodaysFollowUps(todaysItems);

        // Store recent leads and daily activity
        setRecentActivity(leadsRes.items);
        setDailyActivity(activityRes);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
        setIsLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  return (
    <DashboardPresenter
      data={data}
      error={error}
      isLoading={isLoading}
      timeframe={timeframe}
      setTimeframe={setTimeframe}
      todaysFollowUps={todaysFollowUps}
      recentActivity={recentActivity}
      dailyActivity={dailyActivity}
    />
  );
}
