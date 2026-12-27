/**
 * frontend/src/hooks/useProspects.ts
 *
 * All state, side effects, and API interactions for the IDE-style
 * Prospects page: campaign lists, tabbed list navigation, and
 * paginated prospect leads.
 *
 * S-14: the list/claims/tabs/pagination shell is delegated to the shared
 * useListPage hook; only the prospect-specific search bar, row navigation,
 * lead deletion, and No-Answer batch-text flow live here.
 */

import { useCallback, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiGetLeadsFiltered,
  apiGetMarkets,
  apiDeleteLead,
  apiSendSmsBatch,
  APIError,
  FACEBOOK_DIAL_LISTS,
  type SmsBatchRecipient,
  type SmsBatchResult,
  type SmsTemplateKey,
} from '../api/client';
import type { Lead, LeadListResponse, Market } from '../lib/types';
import { useApiData } from './useApiData';
import { useListPage } from './useListPage';
import { useLeadSearch } from './useLeadSearch';
import { PROSPECT_STAGE } from './useLeads';

const SYSTEM_PROSPECT_LISTS: Record<string, string> = {
  'prospect-nurture-list': 'Nurture',
  'prospect-call-again-list': 'Call Again',
  'prospect-texted-back-list': 'Texted Back',
  'prospect-facebook-list': 'Facebook Inbound',
  'prospect-facebook-no-answer-list': 'Facebook: No Answer',
  'prospect-no-answer-list': 'No Answer',
  'prospect-callbacks-list': 'Callbacks',
  // Missed inbound calls from numbers with no CRM match land here so they are
  // worked separately from known-prospect callbacks. Dialable + batch-textable.
  'prospect-callbacks-unknown-list': 'Callbacks Unknown',
};

// Lists where the power-dialer button is suppressed in favor of batch
// texting (product rule: you DON'T dial the No-Answer list — you blast it).
// Every open list still gets a "Batch Text" button; these lists are the
// ones where "Start Dialing" is hidden. Batch-texting the No Answer list
// also delists its members (backend sms/service.py NO_ANSWER_LIST_IDS) so
// they can't be re-blasted — they stay in All Prospects.
//
// A-series decision 1 (Option B): 'prospect-facebook-no-answer-list' is
// DELIBERATELY absent — it must stay dialable (Dial button visible) so
// Facebook inbound leads are reworked after the main list finishes, even
// though it is batch-texted by the backend delisting path.
export const PROSPECT_BATCH_TEXT_LISTS = new Set([
  'prospect-no-answer-list',
]);

export function useProspects() {
  const [, setLocation] = useLocation();

  // Market filter (system views only). Mirrors the Agents page: it scopes the
  // All Prospects view by the persisted lead city/state and becomes the
  // required filter for an ad-hoc power-dial queue.
  const [selectedMarket, setSelectedMarket] = useState<string | null>(null);
  const [representativeFilter, setRepresentativeFilterValue] = useState<string>('');
  const [acquisitionFilter, setAcquisitionFilterValue] = useState<string>('');

  const list = useListPage<Lead, LeadListResponse>({
    listType: 'PROSPECT',
    systemLists: SYSTEM_PROSPECT_LISTS,
    systemListType: 'PROSPECT',
    accessFlag: 'prospect_dialer_access',
    deleteListConfirm: 'Delete this list and move all of its prospects to trash?',
    fetchPage: ({ activeListId, currentPage, perPage, isSystemView }) =>
      apiGetLeadsFiltered({
        // A-series decision 1 (Option 1): Facebook queues hold raw inbound
        // (kanban_stage = 'Ingested') and requeued no-answers, so the
        // stage='Prospect' filter would hide every new ad lead. These lists
        // never carry later-pipeline stages, so omitting the filter is safe.
        ...(activeListId && FACEBOOK_DIAL_LISTS.has(activeListId)
          ? {}
          : { stage: PROSPECT_STAGE }),
        page: currentPage,
        per_page: perPage,
        // Sellers only: buyer imports create buyer rows (migration 073), and
        // this backstop keeps any historical buyer-intent lead off the page.
        buyer_intent: false,
        ...(activeListId ? { list_id: activeListId } : {}),
        ...(representativeFilter ? { assigned_representative: representativeFilter } : {}),
        ...(acquisitionFilter ? { acquisition_method: acquisitionFilter } : {}),
        ...(isSystemView && selectedMarket ? { market: selectedMarket } : {}),
      }),
    // Re-run the page fetch when the market/ownership filters change.
    pageDeps: (ctx) => [ctx.isSystemView, selectedMarket, representativeFilter, acquisitionFilter],
  });

  const {
    items: leads,
    setPageData: setLeadsData,
    refetchPage: refetchLeads,
    refetchCampaignLists,
  } = list;

  // Market options power the filter dropdown. Lazy/on-demand failure surfaces
  // through the page error already; an empty list simply hides no options.
  const { data: marketsData } = useApiData<Market[]>(() => apiGetMarkets(), []);
  const markets = marketsData ?? [];

  const handleMarketChange = useCallback(
    (market: string | null) => {
      setSelectedMarket(market);
      list.onPageChange(1);
    },
    [list.onPageChange],
  );

  // Phase 1 seller-prospect assignment filters: all | mine | unassigned |
  // inactive | operator id.
  const setRepresentativeFilter = useCallback(
    (value: string) => {
      setRepresentativeFilterValue(value);
      list.onPageChange(1);
    },
    [list.onPageChange],
  );

  const setAcquisitionFilter = useCallback(
    (value: string) => {
      setAcquisitionFilterValue(value);
      list.onPageChange(1);
    },
    [list.onPageChange],
  );

  const handleRowClick = useCallback(
    (leadId: string) => {
      setLocation(`/leads/${leadId}`);
    },
    [setLocation],
  );

  // ── Prospect search bar (debounced autocomplete) ──────────
  // Mirrors the Agents page search: free-text across every prospect (not just
  // the active list), and picking a result opens that lead's detail page.
  const {
    leadSearch,
    setLeadSearch,
    leadResults,
    leadSearching,
    showLeadDropdown,
    setShowLeadDropdown,
    reset: resetLeadSearch,
  } = useLeadSearch();

  const handleSearchSelectLead = useCallback(
    (lead: Lead) => {
      resetLeadSearch();
      setLocation(`/leads/${lead.id}`);
    },
    [resetLeadSearch, setLocation],
  );

  // Action-level failures (a failed delete) surface through the page error
  // instead of being swallowed (S-15).
  const [actionError, setActionError] = useState<string | null>(null);

  const handleDeleteLead = useCallback(
    async (leadId: string) => {
      if (!confirm('Move this lead to trash?')) return;
      try {
        await apiDeleteLead(leadId);
        setLeadsData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.filter((l: Lead) => l.id !== leadId),
                total: prev.total - 1,
              }
            : prev,
        );
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to delete lead');
      }
    },
    [setLeadsData],
  );

  // ── Batch text on the No-Answer lists ──────────────────────────────────
  const isBatchTextList = !!list.activeListId && PROSPECT_BATCH_TEXT_LISTS.has(list.activeListId);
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
        const result = await apiSendSmsBatch(templateKey, recipients, body, listIds);
        // The backend delists No Answer members synchronously before the 202
        // and stamps the source lists as Texted — refetch so the blasted rows
        // drop out of the current list view and the sidebar tag appears.
        await Promise.all([refetchLeads(), refetchCampaignLists()]);
        return result;
      } catch (err) {
        setBatchTextError(err instanceof APIError ? err.message : 'Failed to queue batch text.');
        throw err;
      } finally {
        setBatchTextSending(false);
      }
    },
    [refetchLeads, refetchCampaignLists],
  );

  return {
    campaignLists: list.campaignLists,
    activeListId: list.activeListId,
    markets,
    selectedMarket,
    onMarketChange: handleMarketChange,
    showMarketFilter: list.isSystemView,
    representativeFilter,
    setRepresentativeFilter,
    acquisitionFilter,
    setAcquisitionFilter,
    leads,
    openTabs: list.openTabs,
    totalCount: list.totalCount,
    currentPage: list.currentPage,
    totalPages: list.totalPages,
    isLoading: list.isLoading,
    // Data-load error surface (S-15). `leadsData` is read for parity with the
    // previous hook but kept off the public bag.
    error: list.pageError ?? list.listsError ?? actionError,
    onSelectList: list.onSelectList,
    // Exposed so the sourcing modal can refresh the sidebar after a commit
    // (the new buyer/campaign list must appear without a page reload).
    refetchCampaignLists,
    onCloseTab: list.onCloseTab,
    onPageChange: list.onPageChange,
    onRowClick: handleRowClick,
    onDeleteLead: handleDeleteLead,
    // Prospect search bar
    leadSearch,
    onLeadSearchChange: setLeadSearch,
    leadResults,
    leadSearching,
    showLeadDropdown,
    onShowLeadDropdown: setShowLeadDropdown,
    onSearchSelectLead: handleSearchSelectLead,
    // List deletion (ADMIN only)
    canDeleteLists: list.canDeleteLists,
    onDeleteList: list.onDeleteList,
    listDeleteError: list.listDeleteError,
    onClearListDeleteError: list.onClearListDeleteError,
    // List claiming
    canClaimHere: list.canClaimHere,
    claimBusyListId: list.claimBusyListId,
    claimError: list.claimError,
    onClearClaimError: list.onClearClaimError,
    onClaimList: list.onClaimList,
    onUnclaimList: list.onUnclaimList,
    isClaimedByMe: list.isClaimedByMe,
    canAdminRelease: list.canAdminRelease,
    // Batch text (No-Answer lists)
    isBatchTextList,
    isBatchTextOpen,
    setIsBatchTextOpen,
    batchTextSending,
    batchTextError,
    onBatchText: handleBatchText,
  };
}
