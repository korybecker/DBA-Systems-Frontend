/**
 * frontend/src/hooks/useAgents.ts
 *
 * All state, side effects, and API interactions for the IDE-style
 * Agents page: campaign lists, tabbed navigation, paginated agents,
 * agent details modal data, market search, and meeting scheduling.
 */

import { useState, useCallback, useEffect } from 'preact/hooks';
import {
  apiGetCampaignLists,
  apiGetAgents,
  apiGetAgent,
  apiGetLeadsFiltered,
  apiGetAgentEvents,
  apiGetMarkets,
  apiCreateMarket,
  apiUpdateMarket,
  apiDeleteMarket,
  apiCreateEvent,
  apiUpdateEvent,
  apiUpdateAgent,
  apiDeleteAgent,
  apiCreateAgent,
  apiCreateLead,
  apiDeleteCampaignList,
  APIError,
  type AgentListResponse,
  type EventRecord,
} from '../api/client';
import type { Agent, AgentStatusAction, Lead, Market, MarketPayload } from '../lib/types';
import type { RecurrenceConfig } from '../lib/recurrence';
import { authState, isAdmin } from '../lib/auth';
import { useApiData } from './useApiData';
import { useTabbedLists } from './useTabbedLists';
import { useListClaims } from './useListClaims';
import { useAgentSearch } from './useAgentSearch';
import type { NewAgentData } from '../components/presenters/AddAgentModal';

const PER_PAGE = 50;

const SYSTEM_AGENT_LISTS: Record<string, string> = {
  'agent-nurture-list': 'Nurture',
  'agent-active-deals-list': 'Active Deals',
  'agent-no-answer-list': 'No Answer',
  'agent-callbacks-list': 'Callbacks',
  'agent-facebook-list': 'Facebook',
  'agent-referral-list': 'Referral',
  'agent-website-list': 'Website',
};

export function useAgents() {
  // Fetch failures log to the console and preserve previously loaded data.
  const { data: campaignListsData, refetch: refetchCampaignLists } = useApiData(
    () =>
      apiGetCampaignLists('AGENT').catch((e) => {
        console.error('Failed to fetch lists', e);
        throw e;
      }),
    [],
  );
  const campaignLists = campaignListsData ?? [];

  // List claiming engine (max 2 active claimed lists per caller).
  const claims = useListClaims(refetchCampaignLists);
  const canClaimHere = authState.value.profile?.agent_dialer_access ?? true;

  // List deletion is a destructive org-wide action: admins only.
  const canDeleteLists = isAdmin.value;
  const [listDeleteError, setListDeleteError] = useState<string | null>(null);
  const clearListDeleteError = useCallback(() => setListDeleteError(null), []);

  const { openTabs, activeListId, currentPage, setCurrentPage, selectList, closeTab } =
    useTabbedLists(campaignLists, SYSTEM_AGENT_LISTS, 'AGENT');

  // Market filter. Scoped to the system views (All Agents / Nurture / Active
  // Deals / No Answer / Callbacks): campaign lists are market-shaped already,
  // so their membership stays the sole filter (product decision — filtering a
  // campaign list by market must not change its rows).
  const isSystemView = !activeListId || SYSTEM_AGENT_LISTS[activeListId] !== undefined;
  const [selectedMarket, setSelectedMarket] = useState<string | null>(null);

  const {
    data: agentsData,
    isLoading,
    setData: setAgentsData,
    refetch: refetchAgents,
  } = useApiData<AgentListResponse>(
    () =>
      apiGetAgents({
        page: currentPage,
        per_page: PER_PAGE,
        ...(activeListId ? { list_id: activeListId } : {}),
        ...(isSystemView && selectedMarket ? { market: selectedMarket } : {}),
      }).catch((e) => {
        console.error(e);
        throw e;
      }),
    [activeListId, currentPage, isSystemView, selectedMarket],
  );

  const agents = agentsData?.items ?? [];
  const totalCount = agentsData?.total ?? 0;
  const totalPages = agentsData?.pages ?? 1;

  // ── Modal state ─────────────────────────────────────────────
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isMarketModalOpen, setIsMarketModalOpen] = useState(false);
  const [isEditMarketsModalOpen, setIsEditMarketsModalOpen] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [offerSuccessMessage, setOfferSuccessMessage] = useState<string | null>(null);

  // Registered markets (markets table, seeded from the Market Execution CSV)
  // power both the Market Search modal and the market filter dropdown.
  // Loaded eagerly so the filter options are ready when the page renders.
  const { data: marketsData, refetch: refetchMarkets } = useApiData<Market[]>(
    () =>
      apiGetMarkets().catch((e) => {
        console.error('Failed to fetch markets', e);
        throw e;
      }),
    [],
  );
  const markets = marketsData ?? [];

  const [selectedAgent, setSelectedAgent] = useState<AgentListResponse['items'][number] | null>(null);
  const [agentProperties, setAgentProperties] = useState<Lead[]>([]);
  const [agentEvent, setAgentEvent] = useState<EventRecord | null>(null);

  // Open the details modal and load the agent's associated data.
  const handleRowClick = useCallback(async (agent: AgentListResponse['items'][number]) => {
    setSelectedAgent(agent);
    setAgentEvent(null); // Reset event state
    setIsDetailsModalOpen(true);

    try {
      // Fetch associated properties
      const propsData = await apiGetLeadsFiltered({ agent_id: agent.id });
      setAgentProperties(propsData.items || []);

      // Fetch associated events
      const eventsData = await apiGetAgentEvents(agent.id);
      const eventsList = Array.isArray(eventsData) ? eventsData : eventsData.items || [];
      // Grab the first pending event — Completed/Canceled meetings are
      // history, not an "Upcoming Meeting" (DIAGRAMS.md 6c). Missing status
      // on older payloads is treated as Pending.
      const pendingEvent = eventsList.find((e) => (e.status ?? 'Pending') === 'Pending');
      if (pendingEvent) {
        setAgentEvent(pendingEvent);
      }
    } catch (e) {
      console.error('Failed to fetch agent data:', e);
      setAgentProperties([]);
    }
  }, []);

  // Deep-link support: the calendar day list navigates to /agents?agent=<id>
  // to open a specific agent's details modal. Read the param once on mount
  // (handleRowClick is a stable useCallback), fetch the full record, then
  // hand off to the same modal-opening path as a table row click.
  useEffect(() => {
    const agentId = new URLSearchParams(window.location.search).get('agent');
    if (!agentId) return;
    apiGetAgent(agentId)
      .then((agent) => handleRowClick(agent))
      .catch((e) => console.error('Failed to open deep-linked agent:', e));
    // Mount-only — the param intentionally stays in the URL so a reload
    // reopens the same details modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenMarketSearch = useCallback(() => {
    setIsMarketModalOpen(true);
  }, []);

  // Market editor navigation: the Search and Edit modals are mutually
  // exclusive, so each transition closes the other before opening its target.
  const handleOpenEditMarkets = useCallback(() => {
    setIsMarketModalOpen(false);
    setIsEditMarketsModalOpen(true);
  }, []);

  const handleBackToMarketSearch = useCallback(() => {
    setIsEditMarketsModalOpen(false);
    setIsMarketModalOpen(true);
  }, []);

  // Market CRUD (admin-only on the backend). Refetch after each write so both
  // the editor list and the market search / filter dropdown see the new state.
  const handleCreateMarket = useCallback(
    async (data: MarketPayload) => {
      await apiCreateMarket(data);
      await refetchMarkets();
    },
    [refetchMarkets],
  );

  const handleUpdateMarket = useCallback(
    async (marketId: string, data: MarketPayload) => {
      await apiUpdateMarket(marketId, data);
      await refetchMarkets();
    },
    [refetchMarkets],
  );

  const handleDeleteMarket = useCallback(
    async (marketId: string) => {
      await apiDeleteMarket(marketId);
      await refetchMarkets();
    },
    [refetchMarkets],
  );

  // Market filter selection. Resets to page 1 so the new filter starts from
  // the top of the result set (mirrors selectList's page reset).
  const handleMarketChange = useCallback(
    (market: string | null) => {
      setSelectedMarket(market);
      setCurrentPage(1);
    },
    [setCurrentPage],
  );

  const handleScheduleEvent = useCallback(
    async (
      _leadId: string | null,
      agentId: string | null,
      datetime: string,
      notes: string,
      recurrence: RecurrenceConfig | null = null,
    ) => {
      try {
        if (recurrence) {
          // A recurring meeting is a new series — never PATCH it onto the
          // existing single "upcoming meeting" event, or the series rule and
          // the reschedule path would fight over the same row.
          await apiCreateEvent({
            lead_id: null,
            agent_id: agentId,
            event_time: datetime,
            notes,
            recurrence_weekdays: recurrence.weekdays,
            recurrence_times: recurrence.times,
            recurrence_until: recurrence.until,
          });
        } else if (agentEvent) {
          // Reschedule (PATCH existing event)
          await apiUpdateEvent(agentEvent.id, { event_time: datetime, notes });
        } else {
          // Schedule (POST new event)
          await apiCreateEvent({ lead_id: null, agent_id: agentId, event_time: datetime, notes });
        }

        setIsScheduleModalOpen(false);
        setIsDetailsModalOpen(false); // Close details so they can see Nurture tab update
      } catch (err) {
        console.error('Failed to schedule/reschedule meeting', err);
      }
    },
    [agentEvent],
  );

  const handleSaveAgent = useCallback(
    async (agentId: string, updates: any) => {
      try {
        // Fire the PATCH request to the backend
        await apiUpdateAgent(agentId, updates);

        // Update the main agents list in the background so it stays in sync
        setAgentsData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((a) => (a.id === agentId ? { ...a, ...updates } : a)),
              }
            : prev,
        );
        // Keep the details modal in sync with the saved fields too.
        setSelectedAgent((prev) =>
          prev && prev.id === agentId ? { ...prev, ...updates } : prev,
        );
      } catch (err) {
        console.error('Failed to update agent:', err);
        // Re-throw so inline editors (notes/email) can surface the server's
        // message and stay open with the draft intact.
        throw err instanceof Error ? err : new Error('Failed to update agent');
      }
    },
    [setAgentsData],
  );

  // Pipeline status change from the details modal. Each status maps to the
  // matching system agent list (No Answer keeps the current connection_status
  // — it is a list assignment, not a status value). The change itself is a
  // contact, so stamp last_contacted_at to keep "Last Contacted" populated.
  // When the agent leaves the currently-viewed list, drop them from the local
  // page so the table stays consistent without a full refetch.
  const handleChangeStatus = useCallback(
    async (agentId: string, status: AgentStatusAction) => {
      const statusUpdates: Record<AgentStatusAction, Record<string, unknown>> = {
        'Cold': { connection_status: 'Cold', list_id: null },
        'Nurture': { connection_status: 'Nurture', list_id: 'agent-nurture-list' },
        'Active Deals': { connection_status: 'Active Deals', list_id: 'agent-active-deals-list' },
        'No Answer': { list_id: 'agent-no-answer-list' },
      };
      const updates = statusUpdates[status];
      if (!updates) return;
      try {
        const updated = await apiUpdateAgent(agentId, {
          ...updates,
          last_contacted_at: new Date().toISOString(),
        });
        const newListId = (updated.list_id ?? null) as string | null;
        const leftCurrentList = Boolean(activeListId) && newListId !== activeListId;

        setAgentsData((prev) => {
          if (!prev) return prev;
          if (leftCurrentList) {
            return {
              ...prev,
              items: prev.items.filter((a) => a.id !== agentId),
              total: Math.max(0, prev.total - 1),
            };
          }
          return {
            ...prev,
            items: prev.items.map((a) => (a.id === agentId ? { ...a, ...updated } : a)),
          };
        });
        setSelectedAgent((prev) => (prev && prev.id === agentId ? { ...updated } : prev));
        if (leftCurrentList) {
          setIsDetailsModalOpen(false);
        }
      } catch (err) {
        console.error('Failed to change agent status:', err);
        throw err instanceof Error ? err : new Error('Failed to change agent status');
      }
    },
    [setAgentsData, activeListId],
  );

  // Trash (soft-delete) the agent from the details modal. Confirm first, then
  // remove it from the active list optimistically (Trash page can restore).
  const handleDeleteAgent = useCallback(
    async (agentId: string) => {
      if (!confirm('Move this agent to trash?')) return;
      try {
        await apiDeleteAgent(agentId);
        setAgentsData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.filter((a) => a.id !== agentId),
                total: Math.max(0, prev.total - 1),
              }
            : prev,
        );
        setSelectedAgent(null);
        setIsDetailsModalOpen(false);
      } catch (err) {
        console.error('Failed to trash agent:', err);
      }
    },
    [setAgentsData],
  );

  const handleScheduleMeeting = useCallback(
    (id: string) => {
      // Keep the currently-open agent. A calendar deep-link (/agents?agent=)
      // opens an agent that may not be on the loaded page/list (pagination,
      // market/list filters), so re-resolving purely from `agents` used to set
      // the selection to null — which closed the details modal and left the
      // schedule modal with no owner id (FollowUpModal renders nothing then).
      setSelectedAgent((prev) =>
        prev && prev.id === id ? prev : agents.find((a) => a.id === id) || prev,
      );
      setIsScheduleModalOpen(true);
    },
    [agents],
  );

  // ── Submit Offer ──────────────────────────────────────────
  // Replace the details modal with the shared Offer modal. The agent id is the
  // offer target: the backend's agents flow finds-or-creates the linked lead
  // from the agent record — the same contract the Calendar's agent-event offer
  // uses. The details modal is closed first so the offer does not stack on top
  // of it; closing the offer returns to the Agents page, not the details modal.
  const handleOpenOffer = useCallback(
    (id: string) => {
      // Re-resolve like handleScheduleMeeting: a deep-linked agent may not be
      // on the loaded page/list, so fall back to the current selection.
      setSelectedAgent((prev) =>
        prev && prev.id === id ? prev : agents.find((a) => a.id === id) || prev,
      );
      setIsDetailsModalOpen(false);
      setOfferSuccessMessage(null);
      setIsOfferModalOpen(true);
    },
    [agents],
  );

  const handleCloseOffer = useCallback(() => setIsOfferModalOpen(false), []);

  const handleOfferSuccess = useCallback((message?: string) => {
    setIsOfferModalOpen(false);
    setOfferSuccessMessage(message || 'Offer sent!');
  }, []);

  // Delete a campaign list: every agent in it moves to the trash page.
  // The list's tab is closed, and both the sidebar and the data grid
  // refetch so the trashed rows disappear from the current view.
  const handleDeleteList = useCallback(
    async (listId: string) => {
      if (!confirm('Delete this list and move all of its agents to trash?')) return;
      setListDeleteError(null);
      try {
        await apiDeleteCampaignList(listId);
        closeTab(listId);
        await Promise.all([refetchCampaignLists(), refetchAgents()]);
      } catch (err) {
        setListDeleteError(err instanceof APIError ? err.message : 'Failed to delete list.');
      }
    },
    [closeTab, refetchCampaignLists, refetchAgents],
  );

  // ── Add Pocket Listing ────────────────────────────────────
  // Manual entry from the details modal; mirrors the Power Dialer's
  // handleAddPocketListing contract (address-only 'Agent Listing' lead
  // linked to the agent). Errors propagate so the modal keeps the form
  // open with the typed address intact.
  const handleAddPocketListing = useCallback(
    async (address: string) => {
      if (!selectedAgent) return;
      const newLead = await apiCreateLead({
        address,
        agent_id: selectedAgent.id,
        kanban_stage: 'Agent Listing',
        owner_name: selectedAgent.full_name,
        owner_phone: selectedAgent.phone,
      });
      setAgentProperties((prev) => [...prev, newLead]);
    },
    [selectedAgent],
  );

  // ── Agent search bar (debounced autocomplete) ─────────────
  const {
    agentSearch,
    setAgentSearch,
    agentResults,
    agentSearching,
    showAgentDropdown,
    setShowAgentDropdown,
    reset: resetAgentSearch,
  } = useAgentSearch();

  // Picking a search result opens that agent's details modal.
  const handleSearchSelectAgent = useCallback(
    (agent: Agent) => {
      resetAgentSearch();
      handleRowClick(agent);
    },
    [resetAgentSearch, handleRowClick],
  );

  // ── Add Agent ─────────────────────────────────────────────
  const handleCreateAgent = useCallback(
    async (data: NewAgentData) => {
      await apiCreateAgent(data);
      setIsAddModalOpen(false);
      await refetchAgents();
    },
    [refetchAgents],
  );

  return {
    // List data
    campaignLists,
    activeListId,
    agents,
    openTabs,
    totalCount,
    currentPage,
    totalPages,
    isLoading,
    // Tab/page handlers
    onSelectList: selectList,
    onCloseTab: closeTab,
    onPageChange: setCurrentPage,
    // Modals
    isAddModalOpen,
    setIsAddModalOpen,
    isDetailsModalOpen,
    setIsDetailsModalOpen,
    isMarketModalOpen,
    setIsMarketModalOpen,
    isEditMarketsModalOpen,
    setIsEditMarketsModalOpen,
    isScheduleModalOpen,
    setIsScheduleModalOpen,
    // Selected agent data
    selectedAgent,
    agentProperties,
    agentEvent,
    markets,
    // Market filter (system views only)
    selectedMarket,
    onMarketChange: handleMarketChange,
    showMarketFilter: isSystemView,
    // Actions
    handleRowClick,
    handleOpenMarketSearch,
    handleOpenEditMarkets,
    handleBackToMarketSearch,
    // Market CRUD (ADMIN only — backend also enforces this)
    canEditMarkets: isAdmin.value,
    handleCreateMarket,
    handleUpdateMarket,
    handleDeleteMarket,
    handleScheduleEvent,
    handleSaveAgent,
    handleChangeStatus,
    handleDeleteAgent,
    handleScheduleMeeting,
    handleAddPocketListing,
    // Submit Offer (details modal -> shared Offer modal)
    isOfferModalOpen,
    handleOpenOffer,
    handleCloseOffer,
    offerSuccessMessage,
    handleOfferSuccess,
    // List deletion (ADMIN only)
    canDeleteLists,
    onDeleteList: handleDeleteList,
    listDeleteError,
    onClearListDeleteError: clearListDeleteError,
    // Agent search bar
    agentSearch,
    setAgentSearch,
    agentResults,
    agentSearching,
    showAgentDropdown,
    setShowAgentDropdown,
    handleSearchSelectAgent,
    // Add Agent
    handleCreateAgent,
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
