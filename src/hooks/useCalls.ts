/**
 * frontend/src/hooks/useCalls.ts
 *
 * State/data hook for the Phase 2B centralized Calls workspace.
 *
 * Responsibilities:
 * - Load authorized filter options once.
 * - Fetch paginated call history or grouped outstanding callbacks based on the
 *   active view (Needs Callback omits the default 30-day date window so old
 *   outstanding work remains visible unless the employee explicitly filters).
 * - Debounce search, reset pagination on filter changes, and manage contact
 *   context / call detail selection.
 * - Surface 403 as a restricted state separately from generic errors.
 */

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import {
  APIError,
  apiCreateRecordingAudioUrl,
  apiGetCallDetail,
  apiGetCallFilterOptions,
  apiGetCallObligation,
  apiListCalls,
  apiListNeedsCallback,
} from '../api/client';
import { authState } from '../lib/auth';
import type {
  CallDetail,
  CallFilterOptions,
  CallListResponse,
  CallResponsibility,
  CallViewTab,
  CallsQuery,
  NeedsCallbackQuery,
  NeedsCallbackResponse,
  ObligationDetail,
} from '../lib/calls';
import { useWindowFocusSync } from './useWindowFocusSync';

const PER_PAGE = 25;
const SEARCH_DEBOUNCE_MS = 300;

function dateInputValue(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function defaultDateRange(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { from: dateInputValue(start), to: dateInputValue(now) };
}

export interface UseCallsResult {
  // Filter state
  view: CallViewTab;
  setView: (v: CallViewTab) => void;
  isCallbackView: boolean;
  responsibility: CallResponsibility;
  setResponsibility: (v: CallResponsibility) => void;
  specificOperatorId: string;
  setSpecificOperatorId: (v: string) => void;
  searchInput: string;
  setSearchInput: (v: string) => void;
  dateFrom: string;
  setDateFrom: (v: string) => void;
  dateTo: string;
  setDateTo: (v: string) => void;
  dateFilterDirty: boolean;
  direction: string;
  setDirection: (v: string) => void;
  contactType: string;
  setContactType: (v: string) => void;
  outcome: string;
  setOutcome: (v: string) => void;
  outcomeState?: string;
  setOutcomeStateFilter?: (v: string) => void;
  resolutionStatus: string;
  setResolutionStatus: (v: string) => void;
  campaign: string;
  setCampaign: (v: string) => void;
  market: string;
  setMarket: (v: string) => void;
  relationshipStatus: string;
  setRelationshipStatus: (v: string) => void;
  showMore: boolean;
  setShowMore: (v: boolean) => void;
  activeSecondaryFilterCount: number;
  clearFilters: () => void;

  // Filter options
  filterOptions: CallFilterOptions | null;
  filterOptionsError: string | null;

  // List state
  page: number;
  setPage: (p: number) => void;
  perPage: number;
  data: CallListResponse | NeedsCallbackResponse | null;
  isLoading: boolean;
  error: string | null;
  errorStatus: number | null;
  isRestricted: boolean;
  refetch: () => void;

  // Selection + detail state
  selectedCallId: string | null;
  selectedObligationId: string | null;
  selectCall: (id: string) => void;
  selectObligation: (id: string) => void;
  clearSelection: () => void;
  callDetail: CallDetail | null;
  obligationDetail: ObligationDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  detailErrorStatus: number | null;
  detailRestricted: boolean;
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
}

export function useCalls(): UseCallsResult {
  const defaults = useMemo(() => defaultDateRange(), []);
  const [view, setViewState] = useState<CallViewTab>('all');
  const [responsibility, setResponsibilityState] = useState<CallResponsibility>('all');
  const [specificOperatorId, setSpecificOperatorIdState] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [dateFrom, setDateFromState] = useState(defaults.from);
  const [dateTo, setDateToState] = useState(defaults.to);
  const [dateFilterDirty, setDateFilterDirty] = useState(false);
  const [direction, setDirectionState] = useState('');
  const [contactType, setContactTypeState] = useState('');
  const [outcome, setOutcomeState] = useState('');
  const [outcomeState, setOutcomeStateFilterState] = useState('');
  const [resolutionStatus, setResolutionStatusState] = useState('');
  const [campaign, setCampaignState] = useState('');
  const [market, setMarketState] = useState('');
  const [relationshipStatus, setRelationshipStatusState] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [filterOptions, setFilterOptions] = useState<CallFilterOptions | null>(null);
  const [filterOptionsError, setFilterOptionsError] = useState<string | null>(null);

  const [data, setData] = useState<CallListResponse | NeedsCallbackResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [selectedObligationId, setSelectedObligationId] = useState<string | null>(null);
  const [callDetail, setCallDetail] = useState<CallDetail | null>(null);
  const [obligationDetail, setObligationDetail] = useState<ObligationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailErrorStatus, setDetailErrorStatus] = useState<number | null>(null);

  const isCallbackView = view === 'needs_callback';

  // Search debounce
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  // Filter options load once on mount.
  useEffect(() => {
    let cancelled = false;
    apiGetCallFilterOptions()
      .then((options) => {
        if (!cancelled) {
          setFilterOptions(options);
          setFilterOptionsError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFilterOptionsError(err instanceof Error ? err.message : 'Failed to load filters');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep the active view's date semantics: historical defaults to 30 days,
  // outstanding work has no implicit date window unless the employee edits it.
  useEffect(() => {
    if (dateFilterDirty) return;
    if (view === 'needs_callback') {
      setDateFromState('');
      setDateToState('');
    } else if (!dateFrom && !dateTo) {
      setDateFromState(defaults.from);
      setDateToState(defaults.to);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // When choosing Specific Employee, default to self if available, else the
  // first authorized operator returned by the backend.
  useEffect(() => {
    if (responsibility !== 'employee' || specificOperatorId) return;
    const options = filterOptions?.operators ?? [];
    if (options.length === 0) return;
    const selfId = authState.value.profile?.id;
    const selfMatch = selfId ? options.find((o) => o.id === selfId) : null;
    setSpecificOperatorIdState(selfMatch?.id ?? options[0].id);
  }, [responsibility, specificOperatorId, filterOptions]);

  // List fetch
  useEffect(() => {
    if (responsibility === 'employee' && !specificOperatorId) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    setErrorStatus(null);

    const applyDateFilters = !isCallbackView || dateFilterDirty;
    const common = {
      page,
      per_page: PER_PAGE,
      responsibility,
      operator_id: responsibility === 'employee' ? specificOperatorId : undefined,
      date_from: applyDateFilters ? dateFrom || undefined : undefined,
      date_to: applyDateFilters ? dateTo || undefined : undefined,
      contact_type: contactType || undefined,
      campaign: campaign || undefined,
      market: market || undefined,
      relationship_status: relationshipStatus || undefined,
      q: query || undefined,
    };

    const promise: Promise<CallListResponse | NeedsCallbackResponse> = isCallbackView
      ? apiListNeedsCallback(common as NeedsCallbackQuery)
      : apiListCalls({
          ...(common as CallsQuery),
          view,
          direction: direction || undefined,
          outcome: outcome || undefined,
          outcome_state: outcomeState || undefined,
          resolution_status: resolutionStatus || undefined,
        });

    promise
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setError(null);
          setErrorStatus(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setError(err instanceof Error ? err.message : 'Failed to load calls');
          setErrorStatus(err instanceof APIError ? err.status : null);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    page,
    refreshTick,
    isCallbackView,
    view,
    responsibility,
    specificOperatorId,
    dateFrom,
    dateTo,
    dateFilterDirty,
    direction,
    contactType,
    outcome,
    outcomeState,
    resolutionStatus,
    campaign,
    market,
    relationshipStatus,
    query,
  ]);

  // Detail fetch
  useEffect(() => {
    if (!selectedCallId && !selectedObligationId) {
      setCallDetail(null);
      setObligationDetail(null);
      setDetailLoading(false);
      setDetailError(null);
      setDetailErrorStatus(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    setDetailErrorStatus(null);

    const promise = selectedCallId
      ? apiGetCallDetail(selectedCallId).then((detail) => {
          if (!cancelled) {
            setCallDetail(detail);
            setObligationDetail(null);
          }
        })
      : apiGetCallObligation(selectedObligationId!).then((detail) => {
          if (!cancelled) {
            setObligationDetail(detail);
            setCallDetail(null);
          }
        });

    promise
      .catch((err) => {
        if (!cancelled) {
          setCallDetail(null);
          setObligationDetail(null);
          setDetailError(err instanceof Error ? err.message : 'Failed to load details');
          setDetailErrorStatus(err instanceof APIError ? err.status : null);
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCallId, selectedObligationId, refreshTick]);

  const refetch = useCallback(() => setRefreshTick((n) => n + 1), []);
  useWindowFocusSync(refetch);

  useEffect(() => {
    const onChanged = () => refetch();
    window.addEventListener('post-call-changed', onChanged);
    window.addEventListener('calls-changed', onChanged);
    return () => {
      window.removeEventListener('post-call-changed', onChanged);
      window.removeEventListener('calls-changed', onChanged);
    };
  }, [refetch]);

  // Filter setters reset to page 1.
  const setView = useCallback((v: CallViewTab) => {
    // Historical rows and grouped callback rows have different shapes; clear
    // stale data before the new view renders so rows are never interpreted
    // under the wrong contract and the loading state is visible.
    setData(null);
    setIsLoading(true);
    setViewState(v);
    setPage(1);
  }, []);

  const setResponsibility = useCallback((v: CallResponsibility) => {
    setResponsibilityState(v);
    if (v !== 'employee') setSpecificOperatorIdState('');
    setPage(1);
  }, []);

  const setSpecificOperatorId = useCallback((v: string) => {
    setSpecificOperatorIdState(v);
    setPage(1);
  }, []);

  const setDateFrom = useCallback((v: string) => {
    setDateFromState(v);
    setDateFilterDirty(true);
    setPage(1);
  }, []);

  const setDateTo = useCallback((v: string) => {
    setDateToState(v);
    setDateFilterDirty(true);
    setPage(1);
  }, []);

  const updateSecondary = useCallback(
    (setter: (v: string) => void, value: string) => {
      setter(value);
      setPage(1);
    },
    [],
  );
  const setDirection = useCallback(
    (v: string) => updateSecondary(setDirectionState, v),
    [updateSecondary],
  );
  const setContactType = useCallback(
    (v: string) => updateSecondary(setContactTypeState, v),
    [updateSecondary],
  );
  const setOutcome = useCallback(
    (v: string) => updateSecondary(setOutcomeState, v),
    [updateSecondary],
  );
  const setOutcomeStateFilter = useCallback(
    (v: string) => updateSecondary(setOutcomeStateFilterState, v),
    [updateSecondary],
  );
  const setResolutionStatus = useCallback(
    (v: string) => updateSecondary(setResolutionStatusState, v),
    [updateSecondary],
  );
  const setCampaign = useCallback(
    (v: string) => updateSecondary(setCampaignState, v),
    [updateSecondary],
  );
  const setMarket = useCallback(
    (v: string) => updateSecondary(setMarketState, v),
    [updateSecondary],
  );
  const setRelationshipStatus = useCallback(
    (v: string) => updateSecondary(setRelationshipStatusState, v),
    [updateSecondary],
  );

  const activeSecondaryFilterCount = useMemo(() => {
    const values = isCallbackView
      ? [contactType, campaign, market, relationshipStatus]
      : [
          direction,
          contactType,
          outcome,
          outcomeState,
          resolutionStatus,
          campaign,
          market,
          relationshipStatus,
        ];
    return values.filter(Boolean).length;
  }, [
    isCallbackView,
    direction,
    contactType,
    outcome,
    outcomeState,
    resolutionStatus,
    campaign,
    market,
    relationshipStatus,
  ]);

  const clearFilters = useCallback(() => {
    const range = defaultDateRange();
    setResponsibilityState('all');
    setSpecificOperatorIdState('');
    setSearchInput('');
    setQuery('');
    setDirectionState('');
    setContactTypeState('');
    setOutcomeState('');
    setOutcomeStateFilterState('');
    setResolutionStatusState('');
    setCampaignState('');
    setMarketState('');
    setRelationshipStatusState('');
    setDateFilterDirty(false);
    if (view === 'needs_callback') {
      setDateFromState('');
      setDateToState('');
    } else {
      setDateFromState(range.from);
      setDateToState(range.to);
    }
    setPage(1);
    setShowMore(false);
  }, [view]);

  const selectCall = useCallback((id: string) => {
    setSelectedObligationId(null);
    setSelectedCallId(id);
  }, []);

  const selectObligation = useCallback((id: string) => {
    setSelectedCallId(null);
    setSelectedObligationId(id);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedCallId(null);
    setSelectedObligationId(null);
  }, []);

  return {
    view,
    setView,
    isCallbackView,
    responsibility,
    setResponsibility,
    specificOperatorId,
    setSpecificOperatorId,
    searchInput,
    setSearchInput,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    dateFilterDirty,
    direction,
    setDirection,
    contactType,
    setContactType,
    outcome,
    setOutcome,
    outcomeState,
    setOutcomeStateFilter,
    resolutionStatus,
    setResolutionStatus,
    campaign,
    setCampaign,
    market,
    setMarket,
    relationshipStatus,
    setRelationshipStatus,
    showMore,
    setShowMore,
    activeSecondaryFilterCount,
    clearFilters,
    filterOptions,
    filterOptionsError,
    page,
    setPage,
    perPage: PER_PAGE,
    data,
    isLoading,
    error,
    errorStatus,
    isRestricted: errorStatus === 403,
    refetch,
    selectedCallId,
    selectedObligationId,
    selectCall,
    selectObligation,
    clearSelection,
    callDetail,
    obligationDetail,
    detailLoading,
    detailError,
    detailErrorStatus,
    detailRestricted: detailErrorStatus === 403,
    createRecordingAudioUrl: apiCreateRecordingAudioUrl,
  };
}
