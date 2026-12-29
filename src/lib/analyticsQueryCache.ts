/**
 * frontend/src/lib/analyticsQueryCache.ts
 *
 * Bounded, scope-isolated query cache for Performance & Analytics and the
 * Dashboard snapshot. Entries survive page navigation for the TTL window,
 * share in-flight requests between consumers, keep stale data visible while
 * revalidating (stale-while-revalidate), and abort a request only when its
 * last subscriber unsubscribes. Keys must include organization, user,
 * authorization scope, reporting period, view, sections and filters.
 */

export interface QuerySnapshot<T> {
  key: string;
  data: T | null;
  updatedAt: number | null;
  isFetching: boolean;
  error: string | null;
}

type Fetcher<T> = (signal: AbortSignal) => Promise<T>;

interface CacheEntry<T> {
  key: string;
  fetcher: Fetcher<T>;
  ttlMs: number;
  data: T | null;
  updatedAt: number | null;
  error: string | null;
  isFetching: boolean;
  controller: AbortController | null;
  listeners: Set<() => void>;
  refs: number;
}

export const DEFAULT_QUERY_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 80;

const entries = new Map<string, CacheEntry<unknown>>();
let cacheEpoch = 0;
const invalidationListeners = new Set<() => void>();

export function getCacheInvalidationEpoch(): number {
  return cacheEpoch;
}

export function subscribeCacheInvalidation(listener: () => void): () => void {
  invalidationListeners.add(listener);
  return () => {
    invalidationListeners.delete(listener);
  };
}

function notifyGlobalInvalidation(): void {
  for (const listener of Array.from(invalidationListeners)) {
    try {
      listener();
    } catch {
      /* invalidation listeners must not break cache clearing */
    }
  }
}

function scopePrefixFromKey(key: string): string {
  const first = key.indexOf('|');
  if (first === -1) return key;
  const second = key.indexOf('|', first + 1);
  if (second === -1) return key.slice(0, first + 1);
  return key.slice(0, second + 1);
}

function clearScopeDataFromKey(key: string): void {
  const prefix = scopePrefixFromKey(key);
  for (const [entryKey, entry] of Array.from(entries)) {
    if (!entryKey.startsWith(prefix)) continue;
    if (entry.controller) {
      const controller = entry.controller;
      entry.controller = null;
      entry.isFetching = false;
      controller.abort();
    }
    entry.data = null;
    entry.updatedAt = null;
    entry.error = null;
    entry.isFetching = false;
    notify(entry);
    if (entry.refs === 0 && entry.listeners.size === 0) {
      entries.delete(entryKey);
    }
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'AbortError'
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Could not load analytics data.';
}

function isFresh(entry: CacheEntry<unknown>): boolean {
  return (
    entry.data !== null &&
    entry.updatedAt !== null &&
    Date.now() - entry.updatedAt < entry.ttlMs
  );
}

function notify(entry: CacheEntry<unknown>): void {
  for (const listener of Array.from(entry.listeners)) {
    try {
      listener();
    } catch {
      /* a listener must never break cache notification */
    }
  }
}

function touch(key: string): void {
  const entry = entries.get(key);
  if (!entry) return;
  entries.delete(key);
  entries.set(key, entry);
}

function evictIfNeeded(): void {
  if (entries.size <= MAX_CACHE_ENTRIES) return;
  for (const [key, entry] of entries) {
    if (entries.size <= MAX_CACHE_ENTRIES) break;
    if (entry.refs === 0 && !entry.isFetching) {
      entries.delete(key);
    }
  }
}

function runFetch<T>(entry: CacheEntry<T>): void {
  if (entry.isFetching) return;
  if (entry.controller) {
    entry.controller.abort();
    entry.controller = null;
  }
  const controller = new AbortController();
  entry.controller = controller;
  entry.isFetching = true;
  entry.error = null;
  notify(entry);

  Promise.resolve()
    .then(() => entry.fetcher(controller.signal))
    .then((data) => {
      if (entry.controller !== controller) return;
      entry.data = data;
      entry.updatedAt = Date.now();
      entry.isFetching = false;
      entry.controller = null;
      notify(entry);
    })
    .catch((err) => {
      if (entry.controller !== controller) return;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : undefined;
      if (status === 401 || status === 403) {
        // A detected authorization change invalidates all cached data in this
        // authorization scope immediately; never keep stale content visible.
        clearScopeDataFromKey(entry.key);
        entry.error = errorMessage(err);
        notify(entry);
        return;
      }
      entry.controller = null;
      entry.isFetching = false;
      if (!isAbortError(err)) {
        entry.error = errorMessage(err);
      }
      notify(entry);
    });
}

/**
 * Revalidate an already-mounted query in place (stale-while-revalidate).
 * Inactive entries (no active subscribers) are untouched to avoid fetching
 * tabs that are not currently visible.
 */
export function revalidateQuery(key: string): void {
  const entry = entries.get(key);
  if (!entry || entry.refs <= 0 || entry.isFetching) return;
  runFetch(entry);
}

/**
 * Subscribe a consumer to a query key. Returns an unsubscribe function.
 * The subscription starts a fetch when data is absent or stale; a shared
 * in-flight request is kept alive until the last subscriber releases it.
 */
export function subscribeQuery<T>(
  key: string,
  fetcher: Fetcher<T>,
  listener: () => void,
  ttlMs: number = DEFAULT_QUERY_TTL_MS,
): () => void {
  let entry = entries.get(key) as CacheEntry<T> | undefined;
  if (!entry) {
    entry = {
      key,
      fetcher,
      ttlMs,
      data: null,
      updatedAt: null,
      error: null,
      isFetching: false,
      controller: null,
      listeners: new Set(),
      refs: 0,
    };
    entries.set(key, entry);
  } else {
    entry.fetcher = fetcher;
    entry.ttlMs = ttlMs;
  }
  entry.refs += 1;
  entry.listeners.add(listener);
  touch(key);
  evictIfNeeded();

  if (!entry.isFetching && !isFresh(entry)) {
    runFetch(entry);
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    entry!.listeners.delete(listener);
    entry!.refs -= 1;
    if (entry!.refs === 0) {
      if (entry!.controller) {
        const controller = entry!.controller;
        entry!.controller = null;
        entry!.isFetching = false;
        controller.abort();
      }
      if (entry!.data === null) {
        entries.delete(key);
      }
    }
  };
}

export function getQuerySnapshot<T>(key: string): QuerySnapshot<T> {
  const entry = entries.get(key) as CacheEntry<T> | undefined;
  return {
    key,
    data: entry?.data ?? null,
    updatedAt: entry?.updatedAt ?? null,
    isFetching: entry?.isFetching ?? false,
    error: entry?.error ?? null,
  };
}

export function peekQueryData<T>(key: string): { data: T; updatedAt: number } | null {
  const entry = entries.get(key) as CacheEntry<T> | undefined;
  if (!entry || entry.data === null || entry.updatedAt === null) return null;
  return { data: entry.data, updatedAt: entry.updatedAt };
}

/** Seed a derived cache entry (e.g. scorecards-only from a scorecards+workload
 *  response for the same scope and period). The seeded entry still revalidates
 *  when its source timestamp ages out. */
export function seedQueryData<T>(
  key: string,
  data: T,
  updatedAt: number,
  fetcher: Fetcher<T>,
  ttlMs: number = DEFAULT_QUERY_TTL_MS,
): void {
  let entry = entries.get(key) as CacheEntry<T> | undefined;
  if (!entry) {
    entry = {
      key,
      fetcher,
      ttlMs,
      data,
      updatedAt,
      error: null,
      isFetching: false,
      controller: null,
      listeners: new Set(),
      refs: 0,
    };
    entries.set(key, entry);
  } else if (entry.data === null || (entry.updatedAt ?? 0) < updatedAt) {
    entry.data = data;
    entry.updatedAt = updatedAt;
    entry.fetcher = fetcher;
    entry.ttlMs = ttlMs;
  }
  touch(key);
  evictIfNeeded();
}

/** Mark every entry under a scope prefix stale while keeping cached data for
 *  stale-while-revalidate display. */
export function markScopeStale(scopePrefix: string): void {
  for (const [key, entry] of entries) {
    if (key.startsWith(scopePrefix)) {
      entry.updatedAt = 0;
    }
  }
}

/** Mark one cached query stale so the next subscriber revalidates it even
 *  when its TTL has not elapsed (used by explicit Dashboard Refresh). */
export function markQueryStale(key: string): void {
  const entry = entries.get(key);
  if (entry) {
    entry.updatedAt = 0;
  }
}

export function clearAnalyticsQueryCache(): void {
  for (const [key, entry] of Array.from(entries)) {
    if (entry.controller) {
      const controller = entry.controller;
      entry.controller = null;
      entry.isFetching = false;
      controller.abort();
    }
    const active = entry.refs > 0 || entry.listeners.size > 0;
    entry.data = null;
    entry.updatedAt = null;
    entry.error = null;
    entry.isFetching = false;
    entry.controller = null;
    if (active) {
      // Keep active entries/listeners/ref-counts intact so mounted consumers
      // observe the cleared state and reconnect through the epoch invalidation
      // instead of becoming orphaned or permanently stale.
      notify(entry);
    } else {
      entries.delete(key);
    }
  }
  cacheEpoch += 1;
  notifyGlobalInvalidation();
}

export function analyticsCacheSize(): number {
  return entries.size;
}
