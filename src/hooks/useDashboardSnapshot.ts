/**
 * frontend/src/hooks/useDashboardSnapshot.ts
 *
 * Dashboard snapshot loader for Phase 4: canonical personal/team scorecard
 * (shared cache with Performance & Analytics) plus today's calendar reminders
 * and recent leads loaded independently so calendar/recent activity never
 * depend on analytics success.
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
import { trainingContextActive } from '../lib/academy';
import { markQueryStale } from '../lib/analyticsQueryCache';
import type { CalendarDayItem, Lead } from '../lib/types';
import {
  performanceCacheKey,
  performanceScopeKey,
  PERFORMANCE_CACHE_TTL_MS,
} from '../lib/performanceQueries';
import { useCachedQuery } from './useCachedQuery';

export function useDashboardSnapshot() {
  const profile = authState.value.profile;
  const authenticated = authState.value.isAuthenticated && Boolean(profile);
  const scopeKey = performanceScopeKey(profile as never, {
    trainingContext: trainingContextActive.value,
  });
  const selfId = profile?.id;
  const role = profile?.role;
  const [period, setPeriod] = useState<PerformancePeriod>('this_month');
  const [todaysFollowUps, setTodaysFollowUps] = useState<CalendarDayItem[]>([]);
  const [recentActivity, setRecentActivity] = useState<Lead[]>([]);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  // Dashboard only needs scorecards + workload (never cohorts/campaigns or
  // full role-card payloads for every employee). The same cache key/response
  // is shared with Performance & Analytics for equivalent requests.
  const query = role === 'employee' || !role
    ? { period, view: 'detail' as const, sections: 'scorecards,workload', operator_id: selfId }
    : { period, view: 'team' as const, sections: 'scorecards,workload' };
  const key = authenticated ? performanceCacheKey(scopeKey, query) : null;

  // Explicit Refresh invalidates the active analytics cache entry even within
  // the TTL, so the stale-while-revalidate effect actually re-fetches it.
  const refresh = useCallback(() => {
    if (key) markQueryStale(key);
    setReloadToken((n) => n + 1);
  }, [key]);

  // Calendar reminders and recent leads are independent of analytics success.
  useEffect(() => {
    let cancelled = false;
    const now = new Date();
    setCalendarError(null);
    if (!authenticated) {
      setTodaysFollowUps([]);
      setRecentActivity([]);
      return;
    }
    apiGetCalendar(now.getFullYear(), now.getMonth() + 1)
      .then((calendarRes) => {
        if (cancelled) return;
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        setTodaysFollowUps(calendarRes.days[todayStr] ?? []);
      })
      .catch((err) => {
        if (!cancelled) {
          setTodaysFollowUps([]);
          setCalendarError(err instanceof Error ? err.message : null);
        }
      });
    apiGetLeads(5)
      .then((leadsRes) => { if (!cancelled) setRecentActivity(leadsRes.items); })
      .catch(() => { if (!cancelled) setRecentActivity([]); });
    return () => { cancelled = true; };
  }, [reloadToken, authenticated]);

  const perf = useCachedQuery<PerformanceResponse>(
    key,
    (signal) => apiGetPerformance(query, { signal }),
    { ttlMs: PERFORMANCE_CACHE_TTL_MS, refreshToken: reloadToken },
  );

  const performance = perf.data;
  const isLoading = perf.isFetching && !perf.data;
  const error = perf.error || calendarError;

  return {
    period,
    setPeriod,
    performance,
    todaysFollowUps,
    recentActivity,
    isLoading,
    isUpdating: perf.isFetching && Boolean(perf.data),
    error,
    refresh,
  };
}
