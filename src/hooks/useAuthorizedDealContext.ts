/**
 * frontend/src/hooks/useAuthorizedDealContext.ts
 *
 * Phase 5E.6 reusable authorized deal-context boundary for deal-only users
 * (no prospect/buyer directory access required). Wraps the shared guarded
 * deal-detail hook and loads the deal resolved from a lead deep link.
 */

import { useCallback, useEffect, useRef } from 'preact/hooks';
import { useDealDetail } from './useDealDetail';

export function useAuthorizedDealContext(leadId: string) {
  const detailHook = useDealDetail();
  const requestedLeadRef = useRef<string | null>(null);

  useEffect(() => {
    if (requestedLeadRef.current === leadId) return;
    requestedLeadRef.current = leadId;
    void detailHook.loadDetail(leadId);
  }, [leadId, detailHook.loadDetail]);

  const reload = useCallback(async () => {
    if (leadId) await detailHook.loadDetail(leadId);
  }, [leadId, detailHook.loadDetail]);

  return {
    ...detailHook,
    reload,
  };
}
