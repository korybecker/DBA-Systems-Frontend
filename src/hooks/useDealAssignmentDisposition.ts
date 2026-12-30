/**
 * frontend/src/hooks/useDealAssignmentDisposition.ts
 *
 * Phase 5D.4: assignment agreement preparation/preview/dispatch/execution,
 * template status, and disposition lifecycle actions for one canonical deal.
 * All API access lives here; presenters only reflect server permission flags.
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

  const refresh = useCallback(async () => {
    if (!dealId) {
      setIsLoading(false);
      setOverview(null);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const next = await apiGetDealAssignmentOverview(dealId);
      setOverview(next);
      setDisabled(false);
    } catch (err) {
      if (err instanceof APIError && err.status === 404) {
        setDisabled(true);
        setOverview(null);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load assignment and disposition lifecycle.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [dealId]);

  useEffect(() => {
    setPreview(null);
    setDispatchUncertain(false);
    dispatchKeyRef.current = null;
    void refresh();
  }, [refresh]);

  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, successMessage: string, options?: { uncertainOn409?: boolean }) => {
      setBusyAction(key);
      setActionError(null);
      setNotice(null);
      if (options?.uncertainOn409) setDispatchUncertain(false);
      try {
        await fn();
        setNotice(successMessage);
        setPreview(null);
        dispatchKeyRef.current = null;
        await refresh();
        await Promise.resolve(onChanged?.());
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Action failed.';
        if (options?.uncertainOn409 && err instanceof APIError && err.status === 409 && /uncertain|reconcil/i.test(message)) {
          setDispatchUncertain(true);
          setActionError(message);
        } else if (err instanceof APIError && (err.status === 409 || err.status === 404)) {
          setActionError(message);
        } else {
          setActionError(message);
        }
        await refresh();
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [refresh, onChanged],
  );

  const previewAssignment = useCallback(async (buyerId?: string | null) => {
    if (!dealId) return null;
    setBusyAction('preview');
    setActionError(null);
    setNotice(null);
    try {
      const result = await apiPreviewDealAssignment(dealId, { buyer_id: buyerId ?? null });
      setPreview(result);
      dispatchKeyRef.current = `assignment-dispatch:${dealId}:${result.payload_hash}`;
      return result;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to preview assignment agreement.');
      return null;
    } finally {
      setBusyAction(null);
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
