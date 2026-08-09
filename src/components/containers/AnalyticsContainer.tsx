/**
 * frontend/src/components/containers/AnalyticsContainer.tsx
 *
 * Fetches all four analytics endpoints in parallel and passes the results
 * to AnalyticsPresenter. Owns period/window state.
 */

import { useState, useEffect } from 'preact/hooks';
import {
  apiGetAnalyticsActivity,
  apiGetAnalyticsFunnel,
  apiGetAnalyticsSources,
  apiGetAnalyticsOperators,
  type AnalyticsPeriod,
} from '../../api/client';
import { AnalyticsPresenter } from '../presenters/AnalyticsPresenter';

export function AnalyticsContainer() {
  const [period, setPeriod] = useState<AnalyticsPeriod>('daily');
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
          apiGetAnalyticsFunnel(30),
          apiGetAnalyticsSources(90),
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
    return () => { cancelled = true; };
  }, [period]);

  return (
    <AnalyticsPresenter
      period={period}
      setPeriod={setPeriod}
      activity={activity}
      funnel={funnel}
      sources={sources}
      operators={operators}
      error={error}
      isLoading={isLoading}
    />
  );
}
