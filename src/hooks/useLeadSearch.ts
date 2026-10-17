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
 * S-13: now a thin wrapper over useSearchOptions (the single debounced
 * search implementation) that re-maps the generic keys to the lead-picker
 * contract and preserves the "picked result does not re-fire a search" skip.
 *
 * `select(label)` fills the input from a picked result WITHOUT re-firing a
 * search for the just-populated text — the picker that sets the input to the
 * selected address used to trigger a second, redundant debounced request.
 * `setLeadSearch` remains the typing path (it clears the skip marker).
 */

import { useCallback, useRef } from 'preact/hooks';
import { apiSearchLeads } from '../api/client';
import type { Lead } from '../lib/types';
import { useSearchOptions } from './useSearchOptions';

export interface UseLeadSearchResult {
  leadSearch: string;
  setLeadSearch: (value: string) => void;
  /** Fill the input from a picked result without re-searching that value. */
  select: (value: string) => void;
  leadResults: Lead[];
  leadSearching: boolean;
  showLeadDropdown: boolean;
  setShowLeadDropdown: (show: boolean) => void;
  /** Last search failure, surfaced for the picker's error state (S-15). */
  error: string | null;
  reset: () => void;
}

export function useLeadSearch(): UseLeadSearchResult {
  // When a result is picked we programmatically fill the input; this holds that
  // value so the debounced effect recognises it and skips the redundant search.
  const skipSearchRef = useRef<string | null>(null);

  const search = useCallback((query: string): Promise<Lead[]> => {
    if (skipSearchRef.current !== null && query === skipSearchRef.current) {
      skipSearchRef.current = null;
      return Promise.resolve([]);
    }
    // Let failures reject so useSearchOptions routes them into its error state.
    return apiSearchLeads(query);
  }, []);

  const base = useSearchOptions<Lead>(search, (lead) => lead.address, 2);

  const setLeadSearch = useCallback(
    (value: string) => {
      skipSearchRef.current = null;
      base.setQuery(value);
    },
    [base.setQuery],
  );

  const select = useCallback(
    (value: string) => {
      skipSearchRef.current = value;
      base.setQuery(value);
      base.setShowDropdown(false);
    },
    [base.setQuery, base.setShowDropdown],
  );

  const reset = useCallback(() => {
    skipSearchRef.current = null;
    base.reset();
  }, [base.reset]);

  return {
    leadSearch: base.query,
    setLeadSearch,
    select,
    leadResults: base.results,
    leadSearching: base.searching,
    showLeadDropdown: base.showDropdown,
    setShowLeadDropdown: base.setShowDropdown,
    error: base.error,
    reset,
  };
}
