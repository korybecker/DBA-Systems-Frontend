/**
 * frontend/src/hooks/useAgentSearch.ts
 *
 * Debounced agent name search for lead-agent association pickers.
 * Replaces the hand-rolled setTimeout + dynamic import previously
 * embedded in the Add Lead modal.
 */

import { useState, useEffect } from 'preact/hooks';
import { apiSearchAgents } from '../api/client';
import type { Agent } from '../lib/types';
import { useDebounce } from './useDebounce';

export interface UseAgentSearchResult {
  agentSearch: string;
  setAgentSearch: (value: string) => void;
  agentResults: Agent[];
  selectedAgent: Agent | null;
  selectAgent: (agent: Agent | null) => void;
  agentSearching: boolean;
  showAgentDropdown: boolean;
  setShowAgentDropdown: (show: boolean) => void;
  reset: () => void;
}

export function useAgentSearch(): UseAgentSearchResult {
  const [agentSearch, setAgentSearch] = useState('');
  const [agentResults, setAgentResults] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [agentSearching, setAgentSearching] = useState(false);
  const [showAgentDropdown, setShowAgentDropdown] = useState(false);

  const debouncedSearch = useDebounce(agentSearch, 300);

  useEffect(() => {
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
      setAgentSearch(agent.full_name);
      setShowAgentDropdown(false);
    } else {
      setAgentSearch('');
    }
  };

  const reset = () => {
    setAgentSearch('');
    setAgentResults([]);
    setSelectedAgent(null);
    setAgentSearching(false);
    setShowAgentDropdown(false);
  };

  return {
    agentSearch,
    setAgentSearch,
    agentResults,
    selectedAgent,
    selectAgent,
    agentSearching,
    showAgentDropdown,
    setShowAgentDropdown,
    reset,
  };
}
