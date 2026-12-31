/**
 * frontend/src/hooks/useDealHandoffInbox.ts
 *
 * Phase 5D: shared departmental queue, incoming/outgoing directed handoffs,
 * and management oversight list for My Work. Actions call the 5D.1 APIs.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  APIError,
  apiAcceptDealHandoff,
  apiClaimDealHandoff,
  apiDeclineDealHandoff,
  apiGetDealHandoffs,
  apiGetDealWorkflowEligibleOperators,
  apiReassignDealHandoff,
  apiReturnDealHandoff,
  apiWithdrawDealHandoff,
  type DealDepartment,
  type DealWorkflowEligibleOperator,
  type DealWorkflowHandoff,
} from '../api/client';

export type DealHandoffBox = 'queue' | 'incoming' | 'outgoing' | 'all';

export interface DealHandoffInboxOptions {
  initialBox?: DealHandoffBox;
  initialDepartment?: DealDepartment | '';
}

export function useDealHandoffInbox(
  onChanged?: () => void | Promise<void>,
  options?: DealHandoffInboxOptions,
) {
  const [box, setBox] = useState<DealHandoffBox>(options?.initialBox || 'incoming');
  const [department, setDepartment] = useState<DealDepartment | ''>(
    options?.initialDepartment || '',
  );
  const [items, setItems] = useState<DealWorkflowHandoff[]>([]);
  const [eligible, setEligible] = useState<DealWorkflowEligibleOperator[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiGetDealHandoffs({
        box,
        department: department || null,
        per_page: 100,
      });
      setItems(res.items || []);
      setDisabled(false);
    } catch (err) {
      if (err instanceof APIError && err.status === 404 && /not enabled|Phase 5D/i.test(err.message)) {
        setDisabled(true);
        setItems([]);
      } else if (err instanceof APIError && err.status === 403) {
        setItems([]);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load departmental handoffs.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [box, department]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadEligible = useCallback(async (dept: DealDepartment) => {
    try {
      const res = await apiGetDealWorkflowEligibleOperators(dept);
      setEligible(res.items || []);
      return res.items || [];
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load eligible operators.');
      return [];
    }
  }, []);

  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, message: string) => {
      setBusyAction(key);
      setActionError(null);
      setNotice(null);
      try {
        await fn();
        setNotice(message);
        await refresh();
        await Promise.resolve(onChanged?.());
        return true;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Action failed.');
        if (err instanceof APIError && err.status === 409) await refresh();
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [refresh, onChanged],
  );

  const claim = useCallback((id: string) => runAction('claim:' + id, () => apiClaimDealHandoff(id), 'Claimed from departmental queue.'), [runAction]);
  const accept = useCallback((id: string) => runAction('accept:' + id, () => apiAcceptDealHandoff(id), 'Departmental handoff accepted.'), [runAction]);
  const decline = useCallback((id: string, reason: string) => runAction('decline:' + id, () => apiDeclineDealHandoff(id, reason), 'Departmental handoff declined.'), [runAction]);
  const withdraw = useCallback((id: string, reason: string) => runAction('withdraw:' + id, () => apiWithdrawDealHandoff(id, reason), 'Departmental handoff withdrawn.'), [runAction]);
  const returnHandoff = useCallback((id: string, reason: string) => runAction('return:' + id, () => apiReturnDealHandoff(id, reason), 'Returned to departmental queue.'), [runAction]);
  const reassign = useCallback((id: string, toOperatorId: string, reason: string) => runAction('reassign:' + id, () => apiReassignDealHandoff(id, toOperatorId, reason), 'Departmental handoff reassigned.'), [runAction]);

  return {
    box, setBox,
    department, setDepartment,
    items, eligible, isLoading, disabled, error, actionError, notice, busyAction,
    refresh, loadEligible,
    claim, accept, decline, withdraw, returnHandoff, reassign,
    clearActionError: () => setActionError(null),
    clearNotice: () => setNotice(null),
  };
}
