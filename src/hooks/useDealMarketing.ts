/**
 * frontend/src/hooks/useDealMarketing.ts
 *
 * Phase 5D.3 deal-scoped buyer marketing state: distribution preparation,
 * blast preview/readiness blockers, queue submission, explicit approval, and
 * dispatch status. All authorization is enforced server-side; this hook only
 * reflects returned permissions and error states.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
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

  const refresh = useCallback(async () => {
    if (!leadId) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiGetDealMarketingOverview(leadId);
      setOverview(data);
      setDisabled(false);
    } catch (err) {
      if (err instanceof APIError && (err.status === 403 || err.status === 404)) {
        setDisabled(true);
        setOverview(null);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load buyer marketing.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    setOverview(null);
    setError(null);
    setActionError(null);
    setNotice(null);
    setDisabled(false);
    void refresh();
  }, [refresh]);

  const runAction = useCallback(
    async (busyKey: string, fn: () => Promise<unknown>, successNotice: string) => {
      setBusyAction(busyKey);
      setActionError(null);
      setNotice(null);
      try {
        await fn();
        setNotice(successNotice);
        await refresh();
        if (onChanged) await onChanged();
        return true;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Marketing action failed.');
        await refresh();
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [refresh, onChanged],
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
