/**
 * frontend/src/hooks/useBuyers.ts
 *
 * Buyer dialer page state. Buyers are first-class dialer entities (migration
 * 073): the page mirrors the Agents list/dialer surface with All Buyers +
 * Active Deals / Nurture / No Answer / Call Again / Texted Back / Callbacks
 * system queues and custom BUYER campaign lists. Blast History is a page tab,
 * and its table is the approval queue where an admin approves or cancels the
 * blast queued by a signed contract (nothing is emailed automatically).
 *
 * Server state: buyer page rows, campaign lists, list claims, markets, blast
 * history. Local state: dialer filters, modals, batch-text composer.
 *
 * The No-Answer market filter is passed through to GET /api/buyers; the
 * backend computes the min-count floor inside that market so a market-scoped
 * redial queue drains independently of other markets.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  apiApproveBlast,
  apiCancelBlast,
  apiCreateBuyer,
  apiCreateRecordingAudioUrl,
  apiDeleteBuyer,
  apiGetBlastPreview,
  apiGetBuyers,
  apiGetBlastHistory,
  apiGetBuyerMarkets,
  apiGetCallLogs,
  apiSendSmsBatch,
  apiTriggerBlast,
  apiUpdateBuyer,
  apiUpdateBuyerDistribution,
  type CallLog,
} from '../api/client';
import type {
  BlastApprovalPreview,
  BlastHistoryItem,
  Buyer,
  BuyerDistributionPayload,
  BuyerListResponse,
  BuyerMarketOption,
  BuyerPayload,
  SmsBatchRecipient,
  SmsBatchResult,
  SmsTemplateKey,
} from '../lib/types';
import { useApiData } from './useApiData';
import { useDebounce } from './useDebounce';
import { useListPage } from './useListPage';
import type { UseListPageResult } from './useListPage';
import { SYSTEM_BUYER_LISTS } from '../lib/campaignLists';

const BLASTS_PER_PAGE = 10;

// Buyer vocabulary mirrors backend VALID_BUYER_TYPES / VALID_BUYER_SOURCES
// (buyers/schemas.py) and the DB CHECK constraints — change all copies together.
export const BUYER_TYPES = ['buyer', 'developer'] as const;
export const BUYER_SOURCES = ['manual', 'public_form', 'dialer', 'facebook', 'import'] as const;
// Mirrors backend VALID_SALE_BASES (buyers/schemas.py) and the
// buyer_distributions.sale_basis DB CHECK — change all copies together.
export const BUYER_SALE_BASES = ['assignable_contract', 'owned_property'] as const;
export type BuyerTypeFilter = (typeof BUYER_TYPES)[number] | 'all';
export type BuyerSourceFilter = (typeof BUYER_SOURCES)[number] | 'all';

/** Well-known buyer dialer queues (mirror backend db/system_lists.py). */
export const BUYER_SYSTEM_LISTS = SYSTEM_BUYER_LISTS;

/** Human label for a buyer source badge (self-signed = public_form). */
export function buyerSourceLabel(source: Buyer['source']): string {
  switch (source) {
    case 'public_form':
      return 'self-signed';
    case 'dialer':
      return 'dialer';
    case 'facebook':
      return 'facebook';
    case 'import':
      return 'imported';
    default:
      return 'manual';
  }
}

export interface UseBuyersResult {
  // Page-level tab (dialer vs blast history)
  activeTab: 'buyers' | 'blasts';
  setActiveTab: (tab: 'buyers' | 'blasts') => void;
  // List page (tabs, sidebar, pagination, claims, custom lists)
  list: UseListPageResult<Buyer, BuyerListResponse>;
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
  // Details modal (profile + call recordings)
  isDetailsOpen: boolean;
  detailsBuyer: Buyer | null;
  openDetailsModal: (buyer: Buyer) => void;
  closeDetailsModal: () => void;
  /** Inline profile save from the details modal (admin only). */
  saveBuyerDetails: (buyerId: string, updates: Partial<BuyerPayload>) => Promise<Buyer>;
  loadCallLogs: (params: {
    leadId?: string | null;
    agentId?: string | null;
    buyerId?: string | null;
  }) => Promise<CallLog[]>;
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
  // Editor modal (create + edit share one form)
  isEditorOpen: boolean;
  editingBuyer: Buyer | null;
  openCreateModal: () => void;
  openEditModal: (buyer: Buyer) => void;
  closeEditor: () => void;
  saveBuyer: (payload: BuyerPayload) => Promise<void>;
  isSaving: boolean;
  saveError: string | null;
  // Soft-delete
  deleteBuyer: (buyer: Buyer) => Promise<void>;
  busyBuyerId: string | null;
  // Blast history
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
  previewBlast: (blast: BlastHistoryItem) => Promise<void>;
  approvingBlastId: string | null;
  cancelBlast: (blast: BlastHistoryItem) => Promise<void>;
  cancellingBlastId: string | null;
  blastNotice: string | null;
  blastActionError: string | null;
  // Buyer-facing distribution approval preview (Task 0.1)
  isBlastPreviewOpen: boolean;
  blastPreview: BlastApprovalPreview | null;
  blastPreviewLoading: boolean;
  blastPreviewError: string | null;
  closeBlastPreview: () => void;
  saveBlastDistribution: (leadId: string, payload: BuyerDistributionPayload) => Promise<void>;
  savingBlastDistribution: boolean;
  confirmApproveBlast: () => Promise<void>;
  confirmingBlastApproval: boolean;
  // Market picker data for the editor form
  markets: BuyerMarketOption[];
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

export function useBuyers(canViewBlasts = false): UseBuyersResult {
  const [activeTab, setActiveTab] = useState<'buyers' | 'blasts'>('buyers');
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
  }, []);
  const setTypeFilter = useCallback((value: BuyerTypeFilter) => {
    setTypeFilterValue(value);
  }, []);
  const setSourceFilter = useCallback((value: BuyerSourceFilter) => {
    setSourceFilterValue(value);
  }, []);
  const setMarketFilter = useCallback((value: string | null) => {
    setMarketFilterValue(value);
  }, []);
  const clearFilters = useCallback(() => {
    setSearchValue('');
    setTypeFilterValue('all');
    setSourceFilterValue('all');
    setMarketFilterValue(null);
  }, []);

  // ── Buyer list page (tabs, claims, pagination) ─────────────────────────
  const list = useListPage<Buyer, BuyerListResponse>({
    listType: 'BUYER',
    systemLists: BUYER_SYSTEM_LISTS,
    systemListType: 'BUYER',
    accessFlag: 'prospect_dialer_access',
    deleteListConfirm:
      'Delete this buyer list? Every buyer on it leaves the dialer and is soft-deleted.',
    rowsPerPage: 50,
    fetchPage: ({ activeListId, currentPage, perPage }) =>
      apiGetBuyers({
        page: currentPage,
        per_page: perPage,
        list_id: activeListId ?? undefined,
        search: debouncedSearch.trim() || undefined,
        buyer_type: typeFilter === 'all' ? undefined : typeFilter,
        source: sourceFilter === 'all' ? undefined : sourceFilter,
        market: marketFilter ?? undefined,
      }),
    pageDeps: () => [debouncedSearch, typeFilter, sourceFilter, marketFilter],
  });
  const { onPageChange } = list;

  // Any filter change resets the page (the list hook owns the page counter).
  useEffect(() => {
    onPageChange(1);
    // Filter values are the trigger; onPageChange is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, typeFilter, sourceFilter, marketFilter]);

  // ── Blast history ──────────────────────────────────────────────────────
  const {
    data: blastsData,
    error: blastError,
    isLoading: blastLoading,
    refetch: refetchBlasts,
  } = useApiData(
    () =>
      canViewBlasts
        ? apiGetBlastHistory({ page: blastPage, per_page: BLASTS_PER_PAGE })
        : Promise.resolve({ items: [], total: 0, page: 1, per_page: BLASTS_PER_PAGE, pages: 0 }),
    [blastPage, canViewBlasts],
  );

  // ── Market picker data (static — loads once) ───────────────────────────
  const { data: markets, error: marketsError } = useApiData<BuyerMarketOption[]>(
    () => apiGetBuyerMarkets(),
    [],
  );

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
        await list.refetchPage();
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Failed to save buyer');
      } finally {
        setIsSaving(false);
      }
    },
    [editingBuyer, list],
  );

  // ── Details modal (read-only profile + call history) ───────────────────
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

  // Inline profile edit from the details modal. PATCH returns the normalized
  // buyer; sync both the details view and the visible list row without a
  // full refetch. Errors propagate so the modal keeps the draft open.
  const saveBuyerDetails = useCallback(
    async (buyerId: string, updates: Partial<BuyerPayload>): Promise<Buyer> => {
      const updated = await apiUpdateBuyer(buyerId, updates);
      setDetailsBuyer((prev) => (prev && prev.id === buyerId ? updated : prev));
      list.setPageData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((b) => (b.id === buyerId ? updated : b)),
            }
          : prev,
      );
      return updated;
    },
    [list],
  );

  const loadCallLogs = useCallback(
    (params: { leadId?: string | null; agentId?: string | null; buyerId?: string | null }) =>
      apiGetCallLogs(params),
    [],
  );

  // ── Soft-delete ────────────────────────────────────────────────────────
  const [busyBuyerId, setBusyBuyerId] = useState<string | null>(null);

  const deleteBuyer = useCallback(
    async (buyer: Buyer) => {
      if (!window.confirm(`Remove ${buyer.full_name} from the buyer list?`)) return;
      setBusyBuyerId(buyer.id);
      try {
        await apiDeleteBuyer(buyer.id);
        await list.refetchPage();
      } finally {
        setBusyBuyerId(null);
      }
    },
    [list],
  );

  // ── Blast history + approval actions ───────────────────────────────────
  const [resendingBlastId, setResendingBlastId] = useState<string | null>(null);
  const [approvingBlastId, setApprovingBlastId] = useState<string | null>(null);
  const [cancellingBlastId, setCancellingBlastId] = useState<string | null>(null);
  const [blastNotice, setBlastNotice] = useState<string | null>(null);
  const [blastActionError, setBlastActionError] = useState<string | null>(null);
  const [isBlastPreviewOpen, setIsBlastPreviewOpen] = useState(false);
  const [blastPreview, setBlastPreview] = useState<BlastApprovalPreview | null>(null);
  const [blastPreviewLoading, setBlastPreviewLoading] = useState(false);
  const [blastPreviewError, setBlastPreviewError] = useState<string | null>(null);
  const [savingBlastDistribution, setSavingBlastDistribution] = useState(false);
  const [confirmingBlastApproval, setConfirmingBlastApproval] = useState(false);

  const loadBlastPreview = useCallback(async (blast: BlastHistoryItem) => {
    setApprovingBlastId(blast.id);
    setBlastPreview(null);
    setBlastPreviewError(null);
    setBlastPreviewLoading(true);
    setIsBlastPreviewOpen(true);
    setBlastNotice(null);
    setBlastActionError(null);
    try {
      const preview = await apiGetBlastPreview(blast.id);
      setBlastPreview(preview);
    } catch (err) {
      setBlastPreviewError(err instanceof Error ? err.message : 'Failed to load blast preview');
    } finally {
      setBlastPreviewLoading(false);
      setApprovingBlastId(null);
    }
  }, []);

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
      // The approval button now opens the review preview instead of sending
      // immediately: buyer-facing price, content, recipients, and attachments
      // must be explicitly reviewed before confirmation.
      await loadBlastPreview(blast);
    },
    [loadBlastPreview],
  );

  const previewBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      await loadBlastPreview(blast);
    },
    [loadBlastPreview],
  );

  const closeBlastPreview = useCallback(() => {
    setIsBlastPreviewOpen(false);
    setBlastPreview(null);
    setBlastPreviewError(null);
    setBlastPreviewLoading(false);
  }, []);

  const saveBlastDistribution = useCallback(
    async (leadId: string, payload: BuyerDistributionPayload) => {
      setSavingBlastDistribution(true);
      setBlastPreviewError(null);
      setBlastActionError(null);
      try {
        await apiUpdateBuyerDistribution(leadId, payload);
        if (blastPreview?.blast_id) {
          const refreshed = await apiGetBlastPreview(blastPreview.blast_id);
          setBlastPreview(refreshed);
        }
        setBlastNotice(
          'Buyer-facing terms saved — review the refreshed preview before approving.',
        );
        await refetchBlasts();
      } catch (err) {
        setBlastPreviewError(
          err instanceof Error ? err.message : 'Failed to save buyer-facing terms',
        );
      } finally {
        setSavingBlastDistribution(false);
      }
    },
    [blastPreview, refetchBlasts],
  );

  const confirmApproveBlast = useCallback(async () => {
    if (!blastPreview) return;
    const blastId = blastPreview.blast_id;
    const recipientCount = blastPreview.recipient_count;
    setConfirmingBlastApproval(true);
    setApprovingBlastId(blastId);
    setBlastPreviewError(null);
    setBlastActionError(null);
    try {
      await apiApproveBlast(blastId, blastPreview.preview_hash);
      setBlastNotice(
        `Blast approved — emails to ${recipientCount} buyer(s) are being sent.`,
      );
      setIsBlastPreviewOpen(false);
      setBlastPreview(null);
      await refetchBlasts();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to approve blast';
      setBlastPreviewError(message);
      setBlastActionError(message);
      // Terms may have changed since the preview was generated; refresh it so
      // the admin reviews the current content before trying again.
      try {
        const refreshed = await apiGetBlastPreview(blastId);
        setBlastPreview(refreshed);
      } catch {
        // Keep the original error and current preview visible.
      }
    } finally {
      setConfirmingBlastApproval(false);
      setApprovingBlastId(null);
    }
  }, [blastPreview, refetchBlasts]);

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

  const blasts = blastsData?.items ?? [];
  const blastTotal = blastsData?.total ?? 0;
  const blastPages = blastsData?.pages ?? 1;

  const hasActiveFilters =
    search.trim().length > 0 ||
    typeFilter !== 'all' ||
    sourceFilter !== 'all' ||
    marketFilter !== null;

  return {
    activeTab,
    setActiveTab,
    list,
    search,
    setSearch,
    typeFilter,
    setTypeFilter,
    sourceFilter,
    setSourceFilter,
    marketFilter,
    setMarketFilter,
    hasActiveFilters,
    clearFilters,
    isDetailsOpen,
    detailsBuyer,
    openDetailsModal,
    closeDetailsModal,
    saveBuyerDetails,
    loadCallLogs,
    createRecordingAudioUrl: apiCreateRecordingAudioUrl,
    isEditorOpen,
    editingBuyer,
    openCreateModal,
    openEditModal,
    closeEditor,
    saveBuyer,
    isSaving,
    saveError,
    deleteBuyer,
    busyBuyerId,
    blasts,
    blastTotal,
    blastPage,
    blastPages,
    blastLoading,
    blastError,
    goToBlastPage: setBlastPage,
    resendBlast,
    resendingBlastId,
    approveBlast,
    previewBlast,
    approvingBlastId,
    cancelBlast,
    cancellingBlastId,
    blastNotice,
    blastActionError,
    isBlastPreviewOpen,
    blastPreview,
    blastPreviewLoading,
    blastPreviewError,
    closeBlastPreview,
    saveBlastDistribution,
    savingBlastDistribution,
    confirmApproveBlast,
    confirmingBlastApproval,
    markets: markets ?? [],
    marketsError,
    isBatchTextOpen,
    setIsBatchTextOpen,
    batchTextSending,
    batchTextError,
    onBatchText: handleBatchText,
  };
}
