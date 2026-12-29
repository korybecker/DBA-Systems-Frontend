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
  getQuerySnapshot,
  subscribeQuery,
  type QuerySnapshot,
} from '../lib/analyticsQueryCache';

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
  }, [key, refreshToken, ttlMs]);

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
