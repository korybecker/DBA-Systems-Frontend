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
 */

import { useEffect, useState } from 'preact/hooks';
import { apiGetLeadsFiltered } from '../api/client';

export interface AgentListing {
  id: string;
  address: string;
}

export interface UseAgentListingsResult {
  listings: AgentListing[];
  isLoading: boolean;
  error: string | null;
}

export function useAgentListings(agentId: string | null | undefined): UseAgentListingsResult {
  const [listings, setListings] = useState<AgentListing[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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

  return { listings, isLoading, error };
}
