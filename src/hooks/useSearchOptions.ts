/**
 * frontend/src/hooks/useSearchOptions.ts
 *
 * Debounced search-as-you-type for typed owner pickers (leads/agents) in
 * the Add Event modal. Generalized from useAgentSearch: takes a fetcher
 * that maps a query string to a typed result list and manages
 * query/results/selection/dropdown visibility. Re-uses the fetcherRef
 * pattern from useApiData so callers don't need stable fetcher identities.
 */

import { useCallback, useRef, useState, useEffect } from 'preact/hooks';
import { useDebounce } from './useDebounce';

export interface UseSearchOptionsResult<T extends { id: string }> {
  query: string;
  setQuery: (value: string) => void;
  results: T[];
  selected: T | null;
  select: (item: T | null) => void;
  searching: boolean;
  showDropdown: boolean;
  setShowDropdown: (show: boolean) => void;
  reset: () => void;
}

export function useSearchOptions<T extends { id: string }>(
  search: (query: string) => Promise<T[]>,
  getLabel: (item: T) => string,
  minChars = 2,
): UseSearchOptionsResult<T> {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<T[]>([]);
  const [selected, setSelected] = useState<T | null>(null);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const debouncedQuery = useDebounce(query, 300);

  // Always invoke the latest fetcher — only the debounced query re-runs the
  // effect (same ref pattern as useApiData).
  const searchRef = useRef(search);
  searchRef.current = search;

  useEffect(() => {
    if (!debouncedQuery || debouncedQuery.length < minChars) {
      setResults([]);
      setShowDropdown(false);
      return;
    }

    let cancelled = false;
    setSearching(true);

    searchRef
      .current(debouncedQuery)
      .then((items) => {
        if (cancelled) return;
        setResults(items);
        setShowDropdown(items.length > 0);
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, minChars]);

  // Typing a value that no longer matches the selected item invalidates the
  // selection (the submit contract is "exactly one selected owner").
  const handleQueryChange = (value: string) => {
    setQuery(value);
    setSelected((prev) => (prev && getLabel(prev) !== value ? null : prev));
  };

  const select = (item: T | null) => {
    setSelected(item);
    if (item) {
      setQuery(getLabel(item));
      setShowDropdown(false);
    } else {
      setQuery('');
    }
  };

  const reset = useCallback(() => {
    setQuery('');
    setResults([]);
    setSelected(null);
    setSearching(false);
    setShowDropdown(false);
  }, []);

  return {
    query,
    setQuery: handleQueryChange,
    results,
    selected,
    select,
    searching,
    showDropdown,
    setShowDropdown,
    reset,
  };
}
