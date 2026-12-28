/**
 * frontend/src/hooks/usePerformance.ts
 *
 * Phase 4 lazy, scoped performance analytics hook.
 *
 * - Renders route shell immediately; only the active tab's canonical sections
 *   are requested (personal/detail, team, company, relationships, workload,
 *   data quality, campaigns, cohorts).
 * - Per-query in-memory freshness cache + in-flight de-duplication, with
 *   request-sequence cancellation so rapid tab/period/scope changes cannot
 *   render stale responses.
 * - Employee/manager/admin authorization is always enforced by the backend;
 *   the client only decides which views to request.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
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
  type PerformancePerson,
  type DrilldownResponse,
  type CampaignsResponse,
  type CohortsResponse,
  type MetricValue,
  type PerformanceQuery,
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

const CACHE_TTL_MS = 30_000;

export function defaultTabForRole(role: string | undefined | null): PerformanceTab {
  if (role === 'admin') return 'company';
  if (role === 'manager') return 'team';
  return 'personal';
}

export function usePerformance() {
  const profile = authState.value.profile;
  const isAdmin = profile?.role === 'admin';
  const isManager = profile?.role === 'manager';
  const selfId = profile?.id ?? '';

  const [period, setPeriod] = useState<PerformancePeriod>('this_month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [tab, setTabState] = useState<PerformanceTab>(() => defaultTabForRole(profile?.role));
  const [data, setData] = useState<PerformanceResponse | null>(null);
  const [operatorDetail, setOperatorDetail] = useState<PerformancePerson | null>(null);
  const [operatorDetailLoading, setOperatorDetailLoading] = useState(false);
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

  const tabTouchedRef = useRef(false);
  const requestSeqRef = useRef(0);
  const detailSeqRef = useRef(0);
  const secondarySeqRef = useRef(0);
  const cacheRef = useRef(new Map<string, { data: PerformanceResponse; at: number }>());
  const inflightRef = useRef(new Map<string, Promise<PerformanceResponse>>());
  const detailCacheRef = useRef(new Map<string, { person: PerformancePerson; at: number }>());

  useEffect(() => {
    if (!tabTouchedRef.current) {
      setTabState(defaultTabForRole(profile?.role));
    }
  }, [profile?.role]);

  const refresh = useCallback(() => {
    cacheRef.current.clear();
    detailCacheRef.current.clear();
    setReloadToken((n) => n + 1);
  }, []);

  const setTab = useCallback((next: PerformanceTab) => {
    tabTouchedRef.current = true;
    setOperatorDetail(null);
    setError(null);
    setTabState(next);
  }, []);

  // Registry is static metadata; load once.
  useEffect(() => {
    let cancelled = false;
    apiGetAnalyticsRegistry()
      .then((res) => { if (!cancelled) setRegistry(res); })
      .catch(() => { /* tooltips fall back gracefully */ });
    return () => { cancelled = true; };
  }, []);

  const customInvalid = period === 'custom' && (!startDate || !endDate);

  const queryForTab = useCallback((activeTab: PerformanceTab): PerformanceQuery => {
    const base = {
      period,
      start_date: period === 'custom' ? startDate : undefined,
      end_date: period === 'custom' ? endDate : undefined,
    };
    if (activeTab === 'personal') {
      return { ...base, view: 'detail', sections: 'scorecards', operator_id: selfId || undefined };
    }
    if (activeTab === 'team') {
      return { ...base, view: 'team', sections: 'scorecards' };
    }
    if (activeTab === 'company') {
      return { ...base, view: 'company', sections: 'scorecards' };
    }
    if (activeTab === 'acquisition' || activeTab === 'dispositions') {
      return { ...base, view: isAdmin ? 'company' : 'team', sections: 'scorecards' };
    }
    if (activeTab === 'relationships') {
      return { ...base, view: 'team', sections: 'relationships' };
    }
    if (activeTab === 'workload') {
      return { ...base, view: 'team', sections: 'workload,relationships' };
    }
    if (activeTab === 'data_quality') {
      return { ...base, view: isAdmin ? 'company' : 'team', sections: 'data_quality' };
    }
    // campaigns/cohorts use dedicated endpoints below; keep a light response
    // for shared aggregate cards if needed by those tabs.
    return { ...base, view: isAdmin ? 'company' : 'team', sections: 'scorecards' };
  }, [period, startDate, endDate, selfId, isAdmin]);

  const queryKey = useCallback((q: PerformanceQuery) => JSON.stringify([
    q.period, q.start_date, q.end_date, q.operator_id ?? '', q.view ?? 'full', q.sections ?? '',
  ]), []);

  useEffect(() => {
    if (customInvalid) {
      setError('Choose both a start and end date for the custom range.');
      setIsLoading(false);
      return;
    }
    const query = queryForTab(tab);
    const key = `${queryKey(query)}|${reloadToken}`;
    const cache = cacheRef.current;
    const cached = cache.get(key);
    const seq = ++requestSeqRef.current;
    setError(null);

    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      setData(cached.data);
      setIsLoading(false);
      // Keep operator detail in sync only for detail/team views; clear stale.
      if (tab === 'personal' || tab === 'company') {
        setOperatorDetail(null);
      }
      return;
    }

    setData(null);
    setIsLoading(true);
    let promise = inflightRef.current.get(key);
    if (!promise) {
      promise = apiGetPerformance(query);
      inflightRef.current.set(key, promise);
      promise.finally(() => { inflightRef.current.delete(key); }).catch(() => {});
    }
    promise
      .then((res) => {
        cache.set(key, { data: res, at: Date.now() });
        if (seq !== requestSeqRef.current) return; // stale response ignored
        setData(res);
        setIsLoading(false);
        if (tab === 'personal' || tab === 'company') {
          setOperatorDetail(null);
        }
      })
      .catch((err) => {
        if (seq !== requestSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Could not load performance data.');
        setIsLoading(false);
      });
  }, [tab, period, startDate, endDate, reloadToken, customInvalid, queryForTab, queryKey]);

  // Admin secondary tabs (campaign/source/market and cohort effectiveness).
  useEffect(() => {
    if (!isAdmin || (tab !== 'campaigns' && tab !== 'cohorts')) return;
    if (customInvalid) return;
    let cancelled = false;
    const seq = ++secondarySeqRef.current;
    setLoadingSecondary(true);
    setError(null);
    const request = tab === 'campaigns'
      ? apiGetCampaigns({
          period,
          start_date: period === 'custom' ? startDate : undefined,
          end_date: period === 'custom' ? endDate : undefined,
          domain: campaignDomain,
        }).then((res) => { if (!cancelled && seq === secondarySeqRef.current) setCampaigns(res); })
      : apiGetCohorts({
          period,
          start_date: period === 'custom' ? startDate : undefined,
          end_date: period === 'custom' ? endDate : undefined,
          window_days: cohortWindow,
        }).then((res) => { if (!cancelled && seq === secondarySeqRef.current) setCohorts(res); });
    request
      .catch((err) => {
        if (!cancelled && seq === secondarySeqRef.current) {
          setError(err instanceof Error ? err.message : 'Could not load effectiveness data.');
        }
      })
      .finally(() => {
        if (!cancelled && seq === secondarySeqRef.current) setLoadingSecondary(false);
      });
    return () => { cancelled = true; };
  }, [isAdmin, tab, period, startDate, endDate, campaignDomain, cohortWindow, reloadToken, customInvalid]);

  const loadOperatorDetail = useCallback(async (operatorId: string) => {
    const cached = detailCacheRef.current.get(operatorId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      setOperatorDetail(cached.person);
      return;
    }
    const seq = ++detailSeqRef.current;
    setOperatorDetailLoading(true);
    setError(null);
    try {
      const res = await apiGetPerformance({
        period,
        start_date: period === 'custom' ? startDate : undefined,
        end_date: period === 'custom' ? endDate : undefined,
        view: 'detail',
        sections: 'scorecards',
        operator_id: operatorId,
      });
      if (seq !== detailSeqRef.current) return; // stale detail ignored
      const person = res.my_scorecard ?? res.people[0] ?? null;
      if (person) {
        detailCacheRef.current.set(operatorId, { person, at: Date.now() });
      }
      setOperatorDetail(person);
    } catch (err) {
      if (seq === detailSeqRef.current) {
        setError(err instanceof Error ? err.message : 'Could not load employee role scorecards.');
      }
    } finally {
      if (seq === detailSeqRef.current) setOperatorDetailLoading(false);
    }
  }, [period, startDate, endDate]);

  const clearOperatorDetail = useCallback(() => {
    detailSeqRef.current += 1;
    setOperatorDetail(null);
    setOperatorDetailLoading(false);
  }, []);

  const openDrilldown = useCallback(async (metric: MetricValue, operatorId?: string) => {
    const seq = ++detailSeqRef.current; // invalidate any in-flight detail? use separate drill seq
    setDrilldownLoading(true);
    try {
      const res = await apiGetPerformanceDrilldown(metric.key, {
        period,
        start_date: period === 'custom' ? startDate : undefined,
        end_date: period === 'custom' ? endDate : undefined,
        operator_id: operatorId || (tab === 'personal' ? selfId : undefined),
      });
      if (seq === detailSeqRef.current) setDrilldown(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load drilldown evidence.');
    } finally {
      setDrilldownLoading(false);
    }
  }, [period, startDate, endDate, tab, selfId]);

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
      cacheRef.current.clear();
      detailCacheRef.current.clear();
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
    tab,
    setTab,
    data,
    operatorDetail,
    operatorDetailLoading,
    loadOperatorDetail,
    clearOperatorDetail,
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
