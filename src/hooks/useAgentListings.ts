/**
 * frontend/src/hooks/useAgentListings.ts
 *
 * Loads the active listings (leads) belonging to a selected agent so the
 * document/offer flow can offer them in a property-address dropdown.
 *
 * Context: when an operator generates a document against an agent, the
 * contract's property address must be one of that agent's listings. The
 * backend renders the agent's office address otherwise, which is not the
 * subject property. All fetch state is owned here so the OfferModal presenter
 * never calls the API directly (mirrors useEntityPicker).
 *
 * The agent id is stable per selection, so a simple cancelled-flag effect
 * applies (no debounce).
 *
 * Multi-select: alongside the raw `listings`, the hook now exposes selection
 * helpers (selectedIds / toggleListing / selectAll / clearSelection /
 * isSelected) so the marketing contract generator can render one contract for
 * several of an agent's listings at once. OfferModal still uses the single
 * `listings` list and ignores the selection helpers — the extension is
 * backward-compatible. Selection resets whenever the agent changes.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { apiGetLeadsFiltered } from '../api/client';

export interface AgentListing {
  id: string;
  address: string;
}

export interface UseAgentListingsResult {
  listings: AgentListing[];
  isLoading: boolean;
  error: string | null;
  /** Ids of the currently selected listings (multi-select). */
  selectedIds: string[];
  isSelected: (id: string) => boolean;
  toggleListing: (id: string) => void;
  /** Replace the selection (used by grouped contract building). */
  setSelection: (ids: string[]) => void;
  selectAll: () => void;
  clearSelection: () => void;
}

export function useAgentListings(agentId: string | null | undefined): UseAgentListingsResult {
  const [listings, setListings] = useState<AgentListing[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    // A new agent (or none) invalidates any prior multi-selection.
    setSelectedIds([]);
    if (!agentId) {
      setListings([]);
      setIsLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);
    (async () => {
      try {
        const data = await apiGetLeadsFiltered({ agent_id: agentId, per_page: 100 });
        if (cancelled) return;
        const items = (data.items ?? []).filter((l) => !!l.address);
        setListings(items.map((l) => ({ id: l.id, address: l.address as string })));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load listings.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [agentId]);

  const toggleListing = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds((prev) => {
      const all = listings.map((l) => l.id);
      // Toggle semantics: select-all on, then off, keeps the control predictable.
      return prev.length === all.length ? [] : all;
    });
  }, [listings]);

  const clearSelection = useCallback(() => setSelectedIds([]), []);

  const setSelection = useCallback((ids: string[]) => setSelectedIds([...ids]), []);

  const isSelected = useCallback((id: string) => selectedIds.includes(id), [selectedIds]);

  return {
    listings,
    isLoading,
    error,
    selectedIds,
    isSelected,
    toggleListing,
    setSelection,
    selectAll,
    clearSelection,
  };
}
