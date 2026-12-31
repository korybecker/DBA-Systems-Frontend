/**
 * frontend/src/hooks/useDealMarketing.ts
 *
 * Phase 5D.3/5E.6/5E.7 deal-scoped buyer marketing state: distribution
 * preparation, blast preview/readiness blockers, queue submission, explicit
 * approval, and dispatch status. All authorization is enforced server-side;
 * this hook only reflects returned permissions and error states, while
 * isolating responses/actions by live scope and workspace revalidation.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  APIError,
  apiApproveBlast,
  apiCancelBlast,
  apiGetDealMarketingOverview,
  apiTriggerBlast,
  apiUpdateBuyerDistribution,
} from '../api/client';
import type { DealMarketingOverview } from '../api/client';
import type { BuyerDistributionPayload } from '../lib/types';
import { useWorkspaceRevalidationTick } from './useWorkspaceRevalidation';

export function useDealMarketing(
  leadId: string | null,
  onChanged?: () => void | Promise<void>,
) {
  const [overview, setOverview] = useState<DealMarketingOverview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const { scopeKey, tick: workspaceRevalidationTick } = useWorkspaceRevalidationTick();
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const leadIdRef = useRef(leadId);
  leadIdRef.current = leadId;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const mountedRef = useRef(true);
  const refreshSeqRef = useRef(0);
  const actionSeqRef = useRef(0);
  const viewEpochRef = useRef(0);

  const refresh = useCallback(async (background = false) => {
    const seq = ++refreshSeqRef.current;
    const requestLeadId = leadId;
    const requestScope = scopeRef.current;
    const requestEpoch = viewEpochRef.current;
    const isCurrent = () => (
      mountedRef.current
      && seq === refreshSeqRef.current
      && requestLeadId === leadIdRef.current
      && requestScope === scopeRef.current
      && requestEpoch === viewEpochRef.current
    );
    if (!leadId) {
      setOverview(null);
      setIsLoading(false);
      return;
    }
    if (!background) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const data = await apiGetDealMarketingOverview(leadId);
      if (!isCurrent()) return;
      setOverview(data);
      setDisabled(false);
      setError(null);
    } catch (err) {
      if (!isCurrent()) return;
      if (err instanceof APIError && (err.status === 403 || err.status === 404)) {
        if (background) {
          viewEpochRef.current += 1;
          actionSeqRef.current += 1;
          setBusyAction(null);
          setIsLoading(false);
        }
        setDisabled(true);
        setOverview(null);
        if (err.status === 403) setError(err.message || 'You no longer have access to buyer marketing.');
      } else if (err instanceof APIError && err.status === 401) {
        if (background) {
          viewEpochRef.current += 1;
          actionSeqRef.current += 1;
          setBusyAction(null);
          setIsLoading(false);
        }
        setOverview(null);
        setError(err.message || 'You no longer have access to buyer marketing.');
      } else if (!background) {
        setError(err instanceof Error ? err.message : 'Failed to load buyer marketing.');
      }
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }, [leadId]);

  const previousLeadRef = useRef<string | null>(leadId);
  const previousScopeRef = useRef<string | null>(scopeKey);
  const initializedRef = useRef(false);
  useEffect(() => {
    const leadChanged = previousLeadRef.current !== leadId;
    const scopeChanged = previousScopeRef.current !== scopeKey;
    previousLeadRef.current = leadId;
    previousScopeRef.current = scopeKey;
    const first = !initializedRef.current;
    initializedRef.current = true;
    const background = !first && !leadChanged && !scopeChanged;
    if (!background) {
      viewEpochRef.current += 1;
      actionSeqRef.current += 1;
      setBusyAction(null);
      setActionError(null);
      setNotice(null);
      setOverview(null);
      setDisabled(false);
      setError(null);
    }
    void refresh(background);
  }, [leadId, scopeKey, workspaceRevalidationTick, refresh]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshSeqRef.current += 1;
      actionSeqRef.current += 1;
      viewEpochRef.current += 1;
    };
  }, []);

  const runAction = useCallback(
    async (busyKey: string, fn: () => Promise<unknown>, successNotice: string) => {
      const actionSeq = ++actionSeqRef.current;
      const requestLeadId = leadIdRef.current;
      const requestScope = scopeRef.current;
      const requestEpoch = viewEpochRef.current;
      const isCurrent = () => (
        mountedRef.current
        && actionSeq === actionSeqRef.current
        && requestEpoch === viewEpochRef.current
        && requestLeadId === leadIdRef.current
        && requestScope === scopeRef.current
      );
      setBusyAction(busyKey);
      setActionError(null);
      setNotice(null);
      try {
        await fn();
        if (!isCurrent()) {
          if (
            mountedRef.current
            && requestLeadId
            && requestLeadId === leadIdRef.current
            && requestScope === scopeRef.current
          ) {
            void refresh();
            void Promise.resolve(onChangedRef.current?.()).catch(() => undefined);
          }
          return false;
        }
        setNotice(successNotice);
        await refresh();
        if (isCurrent()) await Promise.resolve(onChangedRef.current?.());
        return true;
      } catch (err) {
        if (!isCurrent()) return false;
        setActionError(err instanceof Error ? err.message : 'Marketing action failed.');
        await refresh();
        return false;
      } finally {
        if (isCurrent()) setBusyAction(null);
      }
    },
    [refresh],
  );

  const saveDistribution = useCallback(
    (payload: BuyerDistributionPayload) =>
      runAction(
        'distribution',
        () => apiUpdateBuyerDistribution(leadId!, payload),
        'Buyer-facing distribution saved. Review the refreshed preview before approval.',
      ),
    [leadId, runAction],
  );

  const queueBlast = useCallback(
    () =>
      runAction(
        'queue',
        () => apiTriggerBlast(leadId!, false),
        'Blast queued for explicit approval — nothing has been sent.',
      ),
    [leadId, runAction],
  );

  const approveBlast = useCallback(() => {
    const blastId = overview?.blast?.id;
    const previewHash = overview?.preview?.preview_hash ?? null;
    if (!blastId) return Promise.resolve(false);
    return runAction(
      'approve',
      () => apiApproveBlast(blastId, previewHash),
      'Marketing approved and queued for dispatch.',
    );
  }, [overview, runAction]);

  const cancelBlast = useCallback(() => {
    const blastId = overview?.blast?.id;
    if (!blastId) return Promise.resolve(false);
    return runAction(
      'cancel',
      () => apiCancelBlast(blastId),
      'Queued blast cancelled without sending.',
    );
  }, [overview, runAction]);

  return {
    overview,
    isLoading,
    disabled,
    error,
    actionError,
    notice,
    busyAction,
    refresh,
    saveDistribution,
    queueBlast,
    approveBlast,
    cancelBlast,
  };
}
