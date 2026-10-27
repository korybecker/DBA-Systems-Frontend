/**
 * frontend/src/hooks/useTabbedLists.ts
 *
 * Shared IDE-style "open tabs per campaign list" state management.
 * Used by the Prospects and Agents pages, which previously each carried
 * copy-pasted implementations of select/close tab logic.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import type { CampaignList } from '../api/client';

export interface UseTabbedListsResult {
  openTabs: CampaignList[];
  activeListId: string | null;
  currentPage: number;
  setCurrentPage: (page: number | ((prev: number) => number)) => void;
  selectList: (listId: string | null, list?: CampaignList) => void;
  closeTab: (listId: string) => void;
}

/**
 * @param campaignLists  Lists fetched from the backend for this entity type.
 * @param systemLists    Well-known system list IDs mapped to display names.
 * @param systemListType Optional list_type stamped onto synthesized system lists.
 */
export function useTabbedLists(
  campaignLists: CampaignList[],
  systemLists: Record<string, string>,
  systemListType?: string,
): UseTabbedListsResult {
  const [openTabs, setOpenTabs] = useState<CampaignList[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const selectList = useCallback(
    (listId: string | null, list?: CampaignList) => {
      setCurrentPage(1);
      if (listId === null) {
        setActiveListId(null);
        return;
      }
      setOpenTabs((prev) => {
        const alreadyOpen = prev.find((t) => t.id === listId);
        if (alreadyOpen) return prev;

        // A freshly created list is passed in explicitly: the caller's
        // campaignLists array is still the pre-refetch snapshot inside this
        // event handler, so looking it up here would silently open no tab.
        let resolved = list ?? campaignLists.find((l) => l.id === listId);
        if (!resolved && systemLists[listId]) {
          resolved = {
            id: listId,
            name: systemLists[listId],
            ...(systemListType ? { list_type: systemListType } : {}),
            created_at: new Date().toISOString(),
          };
        }
        return resolved ? [...prev, resolved] : prev;
      });
      setActiveListId(listId);
    },
    [campaignLists, systemLists, systemListType],
  );

  const closeTab = useCallback(
    (listId: string) => {
      setOpenTabs((prev) => {
        const updated = prev.filter((t) => t.id !== listId);
        if (activeListId === listId) {
          setActiveListId(updated.length > 0 ? updated[updated.length - 1].id : null);
        }
        return updated;
      });
    },
    [activeListId],
  );

  // A campaign list can disappear from the sidebar while a tab is open for it:
  // the backend auto-prunes ingest-created market lists once their last agent
  // is dialed out or trashed. Drop any tab whose list is gone (unless it is a
  // synthesized system list) and re-anchor the active tab, so the empty list
  // cannot keep showing after the sidebar refetch.
  useEffect(() => {
    if (openTabs.length === 0) return;
    const available = new Set(campaignLists.map((l) => l.id));
    const next = openTabs.filter(
      (t) => available.has(t.id) || systemLists[t.id] !== undefined,
    );
    if (next.length === openTabs.length) return;
    setOpenTabs(next);
    if (activeListId && !next.some((t) => t.id === activeListId)) {
      setActiveListId(next.length > 0 ? next[next.length - 1].id : null);
      setCurrentPage(1);
    }
  }, [campaignLists, systemLists, openTabs, activeListId]);

  return { openTabs, activeListId, currentPage, setCurrentPage, selectList, closeTab };
}
