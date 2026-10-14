/**
 * frontend/src/hooks/useLeadSearch.ts
 *
 * Debounced prospect search for the Prospects page. Mirrors
 * `useAgentSearch` (300ms debounce, 2-character minimum, autocomplete
 * dropdown state) but, instead of selecting into a form, the caller
 * navigates to the chosen lead's detail page. Backed by apiSearchLeads,
 * which queries the free-text `search` filter on GET /api/leads
 * (address / owner identity fields).
 *
 * `select(label)` fills the input from a picked result WITHOUT re-firing a
 * search for the just-populated text — the picker that sets the input to the
 * selected address used to trigger a second, redundant debounced request.
 * `setLeadSearch` remains the typing path (it clears the skip marker).
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { apiSearchLeads } from '../api/client';
import type { Lead } from '../lib/types';
import { useDebounce } from './useDebounce';

export interface UseLeadSearchResult {
  leadSearch: string;
  setLeadSearch: (value: string) => void;
  /** Fill the input from a picked result without re-searching that value. */
  select: (value: string) => void;
  leadResults: Lead[];
  leadSearching: boolean;
  showLeadDropdown: boolean;
  setShowLeadDropdown: (show: boolean) => void;
  reset: () => void;
}

export function useLeadSearch(): UseLeadSearchResult {
  const [leadSearch, setLeadSearchState] = useState('');
  const [leadResults, setLeadResults] = useState<Lead[]>([]);
  const [leadSearching, setLeadSearching] = useState(false);
  const [showLeadDropdown, setShowLeadDropdown] = useState(false);
  // When a result is picked we programmatically fill the input; this holds that
  // value so the debounced effect recognises it and skips the redundant search.
  const skipSearchRef = useRef<string | null>(null);

  const debouncedSearch = useDebounce(leadSearch, 300);

  const setLeadSearch = useCallback((value: string) => {
    skipSearchRef.current = null;
    setLeadSearchState(value);
  }, []);

  const select = useCallback((value: string) => {
    skipSearchRef.current = value;
    setLeadSearchState(value);
    setShowLeadDropdown(false);
  }, []);

  useEffect(() => {
    // A picked result: the query just caught up to the filled value — do not
    // search it again.
    if (skipSearchRef.current !== null && debouncedSearch === skipSearchRef.current) {
      skipSearchRef.current = null;
      setLeadResults([]);
      setShowLeadDropdown(false);
      return;
    }

    // Same guard as the agent search: below two characters the dropdown is
    // noise, and clearing the box must close it immediately.
    if (!debouncedSearch || debouncedSearch.length < 2) {
      setLeadResults([]);
      setShowLeadDropdown(false);
      return;
    }

    let cancelled = false;
    setLeadSearching(true);

    apiSearchLeads(debouncedSearch)
      .then((results) => {
        if (cancelled) return;
        setLeadResults(results);
        setShowLeadDropdown(results.length > 0);
      })
      .catch(() => {
        if (!cancelled) setLeadResults([]);
      })
      .finally(() => {
        if (!cancelled) setLeadSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch]);

  const reset = useCallback(() => {
    skipSearchRef.current = null;
    setLeadSearchState('');
    setLeadResults([]);
    setLeadSearching(false);
    setShowLeadDropdown(false);
  }, []);

  return {
    leadSearch,
    setLeadSearch,
    select,
    leadResults,
    leadSearching,
    showLeadDropdown,
    setShowLeadDropdown,
    reset,
  };
}
