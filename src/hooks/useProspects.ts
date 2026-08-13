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
  APIError,
} from '../api/client';
import type { Lead, LeadListResponse } from '../lib/types';
import { authState, isAdmin } from '../lib/auth';
import { useApiData } from './useApiData';
import { useTabbedLists } from './useTabbedLists';
import { useListClaims } from './useListClaims';

const PER_PAGE = 50;

const SYSTEM_PROSPECT_LISTS: Record<string, string> = {
  'prospect-no-answer-list': 'No Answer',
  'prospect-no-answer-text-list': 'No Answer (Text)',
  'prospect-callbacks-list': 'Callbacks',
};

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
        stage: 'Prospect',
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
  };
}
