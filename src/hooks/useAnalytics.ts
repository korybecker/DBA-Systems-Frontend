/**
 * frontend/src/hooks/useAnalytics.ts
 *
 * Analytics data loading: fetches all four analytics endpoints in parallel
 * whenever the selected period changes. Every section uses the SAME period —
 * before this, the funnel was fixed at 30 days and sources at 90 days while
 * the header said "Last 90 Days", so the numbers never lined up.
 */

import { useState, useEffect } from 'preact/hooks';
import {
  apiGetAnalyticsActivity,
  apiGetAnalyticsFunnel,
  apiGetAnalyticsSources,
  apiGetAnalyticsOperators,
  type AnalyticsPeriod,
} from '../api/client';

export function useAnalytics() {
  const [period, setPeriod] = useState<AnalyticsPeriod>('monthly');
  const [activity, setActivity] = useState<any | null>(null);
  const [funnel, setFunnel] = useState<any | null>(null);
  const [sources, setSources] = useState<any | null>(null);
  const [operators, setOperators] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fetchAll() {
      setIsLoading(true);
      setError(null);
      try {
        const [activityRes, funnelRes, sourcesRes, operatorsRes] = await Promise.all([
          apiGetAnalyticsActivity(period),
          apiGetAnalyticsFunnel(period),
          apiGetAnalyticsSources(period),
          apiGetAnalyticsOperators(period),
        ]);
        if (!cancelled) {
          setActivity(activityRes);
          setFunnel(funnelRes);
          setSources(sourcesRes);
          setOperators(operatorsRes);
          setIsLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load analytics');
          setIsLoading(false);
        }
      }
    }

    fetchAll();
    return () => {
      cancelled = true;
    };
  }, [period]);

  return {
    period,
    setPeriod,
    activity,
    funnel,
    sources,
    operators,
    error,
    isLoading,
  };
}
