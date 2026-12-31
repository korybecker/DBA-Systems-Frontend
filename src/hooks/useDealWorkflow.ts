/**
 * frontend/src/hooks/useDealWorkflow.ts
 *
 * Phase 5D/5E.6/5E.7: deal-level release/readiness, departmental
 * responsibilities, handoffs, collaborators, management assignment, and
 * inactive-owner resolution for a single canonical deal. All API calls live
 * here. Responses and action UI are isolated by deal/scope/revalidation
 * epoch so stale selections or permission changes cannot apply.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  APIError,
  apiAcceptDealHandoff,
  apiAddDealCollaborator,
  apiAssignDealResponsibility,
  apiClaimDealHandoff,
  apiCreateDealHandoff,
  apiDeclineDealHandoff,
  apiGetDealReadiness,
  apiGetDealWorkflow,
  apiGetDealWorkflowEligibleOperators,
  apiGetInactiveDealResponsibilities,
  apiReassignDealHandoff,
  apiRecordDealContractEvidence,
  apiReleaseDealToDispositions,
  apiRemoveDealCollaborator,
  apiReturnDealHandoff,
  apiUpdateDealReadiness,
  apiWithdrawDealHandoff,
  type DealDepartment,
  type DealInactiveResponsibilityRow,
  type DealReadinessResponse,
  type DealWorkflowEligibleOperator,
  type DealWorkflowResponse,
} from '../api/client';
import { useWorkspaceRevalidationTick } from './useWorkspaceRevalidation';

export function useDealWorkflow(dealId: string | null, onChanged?: () => void | Promise<void>) {
  const [readiness, setReadiness] = useState<DealReadinessResponse | null>(null);
  const [workflow, setWorkflow] = useState<DealWorkflowResponse | null>(null);
  const [eligible, setEligible] = useState<Record<DealDepartment, DealWorkflowEligibleOperator[]>>({
    dispositions: [],
    transaction_coordination: [],
  });
  const [inactive, setInactive] = useState<DealInactiveResponsibilityRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingEligible, setIsLoadingEligible] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const { scopeKey, tick: workspaceRevalidationTick } = useWorkspaceRevalidationTick();
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const dealIdRef = useRef(dealId);
  dealIdRef.current = dealId;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  const mountedRef = useRef(true);
  const refreshSeqRef = useRef(0);
  const actionSeqRef = useRef(0);
  const viewEpochRef = useRef(0);

  const refresh = useCallback(async (background = false) => {
    const seq = ++refreshSeqRef.current;
    const requestDealId = dealId;
    const requestScope = scopeRef.current;
    const requestEpoch = viewEpochRef.current;
    const isCurrent = () => (
      mountedRef.current
      && seq === refreshSeqRef.current
      && requestDealId === dealIdRef.current
      && requestScope === scopeRef.current
      && requestEpoch === viewEpochRef.current
    );
    if (!dealId) {
      setIsLoading(false);
      setReadiness(null);
      setWorkflow(null);
      return;
    }
    if (!background) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const [nextReadiness, nextWorkflow] = await Promise.all([
        apiGetDealReadiness(dealId),
        apiGetDealWorkflow(dealId),
      ]);
      if (!isCurrent()) return;
      setReadiness(nextReadiness);
      setWorkflow(nextWorkflow);
      setDisabled(false);
      setError(null);
    } catch (err) {
      if (!isCurrent()) return;
      if (err instanceof APIError && err.status === 404 && /not enabled|Phase 5D/i.test(err.message)) {
        if (background) {
          viewEpochRef.current += 1;
          actionSeqRef.current += 1;
          setBusyAction(null);
          setIsLoading(false);
        }
        setDisabled(true);
        setReadiness(null);
        setWorkflow(null);
        setError(null);
      } else if (err instanceof APIError && (err.status === 401 || err.status === 403 || err.status === 404)) {
        if (background) {
          viewEpochRef.current += 1;
          actionSeqRef.current += 1;
          setBusyAction(null);
          setIsLoading(false);
        }
        setReadiness(null);
        setWorkflow(null);
        setEligible({ dispositions: [], transaction_coordination: [] });
        setInactive([]);
        setError(err.message || 'You no longer have access to this deal workflow.');
      } else if (!background) {
        setError(err instanceof Error ? err.message : 'Failed to load deal workflow.');
      }
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }, [dealId]);

  const previousDealRef = useRef<string | null>(dealId);
  const previousScopeRef = useRef<string | null>(scopeKey);
  const initializedRef = useRef(false);
  useEffect(() => {
    const dealChanged = previousDealRef.current !== dealId;
    const scopeChanged = previousScopeRef.current !== scopeKey;
    previousDealRef.current = dealId;
    previousScopeRef.current = scopeKey;
    const first = !initializedRef.current;
    initializedRef.current = true;
    const background = !first && !dealChanged && !scopeChanged;
    if (!background) {
      viewEpochRef.current += 1;
      actionSeqRef.current += 1;
      setBusyAction(null);
      setActionError(null);
      setNotice(null);
      setIsLoadingEligible(null);
      setReadiness(null);
      setWorkflow(null);
      setEligible({ dispositions: [], transaction_coordination: [] });
      setInactive([]);
      setDisabled(false);
      setError(null);
    }
    void refresh(background);
  }, [dealId, scopeKey, workspaceRevalidationTick, refresh]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshSeqRef.current += 1;
      actionSeqRef.current += 1;
      viewEpochRef.current += 1;
    };
  }, []);

  const loadEligible = useCallback(async (department: DealDepartment, q?: string) => {
    const requestDealId = dealIdRef.current;
    const requestScope = scopeRef.current;
    const requestEpoch = viewEpochRef.current;
    const isCurrent = () => (
      mountedRef.current
      && requestDealId === dealIdRef.current
      && requestScope === scopeRef.current
      && requestEpoch === viewEpochRef.current
    );
    setIsLoadingEligible(department);
    try {
      const res = await apiGetDealWorkflowEligibleOperators(department, q);
      if (!isCurrent()) return [];
      setEligible((prev) => ({ ...prev, [department]: res.items || [] }));
      return res.items || [];
    } catch (err) {
      if (isCurrent()) {
        setActionError(err instanceof Error ? err.message : 'Failed to load eligible operators.');
      }
      return [];
    } finally {
      if (isCurrent()) setIsLoadingEligible(null);
    }
  }, []);

  const loadInactive = useCallback(async () => {
    const requestDealId = dealIdRef.current;
    const requestScope = scopeRef.current;
    const requestEpoch = viewEpochRef.current;
    const isCurrent = () => (
      mountedRef.current
      && requestDealId === dealIdRef.current
      && requestScope === scopeRef.current
      && requestEpoch === viewEpochRef.current
    );
    try {
      const res = await apiGetInactiveDealResponsibilities();
      if (!isCurrent()) return;
      setInactive(res.items || []);
    } catch (err) {
      if (isCurrent()) {
        setActionError(err instanceof Error ? err.message : 'Failed to load inactive owners.');
      }
    }
  }, []);

  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, successMessage: string) => {
      const actionSeq = ++actionSeqRef.current;
      const requestDealId = dealIdRef.current;
      const requestScope = scopeRef.current;
      const requestEpoch = viewEpochRef.current;
      const isCurrent = () => (
        mountedRef.current
        && actionSeq === actionSeqRef.current
        && requestEpoch === viewEpochRef.current
        && requestDealId === dealIdRef.current
        && requestScope === scopeRef.current
      );
      setBusyAction(key);
      setActionError(null);
      setNotice(null);
      try {
        await fn();
        if (!isCurrent()) {
          // Server-side recording is durable; reconcile authoritative state
          // only when the same deal and live scope remain mounted.
          if (
            mountedRef.current
            && requestDealId
            && requestDealId === dealIdRef.current
            && requestScope === scopeRef.current
          ) {
            void refresh();
            void Promise.resolve(onChangedRef.current?.()).catch(() => undefined);
          }
          return false;
        }
        setNotice(successMessage);
        await refresh();
        if (isCurrent()) await Promise.resolve(onChangedRef.current?.());
        return true;
      } catch (err) {
        if (!isCurrent()) return false;
        if (err instanceof APIError && (err.status === 409 || err.status === 404)) {
          setActionError(err.message);
          // Stale-action conflict: refresh so the UI reflects current state.
          await refresh();
        } else {
          setActionError(err instanceof Error ? err.message : 'Action failed.');
        }
        return false;
      } finally {
        if (isCurrent()) setBusyAction(null);
      }
    },
    [refresh],
  );

  const recordEvidence = useCallback(
    (payload: Parameters<typeof apiRecordDealContractEvidence>[1]) =>
      runAction('evidence', () => apiRecordDealContractEvidence(dealId!, payload), 'Contract evidence recorded.'),
    [dealId, runAction],
  );
  const updateReadinessItem = useCallback(
    (itemKey: string, status: 'incomplete' | 'complete' | 'not_applicable', notes?: string | null) =>
      runAction(
        'readiness:' + itemKey,
        () => apiUpdateDealReadiness(dealId!, [{ item_key: itemKey, status, notes: notes ?? null }]),
        'Readiness checklist updated.',
      ),
    [dealId, runAction],
  );
  const releaseDeal = useCallback(
    (note: string | null, releaseToQueue: boolean) =>
      runAction(
        'release',
        () => apiReleaseDealToDispositions(dealId!, { note, release_to_queue: releaseToQueue }),
        'Deal released to Dispositions.',
      ),
    [dealId, runAction],
  );
  const createHandoff = useCallback(
    (department: DealDepartment, toOperatorId: string | null, note?: string | null) =>
      runAction(
        'create:' + department,
        () => apiCreateDealHandoff(dealId!, {
          department,
          to_operator_id: toOperatorId,
          request_note: note ?? null,
          idempotency_key: `deal-handoff-${dealId}-${department}-${Date.now()}`,
        }),
        toOperatorId ? 'Directed departmental handoff offer created.' : 'Added to shared departmental queue.',
      ),
    [dealId, runAction],
  );
  const claim = useCallback((id: string) => runAction('claim:' + id, () => apiClaimDealHandoff(id), 'Claimed from departmental queue.'), [runAction]);
  const accept = useCallback((id: string) => runAction('accept:' + id, () => apiAcceptDealHandoff(id), 'Departmental handoff accepted.'), [runAction]);
  const decline = useCallback((id: string, reason: string) => runAction('decline:' + id, () => apiDeclineDealHandoff(id, reason), 'Departmental handoff declined.'), [runAction]);
  const withdraw = useCallback((id: string, reason: string) => runAction('withdraw:' + id, () => apiWithdrawDealHandoff(id, reason), 'Departmental handoff withdrawn.'), [runAction]);
  const returnHandoff = useCallback((id: string, reason: string) => runAction('return:' + id, () => apiReturnDealHandoff(id, reason), 'Responsibility returned to the departmental queue.'), [runAction]);
  const reassign = useCallback((id: string, toOperatorId: string, reason: string) => runAction('reassign:' + id, () => apiReassignDealHandoff(id, toOperatorId, reason), 'Departmental handoff reassigned.'), [runAction]);
  const assignResponsibility = useCallback(
    (department: DealDepartment, operatorId: string | null, reason: string) =>
      runAction(
        'assign:' + department,
        () => apiAssignDealResponsibility(dealId!, department, operatorId, reason),
        operatorId ? 'Departmental responsibility assigned by management.' : 'Departmental responsibility cleared.',
      ),
    [dealId, runAction],
  );
  const addCollaborator = useCallback(
    (operatorId: string, reason?: string | null) =>
      runAction('collab:add', () => apiAddDealCollaborator(dealId!, operatorId, reason ?? null), 'Collaborator added.'),
    [dealId, runAction],
  );
  const removeCollaborator = useCallback(
    (operatorId: string, reason?: string | null) =>
      runAction('collab:remove:' + operatorId, () => apiRemoveDealCollaborator(dealId!, operatorId, reason ?? null), 'Collaborator removed.'),
    [dealId, runAction],
  );

  return {
    readiness,
    workflow,
    eligible,
    inactive,
    isLoading,
    isLoadingEligible,
    disabled,
    error,
    actionError,
    notice,
    busyAction,
    refresh,
    loadEligible,
    loadInactive,
    recordEvidence,
    updateReadinessItem,
    releaseDeal,
    createHandoff,
    claim,
    accept,
    decline,
    withdraw,
    returnHandoff,
    reassign,
    assignResponsibility,
    addCollaborator,
    removeCollaborator,
    clearActionError: () => setActionError(null),
    clearNotice: () => setNotice(null),
  };
}
