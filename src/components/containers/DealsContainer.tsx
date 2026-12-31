/**
 * frontend/src/components/containers/DealsContainer.tsx
 *
 * Wires useDeals() to DealsPresenter. All data loading, mutations and errors
 * live in the hook; the presenter renders the practical deal workflow.
 * Supports the timeline deep link `/deals?lead=<lead_id>`.
 */

import { useEffect, useRef } from 'preact/hooks';
import { useSearch } from 'wouter-preact';

import { DealsPresenter } from '../presenters/DealsPresenter';
import { useDeals } from '../../hooks/useDeals';
import { authState } from '../../lib/auth';

export function DealsContainer() {
  const deals = useDeals();
  const search = useSearch();
  const handledLeadRef = useRef<string | null>(null);
  const role = authState.value.profile?.role;
  const availableScopes = ['mine', ...(role === 'manager' || role === 'admin' ? ['team'] : []),
    ...(role === 'admin' ? ['company'] : [])];

  useEffect(() => {
    const params = new URLSearchParams(search || '');
    const leadId = params.get('lead');
    if (!leadId || handledLeadRef.current === leadId) return;
    handledLeadRef.current = leadId;
    void deals.loadDetail(leadId);
  }, [search, deals]);

  return <DealsPresenter {...deals} availableScopes={availableScopes} />;
}
