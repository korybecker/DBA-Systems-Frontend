/**
 * frontend/src/hooks/useLeads.ts
 *
 * All state, side effects, and API interactions for the Leads pipeline page:
 * fetching, soft-delete, board/list view toggle, filtering, sorting, and
 * pagination. Lead stages move only through business actions (ingest, offer
 * submission, contract signing) — there is no manual drag-and-drop.
 */

import { useState, useEffect, useCallback } from 'preact/hooks';
import { apiGetLeadsFiltered, apiDeleteLead } from '../api/client';
import type { Lead } from '../lib/types';
import { useWindowFocusSync } from './useWindowFocusSync';

// Mirrors backend STAGE_ORDER / VALID_KANBAN_STAGES / the leads.kanban_stage
// CHECK constraint. 'Offer Generated' was removed (migration 010): an offer
// cannot be generated without being submitted, so leads skip straight to
// 'Offer Submitted' when an offer is sent. 'Dead' was removed (migration 018):
// trash (soft delete) replaces it. 'Sent to Buyers' was added (migration 019):
// the buyer-blaster automation advances a lead here after its Under Contract
// deal is emailed to the buyers in the lead's market. 'Verbal Offer Submitted'
// was added (migration 044): recording a verbal offer advances an 'Ingested'
// lead here, so the Ingested column shows only fresh, unworked leads.
export const KANBAN_STAGES = [
  'Ingested',
  'Verbal Offer Submitted',
  'Offer Submitted',
  'Under Contract',
  'Sent to Buyers',
] as const;

export const LEAD_SOURCES = [
  'Agent Listing',
  'Zillow',
  'Propwire',
  'DealMachine',
  'Referral',
  'Facebook',
  'Website',
  'Drive for Dollars',
  'Other',
] as const;

// System list IDs for the Facebook inbound-lead queues. The strings are
// defined once in api/client.ts (the documented home for well-known IDs) and
// re-exported here so hooks/components never inline literals.
export { FACEBOOK_LIST_ID, FACEBOOK_NO_ANSWER_LIST_ID } from '../api/client';

export type SortKey = 'address' | 'listed_price' | 'lead_source' | 'kanban_stage' | 'created_at';
export type SortDir = 'asc' | 'desc';

const PER_PAGE = 50;

export function useLeads() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [showAddModal, setShowAddModal] = useState(false);

  const [filterSearch, setFilterSearch] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [filterSource, setFilterSource] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [listPage, setListPage] = useState(1);

  const fetchLeads = useCallback(async () => {
    try {
      // The board renders every stage at once and the list paginates
      // in-client, so the hook must load the FULL lead set. Walking the API
      // page by page (it clamps per_page to 100) keeps each request bounded
      // and fixes leads beyond the newest page silently vanishing from the
      // pipeline — e.g. inbound Meta leads once the org has >50 leads.
      const collected: Lead[] = [];
      let page = 1;
      for (;;) {
        const result = await apiGetLeadsFiltered({ page, per_page: 100 });
        collected.push(...result.items);
        if (result.items.length === 0 || collected.length >= result.total) break;
        page += 1;
      }
      const filtered = collected.filter(
        (lead) => lead.kanban_stage !== 'Prospect' && lead.kanban_stage !== 'Agent Listing',
      );
      setLeads(filtered);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  // Re-sync whenever the user switches back to this browser tab.
  useWindowFocusSync(fetchLeads);

  /** Soft-delete a lead (with confirmation) and refresh the board. */
  const deleteLead = useCallback(
    async (leadId: string) => {
      if (!confirm('Move this lead to trash?')) return;
      try {
        await apiDeleteLead(leadId);
        fetchLeads();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete lead');
      }
    },
    [fetchLeads],
  );

  const handleSort = useCallback(
    (key: SortKey) => {
      if (sortKey === key) {
        setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
      } else {
        setSortKey(key);
        setSortDir('asc');
      }
    },
    [sortKey, sortDir],
  );

  const sortArrow = useCallback(
    (key: SortKey) => {
      if (sortKey !== key) return '';
      return sortDir === 'asc' ? ' ▲' : ' ▼';
    },
    [sortKey, sortDir],
  );

  const filteredLeads = leads
    .filter((lead) => {
      if (filterSearch) {
        const q = filterSearch.toLowerCase();
        if (!lead.address.toLowerCase().includes(q)) return false;
      }
      if (filterStage && lead.kanban_stage !== filterStage) return false;
      if (filterSource && lead.lead_source !== filterSource) return false;
      return true;
    })
    .sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      let cmp = 0;
      switch (sortKey) {
        case 'address':
          cmp = a.address.localeCompare(b.address);
          break;
        case 'listed_price':
          cmp = (a.listed_price ?? 0) - (b.listed_price ?? 0);
          break;
        case 'lead_source':
          cmp = (a.lead_source ?? '').localeCompare(b.lead_source ?? '');
          break;
        case 'kanban_stage':
          cmp = a.kanban_stage.localeCompare(b.kanban_stage);
          break;
        case 'created_at':
          cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          break;
      }
      return cmp * dir;
    });

  const totalPages = Math.ceil(filteredLeads.length / PER_PAGE) || 1;
  const paginatedLeads = filteredLeads.slice((listPage - 1) * PER_PAGE, listPage * PER_PAGE);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setListPage(1);
  }, [filterSearch, filterStage, filterSource]);

  const leadsByStage = KANBAN_STAGES.reduce((acc, stage) => {
    acc[stage] = leads.filter((lead) => lead.kanban_stage === stage);
    return acc;
  }, {} as Record<string, Lead[]>);

  const toggleViewMode = useCallback(() => {
    setViewMode((prev) => (prev === 'board' ? 'list' : 'board'));
  }, []);

  return {
    // Data
    leads,
    leadsByStage,
    filteredLeads,
    paginatedLeads,
    totalPages,
    // Status
    error,
    isLoading,
    // Board / view state
    viewMode,
    toggleViewMode,
    showAddModal,
    setShowAddModal,
    // Filters / sort / pagination
    filterSearch,
    setFilterSearch,
    filterStage,
    setFilterStage,
    filterSource,
    setFilterSource,
    sortKey,
    listPage,
    setListPage,
    handleSort,
    sortArrow,
    // Actions
    fetchLeads,
    deleteLead,
  };
}
