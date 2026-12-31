/**
 * frontend/src/hooks/usePerformance.ts
 *
 * Phase 4 lazy, scoped performance analytics hook.
 *
 * - Renders route shell immediately; only the active tab's canonical sections
 *   are requested (personal/detail, team, company, relationships, workload,
 *   data quality, campaigns, cohorts).
 * - Bounded, scope/period-isolated module cache shared with the Dashboard
 *   snapshot; cached tabs and navigation returns render immediately and stale
 *   data revalidates in the background with a subtle updating state.
 * - Real AbortController cancellation for superseded/closed requests, shared
 *   in-flight safety through the cache, and response-key guards so stale
 *   period/scope/detail/drilldown responses can never overwrite current state.
 * - Employee/manager/admin authorization is always enforced by the backend;
 *   the client only decides which views to request.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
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
import {
  clearAnalyticsQueryCache,
  markScopeStale,
} from '../lib/analyticsQueryCache';
import {
  campaignsCacheKey,
  cohortsCacheKey,
  performanceCacheKey,
  performanceScopeKey,
  performanceScopePrefix,
  seedScorecardsFromDashboardCache,
  PERFORMANCE_CACHE_TTL_MS,
} from '../lib/performanceQueries';
import { useCachedQuery } from './useCachedQuery';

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

let registryCache: RegistryResponse | null = null;
let registryPromise: Promise<RegistryResponse> | null = null;

export function resetPerformanceCaches(): void {
  registryCache = null;
  registryPromise = null;
  clearAnalyticsQueryCache();
}

function loadRegistry(): Promise<RegistryResponse> {
  if (registryCache) return Promise.resolve(registryCache);
  if (!registryPromise) {
    registryPromise = apiGetAnalyticsRegistry()
      .then((res) => {
        registryCache = res;
        return res;
      })
      .catch((err) => {
        registryPromise = null;
        throw err;
      });
  }
  return registryPromise;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'AbortError'
  );
}

export function defaultTabForRole(role: string | undefined | null): PerformanceTab {
  if (role === 'admin') return 'company';
  if (role === 'manager') return 'team';
  return 'personal';
}

function requestedTabForRole(role: string | undefined | null): PerformanceTab | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('view') || params.get('tab');
  if (requested === 'company' && role === 'admin') return 'company';
  if (requested === 'team' && (role === 'admin' || role === 'manager')) return 'team';
  if (requested === 'personal') return 'personal';
  return null;
}

export function initialTabForRole(role: string | undefined | null): PerformanceTab {
  return requestedTabForRole(role) || defaultTabForRole(role);
}

export function usePerformance() {
  const profile = authState.value.profile;
  const authenticated = authState.value.isAuthenticated && Boolean(profile);
  const isAdmin = profile?.role === 'admin';
  const isManager = profile?.role === 'manager';
  const selfId = profile?.id ?? '';
  const trainingContext = trainingContextActive.value;
  const scopeKey = performanceScopeKey(profile as never, {
    trainingContext,
  });

  const [period, setPeriod] = useState<PerformancePeriod>('this_month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [tab, setTabState] = useState<PerformanceTab>(() => initialTabForRole(profile?.role));
  const [operatorDetail, setOperatorDetail] = useState<PerformancePerson | null>(null);
  const [operatorDetailLoading, setOperatorDetailLoading] = useState(false);
  const [registry, setRegistry] = useState<RegistryResponse | null>(() => registryCache);
  const [cohortWindow, setCohortWindow] = useState<number>(30);
  const [campaignDomain, setCampaignDomain] = useState<'all' | 'lead' | 'agent' | 'buyer'>('all');
  const [drilldown, setDrilldown] = useState<DrilldownResponse | null>(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const tabTouchedRef = useRef(false);
  const detailSeqRef = useRef(0);
  const detailAbortRef = useRef<AbortController | null>(null);
  const drilldownSeqRef = useRef(0);
  const drilldownAbortRef = useRef<AbortController | null>(null);
  const detailCacheRef = useRef(new Map<string, { person: PerformancePerson; at: number }>());
  const detailContextRef = useRef('');
  const drilldownContextRef = useRef('');
  const currentContext = `${scopeKey}|${trainingContext ? 'training' : 'prod'}|${period}|${startDate}|${endDate}`;
  const currentContextRef = useRef(currentContext);
  currentContextRef.current = currentContext;

  // A different identity/organization/permission scope must not keep tab
  // choice, local detail cache, or visible role cards from the prior session.
  useEffect(() => {
    tabTouchedRef.current = false;
    setTabState(initialTabForRole(profile?.role));
    detailCacheRef.current.clear();
  }, [scopeKey, trainingContext, profile?.role]);

  useEffect(() => {
    if (!tabTouchedRef.current) {
      setTabState(initialTabForRole(profile?.role));
    }
  }, [profile?.role]);

  // Registry is static metadata; module-cached across navigation.
  useEffect(() => {
    let cancelled = false;
    if (registryCache) {
      setRegistry(registryCache);
      return;
    }
    loadRegistry()
      .then((res) => { if (!cancelled) setRegistry(res); })
      .catch(() => { /* tooltips fall back gracefully */ });
    return () => { cancelled = true; };
  }, []);

  const abortDetail = useCallback(() => {
    detailSeqRef.current += 1;
    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
      detailAbortRef.current = null;
    }
  }, []);

  const abortDrilldown = useCallback(() => {
    drilldownSeqRef.current += 1;
    if (drilldownAbortRef.current) {
      drilldownAbortRef.current.abort();
      drilldownAbortRef.current = null;
    }
  }, []);

  const clearOperatorDetail = useCallback(() => {
    abortDetail();
    detailContextRef.current = '';
    setOperatorDetail(null);
    setOperatorDetailLoading(false);
  }, [abortDetail]);

  const closeDrilldown = useCallback(() => {
    abortDrilldown();
    drilldownContextRef.current = '';
    setDrilldown(null);
    setDrilldownLoading(false);
  }, [abortDrilldown]);

  // Period/scope changes must never leave old-context detail/drilldown visible
  // and must cancel any in-flight requests for the previous context.
  useEffect(() => {
    abortDetail();
    abortDrilldown();
    setOperatorDetail(null);
    setOperatorDetailLoading(false);
    setDrilldown(null);
    setDrilldownLoading(false);
    setLocalError(null);
    detailContextRef.current = '';
    drilldownContextRef.current = '';
  }, [currentContext, abortDetail, abortDrilldown]);

  useEffect(() => () => {
    abortDetail();
    abortDrilldown();
  }, [abortDetail, abortDrilldown]);

  const refresh = useCallback(() => {
    markScopeStale(performanceScopePrefix(scopeKey));
    detailCacheRef.current.clear();
    clearOperatorDetail();
    closeDrilldown();
    setLocalError(null);
    setReloadToken((n) => n + 1);
  }, [scopeKey, clearOperatorDetail, closeDrilldown]);

  const setTab = useCallback((next: PerformanceTab) => {
    tabTouchedRef.current = true;
    clearOperatorDetail();
    closeDrilldown();
    setLocalError(null);
    setTabState(next);
  }, [clearOperatorDetail, closeDrilldown]);

  const customInvalid = period === 'custom' && (!startDate || !endDate);

  const queryForTab = useCallback((activeTab: PerformanceTab): PerformanceQuery | null => {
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
    // Campaigns and cohorts use their dedicated endpoints only; no general
    // scorecards request should compete with the active tab.
    return null;
  }, [period, startDate, endDate, selfId, isAdmin]);

  const mainQuery = authenticated && !customInvalid ? queryForTab(tab) : null;
  const mainKey = mainQuery ? performanceCacheKey(scopeKey, mainQuery) : null;
  const mainFetcher = (signal: AbortSignal) => apiGetPerformance(mainQuery as PerformanceQuery, { signal });
  const main = useCachedQuery<PerformanceResponse>(
    mainKey,
    mainFetcher,
    {
      ttlMs: PERFORMANCE_CACHE_TTL_MS,
      refreshToken: reloadToken,
      prepare: mainQuery && mainKey
        ? () => seedScorecardsFromDashboardCache(scopeKey, mainQuery, mainKey, mainFetcher)
        : undefined,
    },
  );

  const secondaryKey = (() => {
    if (!authenticated || !isAdmin || customInvalid || (tab !== 'campaigns' && tab !== 'cohorts')) return null;
    const base = {
      period,
      start_date: period === 'custom' ? startDate : undefined,
      end_date: period === 'custom' ? endDate : undefined,
    };
    if (tab === 'campaigns') {
      return campaignsCacheKey(scopeKey, { ...base, domain: campaignDomain });
    }
    return cohortsCacheKey(scopeKey, { ...base, window_days: cohortWindow });
  })();

  const secondaryFetcher = (signal: AbortSignal): Promise<CampaignsResponse | CohortsResponse> => {
    const base = {
      period,
      start_date: period === 'custom' ? startDate : undefined,
      end_date: period === 'custom' ? endDate : undefined,
    };
    if (tab === 'campaigns') {
      return apiGetCampaigns({ ...base, domain: campaignDomain }, { signal });
    }
    return apiGetCohorts({ ...base, window_days: cohortWindow }, { signal });
  };
  const secondary = useCachedQuery<CampaignsResponse | CohortsResponse>(
    secondaryKey,
    secondaryFetcher,
    { ttlMs: PERFORMANCE_CACHE_TTL_MS, refreshToken: reloadToken },
  );

  const campaigns = tab === 'campaigns' ? (secondary.data as CampaignsResponse | null) : null;
  const cohorts = tab === 'cohorts' ? (secondary.data as CohortsResponse | null) : null;

  const loadOperatorDetail = useCallback(async (operatorId: string) => {
    if (!authenticated || customInvalid) return;
    const contextAtStart = currentContextRef.current;
    const cacheKey = `${contextAtStart}|${operatorId}`;
    const cached = detailCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.at < PERFORMANCE_CACHE_TTL_MS) {
      // Cancel any in-flight detail for a previously selected employee and
      // bind the cached hit to the current context identity before rendering.
      abortDetail();
      detailContextRef.current = contextAtStart;
      setOperatorDetail(cached.person);
      setOperatorDetailLoading(false);
      setLocalError(null);
      return;
    }
    abortDetail();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const seq = detailSeqRef.current;
    setOperatorDetailLoading(true);
    setLocalError(null);
    try {
      const res = await apiGetPerformance({
        period,
        start_date: period === 'custom' ? startDate : undefined,
        end_date: period === 'custom' ? endDate : undefined,
        view: 'detail',
        sections: 'scorecards',
        operator_id: operatorId,
      }, { signal: controller.signal });
      if (seq !== detailSeqRef.current || controller.signal.aborted || contextAtStart !== currentContextRef.current) {
        return;
      }
      const person = res.my_scorecard ?? res.people[0] ?? null;
      if (person) {
        detailCacheRef.current.set(cacheKey, { person, at: Date.now() });
        if (detailCacheRef.current.size > 40) {
          const oldest = detailCacheRef.current.keys().next().value;
          if (oldest) detailCacheRef.current.delete(oldest);
        }
      }
      detailContextRef.current = contextAtStart;
      setOperatorDetail(person);
    } catch (err) {
      if (
        seq === detailSeqRef.current
        && contextAtStart === currentContextRef.current
        && !isAbortError(err)
      ) {
        setLocalError(err instanceof Error ? err.message : 'Could not load employee role scorecards.');
      }
    } finally {
      if (seq === detailSeqRef.current) {
        detailAbortRef.current = null;
        setOperatorDetailLoading(false);
      }
    }
  }, [authenticated, period, startDate, endDate, customInvalid, abortDetail]);

  const openDrilldown = useCallback(async (metric: MetricValue, operatorId?: string) => {
    if (!authenticated || customInvalid) return;
    abortDrilldown();
    const controller = new AbortController();
    drilldownAbortRef.current = controller;
    const seq = drilldownSeqRef.current;
    const contextAtStart = currentContextRef.current;
    setDrilldownLoading(true);
    setLocalError(null);
    try {
      const res = await apiGetPerformanceDrilldown(metric.key, {
        period,
        start_date: period === 'custom' ? startDate : undefined,
        end_date: period === 'custom' ? endDate : undefined,
        operator_id: operatorId || (tab === 'personal' ? selfId : undefined),
      }, { signal: controller.signal });
      if (seq !== drilldownSeqRef.current || controller.signal.aborted || contextAtStart !== currentContextRef.current) {
        return;
      }
      drilldownContextRef.current = contextAtStart;
      setDrilldown(res);
    } catch (err) {
      if (
        seq === drilldownSeqRef.current
        && contextAtStart === currentContextRef.current
        && !isAbortError(err)
      ) {
        setLocalError(err instanceof Error ? err.message : 'Could not load drilldown evidence.');
      }
    } finally {
      if (seq === drilldownSeqRef.current) {
        drilldownAbortRef.current = null;
        setDrilldownLoading(false);
      }
    }
  }, [authenticated, period, startDate, endDate, tab, selfId, customInvalid, abortDrilldown]);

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
      markScopeStale(performanceScopePrefix(scopeKey));
      detailCacheRef.current.clear();
      clearOperatorDetail();
      closeDrilldown();
      setReloadToken((n) => n + 1);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not update analytics settings.');
    } finally {
      setSettingsSaving(false);
    }
  }, [scopeKey, clearOperatorDetail, closeDrilldown]);

  const data = mainKey ? main.data : null;
  const isLoading = Boolean(mainKey) && main.isFetching && !main.data && !customInvalid;
  const loadingSecondary = Boolean(secondaryKey) && secondary.isFetching && !secondary.data;
  const isUpdating = (
    (Boolean(mainKey) && main.isFetching && Boolean(main.data))
    || (Boolean(secondaryKey) && secondary.isFetching && Boolean(secondary.data))
  );
  const lastUpdatedAt = tab === 'campaigns' || tab === 'cohorts'
    ? secondary.updatedAt
    : main.updatedAt;
  const error = customInvalid
    ? 'Choose both a start and end date for the custom range.'
    : (localError || main.error || secondary.error);
  const visibleOperatorDetail = detailContextRef.current === currentContext ? operatorDetail : null;
  const visibleDrilldown = drilldownContextRef.current === currentContext ? drilldown : null;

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
    operatorDetail: visibleOperatorDetail,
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
    drilldown: visibleDrilldown,
    drilldownLoading,
    openDrilldown,
    closeDrilldown,
    saveSettings,
    settingsSaving,
    error,
    isLoading,
    loadingSecondary,
    isUpdating,
    lastUpdatedAt,
    refresh,
  };
}
