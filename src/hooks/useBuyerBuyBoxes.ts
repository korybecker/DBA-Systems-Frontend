/**
 * frontend/src/hooks/useBuyerBuyBoxes.ts
 *
 * State/API hook for structured investment buy boxes (Task 1.2), shared by:
 * - the investor profile page (useBuyerProfile composes this hook for full
 *   buy box management, audit history and effective market attribution), and
 * - the buyer power dialer (compact buy box panel).
 *
 * Fetches ALL buy boxes for the buyer (include_archived=true) so the UI can
 * keep archived boxes historically accessible behind an explicit toggle while
 * the backend still excludes them from active matching. Every mutation
 * refetches the list, buyer-level buy box history and market attribution so
 * the profile timeline and precedence summary stay in sync.
 *
 * Staged fetch order is a test contract: boxes -> history -> attribution.
 */

import { useCallback, useMemo, useState } from 'preact/hooks';
import { useApiData } from './useApiData';
import {
  apiArchiveBuyerBuyBox,
  apiCreateBuyerBuyBox,
  apiDeactivateBuyerBuyBox,
  apiDuplicateBuyerBuyBox,
  apiGetBuyerBuyBoxHistory,
  apiGetBuyerBuyBoxes,
  apiGetBuyerMarketAttribution,
  apiReactivateBuyerBuyBox,
  apiUpdateBuyerBuyBox,
} from '../api/client';
import type {
  BuyerBuyBox,
  BuyerBuyBoxHistoryEntry,
  BuyerBuyBoxListResponse,
  BuyerBuyBoxPayload,
  BuyerMarketAttribution,
} from '../lib/types';

function getBuyBoxErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON — fall through to raw message.
  }
  return err.message;
}

const EMPTY_BOXES: BuyerBuyBoxListResponse = { items: [], total: 0 };

export interface UseBuyerBuyBoxesResult {
  buyerId: string | null;
  buyBoxes: BuyerBuyBox[];
  buyBoxesLoading: boolean;
  buyBoxesError: string | null;
  refetchBuyBoxes: () => Promise<unknown>;
  /** Buyer-level buy box audit trail (newest first). */
  buyBoxHistory: BuyerBuyBoxHistoryEntry[];
  buyBoxHistoryLoading: boolean;
  /** Effective market attribution with manual buy-box precedence. */
  marketAttribution: BuyerMarketAttribution | null;
  marketAttributionLoading: boolean;
  isSavingBuyBox: boolean;
  buyBoxActionError: string | null;
  clearBuyBoxActionError: () => void;
  createBuyBox: (payload: BuyerBuyBoxPayload) => Promise<BuyerBuyBox>;
  updateBuyBox: (boxId: string, payload: BuyerBuyBoxPayload) => Promise<BuyerBuyBox>;
  duplicateBuyBox: (boxId: string, name?: string) => Promise<BuyerBuyBox>;
  deactivateBuyBox: (boxId: string) => Promise<BuyerBuyBox>;
  reactivateBuyBox: (boxId: string) => Promise<BuyerBuyBox>;
  archiveBuyBox: (boxId: string) => Promise<BuyerBuyBox>;
}

export function useBuyerBuyBoxes(buyerId: string | null): UseBuyerBuyBoxesResult {
  const boxesQuery = useApiData<BuyerBuyBoxListResponse>(
    () =>
      buyerId
        ? apiGetBuyerBuyBoxes(buyerId, { include_archived: true })
        : Promise.resolve(EMPTY_BOXES),
    [buyerId],
  );
  const historyQuery = useApiData<BuyerBuyBoxHistoryEntry[]>(
    () => (buyerId ? apiGetBuyerBuyBoxHistory(buyerId) : Promise.resolve([])),
    [buyerId],
  );
  const attributionQuery = useApiData<BuyerMarketAttribution | null>(
    () => (buyerId ? apiGetBuyerMarketAttribution(buyerId) : Promise.resolve(null)),
    [buyerId],
  );

  const [isSavingBuyBox, setIsSavingBuyBox] = useState(false);
  const [buyBoxActionError, setBuyBoxActionError] = useState<string | null>(null);

  const clearBuyBoxActionError = useCallback(() => setBuyBoxActionError(null), []);

  const refetchRelated = useCallback(async () => {
    await Promise.all([
      boxesQuery.refetch(),
      historyQuery.refetch(),
      attributionQuery.refetch(),
    ]);
  }, [boxesQuery, historyQuery, attributionQuery]);

  const runMutation = useCallback(
    async (action: () => Promise<BuyerBuyBox>, fallbackError: string): Promise<BuyerBuyBox> => {
      setIsSavingBuyBox(true);
      setBuyBoxActionError(null);
      try {
        const result = await action();
        await refetchRelated();
        return result;
      } catch (err) {
        setBuyBoxActionError(getBuyBoxErrorMessage(err, fallbackError));
        throw err;
      } finally {
        setIsSavingBuyBox(false);
      }
    },
    [refetchRelated],
  );

  const createBuyBox = useCallback(
    (payload: BuyerBuyBoxPayload) => {
      if (!buyerId) {
        return Promise.reject(new Error('No buyer selected.'));
      }
      return runMutation(
        () => apiCreateBuyerBuyBox(buyerId, payload),
        'Failed to create buy box.',
      );
    },
    [buyerId, runMutation],
  );

  const updateBuyBox = useCallback(
    (boxId: string, payload: BuyerBuyBoxPayload) => {
      if (!buyerId) {
        return Promise.reject(new Error('No buyer selected.'));
      }
      return runMutation(
        () => apiUpdateBuyerBuyBox(buyerId, boxId, payload),
        'Failed to update buy box.',
      );
    },
    [buyerId, runMutation],
  );

  const duplicateBuyBox = useCallback(
    (boxId: string, name?: string) => {
      if (!buyerId) {
        return Promise.reject(new Error('No buyer selected.'));
      }
      return runMutation(
        () => apiDuplicateBuyerBuyBox(buyerId, boxId, name ? { name } : {}),
        'Failed to duplicate buy box.',
      );
    },
    [buyerId, runMutation],
  );

  const deactivateBuyBox = useCallback(
    (boxId: string) => {
      if (!buyerId) {
        return Promise.reject(new Error('No buyer selected.'));
      }
      return runMutation(
        () => apiDeactivateBuyerBuyBox(buyerId, boxId),
        'Failed to deactivate buy box.',
      );
    },
    [buyerId, runMutation],
  );

  const reactivateBuyBox = useCallback(
    (boxId: string) => {
      if (!buyerId) {
        return Promise.reject(new Error('No buyer selected.'));
      }
      return runMutation(
        () => apiReactivateBuyerBuyBox(buyerId, boxId),
        'Failed to reactivate buy box.',
      );
    },
    [buyerId, runMutation],
  );

  const archiveBuyBox = useCallback(
    (boxId: string) => {
      if (!buyerId) {
        return Promise.reject(new Error('No buyer selected.'));
      }
      return runMutation(
        () => apiArchiveBuyerBuyBox(buyerId, boxId),
        'Failed to archive buy box.',
      );
    },
    [buyerId, runMutation],
  );

  return useMemo(
    () => ({
      buyerId,
      buyBoxes: boxesQuery.data?.items ?? [],
      buyBoxesLoading: boxesQuery.isLoading,
      buyBoxesError: boxesQuery.error,
      refetchBuyBoxes: boxesQuery.refetch,
      buyBoxHistory: historyQuery.data ?? [],
      buyBoxHistoryLoading: historyQuery.isLoading,
      marketAttribution: attributionQuery.data ?? null,
      marketAttributionLoading: attributionQuery.isLoading,
      isSavingBuyBox,
      buyBoxActionError,
      clearBuyBoxActionError,
      createBuyBox,
      updateBuyBox,
      duplicateBuyBox,
      deactivateBuyBox,
      reactivateBuyBox,
      archiveBuyBox,
    }),
    [
      buyerId,
      boxesQuery.data,
      boxesQuery.isLoading,
      boxesQuery.error,
      boxesQuery.refetch,
      historyQuery.data,
      historyQuery.isLoading,
      attributionQuery.data,
      attributionQuery.isLoading,
      isSavingBuyBox,
      buyBoxActionError,
      clearBuyBoxActionError,
      createBuyBox,
      updateBuyBox,
      duplicateBuyBox,
      deactivateBuyBox,
      reactivateBuyBox,
      archiveBuyBox,
    ],
  );
}
