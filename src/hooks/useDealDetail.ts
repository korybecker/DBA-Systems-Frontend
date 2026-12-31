/**
 * frontend/src/hooks/useDealDetail.ts
 *
 * Phase 5E.6 shared deal-detail/engagement/receipt state with request-sequence,
 * cancellation and live scope guards. Used by the Deals page (useDeals) and the
 * authorized deal-context route so stale list/detail/filter responses or
 * previous-session requests can never overwrite current state, and buyer
 * options/restricted detail are cleared or revalidated when live access
 * changes.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  APIError,
  apiCreateBuyerEngagement,
  apiCreateDealReceipt,
  apiGetDealByLead,
  apiGetOrgOperators,
  apiRecordDealEmailReply,
  apiSearchDealBuyers,
  apiUpdateBuyerEngagement,
  apiUpdateDeal,
  apiUpdateDealReceipt,
  apiVoidDealReceipt,
  type DealDetailResponse,
  type DealUpdatePayload,
  type OrgOperator,
} from '../api/client';
import { authState, canAccessBuyers } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import { workspaceContextScopeKey } from '../lib/workspaceContext';

export interface DealBuyerOption {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  qualification_status: string | null;
  purchasing_availability: string | null;
  relationship_status: string | null;
}

export type DealDetailStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'forbidden'
  | 'not_found'
  | 'disabled'
  | 'error';

export interface UseDealDetailOptions {
  onChanged?: () => void | Promise<void>;
  loadOperators?: boolean;
  loadBuyers?: boolean;
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  );
}

function classifyDealError(err: unknown): {
  status: Exclude<DealDetailStatus, 'idle' | 'loading' | 'ready'>;
  message: string;
} {
  const message = err instanceof Error && err.message
    ? err.message
    : 'Could not load deal details.';
  if (err instanceof APIError) {
    if (err.status === 403) return { status: 'forbidden', message };
    if (err.status === 404) {
      if (/not enabled|disabled|feature/i.test(message)) {
        return { status: 'disabled', message };
      }
      return { status: 'not_found', message };
    }
    if (err.status === 503) return { status: 'disabled', message };
  }
  return { status: 'error', message };
}

export function useDealDetail(options: UseDealDetailOptions = {}) {
  const { loadOperators = true, loadBuyers = true } = options;
  const onChangedRef = useRef(options.onChanged);
  onChangedRef.current = options.onChanged;

  const profile = authState.value.profile;
  const token = authState.value.token;
  const training = trainingContextActive.value;
  const scopeKey = profile && token
    ? workspaceContextScopeKey(profile, token, training)
    : null;
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const buyerAccess = canAccessBuyers.value;

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const selectedLeadIdRef = useRef<string | null>(null);
  const [detail, setDetail] = useState<DealDetailResponse | null>(null);
  const [buyers, setBuyers] = useState<DealBuyerOption[]>([]);
  const [operators, setOperators] = useState<OrgOperator[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailStatus, setDetailStatus] = useState<DealDetailStatus>('idle');
  const [detailError, setDetailError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const detailSeqRef = useRef(0);
  const detailAbortRef = useRef<AbortController | null>(null);
  const buyerSeqRef = useRef(0);
  const buyerAbortRef = useRef<AbortController | null>(null);
  const operatorSeqRef = useRef(0);
  const operatorAbortRef = useRef<AbortController | null>(null);
  const mutationSeqRef = useRef(0);

  // ── Buyer options (directory access required; cleared on live revocation) ──
  useEffect(() => {
    buyerSeqRef.current += 1;
    const seq = buyerSeqRef.current;
    buyerAbortRef.current?.abort();
    setBuyers([]);
    if (!loadBuyers || !buyerAccess) return;
    const controller = new AbortController();
    buyerAbortRef.current = controller;
    const requestScope = scopeRef.current;
    void apiSearchDealBuyers('', { signal: controller.signal })
      .then((res) => {
        if (
          seq !== buyerSeqRef.current ||
          requestScope !== scopeRef.current ||
          controller.signal.aborted
        ) return;
        setBuyers(res.items);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        if (seq !== buyerSeqRef.current || requestScope !== scopeRef.current) return;
        setBuyers([]);
      });
    return () => controller.abort();
  }, [scopeKey, buyerAccess, loadBuyers]);

  // ── Organization operators (coordinator/contributor selectors) ─────────────
  useEffect(() => {
    operatorSeqRef.current += 1;
    const seq = operatorSeqRef.current;
    operatorAbortRef.current?.abort();
    if (!loadOperators) {
      setOperators([]);
      return;
    }
    setOperators([]);
    const controller = new AbortController();
    operatorAbortRef.current = controller;
    const requestScope = scopeRef.current;
    void apiGetOrgOperators({ signal: controller.signal })
      .then((rows) => {
        if (
          seq !== operatorSeqRef.current ||
          requestScope !== scopeRef.current ||
          controller.signal.aborted
        ) return;
        setOperators(rows);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        if (seq !== operatorSeqRef.current || requestScope !== scopeRef.current) return;
        setOperators([]);
      });
    return () => controller.abort();
  }, [scopeKey, loadOperators]);

  // ── Detail loading with sequence/abort/scope guards ────────────────────────
  const loadDetail = useCallback(async (leadId: string) => {
    const seq = ++detailSeqRef.current;
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const requestScope = scopeRef.current;
    const sameSelected = selectedLeadIdRef.current === leadId;
    selectedLeadIdRef.current = leadId;
    setSelectedLeadId(leadId);
    if (!sameSelected) setDetail(null);
    setDetailLoading(true);
    setDetailStatus('loading');
    setDetailError(null);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiGetDealByLead(leadId, { signal: controller.signal });
      if (
        seq !== detailSeqRef.current ||
        requestScope !== scopeRef.current ||
        controller.signal.aborted
      ) return;
      setDetail(res);
      setDetailStatus('ready');
      setDetailError(null);
    } catch (err) {
      if (isAbortError(err)) return;
      if (seq !== detailSeqRef.current || requestScope !== scopeRef.current) return;
      const classified = classifyDealError(err);
      setDetail(null);
      setDetailStatus(classified.status);
      setDetailError(classified.message);
      setError(classified.message);
    } finally {
      if (
        seq === detailSeqRef.current &&
        requestScope === scopeRef.current &&
        !controller.signal.aborted
      ) {
        setDetailLoading(false);
      }
    }
  }, []);

  const clearDetail = useCallback(() => {
    detailSeqRef.current += 1;
    detailAbortRef.current?.abort();
    selectedLeadIdRef.current = null;
    setSelectedLeadId(null);
    setDetail(null);
    setDetailLoading(false);
    setDetailStatus('idle');
    setDetailError(null);
    setError(null);
    setSuccess(null);
  }, []);

  // ── Live scope/session changes: cancel in-flight loads, clear and revalidate
  const previousScopeRef = useRef<string | null>(scopeKey);
  useEffect(() => {
    if (previousScopeRef.current === scopeKey) return;
    previousScopeRef.current = scopeKey;
    detailSeqRef.current += 1;
    detailAbortRef.current?.abort();
    mutationSeqRef.current += 1;
    setSaving(false);
    setSuccess(null);
    setError(null);
    setDetailError(null);
    if (!scopeKey) {
      selectedLeadIdRef.current = null;
      setSelectedLeadId(null);
      setDetail(null);
      setDetailLoading(false);
      setDetailStatus('idle');
      return;
    }
    if (selectedLeadIdRef.current) {
      // Never keep showing restricted fields fetched under the previous scope
      // while the detail is revalidated against current live permissions.
      setDetail(null);
      setDetailStatus('loading');
      void loadDetail(selectedLeadIdRef.current);
    }
  }, [scopeKey, loadDetail]);

  // Unmount cleanup: abort every in-flight request so late responses cannot
  // update state or leak into a later session.
  useEffect(() => () => {
    detailSeqRef.current += 1;
    mutationSeqRef.current += 1;
    detailAbortRef.current?.abort();
    buyerAbortRef.current?.abort();
    operatorAbortRef.current?.abort();
  }, []);

  const beginMutation = () => {
    mutationSeqRef.current += 1;
    const seq = mutationSeqRef.current;
    const requestScope = scopeRef.current;
    const leadId = selectedLeadIdRef.current;
    setSaving(true);
    setError(null);
    setSuccess(null);
    return { seq, requestScope, leadId };
  };

  const finishMutation = (seq: number, requestScope: string | null) => {
    if (seq === mutationSeqRef.current && requestScope === scopeRef.current) {
      setSaving(false);
    }
  };

  const applyMutation = (
    res: DealDetailResponse,
    seq: number,
    requestScope: string | null,
    leadId: string | null,
    message: string,
  ): boolean => {
    if (
      seq !== mutationSeqRef.current ||
      requestScope !== scopeRef.current ||
      selectedLeadIdRef.current !== leadId
    ) return false;
    setDetail(res);
    setDetailStatus('ready');
    setDetailError(null);
    setSuccess(message);
    return true;
  };

  const saveDeal = useCallback(async (payload: DealUpdatePayload) => {
    const leadId = selectedLeadIdRef.current;
    if (!leadId) return;
    const { seq, requestScope } = beginMutation();
    try {
      const res = await apiUpdateDeal(leadId, payload);
      const applied = applyMutation(res, seq, requestScope, leadId, 'Deal updated.');
      if (applied) await onChangedRef.current?.();
    } catch (err) {
      if (seq === mutationSeqRef.current && requestScope === scopeRef.current) {
        setError(err instanceof Error ? err.message : 'Could not update the deal.');
      }
    } finally {
      finishMutation(seq, requestScope);
    }
  }, []);

  const addEngagement = useCallback(async (payload: {
    buyer_id: string;
    status?: string;
    channel?: string;
    offer_amount?: number | null;
    notes?: string | null;
    next_follow_up_at?: string | null;
  }) => {
    const leadId = selectedLeadIdRef.current;
    if (!leadId) return;
    const { seq, requestScope } = beginMutation();
    try {
      const res = await apiCreateBuyerEngagement(leadId, payload);
      const applied = applyMutation(res, seq, requestScope, leadId, 'Buyer engagement added.');
      if (applied) await onChangedRef.current?.();
    } catch (err) {
      if (seq === mutationSeqRef.current && requestScope === scopeRef.current) {
        setError(err instanceof Error ? err.message : 'Could not add buyer engagement.');
      }
    } finally {
      finishMutation(seq, requestScope);
    }
  }, []);

  const updateEngagement = useCallback(async (engagementId: string, payload: {
    status?: string;
    channel?: string;
    offer_amount?: number | null;
    notes?: string | null;
    next_follow_up_at?: string | null;
  }) => {
    const leadId = selectedLeadIdRef.current;
    const { seq, requestScope } = beginMutation();
    try {
      const res = await apiUpdateBuyerEngagement(engagementId, payload);
      const applied = applyMutation(res, seq, requestScope, leadId, 'Buyer engagement updated.');
      if (applied) await onChangedRef.current?.();
    } catch (err) {
      if (seq === mutationSeqRef.current && requestScope === scopeRef.current) {
        setError(err instanceof Error ? err.message : 'Could not update buyer engagement.');
      }
    } finally {
      finishMutation(seq, requestScope);
    }
  }, []);

  const recordEmailReply = useCallback(async (payload: {
    engagement_id?: string | null;
    buyer_id?: string | null;
    from_email?: string | null;
    subject?: string | null;
    received_at?: string | null;
    evidence_note: string;
  }) => {
    const leadId = selectedLeadIdRef.current;
    if (!leadId) return;
    const { seq, requestScope } = beginMutation();
    try {
      const res = await apiRecordDealEmailReply(leadId, payload);
      applyMutation(res, seq, requestScope, leadId, 'Verified email reply recorded.');
    } catch (err) {
      if (seq === mutationSeqRef.current && requestScope === scopeRef.current) {
        setError(err instanceof Error ? err.message : 'Could not record email reply.');
      }
    } finally {
      finishMutation(seq, requestScope);
    }
  }, []);

  const createReceipt = useCallback(async (payload: {
    amount: number;
    received_at?: string | null;
    evidence_note?: string | null;
    evidence_reference?: string | null;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    const leadId = selectedLeadIdRef.current;
    if (!leadId) return false;
    const { seq, requestScope } = beginMutation();
    try {
      const res = await apiCreateDealReceipt(leadId, payload);
      applyMutation(res, seq, requestScope, leadId, 'Receipt recorded.');
      return seq === mutationSeqRef.current && requestScope === scopeRef.current;
    } catch (err) {
      if (seq === mutationSeqRef.current && requestScope === scopeRef.current) {
        setError(err instanceof Error ? err.message : 'Could not record receipt.');
      }
      return false;
    } finally {
      finishMutation(seq, requestScope);
    }
  }, []);

  const updateReceipt = useCallback(async (receiptId: string, payload: {
    amount?: number;
    received_at?: string | null;
    evidence_note?: string | null;
    evidence_reference?: string | null;
    correction_reason: string;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    const leadId = selectedLeadIdRef.current;
    const { seq, requestScope } = beginMutation();
    try {
      const res = await apiUpdateDealReceipt(receiptId, payload);
      applyMutation(res, seq, requestScope, leadId, 'Receipt corrected.');
      return seq === mutationSeqRef.current && requestScope === scopeRef.current;
    } catch (err) {
      if (seq === mutationSeqRef.current && requestScope === scopeRef.current) {
        setError(err instanceof Error ? err.message : 'Could not correct receipt.');
      }
      return false;
    } finally {
      finishMutation(seq, requestScope);
    }
  }, []);

  const voidReceipt = useCallback(async (receiptId: string, payload: {
    correction_reason: string;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    const leadId = selectedLeadIdRef.current;
    const { seq, requestScope } = beginMutation();
    try {
      const res = await apiVoidDealReceipt(receiptId, payload);
      applyMutation(res, seq, requestScope, leadId, 'Receipt voided.');
      return seq === mutationSeqRef.current && requestScope === scopeRef.current;
    } catch (err) {
      if (seq === mutationSeqRef.current && requestScope === scopeRef.current) {
        setError(err instanceof Error ? err.message : 'Could not void receipt.');
      }
      return false;
    } finally {
      finishMutation(seq, requestScope);
    }
  }, []);

  const reloadDetail = useCallback(async () => {
    if (selectedLeadIdRef.current) await loadDetail(selectedLeadIdRef.current);
  }, [loadDetail]);

  return {
    scopeKey,
    selectedLeadId,
    detail,
    buyers,
    operators,
    detailLoading,
    detailStatus,
    detailError,
    saving,
    error,
    success,
    loadDetail,
    clearDetail,
    reloadDetail,
    saveDeal,
    addEngagement,
    updateEngagement,
    recordEmailReply,
    createReceipt,
    updateReceipt,
    voidReceipt,
  };
}
