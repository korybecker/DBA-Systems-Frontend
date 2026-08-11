/**
 * frontend/src/hooks/useTeamLeaderboard.ts
 *
 * Team-performance leaderboard widget state (Dashboard).
 * Fetches GET /api/analytics/team?days=N for admin/manager roles only —
 * the backend enforces the same gate (require_manager_or_admin), this just
 * skips the request for employees.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { apiGetTeamMetrics, type TeamMetricsResponse } from '../api/client';
import { canViewTeamMetrics } from '../lib/auth';

export const TEAM_DAYS_OPTIONS = [
  { value: 7, label: '7d' },
  { value: 30, label: '30d' },
  { value: 90, label: '90d' },
] as const;

export function useTeamLeaderboard() {
  const [data, setData] = useState<TeamMetricsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [days, setDays] = useState<number>(30);

  const load = useCallback(async () => {
    // Employees never see the endpoint; keep the widget inert rather than
    // firing a request the backend would reject with 403.
    if (!canViewTeamMetrics.value) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiGetTeamMetrics(days);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team performance.');
      setData(null);
    } finally {
      setIsLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    data,
    error,
    isLoading,
    days,
    setDays,
  };
}
