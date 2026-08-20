/**
 * frontend/src/hooks/useBuyers.ts
 *
 * All state, side effects, and API interaction for the ADMIN Buyers page
 * (/admin/buyers): the paginated buyer list with markets, the create/edit
 * editor modal, soft-delete, the blast history table, and the force-resend
 * action (202-accepted task-queue contract).
 *
 * Three independent useApiData loads (buyers / blast history / market picker
 * data) so mutations refetch exactly what they invalidate.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiCreateBuyer,
  apiDeleteBuyer,
  apiGetBlastHistory,
  apiGetBuyers,
  apiGetMarkets,
  apiSendSmsBatch,
  apiTriggerBlast,
  apiUpdateBuyer,
} from '../api/client';
import type { BlastHistoryItem, Buyer, BuyerPayload, Market, SmsBatchRecipient, SmsBatchResult, SmsTemplateKey } from '../lib/types';
import { useApiData } from './useApiData';

const BUYERS_PER_PAGE = 10;
const BLASTS_PER_PAGE = 10;

export interface UseBuyersResult {
  // Buyer list
  buyers: Buyer[];
  total: number;
  page: number;
  pages: number;
  isLoading: boolean;
  error: string | null;
  goToPage: (page: number) => void;
  // Editor modal (create + edit share one form)
  isEditorOpen: boolean;
  editingBuyer: Buyer | null;
  openCreateModal: () => void;
  openEditModal: (buyer: Buyer) => void;
  closeEditor: () => void;
  isSaving: boolean;
  saveError: string | null;
  saveBuyer: (payload: BuyerPayload) => Promise<void>;
  // Soft-delete
  busyBuyerId: string | null;
  deleteBuyer: (buyer: Buyer) => Promise<void>;
  // Blast history + force resend
  blasts: BlastHistoryItem[];
  blastTotal: number;
  blastPage: number;
  blastPages: number;
  blastLoading: boolean;
  blastError: string | null;
  goToBlastPage: (page: number) => void;
  resendBlast: (blast: BlastHistoryItem) => Promise<void>;
  resendingBlastId: string | null;
  blastNotice: string | null;
  blastActionError: string | null;
  // Market picker data for the editor form
  markets: Market[];
  marketsError: string | null;
  // Batch text buyers (admin toolbar)
  isBatchTextOpen: boolean;
  setIsBatchTextOpen: (open: boolean) => void;
  batchTextSending: boolean;
  batchTextError: string | null;
  onBatchText: (
    templateKey: SmsTemplateKey | null,
    recipients: SmsBatchRecipient[],
    body?: string,
    listIds?: string[],
  ) => Promise<SmsBatchResult>;
}

export function useBuyers(): UseBuyersResult {
  const [page, setPage] = useState(1);
  const [blastPage, setBlastPage] = useState(1);

  // ── Buyers list ────────────────────────────────────────────────────────
  const {
    data: buyersData,
    error,
    isLoading,
    refetch: refetchBuyers,
  } = useApiData(
    () => apiGetBuyers({ page, per_page: BUYERS_PER_PAGE }),
    [page],
  );

  // ── Blast history ──────────────────────────────────────────────────────
  const {
    data: blastsData,
    error: blastError,
    isLoading: blastLoading,
    refetch: refetchBlasts,
  } = useApiData(
    () => apiGetBlastHistory({ page: blastPage, per_page: BLASTS_PER_PAGE }),
    [blastPage],
  );

  // ── Market picker data (static — loads once) ───────────────────────────
  const {
    data: markets,
    error: marketsError,
  } = useApiData<Market[]>(() => apiGetMarkets(), []);

  // ── Batch text buyers (admin toolbar) ──────────────────────────────────
  const [isBatchTextOpen, setIsBatchTextOpen] = useState(false);
  const [batchTextSending, setBatchTextSending] = useState(false);
  const [batchTextError, setBatchTextError] = useState<string | null>(null);

  const handleBatchText = useCallback(
    async (
      templateKey: SmsTemplateKey | null,
      recipients: SmsBatchRecipient[],
      body?: string,
      listIds?: string[],
    ): Promise<SmsBatchResult> => {
      setBatchTextSending(true);
      setBatchTextError(null);
      try {
        return await apiSendSmsBatch(templateKey, recipients, body, listIds);
      } catch (err) {
        setBatchTextError(err instanceof Error ? err.message : 'Failed to queue batch text.');
        throw err;
      } finally {
        setBatchTextSending(false);
      }
    },
    [],
  );

  // ── Editor modal ───────────────────────────────────────────────────────
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingBuyer, setEditingBuyer] = useState<Buyer | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const openCreateModal = useCallback(() => {
    setEditingBuyer(null);
    setSaveError(null);
    setIsEditorOpen(true);
  }, []);

  const openEditModal = useCallback((buyer: Buyer) => {
    setEditingBuyer(buyer);
    setSaveError(null);
    setIsEditorOpen(true);
  }, []);

  const closeEditor = useCallback(() => {
    setIsEditorOpen(false);
    setEditingBuyer(null);
    setSaveError(null);
  }, []);

  const saveBuyer = useCallback(
    async (payload: BuyerPayload) => {
      setIsSaving(true);
      setSaveError(null);
      try {
        if (editingBuyer) {
          await apiUpdateBuyer(editingBuyer.id, payload);
        } else {
          await apiCreateBuyer(payload);
        }
        setIsEditorOpen(false);
        setEditingBuyer(null);
        await refetchBuyers();
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Failed to save buyer');
      } finally {
        setIsSaving(false);
      }
    },
    [editingBuyer, refetchBuyers],
  );

  // ── Soft-delete ────────────────────────────────────────────────────────
  const [busyBuyerId, setBusyBuyerId] = useState<string | null>(null);

  const deleteBuyer = useCallback(
    async (buyer: Buyer) => {
      if (!window.confirm(`Remove ${buyer.full_name} from the buyer list?`)) return;
      setBusyBuyerId(buyer.id);
      try {
        await apiDeleteBuyer(buyer.id);
        await refetchBuyers();
      } finally {
        setBusyBuyerId(null);
      }
    },
    [refetchBuyers],
  );

  // ── Blast history + force resend ───────────────────────────────────────
  const [resendingBlastId, setResendingBlastId] = useState<string | null>(null);
  const [blastNotice, setBlastNotice] = useState<string | null>(null);
  const [blastActionError, setBlastActionError] = useState<string | null>(null);

  const resendBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      if (!blast.lead_id) return;
      if (
        !window.confirm(
          `Resend the buyer blast for "${blast.lead_address ?? blast.lead_id}"? ` +
            'This forces a new blast even if one already exists.',
        )
      ) {
        return;
      }
      setResendingBlastId(blast.id);
      setBlastNotice(null);
      setBlastActionError(null);
      try {
        const result = await apiTriggerBlast(blast.lead_id, true);
        setBlastNotice(
          `Blast ${result.status} — ${result.recipient_count} buyer(s) matched. ` +
            'Emails are being sent in the background.',
        );
        await refetchBlasts();
      } catch (err) {
        setBlastActionError(err instanceof Error ? err.message : 'Failed to trigger blast');
      } finally {
        setResendingBlastId(null);
      }
    },
    [refetchBlasts],
  );

  const goToPage = useCallback((p: number) => setPage(p), []);
  const goToBlastPage = useCallback((p: number) => setBlastPage(p), []);

  return {
    buyers: buyersData?.items ?? [],
    total: buyersData?.total ?? 0,
    page,
    pages: buyersData?.pages ?? 0,
    isLoading,
    error,
    goToPage,
    isEditorOpen,
    editingBuyer,
    openCreateModal,
    openEditModal,
    closeEditor,
    isSaving,
    saveError,
    saveBuyer,
    busyBuyerId,
    deleteBuyer,
    blasts: blastsData?.items ?? [],
    blastTotal: blastsData?.total ?? 0,
    blastPage,
    blastPages: blastsData?.pages ?? 0,
    blastLoading,
    blastError,
    goToBlastPage,
    resendBlast,
    resendingBlastId,
    blastNotice,
    blastActionError,
    markets: markets ?? [],
    marketsError,
    // Batch text buyers (admin toolbar)
    isBatchTextOpen,
    setIsBatchTextOpen,
    batchTextSending,
    batchTextError,
    onBatchText: handleBatchText,
  };
}
