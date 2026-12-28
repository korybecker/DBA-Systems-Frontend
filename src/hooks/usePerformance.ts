/**
 * frontend/src/hooks/usePerformance.ts
 *
 * Phase 4 performance analytics data hook: canonical role-scoped scorecards,
 * drilldown evidence, campaign/source/market effectiveness, cohorts, and admin
 * analytics settings. All HTTP goes through api/client.ts; the backend enforces
 * employee self / manager direct-report / admin organization scopes.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { authState } from '../lib/auth';
import {
  apiGetPerformance,
  apiGetAnalyticsRegistry,
  apiGetPerformanceDrilldown,
  apiGetCampaigns,
  apiGetCohorts,
  apiUpdateAnalyticsSettings,
  type PerformancePeriod,
  type PerformanceResponse,
  type DrilldownResponse,
  type CampaignsResponse,
  type CohortsResponse,
  type MetricValue,
} from '../api/client';

export type PerformanceTab =
  | 'personal'
  | 'team'
  | 'company'
  | 'acquisition'
  | 'dispositions'
  | 'campaigns'
  | 'cohorts'
  | 'relationships'
  | 'workload'
  | 'data_quality';

export type RegistryResponse = Awaited<ReturnType<typeof apiGetAnalyticsRegistry>>;

export function usePerformance() {
  const profile = authState.value.profile;
  const isAdmin = profile?.role === 'admin';
  const isManager = profile?.role === 'manager';

  const [period, setPeriod] = useState<PerformancePeriod>('this_month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedOperatorId, setSelectedOperatorId] = useState('');
  const [tab, setTab] = useState<PerformanceTab>('personal');
  const [data, setData] = useState<PerformanceResponse | null>(null);
  const [registry, setRegistry] = useState<RegistryResponse | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignsResponse | null>(null);
  const [cohorts, setCohorts] = useState<CohortsResponse | null>(null);
  const [cohortWindow, setCohortWindow] = useState<number>(30);
  const [campaignDomain, setCampaignDomain] = useState<'all' | 'lead' | 'agent' | 'buyer'>('all');
  const [drilldown, setDrilldown] = useState<DrilldownResponse | null>(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingSecondary, setLoadingSecondary] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  // Registry is static metadata; load once.
  useEffect(() => {
    let cancelled = false;
    apiGetAnalyticsRegistry()
      .then((res) => { if (!cancelled) setRegistry(res); })
      .catch(() => { /* registry tooltips fall back gracefully */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const customInvalid = period === 'custom' && (!startDate || !endDate);
    if (customInvalid) {
      setError('Choose both a start and end date for the custom range.');
      setIsLoading(false);
      return () => { cancelled = true; };
    }
    setIsLoading(true);
    setError(null);
    apiGetPerformance({
      period,
      start_date: period === 'custom' ? startDate : undefined,
      end_date: period === 'custom' ? endDate : undefined,
    })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setIsLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load performance data.');
        setIsLoading(false);
      });
    return () => { cancelled = true; };
  }, [period, startDate, endDate, selectedOperatorId, reloadToken]);

  // Admin secondary tabs (campaign/source/market and cohort effectiveness).
  useEffect(() => {
    if (!isAdmin || (tab !== 'campaigns' && tab !== 'cohorts')) return;
    const customInvalid = period === 'custom' && (!startDate || !endDate);
    if (customInvalid) return;
    let cancelled = false;
    setLoadingSecondary(true);
    const request = tab === 'campaigns'
      ? apiGetCampaigns({
          period,
          start_date: period === 'custom' ? startDate : undefined,
          end_date: period === 'custom' ? endDate : undefined,
          domain: campaignDomain,
        }).then((res) => { if (!cancelled) setCampaigns(res); })
      : apiGetCohorts({
          period,
          start_date: period === 'custom' ? startDate : undefined,
          end_date: period === 'custom' ? endDate : undefined,
          window_days: cohortWindow,
        }).then((res) => { if (!cancelled) setCohorts(res); });
    request
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load effectiveness data.');
      })
      .finally(() => { if (!cancelled) setLoadingSecondary(false); });
    return () => { cancelled = true; };
  }, [isAdmin, tab, period, startDate, endDate, campaignDomain, cohortWindow, reloadToken]);

  const openDrilldown = useCallback(async (metric: MetricValue, operatorId?: string) => {
    setDrilldownLoading(true);
    try {
      const res = await apiGetPerformanceDrilldown(metric.key, {
        period,
        start_date: period === 'custom' ? startDate : undefined,
        end_date: period === 'custom' ? endDate : undefined,
        operator_id: operatorId || selectedOperatorId || undefined,
      });
      setDrilldown(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load drilldown evidence.');
    } finally {
      setDrilldownLoading(false);
    }
  }, [period, startDate, endDate, selectedOperatorId]);

  const closeDrilldown = useCallback(() => setDrilldown(null), []);

  const saveSettings = useCallback(async (payload: {
    timezone?: string;
    ranking_thresholds?: Record<string, number>;
    workload_thresholds?: Record<string, number>;
    cohort_windows?: number[];
  }) => {
    setSettingsSaving(true);
    try {
      await apiUpdateAnalyticsSettings({
        timezone: payload.timezone,
        ranking_thresholds: payload.ranking_thresholds,
        workload_thresholds: payload.workload_thresholds,
        cohort_windows: payload.cohort_windows,
      });
      setReloadToken((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update analytics settings.');
    } finally {
      setSettingsSaving(false);
    }
  }, []);

  return {
    isAdmin,
    isManager,
    role: profile?.role ?? 'employee',
    period,
    setPeriod,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    selectedOperatorId,
    setSelectedOperatorId,
    tab,
    setTab,
    data,
    registry,
    campaigns,
    cohorts,
    cohortWindow,
    setCohortWindow,
    campaignDomain,
    setCampaignDomain,
    drilldown,
    drilldownLoading,
    openDrilldown,
    closeDrilldown,
    saveSettings,
    settingsSaving,
    error,
    isLoading,
    loadingSecondary,
    refresh,
  };
}
