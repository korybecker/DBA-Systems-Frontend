/**
 * frontend/src/hooks/useAgentSearch.ts
 *
 * Debounced agent name search for lead-agent association pickers.
 * Replaces the hand-rolled setTimeout + dynamic import previously
 * embedded in the Add Lead modal.
 *
 * `select(value)` fills the input from a picked result WITHOUT re-firing a
 * search for the just-populated text (pickers that set the input to the picked
 * agent name used to trigger a second, redundant debounced request).
 * `setAgentSearch` is the typing path (it clears the skip marker).
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { apiSearchAgents } from '../api/client';
import type { Agent } from '../lib/types';
import { useDebounce } from './useDebounce';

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
  reset: () => void;
}

export function useAgentSearch(): UseAgentSearchResult {
  const [agentSearch, setAgentSearchState] = useState('');
  const [agentResults, setAgentResults] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [agentSearching, setAgentSearching] = useState(false);
  const [showAgentDropdown, setShowAgentDropdown] = useState(false);
  const skipSearchRef = useRef<string | null>(null);

  const debouncedSearch = useDebounce(agentSearch, 300);

  const setAgentSearch = useCallback((value: string) => {
    skipSearchRef.current = null;
    setAgentSearchState(value);
  }, []);

  const select = useCallback((value: string) => {
    skipSearchRef.current = value;
    setAgentSearchState(value);
    setShowAgentDropdown(false);
  }, []);

  useEffect(() => {
    if (skipSearchRef.current !== null && debouncedSearch === skipSearchRef.current) {
      skipSearchRef.current = null;
      setAgentResults([]);
      setShowAgentDropdown(false);
      return;
    }

    if (!debouncedSearch || debouncedSearch.length < 2) {
      setAgentResults([]);
      setShowAgentDropdown(false);
      return;
    }

    let cancelled = false;
    setAgentSearching(true);

    apiSearchAgents(debouncedSearch)
      .then((results) => {
        if (cancelled) return;
        setAgentResults(results);
        setShowAgentDropdown(results.length > 0);
      })
      .catch(() => {
        if (!cancelled) setAgentResults([]);
      })
      .finally(() => {
        if (!cancelled) setAgentSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch]);

  const selectAgent = (agent: Agent | null) => {
    setSelectedAgent(agent);
    if (agent) {
      // Fill the input without re-searching the picked name.
      select(agent.full_name);
    } else {
      skipSearchRef.current = null;
      setAgentSearchState('');
    }
  };

  const reset = useCallback(() => {
    skipSearchRef.current = null;
    setAgentSearchState('');
    setAgentResults([]);
    setSelectedAgent(null);
    setAgentSearching(false);
    setShowAgentDropdown(false);
  }, []);

  return {
    agentSearch,
    setAgentSearch,
    select,
    agentResults,
    selectedAgent,
    selectAgent,
    agentSearching,
    showAgentDropdown,
    setShowAgentDropdown,
    reset,
  };
}
