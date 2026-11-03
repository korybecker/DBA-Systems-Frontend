/**
 * frontend/src/hooks/useBuyers.ts
 *
 * All state, side effects, and API interaction for the ADMIN Buyers page
 * (/admin/buyers): the paginated buyer list with markets, the create/edit
 * editor modal, soft-delete, and the blast history table — the approval queue
 * where an admin approves or cancels the blast queued by a signed contract
 * (nothing is emailed automatically).
 *
 * Three independent useApiData loads (buyers / blast history / market picker
 * data) so mutations refetch exactly what they invalidate.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiApproveBlast,
  apiCancelBlast,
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
import { useDebounce } from './useDebounce';

const BUYERS_PER_PAGE = 10;
const BLASTS_PER_PAGE = 10;

// Buyer vocabulary mirrors backend VALID_BUYER_TYPES / VALID_BUYER_SOURCES
// (buyers/schemas.py) and the DB CHECK constraints — change all copies together.
export const BUYER_TYPES = ['buyer', 'developer'] as const;
export const BUYER_SOURCES = ['manual', 'public_form', 'dialer', 'facebook'] as const;
export type BuyerTypeFilter = (typeof BUYER_TYPES)[number] | 'all';
export type BuyerSourceFilter = (typeof BUYER_SOURCES)[number] | 'all';

/** Human label for a buyer source badge (self-signed = public_form). */
export function buyerSourceLabel(source: Buyer['source']): string {
  switch (source) {
    case 'public_form':
      return 'self-signed';
    case 'dialer':
      return 'dialer';
    case 'facebook':
      return 'facebook';
    default:
      return 'manual';
  }
}

export interface UseBuyersResult {
  // Buyer list
  buyers: Buyer[];
  total: number;
  page: number;
  pages: number;
  isLoading: boolean;
  error: string | null;
  goToPage: (page: number) => void;
  // Search + filters (server-side, mirroring the agents page)
  search: string;
  setSearch: (value: string) => void;
  typeFilter: BuyerTypeFilter;
  setTypeFilter: (value: BuyerTypeFilter) => void;
  sourceFilter: BuyerSourceFilter;
  setSourceFilter: (value: BuyerSourceFilter) => void;
  marketFilter: string | null;
  setMarketFilter: (value: string | null) => void;
  hasActiveFilters: boolean;
  clearFilters: () => void;
  // Details modal (read-only profile with an Edit affordance)
  isDetailsOpen: boolean;
  detailsBuyer: Buyer | null;
  openDetailsModal: (buyer: Buyer) => void;
  closeDetailsModal: () => void;
  editFromDetails: () => void;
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
  approveBlast: (blast: BlastHistoryItem) => Promise<void>;
  approvingBlastId: string | null;
  cancelBlast: (blast: BlastHistoryItem) => Promise<void>;
  cancellingBlastId: string | null;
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

  // ── Search + filters (server-side) ─────────────────────────────────────
  const [search, setSearchValue] = useState('');
  const [typeFilter, setTypeFilterValue] = useState<BuyerTypeFilter>('all');
  const [sourceFilter, setSourceFilterValue] = useState<BuyerSourceFilter>('all');
  const [marketFilter, setMarketFilterValue] = useState<string | null>(null);
  const debouncedSearch = useDebounce(search, 300);

  // Any filter change resets to page 1 so the results stay coherent.
  const setSearch = useCallback((value: string) => {
    setSearchValue(value);
    setPage(1);
  }, []);
  const setTypeFilter = useCallback((value: BuyerTypeFilter) => {
    setTypeFilterValue(value);
    setPage(1);
  }, []);
  const setSourceFilter = useCallback((value: BuyerSourceFilter) => {
    setSourceFilterValue(value);
    setPage(1);
  }, []);
  const setMarketFilter = useCallback((value: string | null) => {
    setMarketFilterValue(value);
    setPage(1);
  }, []);
  const clearFilters = useCallback(() => {
    setSearchValue('');
    setTypeFilterValue('all');
    setSourceFilterValue('all');
    setMarketFilterValue(null);
    setPage(1);
  }, []);

  // ── Buyers list ────────────────────────────────────────────────────────
  const {
    data: buyersData,
    error,
    isLoading,
    refetch: refetchBuyers,
  } = useApiData(
    () =>
      apiGetBuyers({
        page,
        per_page: BUYERS_PER_PAGE,
        search: debouncedSearch.trim() || undefined,
        buyer_type: typeFilter === 'all' ? undefined : typeFilter,
        source: sourceFilter === 'all' ? undefined : sourceFilter,
        market: marketFilter ?? undefined,
      }),
    [page, debouncedSearch, typeFilter, sourceFilter, marketFilter],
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

  // ── Details modal (read-only profile) ──────────────────────────────────
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [detailsBuyer, setDetailsBuyer] = useState<Buyer | null>(null);

  const openDetailsModal = useCallback((buyer: Buyer) => {
    setDetailsBuyer(buyer);
    setIsDetailsOpen(true);
  }, []);

  const closeDetailsModal = useCallback(() => {
    setIsDetailsOpen(false);
    setDetailsBuyer(null);
  }, []);

  // Hand the profiles over to the shared editor form, closing the details view.
  const editFromDetails = useCallback(() => {
    if (detailsBuyer) {
      setEditingBuyer(detailsBuyer);
      setSaveError(null);
      setIsEditorOpen(true);
    }
    setIsDetailsOpen(false);
    setDetailsBuyer(null);
  }, [detailsBuyer]);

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

  // ── Blast history + approval actions ───────────────────────────────────
  const [resendingBlastId, setResendingBlastId] = useState<string | null>(null);
  const [approvingBlastId, setApprovingBlastId] = useState<string | null>(null);
  const [cancellingBlastId, setCancellingBlastId] = useState<string | null>(null);
  const [blastNotice, setBlastNotice] = useState<string | null>(null);
  const [blastActionError, setBlastActionError] = useState<string | null>(null);

  const resendBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      if (!blast.lead_id) return;
      if (
        !window.confirm(
          `Queue a fresh buyer blast for "${blast.lead_address ?? blast.lead_id}"? ` +
            'This cancels the active blast and waits for approval again.',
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
          `Blast queued for approval — ${result.recipient_count} buyer(s) matched. ` +
            'Approve it to send.',
        );
        await refetchBlasts();
      } catch (err) {
        setBlastActionError(err instanceof Error ? err.message : 'Failed to queue blast');
      } finally {
        setResendingBlastId(null);
      }
    },
    [refetchBlasts],
  );

  const approveBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      if (!window.confirm(
        `Send this contract to ${blast.recipient_count} buyer(s) now?`,
      )) {
        return;
      }
      setApprovingBlastId(blast.id);
      setBlastNotice(null);
      setBlastActionError(null);
      try {
        await apiApproveBlast(blast.id);
        setBlastNotice(
          `Blast approved — emails to ${blast.recipient_count} buyer(s) are being sent.`,
        );
        await refetchBlasts();
      } catch (err) {
        setBlastActionError(err instanceof Error ? err.message : 'Failed to approve blast');
      } finally {
        setApprovingBlastId(null);
      }
    },
    [refetchBlasts],
  );

  const cancelBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      if (!window.confirm(
        `Cancel the queued blast for "${blast.lead_address ?? blast.lead_id}"? ` +
          'No buyer will be emailed.',
      )) {
        return;
      }
      setCancellingBlastId(blast.id);
      setBlastNotice(null);
      setBlastActionError(null);
      try {
        await apiCancelBlast(blast.id);
        setBlastNotice('Blast cancelled — no buyer was emailed.');
        await refetchBlasts();
      } catch (err) {
        setBlastActionError(err instanceof Error ? err.message : 'Failed to cancel blast');
      } finally {
        setCancellingBlastId(null);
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
    // Search + filters
    search,
    setSearch,
    typeFilter,
    setTypeFilter,
    sourceFilter,
    setSourceFilter,
    marketFilter,
    setMarketFilter,
    hasActiveFilters:
      search.trim() !== '' ||
      typeFilter !== 'all' ||
      sourceFilter !== 'all' ||
      marketFilter !== null,
    clearFilters,
    // Details modal
    isDetailsOpen,
    detailsBuyer,
    openDetailsModal,
    closeDetailsModal,
    editFromDetails,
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
    approveBlast,
    approvingBlastId,
    cancelBlast,
    cancellingBlastId,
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
