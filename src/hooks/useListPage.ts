/**
 * frontend/src/hooks/useListPage.ts
 *
 * Shared IDE-style list-page state for the Prospects and Agents pages (S-14):
 * campaign-list fetching, the list-claiming engine, tabbed list navigation,
 * pagination, the paginated entity page fetch, and the identical list-deletion
 * handler. Extracted from the duplicated useProspects/useAgents
 * implementations so entity-specific handlers (row click, entity
 * delete/mutate, batch text, market filter) stay in each page hook while the
 * list/pagination shell lives here.
 *
 * The page payload type is generic; callers pass `fetchPage` (which receives
 * the shared tab/pagination context) plus optional `pageDeps` so entity
 * filters (e.g. the agents market filter) still re-trigger the fetch.
 *
 * Stage ordering is a test contract: the campaign-list fetch, the claim engine,
 * and the tab state are declared before the entity page fetch, preserving the
 * previous render/fetch order in both page hooks.
 */

import { useCallback, useRef, useState } from 'preact/hooks';
import {
  apiCreateCampaignList,
  apiDeleteCampaignList,
  apiGetCampaignLists,
  APIError,
  type CampaignList,
} from '../api/client';
import { authState, isAdmin } from '../lib/auth';
import { useApiData } from './useApiData';
import { useListClaims } from './useListClaims';
import { useTabbedLists } from './useTabbedLists';
import { useWindowFocusSync } from './useWindowFocusSync';

export interface UseListPageContext {
  activeListId: string | null;
  currentPage: number;
  perPage: number;
  /** True when no campaign list is selected or the active tab is a system list. */
  isSystemView: boolean;
}

export interface UseListPageConfig<
  T extends { id: string },
  P extends { items: T[]; total: number; pages: number },
> {
  /** Backend list_type filter for the campaign-list sidebar. */
  listType: 'PROSPECT' | 'AGENT' | 'BUYER';
  /** Well-known system list IDs mapped to display names. */
  systemLists: Record<string, string>;
  /** Optional list_type stamped onto synthesized system lists (agents). */
  systemListType?: string;
  /** Profile flag gating list claiming (admins bypass in the dialer). */
  accessFlag: 'prospect_dialer_access' | 'agent_dialer_access' | 'buyer_dialer_access';
  /** Confirmation copy for the destructive list delete. */
  deleteListConfirm: string;
  /** Rows per page (defaults to 50, matching the previous behavior). */
  rowsPerPage?: number;
  /** Fetch one page of the entity. Receives the shared tab/pagination context. */
  fetchPage: (ctx: UseListPageContext) => Promise<P>;
  /**
   * Extra useApiData deps for the page fetch (entity filters). Receives the
   * shared context so a caller can derive entity flags that depend on the
   * active list (e.g. the agents page's system-view detection).
   */
  pageDeps?: (ctx: UseListPageContext) => readonly unknown[];
}

export interface UseListPageResult<
  T extends { id: string },
  P extends { items: T[]; total: number; pages: number },
> {
  campaignLists: CampaignList[];
  openTabs: CampaignList[];
  activeListId: string | null;
  currentPage: number;
  totalPages: number;
  totalCount: number;
  isLoading: boolean;
  items: T[];
  pageData: P | null;
  setPageData: (value: P | null | ((prev: P | null) => P | null)) => void;
  refetchPage: () => Promise<P | null>;
  refetchCampaignLists: () => Promise<CampaignList[] | null>;
  /**
   * Create a custom list for this page's entity family, refresh the sidebar,
   * and open the new list's tab. Rejects with the server's message so the
   * picker can show duplicate-name errors inline.
   */
  onCreateList: (name: string) => Promise<CampaignList>;
  /** True when no campaign list is selected or the active tab is a system list. */
  isSystemView: boolean;
  // Error surfacing (S-15).
  pageError: string | null;
  listsError: string | null;
  // Tab / pagination handlers
  onSelectList: (listId: string | null) => void;
  onCloseTab: (listId: string) => void;
  onPageChange: (page: number | ((prev: number) => number)) => void;
  // List claiming
  canClaimHere: boolean;
  claimBusyListId: string | null;
  claimError: string | null;
  onClearClaimError: () => void;
  onClaimList: (listId: string) => Promise<void>;
  onUnclaimList: (listId: string) => Promise<void>;
  isClaimedByMe: (claimedByUserId: string | null | undefined) => boolean;
  canAdminRelease: boolean;
  // List deletion (ADMIN only)
  canDeleteLists: boolean;
  onDeleteList: (listId: string) => Promise<void>;
  listDeleteError: string | null;
  onClearListDeleteError: () => void;
}

export function useListPage<
  T extends { id: string },
  P extends { items: T[]; total: number; pages: number },
>(config: UseListPageConfig<T, P>): UseListPageResult<T, P> {
  const { listType, systemLists, systemListType, accessFlag, deleteListConfirm } = config;
  const rowsPerPage = config.rowsPerPage ?? 50;

  // Always call the latest fetchers/deps — deps alone control re-execution.
  const configRef = useRef(config);
  configRef.current = config;

  // Fetch failures preserve previously loaded data and surface via `listsError`
  // (the .catch(console.error) wrappers were dropped in S-15).
  const {
    data: campaignListsData,
    error: listsError,
    refetch: refetchCampaignLists,
  } = useApiData(() => apiGetCampaignLists(listType), [listType]);
  const campaignLists = campaignListsData ?? [];

  // List claiming engine (max 2 active claimed lists per caller).
  const claims = useListClaims(refetchCampaignLists);
  const canClaimHere = authState.value.profile?.[accessFlag] ?? true;

  // List deletion is a destructive org-wide action: admins only.
  const canDeleteLists = isAdmin.value;
  const [listDeleteError, setListDeleteError] = useState<string | null>(null);
  const clearListDeleteError = useCallback(() => setListDeleteError(null), []);

  const { openTabs, activeListId, currentPage, setCurrentPage, selectList, closeTab } =
    useTabbedLists(campaignLists, systemLists, systemListType);

  const isSystemView = !activeListId || systemLists[activeListId] !== undefined;

  const pageCtx: UseListPageContext = {
    activeListId,
    currentPage,
    perPage: rowsPerPage,
    isSystemView,
  };
  const extraPageDeps = configRef.current.pageDeps ? configRef.current.pageDeps(pageCtx) : [];

  const {
    data: pageData,
    error: pageError,
    isLoading,
    setData: setPageData,
    refetch: refetchPage,
  } = useApiData<P>(
    () => configRef.current.fetchPage(pageCtx),
    [activeListId, currentPage, rowsPerPage, ...extraPageDeps],
  );

  // Re-sync the sidebar and grid when the tab regains focus. The power dialer
  // (or another operator's tab) can drain and auto-prune a market list while
  // this view sits in the background; without this the empty list lingers in
  // the sidebar until a full reload.
  useWindowFocusSync(
    useCallback(() => {
      void refetchCampaignLists();
      void refetchPage();
    }, [refetchCampaignLists, refetchPage]),
  );

  const items = pageData?.items ?? [];
  const totalCount = pageData?.total ?? 0;
  const totalPages = pageData?.pages ?? 1;

  // Delete a campaign list: every member moves to the trash page. The list's
  // tab is closed, and both the sidebar and the data grid refetch so the
  // trashed rows disappear from the current view.
  const handleDeleteList = useCallback(
    async (listId: string) => {
      if (!confirm(deleteListConfirm)) return;
      setListDeleteError(null);
      try {
        await apiDeleteCampaignList(listId);
        closeTab(listId);
        await Promise.all([refetchCampaignLists(), refetchPage()]);
      } catch (err) {
        setListDeleteError(err instanceof APIError ? err.message : 'Failed to delete list.');
      }
    },
    [closeTab, deleteListConfirm, refetchCampaignLists, refetchPage],
  );

  // Create a custom list, refresh the sidebar, then open its tab. The created
  // object is handed to selectList explicitly: the campaignLists snapshot in
  // this closure is stale until the refetch re-renders the page.
  const handleCreateList = useCallback(
    async (name: string) => {
      const created = await apiCreateCampaignList(name, listType);
      await refetchCampaignLists();
      selectList(created.id, created);
      return created;
    },
    [listType, refetchCampaignLists, selectList],
  );

  return {
    campaignLists,
    openTabs,
    activeListId,
    currentPage,
    totalPages,
    totalCount,
    isLoading,
    items,
    pageData,
    setPageData,
    refetchPage,
    refetchCampaignLists,
    onCreateList: handleCreateList,
    isSystemView,
    pageError,
    listsError,
    onSelectList: selectList,
    onCloseTab: closeTab,
    onPageChange: setCurrentPage,
    canClaimHere,
    claimBusyListId: claims.busyListId,
    claimError: claims.claimError,
    onClearClaimError: claims.clearClaimError,
    onClaimList: claims.claimList,
    onUnclaimList: claims.unclaimList,
    isClaimedByMe: claims.isClaimedByMe,
    canAdminRelease: claims.canAdminRelease,
    canDeleteLists,
    onDeleteList: handleDeleteList,
    listDeleteError,
    onClearListDeleteError: clearListDeleteError,
  };
}
