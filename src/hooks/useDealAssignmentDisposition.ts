/**
 * frontend/src/hooks/useDealAssignmentDisposition.ts
 *
 * Phase 5D.4/5E.6/5E.7: assignment agreement
 * preparation/preview/dispatch/execution, template status, and disposition
 * lifecycle actions for one canonical deal. All API access lives here;
 * presenters only reflect server permission flags. Responses and action UI are
 * isolated by deal/scope/revalidation epoch, and revoked data is cleared.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  APIError,
  apiDispatchDealAssignment,
  apiGetDealAssignmentOverview,
  apiPreviewDealAssignment,
  apiRecordDealAgreementExecution,
  apiRecordDealAssignmentFailed,
  apiRecordDealBuyerOutcome,
  apiRecordDealClosingOutcome,
  apiRecordExternalDealAssignment,
  apiRegisterDealAssignmentTemplate,
  apiRenewDealMarketing,
  apiStallDeal,
  type DealAssignmentDispositionOverview,
  type DealAssignmentDispatchPayload,
  type DealAssignmentExecutionPayload,
  type DealAssignmentPreviewResponse,
} from '../api/client';
import { useWorkspaceRevalidationTick } from './useWorkspaceRevalidation';

export function useDealAssignmentDisposition(dealId: string | null, onChanged?: () => void | Promise<void>) {
  const [overview, setOverview] = useState<DealAssignmentDispositionOverview | null>(null);
  const [preview, setPreview] = useState<DealAssignmentPreviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [dispatchUncertain, setDispatchUncertain] = useState(false);
  const dispatchKeyRef = useRef<string | null>(null);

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
      setOverview(null);
      return;
    }
    if (!background) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const next = await apiGetDealAssignmentOverview(dealId);
      if (!isCurrent()) return;
      setOverview(next);
      setDisabled(false);
      setError(null);
    } catch (err) {
      if (!isCurrent()) return;
      if (err instanceof APIError && err.status === 404) {
        if (background) {
          viewEpochRef.current += 1;
          actionSeqRef.current += 1;
          setBusyAction(null);
          setIsLoading(false);
        }
        setDisabled(true);
        setOverview(null);
        setPreview(null);
      } else if (err instanceof APIError && (err.status === 401 || err.status === 403)) {
        if (background) {
          viewEpochRef.current += 1;
          actionSeqRef.current += 1;
          setBusyAction(null);
          setIsLoading(false);
        }
        setOverview(null);
        setPreview(null);
        setError(err.message || 'You do not have access to assignment and disposition lifecycle.');
      } else if (!background) {
        setError(err instanceof Error ? err.message : 'Failed to load assignment and disposition lifecycle.');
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
      setPreview(null);
      setDispatchUncertain(false);
      dispatchKeyRef.current = null;
      setOverview(null);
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

  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, successMessage: string, options?: { uncertainOn409?: boolean }) => {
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
      if (options?.uncertainOn409) setDispatchUncertain(false);
      try {
        await fn();
        if (!isCurrent()) {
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
        setPreview(null);
        dispatchKeyRef.current = null;
        await refresh();
        if (isCurrent()) await Promise.resolve(onChangedRef.current?.());
        return true;
      } catch (err) {
        if (!isCurrent()) return false;
        const message = err instanceof Error ? err.message : 'Action failed.';
        if (options?.uncertainOn409 && err instanceof APIError && err.status === 409 && /uncertain|reconcil/i.test(message)) {
          setDispatchUncertain(true);
          setActionError(message);
        } else {
          setActionError(message);
        }
        await refresh();
        return false;
      } finally {
        if (isCurrent()) setBusyAction(null);
      }
    },
    [refresh],
  );

  const previewAssignment = useCallback(async (buyerId?: string | null) => {
    if (!dealId) return null;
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
    setBusyAction('preview');
    setActionError(null);
    setNotice(null);
    try {
      const result = await apiPreviewDealAssignment(dealId, { buyer_id: buyerId ?? null });
      if (!isCurrent()) return null;
      setPreview(result);
      dispatchKeyRef.current = `assignment-dispatch:${dealId}:${result.payload_hash}`;
      return result;
    } catch (err) {
      if (isCurrent()) {
        setActionError(err instanceof Error ? err.message : 'Failed to preview assignment agreement.');
      }
      return null;
    } finally {
      if (isCurrent()) setBusyAction(null);
    }
  }, [dealId]);

  const dispatchAssignment = useCallback(
    (payload: DealAssignmentDispatchPayload = {}) => {
      if (!dealId) return Promise.resolve(false);
      const key = payload.idempotency_key || dispatchKeyRef.current || `assignment-dispatch:${dealId}:${Date.now()}`;
      dispatchKeyRef.current = key;
      return runAction(
        'dispatch',
        () => apiDispatchDealAssignment(dealId, { ...payload, idempotency_key: key }, key),
        'Assignment agreement dispatched for signature. Dispatch alone does not execute the assignment.',
        { uncertainOn409: true },
      );
    },
    [dealId, runAction],
  );

  const recordExecution = useCallback(
    (agreementId: string, payload: DealAssignmentExecutionPayload) =>
      runAction(
        `execution:${agreementId}`,
        () => apiRecordDealAgreementExecution(dealId!, agreementId, payload),
        'Assignment execution evidence recorded.',
      ),
    [dealId, runAction],
  );

  const recordExternal = useCallback(
    (payload: DealAssignmentExecutionPayload) =>
      runAction(
        'external',
        () => apiRecordExternalDealAssignment(dealId!, payload),
        'Externally executed assignment agreement recorded.',
      ),
    [dealId, runAction],
  );

  const stall = useCallback(
    (payload: { stalled: boolean; reason?: string | null; follow_up_at?: string | null }) =>
      runAction('stall', () => apiStallDeal(dealId!, payload), payload.stalled ? 'Disposition marked stalled.' : 'Stall cleared.'),
    [dealId, runAction],
  );

  const recordBuyerOutcome = useCallback(
    (engagementId: string, payload: { status: 'rejected' | 'withdrawn'; reason: string; notes?: string | null }) =>
      runAction(
        `buyer:${engagementId}`,
        () => apiRecordDealBuyerOutcome(dealId!, engagementId, payload),
        payload.status === 'rejected' ? 'Buyer recorded as rejected.' : 'Buyer recorded as withdrawn.',
      ),
    [dealId, runAction],
  );

  const failAssignment = useCallback(
    (payload: { reason: string; buyer_id?: string | null; agreement_id?: string | null; notes?: string | null }) =>
      runAction(
        'assignment-failed',
        () => apiRecordDealAssignmentFailed(dealId!, payload),
        'Failed assignment recorded. The acquisition contract is preserved.',
      ),
    [dealId, runAction],
  );

  const closingOutcome = useCallback(
    (outcome: 'failed' | 'delayed', payload: { reason: string; buyer_id?: string | null; agreement_id?: string | null; notes?: string | null }) =>
      runAction(
        `closing:${outcome}`,
        () => apiRecordDealClosingOutcome(dealId!, outcome, payload),
        outcome === 'failed' ? 'Failed closing recorded.' : 'Delayed closing recorded.',
      ),
    [dealId, runAction],
  );

  const renewMarketing = useCallback(
    (payload: { reason: string; release_buyer_selection?: boolean; recording_attribution?: boolean; acknowledge_executed_agreement?: boolean }) =>
      runAction(
        'renew',
        () => apiRenewDealMarketing(dealId!, payload),
        'Deal reopened for renewed disposition marketing in a new cycle.',
      ),
    [dealId, runAction],
  );

  const registerTemplate = useCallback(
    (payload: { name: string; html_content: string; signatory_name: string; signatory_email: string }) =>
      runAction(
        'template',
        () => apiRegisterDealAssignmentTemplate(payload),
        'Assignment agreement template registered and approved.',
      ),
    [runAction],
  );

  return {
    overview,
    preview,
    isLoading,
    disabled,
    error,
    actionError,
    notice,
    busyAction,
    dispatchUncertain,
    refresh,
    previewAssignment,
    dispatchAssignment,
    recordExecution,
    recordExternal,
    stall,
    recordBuyerOutcome,
    failAssignment,
    closingOutcome,
    renewMarketing,
    registerTemplate,
    clearMessages: () => { setActionError(null); setNotice(null); },
    clearPreview: () => { setPreview(null); dispatchKeyRef.current = null; },
  };
}
