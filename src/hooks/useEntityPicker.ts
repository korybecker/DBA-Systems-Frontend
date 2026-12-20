/**
 * frontend/src/hooks/useEntityPicker.ts
 *
 * Debounced lead/agent search for the Documents page "New Document" form.
 * The dialer flows already know their entity, so this hook exists only for the
 * standalone create-document flow, where the operator must choose which lead
 * or agent a document applies to (or none at all — manual entry).
 *
 * Owns all query/result state so the pure OfferModal presenter never calls the
 * API directly for entity search.
 */

import { useEffect, useState } from 'preact/hooks';
import { apiSearchAgents, apiSearchLeads } from '../api/client';
import { usableAgentEmail } from '../lib/email';

export type EntityKind = 'lead' | 'agent';

export interface EntityOption {
  id: string;
  kind: EntityKind;
  /** Primary human label shown in the results list. */
  label: string;
  ownerName?: string;
  ownerEmail?: string;
  agentName?: string;
  agentEmail?: string;
  address?: string;
}

export interface UseEntityPickerResult {
  kind: EntityKind;
  setKind: (kind: EntityKind) => void;
  query: string;
  setQuery: (query: string) => void;
  options: EntityOption[];
  isLoading: boolean;
  error: string | null;
}

export function useEntityPicker(): UseEntityPickerResult {
  const [kind, setKind] = useState<EntityKind>('lead');
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<EntityOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = query.trim();
    // Require a couple of characters so typing never fires a broad scan.
    if (q.length < 2) {
      setOptions([]);
      setIsLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);
    const handle = setTimeout(async () => {
      try {
        if (kind === 'lead') {
          const leads = await apiSearchLeads(q);
          if (cancelled) return;
          setOptions(
            leads.map((l) => ({
              id: l.id,
              kind: 'lead' as const,
              label: l.owner_name || l.address || l.id,
              ownerName: l.owner_name ?? undefined,
              ownerEmail: l.owner_email ?? undefined,
              address: l.address ?? undefined,
            })),
          );
        } else {
          const agents = await apiSearchAgents(q);
          if (cancelled) return;
          setOptions(
            agents.map((a) => ({
              id: a.id,
              kind: 'agent' as const,
              label: a.full_name || usableAgentEmail(a.email) || a.id,
              agentName: a.full_name || undefined,
              agentEmail: usableAgentEmail(a.email) ?? undefined,
            })),
          );
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Search failed.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [query, kind]);

  return { kind, setKind, query, setQuery, options, isLoading, error };
}
