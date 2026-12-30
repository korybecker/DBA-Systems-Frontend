/**
 * frontend/src/hooks/useContactTimeline.ts
 *
 * State/API hook for the Phase 5A unified contact timeline. Owns filters,
 * cursor pagination, loading/error state, request cancellation and stale-
 * response isolation so switching contacts, filters, authentication or
 * authorization scope never bleeds previous contact history into the new view.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { apiGetContactTimeline } from '../api/client';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import { performanceScopeKey } from '../lib/performanceQueries';
import {
  TIMELINE_CATEGORIES,
  type ContactTimelineResponse,
  type ContactType,
  type TimelineContact,
  type TimelineEvent,
  type UpcomingCommitment,
} from '../lib/timeline';

export interface UseContactTimelineResult {
  contact: TimelineContact | null;
  items: TimelineEvent[];
  upcomingCommitments: UpcomingCommitment[];
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  selectedCategories: string[];
  dateFrom: string;
  dateTo: string;
  toggleCategory: (category: string) => void;
  setDateFrom: (value: string) => void;
  setDateTo: (value: string) => void;
  clearFilters: () => void;
  loadMore: () => Promise<void>;
  refetch: () => void;
}

function errorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON; use the raw message.
  }
  return err.message;
}

export function useContactTimeline(
  contactType: ContactType,
  contactId: string | null | undefined,
  options: { pageSize?: number } = {},
): UseContactTimelineResult {
  const pageSize = options.pageSize ?? 20;
  const profile = authState.value.profile;
  const token = authState.value.token || '';
  const authenticated = Boolean(authState.value.isAuthenticated && profile && token);
  const scopeKey = profile
    ? performanceScopeKey(profile as never, { trainingContext: trainingContextActive.value })
    : '';
  const authKey = `${authenticated ? '1' : '0'}:${token}:${scopeKey}`;

  const [contact, setContact] = useState<TimelineContact | null>(null);
  const [items, setItems] = useState<TimelineEvent[]>([]);
  const [upcomingCommitments, setUpcomingCommitments] = useState<UpcomingCommitment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([...TIMELINE_CATEGORIES]);
  const [dateFrom, setDateFromState] = useState('');
  const [dateTo, setDateToState] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const categoriesKey = useMemo(
    () => [...selectedCategories].sort().join(','),
    [selectedCategories],
  );
  const filterKey = `${contactType}:${contactId || ''}:${categoriesKey}:${dateFrom}:${dateTo}:${reloadTick}:${authKey}`;
  const filterKeyRef = useRef(filterKey);
  filterKeyRef.current = filterKey;
  const abortRef = useRef<AbortController | null>(null);
  const moreAbortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  const buildParams = useCallback(
    (cursor: string | null) => ({
      category: selectedCategories.length === TIMELINE_CATEGORIES.length ? null : categoriesKey,
      date_from: dateFrom || null,
      date_to: dateTo || null,
      cursor,
      limit: pageSize,
    }),
    [categoriesKey, dateFrom, dateTo, pageSize, selectedCategories.length],
  );

  useEffect(() => {
    // Reset all contact/scope-scoped state immediately when contact, filters,
    // auth or authorization context change; abort both initial and pagination
    // requests so obsolete responses cannot alter current state.
    abortRef.current?.abort();
    moreAbortRef.current?.abort();
    abortRef.current = null;
    moreAbortRef.current = null;
    requestSeqRef.current += 1;
    setContact(null);
    setItems([]);
    setUpcomingCommitments([]);
    setHasMore(false);
    setNextCursor(null);
    setError(null);
    setIsLoadingMore(false);
    if (!contactId || !authenticated) {
      setIsLoading(false);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;
    const keyAtStart = filterKey;
    setIsLoading(true);
    apiGetContactTimeline(contactType, contactId, buildParams(null), { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (seq !== requestSeqRef.current || filterKeyRef.current !== keyAtStart) return;
        setContact(res.contact);
        setItems(res.items);
        setUpcomingCommitments(res.upcoming_commitments || []);
        setHasMore(!!res.has_more);
        setNextCursor(res.next_cursor || null);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (seq !== requestSeqRef.current || filterKeyRef.current !== keyAtStart) return;
        setError(errorMessage(err, 'Failed to load contact timeline.'));
      })
      .finally(() => {
        if (seq === requestSeqRef.current && filterKeyRef.current === keyAtStart) {
          setIsLoading(false);
        }
      });
    return () => {
      controller.abort();
      moreAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactType, contactId, categoriesKey, dateFrom, dateTo, reloadTick, authKey]);

  const loadMore = useCallback(async () => {
    if (!authenticated || !contactId || !nextCursor || isLoadingMore) return;
    const keyAtStart = filterKeyRef.current;
    const seq = requestSeqRef.current;
    moreAbortRef.current?.abort();
    const controller = new AbortController();
    moreAbortRef.current = controller;
    setIsLoadingMore(true);
    setError(null);
    try {
      const res: ContactTimelineResponse = await apiGetContactTimeline(
        contactType,
        contactId,
        buildParams(nextCursor),
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (seq !== requestSeqRef.current || filterKeyRef.current !== keyAtStart) return;
      setItems((prev) => {
        const seen = new Set(prev.map((it) => it.event_id));
        const next = [...prev];
        for (const it of res.items) {
          if (!seen.has(it.event_id)) {
            seen.add(it.event_id);
            next.push(it);
          }
        }
        return next;
      });
      setUpcomingCommitments(res.upcoming_commitments || []);
      setHasMore(!!res.has_more);
      setNextCursor(res.next_cursor || null);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (seq !== requestSeqRef.current || filterKeyRef.current !== keyAtStart) return;
      setError(errorMessage(err, 'Failed to load more timeline events.'));
    } finally {
      if (moreAbortRef.current === controller) {
        moreAbortRef.current = null;
      }
      if (!controller.signal.aborted
        && seq === requestSeqRef.current
        && filterKeyRef.current === keyAtStart) {
        setIsLoadingMore(false);
      }
    }
  }, [authenticated, buildParams, contactId, contactType, isLoadingMore, nextCursor]);

  const toggleCategory = useCallback((category: string) => {
    setSelectedCategories((prev) => {
      if (prev.includes(category)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== category);
      }
      return [...prev, category];
    });
  }, []);

  const setDateFrom = useCallback((value: string) => setDateFromState(value || ''), []);
  const setDateTo = useCallback((value: string) => setDateToState(value || ''), []);
  const clearFilters = useCallback(() => {
    setSelectedCategories([...TIMELINE_CATEGORIES]);
    setDateFromState('');
    setDateToState('');
  }, []);
  const refetch = useCallback(() => setReloadTick((tick) => tick + 1), []);

  return {
    contact,
    items,
    upcomingCommitments,
    isLoading,
    isLoadingMore,
    error,
    hasMore,
    selectedCategories,
    dateFrom,
    dateTo,
    toggleCategory,
    setDateFrom,
    setDateTo,
    clearFilters,
    loadMore,
    refetch,
  };
}
