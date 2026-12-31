/**
 * frontend/src/hooks/useLeads.ts
 *
 * All state, side effects, and API interactions for the Leads pipeline page:
 * fetching, soft-delete, board/list view toggle, filtering, sorting, and
 * pagination. Lead stages move only through business actions (ingest, offer
 * submission, contract signing) — there is no manual drag-and-drop.
 *
 * Two data sources, because the two views need different things:
 *   - Board: GET /api/leads/board returns every active-pipeline lead in ONE
 *     slim request (stage-scoped server-side, no pagination, no call_logs
 *     join). The board paints all five columns at once, so it must hold the
 *     full set — but not the full table and not the fat row projection.
 *   - List: GET /api/leads is paginated server-side (page/per_page + search,
 *     stage, source filters and whitelisted sort). Previously the hook walked
 *     every page and paginated in-client, which meant 13+ sequential
 *     round-trips to render a 50-row page.
 */

import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import { apiGetLeadsBoard, apiGetLeadsFiltered, apiDeleteLead } from '../api/client';
import type { Lead, BoardLead } from '../lib/types';
import { useDebounce } from './useDebounce';
import { useWindowFocusSync } from './useWindowFocusSync';
import { useUrlFilters } from './useUrlFilters';

// Mirrors backend STAGE_ORDER / VALID_KANBAN_STAGES / the leads.kanban_stage
// CHECK constraint. 'Offer Generated' was removed (migration 010): an offer
// cannot be generated without being submitted, so leads skip straight to
// 'Offer Submitted' when an offer is sent. 'Dead' was removed (migration 018):
// trash (soft delete) replaces it. 'Sent to Buyers' was added (migration 019):
// the buyer-blaster automation advances a lead here after its Under Contract
// deal is emailed to the buyers in the lead's market. 'Draft Sent' was added
// (migration 054): the Marketing page emails a draft contract to a listing
// agent and advances each covered lead here. 'Verbal Offer Submitted'
// (migration 044) was retired in 054 — a verbal offer is now a timestamp/badge
// on the lead's existing stage, not a column.
export const KANBAN_STAGES = [
  'Ingested',
  'Draft Sent',
  'Offer Submitted',
  'Under Contract',
  'Sent to Buyers',
] as const;

export const LEAD_SOURCES = [
  'Agent Listing',
  'Zillow',
  'Realtor.com',
  'Homes.com',
  'Trulia',
  'Redfin',
  'Propwire',
  'DealMachine',
  'Referral',
  'Facebook',
  'Website',
  'Drive for Dollars',
  // S-series sourcing adapters — mirrors leads/constants.py VALID_LEAD_SOURCES
  // (the parity test fails if these drift; 'Other' stays last for UI grouping).
  'Permit',
  'GC License',
  'Contractor License',
  'Other',
] as const;

// Pre-pipeline kanban stages. These are valid `leads.kanban_stage` values on
// the backend (VALID_KANBAN_STAGES = STAGE_ORDER + these) but are NOT board
// columns, so they stay out of KANBAN_STAGES (which drives the board layout).
// 'Prospect' is the off-market intake stage; 'Agent Listing' is an agent's
// pocket listing. Exported so hooks never inline the literals (S-17/C-19).
export const PROSPECT_STAGE = 'Prospect';
export const AGENT_LISTING_STAGE = 'Agent Listing';

// System list IDs for the Facebook inbound-lead queues. The strings are
// defined once in api/client.ts (the documented home for well-known IDs) and
// re-exported here so hooks/components never inline literals.
export { FACEBOOK_LIST_ID, FACEBOOK_NO_ANSWER_LIST_ID } from '../api/client';

export type SortKey = 'address' | 'listed_price' | 'lead_source' | 'kanban_stage' | 'created_at';
export type SortDir = 'asc' | 'desc';

/**
 * A single kanban column card. Leads belonging to the same agent collapse into
 * one group (an agent's offer email covers several properties at once), so a
 * column shows each agent once and expands to its properties; leads with no
 * agent stay individual groups. This keeps clutter down without losing info.
 */
export interface BoardAgentGroup {
  key: string;
  agent_id: string | null;
  agent_name: string | null;
  leads: BoardLead[];
}

/**
 * Collapse a stage's leads into cards: one per agent (its properties grouped),
 * one per agentless lead. Group order follows the incoming leads order
 * (newest-first), so grouping never reshuffles recency.
 */
function groupStageLeads(stageLeads: BoardLead[]): BoardAgentGroup[] {
  const groups: BoardAgentGroup[] = [];
  const byAgent = new Map<string, BoardAgentGroup>();
  for (const lead of stageLeads) {
    if (lead.agent_id) {
      let group = byAgent.get(lead.agent_id);
      if (!group) {
        group = {
          key: `agent:${lead.agent_id}`,
          agent_id: lead.agent_id,
          agent_name: lead.agent_name,
          leads: [],
        };
        byAgent.set(lead.agent_id, group);
        groups.push(group);
      }
      group.leads.push(lead);
    } else {
      groups.push({ key: `lead:${lead.id}`, agent_id: null, agent_name: null, leads: [lead] });
    }
  }
  return groups;
}

const PER_PAGE = 50;

export function useLeads() {
  const [boardLeads, setBoardLeads] = useState<BoardLead[]>([]);
  const [listLeads, setListLeads] = useState<Lead[]>([]);
  const [listTotal, setListTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // "Loaded" flags drive the page-level loading state so it only covers the
  // FIRST load of each view — filter/sort/page changes never blank the page.
  const [boardLoaded, setBoardLoaded] = useState(false);
  const [listLoaded, setListLoaded] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const [urlFilters, setUrlFilters] = useUrlFilters({
    view: 'board',
    stage: '',
    source: '',
    opportunity_owner: '',
    personal_seller: '',
    search: '',
  });
  const viewMode: 'board' | 'list' = urlFilters.view === 'list' ? 'list' : 'board';
  const filterSearch = urlFilters.search;
  const filterStage = urlFilters.stage;
  const filterSource = urlFilters.source;
  const filterOpportunityOwner = urlFilters.opportunity_owner;
  const filterPersonalSeller = ['true', '1', 'mine'].includes(urlFilters.personal_seller);
  const [sortKey, setSortKey] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [listPage, setListPage] = useState(1);

  // Search is debounced so server-side pagination isn't hit on every keystroke.
  const debouncedSearch = useDebounce(filterSearch, 300);

  // Request-sequence guards drop superseded responses (e.g. a page-3 fetch
  // resolving after a filter change reset the view to page 1).
  const boardSeq = useRef(0);
  const listSeq = useRef(0);

  const fetchBoard = useCallback(async () => {
    const seq = ++boardSeq.current;
    try {
      const res = await apiGetLeadsBoard();
      if (seq !== boardSeq.current) return;
      setBoardLeads(res.items);
      setError(null);
    } catch (err) {
      if (seq !== boardSeq.current) return;
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      if (seq === boardSeq.current) setBoardLoaded(true);
    }
  }, []);

  const fetchList = useCallback(async () => {
    const seq = ++listSeq.current;
    try {
      const res = await apiGetLeadsFiltered({
        pipeline_only: true,
        page: listPage,
        per_page: PER_PAGE,
        stage: filterStage || undefined,
        search: debouncedSearch || undefined,
        lead_source: filterSource || undefined,
        opportunity_owner: filterOpportunityOwner || undefined,
        personal_seller: filterPersonalSeller || undefined,
        sort_by: sortKey,
        sort_dir: sortDir,
      });
      if (seq !== listSeq.current) return;
      setListLeads(res.items);
      setListTotal(res.total);
      setError(null);
    } catch (err) {
      if (seq !== listSeq.current) return;
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      if (seq === listSeq.current) setListLoaded(true);
    }
  }, [listPage, filterStage, debouncedSearch, filterSource, filterOpportunityOwner, filterPersonalSeller, sortKey, sortDir]);

  // Load whichever view is active. Re-runs when the active view's data inputs
  // change (fetchList's identity changes with page/filter/sort).
  useEffect(() => {
    if (viewMode === 'board') fetchBoard();
    else fetchList();
  }, [viewMode, fetchBoard, fetchList]);

  const refreshActive = useCallback(() => {
    if (viewMode === 'board') return fetchBoard();
    return fetchList();
  }, [viewMode, fetchBoard, fetchList]);

  // Re-sync the active view whenever the user switches back to this browser tab.
  useWindowFocusSync(refreshActive);

  /** Soft-delete a lead (with confirmation) and refresh the active view. */
  const deleteLead = useCallback(
    async (leadId: string) => {
      if (!confirm('Move this lead to trash?')) return;
      try {
        await apiDeleteLead(leadId);
        refreshActive();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete lead');
      }
    },
    [refreshActive],
  );

  const handleSort = useCallback(
    (key: SortKey) => {
      setListPage(1);
      if (sortKey === key) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortKey(key);
        setSortDir('asc');
      }
    },
    [sortKey],
  );

  const sortArrow = useCallback(
    (key: SortKey) => {
      if (sortKey !== key) return '';
      return sortDir === 'asc' ? ' ▲' : ' ▼';
    },
    [sortKey, sortDir],
  );

  // Filter setters reset to page 1 in the same commit, so a filter change
  // issues exactly one paginated request instead of fetching the stale page.
  useEffect(() => {
    setListPage(1);
  }, [filterStage, filterSource, filterOpportunityOwner, filterPersonalSeller, viewMode]);

  const changeSearch = useCallback((v: string) => {
    setUrlFilters({ search: v }, { replace: true });
    setListPage(1);
  }, [setUrlFilters]);
  const changeStage = useCallback((v: string) => {
    setUrlFilters({ stage: v });
    setListPage(1);
  }, [setUrlFilters]);
  const changeSource = useCallback((v: string) => {
    setUrlFilters({ source: v });
    setListPage(1);
  }, [setUrlFilters]);
  const changeOpportunityOwner = useCallback((v: string) => {
    setUrlFilters({ opportunity_owner: v, personal_seller: '' });
    setListPage(1);
  }, [setUrlFilters]);
  const clearPersonalSeller = useCallback(() => {
    setUrlFilters({ personal_seller: '' });
    setListPage(1);
  }, [setUrlFilters]);

  const totalPages = Math.max(1, Math.ceil(listTotal / PER_PAGE));

  // One card per agent per stage (its properties grouped, expandable), so a
  // second property from an already-shown agent never adds another card.
  const groupsByStage = KANBAN_STAGES.reduce((acc, stage) => {
    acc[stage] = groupStageLeads(boardLeads.filter((lead) => lead.kanban_stage === stage));
    return acc;
  }, {} as Record<string, BoardAgentGroup[]>);

  const toggleViewMode = useCallback(() => {
    setUrlFilters((prev) => ({
      ...prev,
      view: prev.view === 'board' ? 'list' : 'board',
    }));
  }, [setUrlFilters]);

  const isLoading = viewMode === 'board' ? !boardLoaded : !listLoaded;

  return {
    // Data
    groupsByStage,
    listLeads,
    listTotal,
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
    setFilterSearch: changeSearch,
    filterStage,
    setFilterStage: changeStage,
    filterSource,
    setFilterSource: changeSource,
    filterOpportunityOwner,
    setFilterOpportunityOwner: changeOpportunityOwner,
    filterPersonalSeller,
    clearPersonalSeller,
    sortKey,
    listPage,
    setListPage,
    handleSort,
    sortArrow,
    // Actions
    fetchLeads: refreshActive,
    deleteLead,
  };
}
