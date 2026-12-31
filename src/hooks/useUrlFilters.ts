/**
 * frontend/src/hooks/useUrlFilters.ts
 *
 * Phase 5E.5/5E.6 URL-backed workspace filter state. Reads initial values from
 * the query string, writes user changes back to history, and stays synchronized
 * with the canonical wouter location for same-route query navigation,
 * direct loads and back/forward navigation. Unrelated query params are
 * preserved.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { useSearch } from 'wouter-preact';

export type UrlFilterValues = Record<string, string>;

export function readUrlFilters<T extends UrlFilterValues>(
  search: string,
  defaults: T,
): T {
  const params = new URLSearchParams(search);
  const next = { ...defaults };
  for (const key of Object.keys(defaults) as Array<keyof T>) {
    const value = params.get(String(key));
    if (value !== null) next[key] = value as T[keyof T];
  }
  return next;
}

export function buildUrlFiltersHref(
  currentHref: string,
  defaults: UrlFilterValues,
  values: UrlFilterValues,
): string {
  const url = new URL(currentHref);
  for (const [key, defaultValue] of Object.entries(defaults)) {
    const value = values[key] ?? '';
    if (!value || value === defaultValue) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export interface UrlFiltersOptions {
  replace?: boolean;
}

export function useUrlFilters<T extends UrlFilterValues>(
  defaults: T,
): [T, (patch: Partial<T> | ((prev: T) => T), options?: UrlFiltersOptions) => void] {
  const defaultsRef = useRef(defaults);
  defaultsRef.current = defaults;

  const readCurrent = useCallback(
    () => readUrlFilters(
      typeof window === 'undefined' ? '' : window.location.search,
      defaultsRef.current,
    ),
    [],
  );

  const routerSearch = useSearch();
  const [filters, setFiltersState] = useState<T>(readCurrent);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const sameFilters = useCallback((a: T, b: T) => {
    for (const key of Object.keys(defaultsRef.current)) {
      if (String(a[key] ?? '') !== String(b[key] ?? '')) return false;
    }
    return true;
  }, []);

  // Canonical router synchronization: wouter subscribes to pushState,
  // replaceState and popstate, so same-route query navigation updates filter
  // state without requiring a full page reload. Comparing before writing avoids
  // a redundant state update after our own history write.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const next = readUrlFilters(routerSearch || '', defaultsRef.current);
    if (sameFilters(next, filtersRef.current)) return;
    filtersRef.current = next;
    setFiltersState(next);
  }, [routerSearch, sameFilters]);

  const setFilters = useCallback(
    (patch: Partial<T> | ((prev: T) => T), options?: UrlFiltersOptions) => {
      const prev = filtersRef.current;
      const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
      filtersRef.current = next;
      setFiltersState(next);
      if (typeof window === 'undefined') return;
      const href = buildUrlFiltersHref(
        window.location.href,
        defaultsRef.current,
        next,
      );
      if (options?.replace) {
        window.history.replaceState(null, '', href);
      } else {
        window.history.pushState(null, '', href);
      }
    },
    [],
  );

  return [filters, setFilters];
}
