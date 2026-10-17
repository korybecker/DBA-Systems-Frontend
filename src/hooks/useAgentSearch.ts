/**
 * frontend/src/hooks/useAgentSearch.ts
 *
 * Debounced agent name search for lead-agent association pickers.
 * Replaces the hand-rolled setTimeout + dynamic import previously
 * embedded in the Add Lead modal.
 *
 * S-13: now a thin wrapper over useSearchOptions (the single debounced
 * search implementation) that re-maps the generic keys to the agent-picker
 * contract and preserves the "picked result does not re-fire a search" skip.
 *
 * `select(value)` fills the input from a picked result WITHOUT re-firing a
 * search for the just-populated text (pickers that set the input to the picked
 * agent name used to trigger a second, redundant debounced request). The skip
 * is implemented in the fetcher passed to useSearchOptions: the debounced
 * effect still runs, but recognises the picked value and resolves an empty
 * list (results + dropdown cleared) instead of hitting the API.
 * `setAgentSearch` is the typing path (it clears the skip marker).
 */

import { useCallback, useRef, useState } from 'preact/hooks';
import { apiSearchAgents } from '../api/client';
import type { Agent } from '../lib/types';
import { useSearchOptions } from './useSearchOptions';

export interface UseAgentSearchResult {
  agentSearch: string;
  setAgentSearch: (value: string) => void;
  /** Fill the input from a picked result without re-searching that value. */
  select: (value: string) => void;
  agentResults: Agent[];
  selectedAgent: Agent | null;
  selectAgent: (agent: Agent | null) => void;
  agentSearching: boolean;
  showAgentDropdown: boolean;
  setShowAgentDropdown: (show: boolean) => void;
  /** Last search failure, surfaced for the picker's error state (S-15). */
  error: string | null;
  reset: () => void;
}

export function useAgentSearch(): UseAgentSearchResult {
  // The picked-result skip: holds the input value a selection just populated,
  // so the debounced effect skips the redundant request for it.
  const skipSearchRef = useRef<string | null>(null);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);

  const search = useCallback((query: string): Promise<Agent[]> => {
    if (skipSearchRef.current !== null && query === skipSearchRef.current) {
      skipSearchRef.current = null;
      return Promise.resolve([]);
    }
    // Let failures reject so useSearchOptions routes them into its error state.
    return apiSearchAgents(query);
  }, []);

  const base = useSearchOptions<Agent>(search, (agent) => agent.full_name, 2);

  const setAgentSearch = useCallback(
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

  const selectAgent = useCallback(
    (agent: Agent | null) => {
      setSelectedAgent(agent);
      if (agent) {
        // Fill the input without re-searching the picked name.
        select(agent.full_name);
      } else {
        skipSearchRef.current = null;
        base.setQuery('');
      }
    },
    [select, base.setQuery],
  );

  const reset = useCallback(() => {
    skipSearchRef.current = null;
    setSelectedAgent(null);
    base.reset();
  }, [base.reset]);

  return {
    agentSearch: base.query,
    setAgentSearch,
    select,
    agentResults: base.results,
    selectedAgent,
    selectAgent,
    agentSearching: base.searching,
    showAgentDropdown: base.showDropdown,
    setShowAgentDropdown: base.setShowDropdown,
    error: base.error,
    reset,
  };
}
