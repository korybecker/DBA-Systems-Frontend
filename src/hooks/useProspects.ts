/**
 * frontend/src/hooks/useProspects.ts
 *
 * All state, side effects, and API interactions for the IDE-style
 * Prospects page: campaign lists, tabbed list navigation, and
 * paginated prospect leads.
 */

import { useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import { apiGetCampaignLists, apiGetLeadsFiltered, apiDeleteLead } from '../api/client';
import type { Lead, LeadListResponse } from '../lib/types';
import { authState } from '../lib/auth';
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

  const { openTabs, activeListId, currentPage, setCurrentPage, selectList, closeTab } =
    useTabbedLists(campaignLists, SYSTEM_PROSPECT_LISTS);

  const {
    data: leadsData,
    isLoading,
    setData: setLeadsData,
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
