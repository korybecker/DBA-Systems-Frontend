/**
 * frontend/src/hooks/useCachedQuery.ts
 *
 * Preact binding over lib/analyticsQueryCache. Exposes the cached snapshot
 * for the current key immediately, revalidates stale data in the background
 * (keeping stale data visible while updating), and releases/aborts requests
 * when the key changes or the component unmounts.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import {
  DEFAULT_QUERY_TTL_MS,
  getCacheInvalidationEpoch,
  getQuerySnapshot,
  revalidateQuery,
  subscribeCacheInvalidation,
  subscribeQuery,
  type QuerySnapshot,
} from '../lib/analyticsQueryCache';

const RETRY_DELAY_MS = 15_000;

interface UseCachedQueryOptions {
  ttlMs?: number;
  refreshToken?: number;
  prepare?: () => void;
}

function emptySnapshot<T>(key: string | null): QuerySnapshot<T> {
  return {
    key: key ?? '',
    data: null,
    updatedAt: null,
    isFetching: false,
    error: null,
  };
}

export function useCachedQuery<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: UseCachedQueryOptions = {},
): QuerySnapshot<T> {
  const ttlMs = options.ttlMs ?? DEFAULT_QUERY_TTL_MS;
  const refreshToken = options.refreshToken ?? 0;
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const prepareRef = useRef(options.prepare);
  prepareRef.current = options.prepare;
  const [snapshot, setSnapshot] = useState<QuerySnapshot<T>>(() => emptySnapshot(key));
  const [cacheEpoch, setCacheEpoch] = useState(() => getCacheInvalidationEpoch());

  useEffect(() => {
    return subscribeCacheInvalidation(() => {
      setCacheEpoch(getCacheInvalidationEpoch());
    });
  }, []);

  useEffect(() => {
    if (!key) {
      setSnapshot(emptySnapshot(null));
      return;
    }
    let active = true;
    const sync = () => {
      if (!active) return;
      setSnapshot(getQuerySnapshot<T>(key));
    };
    prepareRef.current?.();
    const unsubscribe = subscribeQuery<T>(
      key,
      (signal) => fetcherRef.current(signal),
      sync,
      ttlMs,
    );
    sync();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [key, refreshToken, ttlMs, cacheEpoch]);

  // Active mounted queries expire on their TTL (stale-while-revalidate) without
  // fetching inactive tabs. Failed background refreshes back off instead of
  // spinning; the cached value stays visible until fresh data or an auth error.
  useEffect(() => {
    if (!key || snapshot.key !== key || !snapshot.data || snapshot.isFetching) return;
    const now = Date.now();
    const due = snapshot.error
      ? now + Math.min(ttlMs, RETRY_DELAY_MS)
      : (snapshot.updatedAt ?? now) + ttlMs;
    const delay = Math.max(50, due - now);
    const timer = setTimeout(() => {
      revalidateQuery(key);
    }, delay);
    return () => clearTimeout(timer);
  }, [key, ttlMs, snapshot.key, snapshot.data, snapshot.updatedAt, snapshot.isFetching, snapshot.error]);

  // Authorization-sensitive revalidation on focus/visibility change; this is
  // event-driven (not polling) and only affects the currently mounted query.
  useEffect(() => {
    if (!key) return;
    const onFocus = () => {
      if (document.visibilityState !== 'hidden') revalidateQuery(key);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') revalidateQuery(key);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [key]);

  if (!key) return emptySnapshot(null);
  if (snapshot.key !== key) {
    return {
      key,
      data: null,
      updatedAt: null,
      isFetching: true,
      error: null,
    };
  }
  return snapshot;
}
