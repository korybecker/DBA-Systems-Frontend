/**
 * frontend/src/hooks/useDealWorkflow.ts
 *
 * Phase 5D: deal-level release/readiness, departmental responsibilities,
 * handoffs, collaborators, management assignment, and inactive-owner
 * resolution for a single canonical deal. All API calls live here.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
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

  const refresh = useCallback(async () => {
    if (!dealId) {
      setIsLoading(false);
      setReadiness(null);
      setWorkflow(null);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [nextReadiness, nextWorkflow] = await Promise.all([
        apiGetDealReadiness(dealId),
        apiGetDealWorkflow(dealId),
      ]);
      setReadiness(nextReadiness);
      setWorkflow(nextWorkflow);
      setDisabled(false);
    } catch (err) {
      if (err instanceof APIError && err.status === 404 && /not enabled|Phase 5D/i.test(err.message)) {
        setDisabled(true);
        setReadiness(null);
        setWorkflow(null);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load deal workflow.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [dealId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadEligible = useCallback(async (department: DealDepartment, q?: string) => {
    setIsLoadingEligible(department);
    try {
      const res = await apiGetDealWorkflowEligibleOperators(department, q);
      setEligible((prev) => ({ ...prev, [department]: res.items || [] }));
      return res.items || [];
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load eligible operators.');
      return [];
    } finally {
      setIsLoadingEligible(null);
    }
  }, []);

  const loadInactive = useCallback(async () => {
    try {
      const res = await apiGetInactiveDealResponsibilities();
      setInactive(res.items || []);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load inactive owners.');
    }
  }, []);

  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, successMessage: string) => {
      setBusyAction(key);
      setActionError(null);
      setNotice(null);
      try {
        await fn();
        setNotice(successMessage);
        await refresh();
        await Promise.resolve(onChanged?.());
        return true;
      } catch (err) {
        if (err instanceof APIError && (err.status === 409 || err.status === 404)) {
          setActionError(err.message);
          // Stale-action conflict: refresh so the UI reflects current state.
          await refresh();
        } else {
          setActionError(err instanceof Error ? err.message : 'Action failed.');
        }
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [refresh, onChanged],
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
