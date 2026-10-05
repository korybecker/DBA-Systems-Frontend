/**
 * frontend/src/hooks/useProspects.ts
 *
 * All state, side effects, and API interactions for the IDE-style
 * Prospects page: campaign lists, tabbed list navigation, and
 * paginated prospect leads.
 */

import { useCallback, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiGetCampaignLists,
  apiGetLeadsFiltered,
  apiDeleteLead,
  apiDeleteCampaignList,
  apiSendSmsBatch,
  APIError,
  FACEBOOK_DIAL_LISTS,
  type SmsBatchRecipient,
  type SmsBatchResult,
  type SmsTemplateKey,
} from '../api/client';
import type { Lead, LeadListResponse } from '../lib/types';
import { authState, isAdmin } from '../lib/auth';
import { useApiData } from './useApiData';
import { useTabbedLists } from './useTabbedLists';
import { useListClaims } from './useListClaims';
import { useLeadSearch } from './useLeadSearch';

const PER_PAGE = 50;

const SYSTEM_PROSPECT_LISTS: Record<string, string> = {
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

  // Fetch failures are silent and preserve previously loaded data (errors ignored).
  const { data: campaignListsData, refetch: refetchCampaignLists } = useApiData(() => apiGetCampaignLists('PROSPECT'), []);
  const campaignLists = campaignListsData ?? [];

  // List claiming engine (max 2 active claimed lists per caller).
  const claims = useListClaims(refetchCampaignLists);
  const canClaimHere = authState.value.profile?.prospect_dialer_access ?? true;

  // List deletion is a destructive org-wide action: admins only.
  const canDeleteLists = isAdmin.value;
  const [listDeleteError, setListDeleteError] = useState<string | null>(null);
  const clearListDeleteError = useCallback(() => setListDeleteError(null), []);

  const { openTabs, activeListId, currentPage, setCurrentPage, selectList, closeTab } =
    useTabbedLists(campaignLists, SYSTEM_PROSPECT_LISTS);

  const {
    data: leadsData,
    isLoading,
    setData: setLeadsData,
    refetch: refetchLeads,
  } = useApiData<LeadListResponse>(
    () =>
      apiGetLeadsFiltered({
        // A-series decision 1 (Option 1): Facebook queues hold raw inbound
        // (kanban_stage = 'Ingested') and requeued no-answers, so the
        // stage='Prospect' filter would hide every new ad lead. These lists
        // never carry later-pipeline stages, so omitting the filter is safe.
        ...(activeListId && FACEBOOK_DIAL_LISTS.has(activeListId)
          ? {}
          : { stage: 'Prospect' }),
        page: currentPage,
        per_page: PER_PAGE,
        ...(activeListId ? { list_id: activeListId } : {}),
      }),
    [activeListId, currentPage],
  );

  const leads = leadsData?.items ?? [];
  const totalCount = leadsData?.total ?? 0;
  const totalPages = leadsData?.pages ?? 1;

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

  // Delete a campaign list: every prospect in it moves to the trash page.
  // The list's tab is closed, and both the sidebar and the data grid
  // refetch so the trashed rows disappear from the current view.
  const handleDeleteList = useCallback(
    async (listId: string) => {
      if (!confirm('Delete this list and move all of its prospects to trash?')) return;
      setListDeleteError(null);
      try {
        await apiDeleteCampaignList(listId);
        closeTab(listId);
        await Promise.all([refetchCampaignLists(), refetchLeads()]);
      } catch (err) {
        setListDeleteError(err instanceof APIError ? err.message : 'Failed to delete list.');
      }
    },
    [closeTab, refetchCampaignLists, refetchLeads],
  );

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
      } catch {
        // Handle error
      }
    },
    [setLeadsData],
  );

  // ── Batch text on the No-Answer lists ──────────────────────────────────
  const isBatchTextList = !!activeListId && PROSPECT_BATCH_TEXT_LISTS.has(activeListId);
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
    campaignLists,
    activeListId,
    leads,
    openTabs,
    totalCount,
    currentPage,
    totalPages,
    isLoading,
    onSelectList: selectList,
    onCloseTab: closeTab,
    onPageChange: setCurrentPage,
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
    canDeleteLists,
    onDeleteList: handleDeleteList,
    listDeleteError,
    onClearListDeleteError: clearListDeleteError,
    // List claiming
    canClaimHere,
    claimBusyListId: claims.busyListId,
    claimError: claims.claimError,
    onClearClaimError: claims.clearClaimError,
    onClaimList: claims.claimList,
    onUnclaimList: claims.unclaimList,
    isClaimedByMe: claims.isClaimedByMe,
    canAdminRelease: claims.canAdminRelease,
    // Batch text (No-Answer lists)
    isBatchTextList,
    isBatchTextOpen,
    setIsBatchTextOpen,
    batchTextSending,
    batchTextError,
    onBatchText: handleBatchText,
  };
}
