/**
 * frontend/src/hooks/useDashboardSnapshot.ts
 *
 * Dashboard snapshot loader for Phase 4: canonical personal scorecard (first)
 * then today's calendar reminders and recent leads in the background, plus
 * optional scoped team/organization aggregate. Replaces the legacy static
 * target dashboard widgets while keeping the Battle Plan reminders.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  apiGetPerformance,
  apiGetCalendar,
  apiGetLeads,
  type PerformancePeriod,
  type PerformanceResponse,
} from '../api/client';
import type { CalendarDayItem, Lead } from '../lib/types';

export function useDashboardSnapshot() {
  const [period, setPeriod] = useState<PerformancePeriod>('this_month');
  const [performance, setPerformance] = useState<PerformanceResponse | null>(null);
  const [todaysFollowUps, setTodaysFollowUps] = useState<CalendarDayItem[]>([]);
  const [recentActivity, setRecentActivity] = useState<Lead[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    apiGetPerformance({ period })
      .then(async (perf) => {
        if (cancelled) return;
        setPerformance(perf);
        setIsLoading(false);
        try {
          const [calendarRes, leadsRes] = await Promise.all([
            apiGetCalendar(new Date().getFullYear(), new Date().getMonth() + 1),
            apiGetLeads(5),
          ]);
          if (cancelled) return;
          const now = new Date();
          const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          setTodaysFollowUps(calendarRes.days[todayStr] ?? []);
          setRecentActivity(leadsRes.items);
        } catch {
          if (!cancelled) {
            setTodaysFollowUps([]);
            setRecentActivity([]);
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load the dashboard.');
        setIsLoading(false);
      });
    return () => { cancelled = true; };
  }, [period, reloadToken]);

  return {
    period,
    setPeriod,
    performance,
    todaysFollowUps,
    recentActivity,
    isLoading,
    error,
    refresh,
  };
}
