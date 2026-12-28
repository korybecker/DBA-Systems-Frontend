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
import { authState } from '../lib/auth';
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

  // Calendar reminders and recent leads are independent of analytics success.
  useEffect(() => {
    let cancelled = false;
    const now = new Date();
    apiGetCalendar(now.getFullYear(), now.getMonth() + 1)
      .then((calendarRes) => {
        if (cancelled) return;
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        setTodaysFollowUps(calendarRes.days[todayStr] ?? []);
      })
      .catch(() => { if (!cancelled) setTodaysFollowUps([]); });
    apiGetLeads(5)
      .then((leadsRes) => { if (!cancelled) setRecentActivity(leadsRes.items); })
      .catch(() => { if (!cancelled) setRecentActivity([]); });
    return () => { cancelled = true; };
  }, [reloadToken]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    const profile = authState.value.profile;
    const selfId = profile?.id;
    const role = profile?.role;
    // Dashboard only needs scorecards + workload (never cohorts/campaigns or
    // full role-card payloads for every employee).
    const query = role === 'employee' || !role
      ? { period, view: 'detail' as const, sections: 'scorecards,workload', operator_id: selfId }
      : { period, view: 'team' as const, sections: 'scorecards,workload' };
    apiGetPerformance(query)
      .then((perf) => {
        if (cancelled) return;
        setPerformance(perf);
        setIsLoading(false);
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
