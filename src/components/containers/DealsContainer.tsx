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
  // Mirrors backend scope authorization: admins have company oversight (the
  // backend rejects scope=team for admins), managers have personal + team.
  const availableScopes = role === 'admin'
    ? ['mine', 'company']
    : role === 'manager'
      ? ['mine', 'team']
      : ['mine'];

  useEffect(() => {
    const params = new URLSearchParams(search || '');
    const leadId = params.get('lead');
    if (!leadId) {
      if (handledLeadRef.current !== null) {
        handledLeadRef.current = null;
        if (deals.selectedLeadId) deals.clearDetail();
      }
      return;
    }
    if (handledLeadRef.current === leadId) return;
    handledLeadRef.current = leadId;
    void deals.loadDetail(leadId);
  }, [search, deals]);

  return <DealsPresenter {...deals} availableScopes={availableScopes} />;
}
