/**
 * frontend/src/hooks/useDealDetail.ts
 *
 * Phase 5E.6/5E.7 shared deal-detail/engagement/receipt state with
 * request-sequence, cancellation, live-scope and workspace-revalidation
 * guards. Used by the Deals page (useDeals) and the authorized deal-context
 * route so stale list/detail/filter responses, outdated mutation UI responses
 * or previous-session requests can never overwrite current state, and buyer
 * options/restricted detail are cleared or revalidated when live access or
 * responsibility changes.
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
import { canAccessBuyers } from '../lib/auth';
import { useWorkspaceRevalidationTick } from './useWorkspaceRevalidation';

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

interface MutationContext {
  seq: number;
  epoch: number;
  requestScope: string | null;
  leadId: string | null;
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
    if (err.status === 401 || err.status === 403) return { status: 'forbidden', message };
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

  const { scopeKey, tick: workspaceRevalidationTick } = useWorkspaceRevalidationTick();
  const scopeRef = useRef<string | null>(scopeKey);
  scopeRef.current = scopeKey;
  const buyerAccess = canAccessBuyers.value;

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const selectedLeadIdRef = useRef<string | null>(null);
  const [detail, setDetail] = useState<DealDetailResponse | null>(null);
  const detailRef = useRef<DealDetailResponse | null>(null);
  const setCurrentDetail = useCallback((next: DealDetailResponse | null) => {
    detailRef.current = next;
    setDetail(next);
  }, []);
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
  const selectionEpochRef = useRef(0);
  const mountedRef = useRef(true);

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

  // ── Organization operators (coordinator/contributor selectors) ────────────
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
  // Initial loads and selection changes replace the surface with an explicit
  // loading state. Same-record background revalidation (bounded workspace tick,
  // manual refresh, post-mutation reconcile) keeps the mounted surface and any
  // unsaved drafts intact: no loading flip, no mutation ownership bump, and no
  // cleared busy state. Authorization/not-found responses still clear data.
  const loadDetail = useCallback(async (
    leadId: string,
    options?: { background?: boolean },
  ) => {
    const seq = ++detailSeqRef.current;
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const requestScope = scopeRef.current;
    const sameSelected = selectedLeadIdRef.current === leadId;
    const background = sameSelected
      && detailRef.current !== null
      && options?.background !== false;
    if (!background) {
      selectionEpochRef.current += 1;
      mutationSeqRef.current += 1;
      selectedLeadIdRef.current = leadId;
      setSelectedLeadId(leadId);
      if (!sameSelected) setCurrentDetail(null);
      setDetailLoading(true);
      setDetailStatus('loading');
      setDetailError(null);
      setError(null);
      setSuccess(null);
      setSaving(false);
    }
    try {
      const res = await apiGetDealByLead(leadId, { signal: controller.signal });
      if (
        seq !== detailSeqRef.current ||
        requestScope !== scopeRef.current ||
        controller.signal.aborted
      ) return;
      setCurrentDetail(res);
      setDetailStatus('ready');
      setDetailError(null);
    } catch (err) {
      if (isAbortError(err)) return;
      if (seq !== detailSeqRef.current || requestScope !== scopeRef.current) return;
      const classified = classifyDealError(err);
      if (background && classified.status === 'error') {
        // Transient background failure: keep the last authorized view and
        // drafts until the next bounded revalidation succeeds or access is
        // authoritatively revoked.
        return;
      }
      if (background) {
        selectionEpochRef.current += 1;
        mutationSeqRef.current += 1;
        setSaving(false);
        setSuccess(null);
      }
      setCurrentDetail(null);
      setDetailLoading(false);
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
  }, [setCurrentDetail]);

  const clearDetail = useCallback(() => {
    detailSeqRef.current += 1;
    detailAbortRef.current?.abort();
    selectionEpochRef.current += 1;
    mutationSeqRef.current += 1;
    selectedLeadIdRef.current = null;
    setSelectedLeadId(null);
    setCurrentDetail(null);
    setDetailLoading(false);
    setDetailStatus('idle');
    setDetailError(null);
    setError(null);
    setSuccess(null);
    setSaving(false);
  }, []);

  // ── Live scope/session changes: cancel in-flight loads, clear and revalidate
  const previousScopeRef = useRef<string | null>(scopeKey);
  useEffect(() => {
    if (previousScopeRef.current === scopeKey) return;
    previousScopeRef.current = scopeKey;
    detailSeqRef.current += 1;
    detailAbortRef.current?.abort();
    selectionEpochRef.current += 1;
    mutationSeqRef.current += 1;
    setSaving(false);
    setSuccess(null);
    setError(null);
    setDetailError(null);
    if (!scopeKey) {
      selectedLeadIdRef.current = null;
      setSelectedLeadId(null);
      setCurrentDetail(null);
      setDetailLoading(false);
      setDetailStatus('idle');
      return;
    }
    if (selectedLeadIdRef.current) {
      // Never keep showing restricted fields fetched under the previous scope
      // while the detail is revalidated against current live permissions.
      setCurrentDetail(null);
      setDetailStatus('loading');
      void loadDetail(selectedLeadIdRef.current);
    }
  }, [scopeKey, loadDetail, setCurrentDetail]);

  // ── Bounded live responsibility/collaboration/team revalidation ───────────
  // A new authoritative workspace context snapshot can follow responsibility
  // transfers, collaborator removal, task reassignment, manager reporting
  // changes or access revocation without changing the scope key. Revalidate
  // the mounted detail and invalidate any outdated mutation UI ownership.
  const previousRevalidationTickRef = useRef(workspaceRevalidationTick);
  useEffect(() => {
    if (previousRevalidationTickRef.current === workspaceRevalidationTick) return;
    previousRevalidationTickRef.current = workspaceRevalidationTick;
    if (!scopeKey || !selectedLeadIdRef.current) return;
    void loadDetail(selectedLeadIdRef.current);
  }, [workspaceRevalidationTick, scopeKey, loadDetail]);

  // Unmount cleanup: abort every in-flight request so late responses cannot
  // update state or leak into a later session.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      detailSeqRef.current += 1;
      selectionEpochRef.current += 1;
      mutationSeqRef.current += 1;
      detailAbortRef.current?.abort();
      buyerAbortRef.current?.abort();
      operatorAbortRef.current?.abort();
    };
  }, []);

  const beginMutation = (): MutationContext => {
    mutationSeqRef.current += 1;
    const seq = mutationSeqRef.current;
    const requestScope = scopeRef.current;
    const leadId = selectedLeadIdRef.current;
    setSaving(true);
    setError(null);
    setSuccess(null);
    return {
      seq,
      epoch: selectionEpochRef.current,
      requestScope,
      leadId,
    };
  };

  const isCurrentMutation = (ctx: MutationContext): boolean =>
    mountedRef.current
    && ctx.seq === mutationSeqRef.current
    && ctx.epoch === selectionEpochRef.current
    && ctx.requestScope === scopeRef.current
    && selectedLeadIdRef.current === ctx.leadId;

  const finishMutation = (ctx: MutationContext) => {
    if (
      mountedRef.current
      && ctx.seq === mutationSeqRef.current
      && ctx.epoch === selectionEpochRef.current
      && ctx.requestScope === scopeRef.current
    ) {
      setSaving(false);
    }
  };

  const applyMutation = (
    res: DealDetailResponse,
    ctx: MutationContext,
    message: string,
  ): boolean => {
    if (!isCurrentMutation(ctx)) return false;
    // A durable mutation response is fresher than any in-flight background
    // detail refresh; invalidate that refresh so it cannot overwrite it.
    detailSeqRef.current += 1;
    setCurrentDetail(res);
    setDetailStatus('ready');
    setDetailError(null);
    setSuccess(message);
    return true;
  };

  // A completed server mutation is durable even when its client response is
  // stale because of a newer selection, refresh or session/permission change.
  // Never apply its return payload to the current view; reconcile instead.
  const reconcileStaleSuccess = (ctx: MutationContext) => {
    if (!mountedRef.current) return;
    if (!ctx.requestScope || ctx.requestScope !== scopeRef.current) return;
    if (!ctx.leadId) return;
    void Promise.resolve(onChangedRef.current?.()).catch(() => undefined);
    if (selectedLeadIdRef.current === ctx.leadId) {
      void loadDetail(ctx.leadId);
    }
  };

  const runMutation = useCallback(async (
    fn: () => Promise<DealDetailResponse>,
    successMessage: string,
    failureMessage: string,
  ): Promise<boolean> => {
    const ctx = beginMutation();
    try {
      const res = await fn();
      if (applyMutation(res, ctx, successMessage)) {
        await onChangedRef.current?.();
        // Selection, session, authorization scope or a newer mutation may
        // have moved on while onChanged awaited. The server change is durable,
        // but this response no longer owns the visible form: never hand it
        // back to a caller that could reconcile it into another record.
        if (isCurrentMutation(ctx)) return true;
        if (
          mountedRef.current
          && ctx.requestScope
          && ctx.requestScope === scopeRef.current
          && ctx.leadId
          && selectedLeadIdRef.current === ctx.leadId
        ) {
          void loadDetail(ctx.leadId);
        }
        return false;
      }
      reconcileStaleSuccess(ctx);
      return false;
    } catch (err) {
      if (isCurrentMutation(ctx)) {
        setError(err instanceof Error ? err.message : failureMessage);
      }
      return false;
    } finally {
      finishMutation(ctx);
    }
  }, [loadDetail, setCurrentDetail]);

  const saveDeal = useCallback(async (payload: DealUpdatePayload): Promise<DealDetailResponse | null> => {
    const leadId = selectedLeadIdRef.current;
    if (!leadId) return null;
    let persisted: DealDetailResponse | null = null;
    const ok = await runMutation(
      async () => {
        const res = await apiUpdateDeal(leadId, payload);
        persisted = res;
        return res;
      },
      'Deal updated.',
      'Could not update the deal.',
    );
    return ok ? persisted : null;
  }, [runMutation]);

  const addEngagement = useCallback(async (payload: {
    buyer_id: string;
    status?: string;
    channel?: string;
    offer_amount?: number | null;
    notes?: string | null;
    next_follow_up_at?: string | null;
  }) => {
    if (!selectedLeadIdRef.current) return;
    await runMutation(
      () => apiCreateBuyerEngagement(selectedLeadIdRef.current!, payload),
      'Buyer engagement added.',
      'Could not add buyer engagement.',
    );
  }, [runMutation]);

  const updateEngagement = useCallback(async (engagementId: string, payload: {
    status?: string;
    channel?: string;
    offer_amount?: number | null;
    notes?: string | null;
    next_follow_up_at?: string | null;
  }) => {
    await runMutation(
      () => apiUpdateBuyerEngagement(engagementId, payload),
      'Buyer engagement updated.',
      'Could not update buyer engagement.',
    );
  }, [runMutation]);

  const recordEmailReply = useCallback(async (payload: {
    engagement_id?: string | null;
    buyer_id?: string | null;
    from_email?: string | null;
    subject?: string | null;
    received_at?: string | null;
    evidence_note: string;
  }) => {
    if (!selectedLeadIdRef.current) return;
    await runMutation(
      () => apiRecordDealEmailReply(selectedLeadIdRef.current!, payload),
      'Verified email reply recorded.',
      'Could not record email reply.',
    );
  }, [runMutation]);

  const createReceipt = useCallback(async (payload: {
    amount: number;
    received_at?: string | null;
    evidence_note?: string | null;
    evidence_reference?: string | null;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    if (!selectedLeadIdRef.current) return false;
    return runMutation(
      () => apiCreateDealReceipt(selectedLeadIdRef.current!, payload),
      'Receipt recorded.',
      'Could not record receipt.',
    );
  }, [runMutation]);

  const updateReceipt = useCallback(async (receiptId: string, payload: {
    amount?: number;
    received_at?: string | null;
    evidence_note?: string | null;
    evidence_reference?: string | null;
    correction_reason: string;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    if (!selectedLeadIdRef.current) return false;
    return runMutation(
      () => apiUpdateDealReceipt(receiptId, payload),
      'Receipt corrected.',
      'Could not correct receipt.',
    );
  }, [runMutation]);

  const voidReceipt = useCallback(async (receiptId: string, payload: {
    correction_reason: string;
    idempotency_key?: string | null;
  }): Promise<boolean> => {
    if (!selectedLeadIdRef.current) return false;
    return runMutation(
      () => apiVoidDealReceipt(receiptId, payload),
      'Receipt voided.',
      'Could not void receipt.',
    );
  }, [runMutation]);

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
