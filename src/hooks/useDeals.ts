/**
 * frontend/src/hooks/useDeals.ts
 *
 * Phase 4D deal lifecycle data hook: paginated deal list, lead deal detail,
 * buyer engagement workflow, verified email reply logging and coordinator
 * options. All requests go through api/client.ts.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  apiGetDealByLead,
  apiListDeals,
  apiUpdateDeal,
  apiCreateBuyerEngagement,
  apiUpdateBuyerEngagement,
  apiRecordDealEmailReply,
  apiCreateDealReceipt,
  apiUpdateDealReceipt,
  apiVoidDealReceipt,
  apiSearchDealBuyers,
  apiGetOrgOperators,
  type DealDetailResponse,
  type DealUpdatePayload,
  type DealsListResponse,
  type OrgOperator,
} from '../api/client';
import { canAccessBuyers } from '../lib/auth';
import { useUrlFilters } from './useUrlFilters';

export interface DealBuyerOption {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  qualification_status: string | null;
  purchasing_availability: string | null;
  relationship_status: string | null;
}

export function useDeals() {
  const [list, setList] = useState<DealsListResponse | null>(null);
  const [page, setPage] = useState(1);
  const [urlFilters, setUrlFilters] = useUrlFilters({
    stage: '',
    scope: '',
    responsibility: '',
  });
  const stageFilter = urlFilters.stage;
  const scopeFilter = urlFilters.scope;
  const responsibilityFilter = urlFilters.responsibility;
  const setStageFilter = useCallback(
    (value: string) => setUrlFilters({ stage: value }),
    [setUrlFilters],
  );
  const setScopeFilter = useCallback(
    (value: string) => setUrlFilters({ scope: value }),
    [setUrlFilters],
  );
  const setResponsibilityFilter = useCallback(
    (value: string) => setUrlFilters({ responsibility: value }),
    [setUrlFilters],
  );
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DealDetailResponse | null>(null);
  const [buyers, setBuyers] = useState<DealBuyerOption[]>([]);
  const [operators, setOperators] = useState<OrgOperator[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadList = useCallback(async (nextPage = page) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiListDeals({
        page: nextPage,
        per_page: 25,
        stage: stageFilter || undefined,
        scope: scopeFilter || undefined,
        responsibility: responsibilityFilter || undefined,
      });
      setList(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load deals.');
    } finally {
      setIsLoading(false);
    }
  }, [page, stageFilter, scopeFilter, responsibilityFilter]);

  useEffect(() => {
    void loadList(page);
  }, [page, stageFilter, scopeFilter, responsibilityFilter, loadList]);

  useEffect(() => {
    setPage(1);
  }, [stageFilter, scopeFilter, responsibilityFilter]);

  useEffect(() => {
    void apiGetOrgOperators().then(setOperators).catch(() => setOperators([]));
    if (canAccessBuyers.value) {
      void apiSearchDealBuyers('').then((res) => setBuyers(res.items)).catch(() => setBuyers([]));
    } else {
      setBuyers([]);
    }
  }, []);

  const loadDetail = useCallback(async (leadId: string) => {
    setDetailLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiGetDealByLead(leadId);
      setDetail(res);
      setSelectedLeadId(leadId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load deal details.');
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const clearDetail = useCallback(() => {
    setDetail(null);
    setSelectedLeadId(null);
    setError(null);
    setSuccess(null);
  }, []);

  const saveDeal = useCallback(async (payload: DealUpdatePayload) => {
    if (!selectedLeadId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiUpdateDeal(selectedLeadId, payload);
      setDetail(res);
      setSuccess('Deal updated.');
      await loadList(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the deal.');
    } finally {
      setSaving(false);
    }
  }, [selectedLeadId, page, stageFilter, loadList]);

  const addEngagement = useCallback(async (payload: {
    buyer_id: string;
    status?: string;
    channel?: string;
    offer_amount?: number | null;
    notes?: string | null;
    next_follow_up_at?: string | null;
  }) => {
    if (!selectedLeadId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiCreateBuyerEngagement(selectedLeadId, payload);
      setDetail(res);
      setSuccess('Buyer engagement added.');
      await loadList(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add buyer engagement.');
    } finally {
      setSaving(false);
    }
  }, [selectedLeadId, page, stageFilter, loadList]);

  const updateEngagement = useCallback(async (engagementId: string, payload: {
    status?: string;
    channel?: string;
    offer_amount?: number | null;
    notes?: string | null;
    next_follow_up_at?: string | null;
  }) => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiUpdateBuyerEngagement(engagementId, payload);
      setDetail(res);
      setSuccess('Buyer engagement updated.');
      await loadList(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update buyer engagement.');
    } finally {
      setSaving(false);
    }
  }, [page, stageFilter, loadList]);

  const recordEmailReply = useCallback(async (payload: {
    engagement_id?: string | null;
    buyer_id?: string | null;
    from_email?: string | null;
    subject?: string | null;
    received_at?: string | null;
    evidence_note: string;
  }) => {
    if (!selectedLeadId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRecordDealEmailReply(selectedLeadId, payload);
      setDetail(res);
      setSuccess('Verified email reply recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record email reply.');
    } finally {
      setSaving(false);
    }
  }, [selectedLeadId]);

  const createReceipt = useCallback(async (payload: {
    amount: number;
    received_at?: string | null;
    evidence_note?: string | null;
    evidence_reference?: string | null;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    if (!selectedLeadId) return false;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiCreateDealReceipt(selectedLeadId, payload);
      setDetail(res);
      setSuccess('Receipt recorded.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record receipt.');
      return false;
    } finally {
      setSaving(false);
    }
  }, [selectedLeadId]);

  const updateReceipt = useCallback(async (receiptId: string, payload: {
    amount?: number;
    received_at?: string | null;
    evidence_note?: string | null;
    evidence_reference?: string | null;
    correction_reason: string;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiUpdateDealReceipt(receiptId, payload);
      setDetail(res);
      setSuccess('Receipt corrected.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not correct receipt.');
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const voidReceipt = useCallback(async (receiptId: string, payload: {
    correction_reason: string;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiVoidDealReceipt(receiptId, payload);
      setDetail(res);
      setSuccess('Receipt voided.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not void receipt.');
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    list,
    page,
    setPage,
    stageFilter,
    setStageFilter,
    scopeFilter,
    setScopeFilter,
    responsibilityFilter,
    setResponsibilityFilter,
    selectedLeadId,
    detail,
    buyers,
    operators,
    isLoading,
    detailLoading,
    saving,
    error,
    success,
    loadList,
    loadDetail,
    clearDetail,
    saveDeal,
    addEngagement,
    updateEngagement,
    recordEmailReply,
    createReceipt,
    updateReceipt,
    voidReceipt,
  };
}
