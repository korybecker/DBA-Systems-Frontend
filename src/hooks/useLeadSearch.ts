/**
 * frontend/src/hooks/useLeadSearch.ts
 *
 * Debounced prospect search for the Prospects page. Mirrors
 * `useAgentSearch` (300ms debounce, 2-character minimum, autocomplete
 * dropdown state) but, instead of selecting into a form, the caller
 * navigates to the chosen lead's detail page. Backed by apiSearchLeads,
 * which queries the free-text `search` filter on GET /api/leads
 * (address / owner identity fields).
 */

import { useState, useEffect } from 'preact/hooks';
import { apiSearchLeads } from '../api/client';
import type { Lead } from '../lib/types';
import { useDebounce } from './useDebounce';

export interface UseLeadSearchResult {
  leadSearch: string;
  setLeadSearch: (value: string) => void;
  leadResults: Lead[];
  leadSearching: boolean;
  showLeadDropdown: boolean;
  setShowLeadDropdown: (show: boolean) => void;
  reset: () => void;
}

export function useLeadSearch(): UseLeadSearchResult {
  const [leadSearch, setLeadSearch] = useState('');
  const [leadResults, setLeadResults] = useState<Lead[]>([]);
  const [leadSearching, setLeadSearching] = useState(false);
  const [showLeadDropdown, setShowLeadDropdown] = useState(false);

  const debouncedSearch = useDebounce(leadSearch, 300);

  useEffect(() => {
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

  const reset = () => {
    setLeadSearch('');
    setLeadResults([]);
    setLeadSearching(false);
    setShowLeadDropdown(false);
  };

  return {
    leadSearch,
    setLeadSearch,
    leadResults,
    leadSearching,
    showLeadDropdown,
    setShowLeadDropdown,
    reset,
  };
}
