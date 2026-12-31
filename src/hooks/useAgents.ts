/**
 * frontend/src/hooks/useAgents.ts
 *
 * All state, side effects, and API interactions for the IDE-style
 * Agents page: campaign lists, tabbed navigation, paginated agents,
 * agent details modal data, market search, and meeting scheduling.
 *
 * S-14: the list/claims/tabs/pagination shell is delegated to the shared
 * useListPage hook; only the agent-specific handlers, the market filter/CRUD,
 * the details modal, and the search bar live here.
 */

import { useState, useCallback, useEffect } from 'preact/hooks';
import {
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
  apiUpdateAgentOwner,
  apiBulkUpdateAgentOwner,
  apiUpdateAgentRelationship,
  apiRecordAgentMeaningfulInteraction,
  apiGetCampaignMemberships,
  apiAddCampaignMembership,
  apiRemoveCampaignMembership,
  apiGetDurableCampaigns,
  apiDeleteAgent,
  apiCreateAgent,
  apiCreateCampaignList,
  apiCreateLead,
  AGENT_CALL_AGAIN_LIST_ID,
  type AgentListResponse,
  type CampaignList,
  type EventRecord,
} from '../api/client';
import type { Agent, AgentStatusAction, Lead, Market, MarketPayload } from '../lib/types';
import type { RecurrenceConfig } from '../lib/recurrence';
import { isAdmin } from '../lib/auth';
import { SYSTEM_AGENT_LISTS, isAgentInActiveDeals } from '../lib/campaignLists';
import { useApiData } from './useApiData';
import { useListPage } from './useListPage';
import { useAgentSearch } from './useAgentSearch';
import { AGENT_LISTING_STAGE } from './useLeads';
import { useUrlFilters } from './useUrlFilters';
import type { NewAgentData } from '../components/presenters/AddAgentModal';

export function useAgents() {
  // Market filter. Scoped to the system views (All Agents / Nurture / Active
  // Deals / No Answer / Callbacks): campaign lists are market-shaped already,
  // so their membership stays the sole filter (product decision — filtering a
  // campaign list by market must not change its rows). Declared before
  // useListPage so the page fetch and its deps can close over it.
  const [urlFilters, setUrlFilters] = useUrlFilters({
    owner: '',
    relationship: '',
    acquisition: '',
    market: '',
  });
  const selectedMarket = urlFilters.market || null;
  // Relationship-ownership filter ('' = all, 'mine', 'unassigned', 'inactive', or op id)
  const ownerFilter = urlFilters.owner;
  // Phase 1 relationship/acquisition filters (system views).
  const relationshipFilter = urlFilters.relationship;
  const acquisitionFilter = urlFilters.acquisition;
  const [durableCampaigns, setDurableCampaigns] = useState<CampaignList[]>([]);
  const [selectedAgentIds, setSelectedAgentIds] = useState<Set<string>>(() => new Set());

  const list = useListPage<Agent, AgentListResponse>({
    listType: 'AGENT',
    systemLists: SYSTEM_AGENT_LISTS,
    systemListType: 'AGENT',
    accessFlag: 'agent_dialer_access',
    deleteListConfirm: 'Delete this list and move all of its agents to trash?',
    fetchPage: ({ activeListId, currentPage, perPage, isSystemView }) =>
      apiGetAgents({
        page: currentPage,
        per_page: perPage,
        ...(activeListId ? { list_id: activeListId } : {}),
        ...(isSystemView && selectedMarket ? { market: selectedMarket } : {}),
        ...(ownerFilter ? { owner: ownerFilter } : {}),
        ...(relationshipFilter ? { status: relationshipFilter } : {}),
        ...(acquisitionFilter ? { acquisition_method: acquisitionFilter } : {}),
      }),
    // Re-run the page fetch when the market/owner/relationship filters change.
    pageDeps: (ctx) => [
      ctx.isSystemView,
      selectedMarket,
      ownerFilter,
      relationshipFilter,
      acquisitionFilter,
    ],
  });

  const {
    items: agents,
    setPageData: setAgentsData,
    refetchPage: refetchAgents,
    refetchCampaignLists,
  } = list;
  const isSystemView = list.isSystemView;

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
  // Fetch failures surface via `marketsError` (S-15) — no console wrapper.
  const { data: marketsData, refetch: refetchMarkets, error: marketsError } = useApiData<Market[]>(
    () => apiGetMarkets(),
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
      // Fetch the full agent record (relationship lifecycle, acquisition
      // attribution, durable campaign memberships).
      const fullAgent = await apiGetAgent(agent.id);
      setSelectedAgent(fullAgent);
    } catch (e) {
      console.error('Failed to refresh agent details:', e);
    }

    try {
      // Durable campaigns eligible for membership editing.
      if (durableCampaigns.length === 0) {
        try {
          const campaigns = await apiGetDurableCampaigns('agent');
          setDurableCampaigns(campaigns ?? []);
        } catch {
          setDurableCampaigns([]);
        }
      }
      // Fetch associated properties
      const propsData = await apiGetLeadsFiltered({ agent_id: agent.id });
      setAgentProperties(propsData.items || []);

      // Fetch associated events
      const eventsData = await apiGetAgentEvents(agent.id);
      const eventsList = Array.isArray(eventsData) ? eventsData : eventsData.items || [];
      // Grab the first pending event — Completed/Canceled meetings are
      // history, not an "Upcoming Meeting" (DIAGRAMS.md 6c). Missing status
      // on older payloads is treated as Pending.
      const pendingEvents = eventsList
        .filter((e) => (e.status ?? 'Pending') === 'Pending')
        .sort((a, b) => new Date(a.event_time).getTime() - new Date(b.event_time).getTime());
      if (pendingEvents[0]) {
        setAgentEvent(pendingEvents[0]);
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
      setUrlFilters({ market: market || '' });
      list.onPageChange(1);
    },
    [list.onPageChange, setUrlFilters],
  );

  const handleOwnerFilterChange = useCallback(
    (value: string) => {
      setUrlFilters({ owner: value });
      setSelectedAgentIds(new Set());
      list.onPageChange(1);
    },
    [list.onPageChange, setUrlFilters],
  );

  const toggleAgentSelection = useCallback((agentId: string, checked: boolean) => {
    setSelectedAgentIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(agentId);
      else next.delete(agentId);
      return next;
    });
  }, []);

  const toggleSelectAllAgents = useCallback((checked: boolean) => {
    setSelectedAgentIds(checked ? new Set(agents.map((a) => a.id)) : new Set());
  }, [agents]);

  const handleUpdateAgentOwner = useCallback(
    async (agentId: string, ownerOperatorId: string | null) => {
      const currentOwner =
        selectedAgent?.id === agentId
          ? selectedAgent.owner_operator_id ?? null
          : agents.find((a) => a.id === agentId)?.owner_operator_id ?? null;
      let reason: string | undefined;
      if (currentOwner) {
        // Transfers and removals of existing ownership require a reason.
        const entered = window.prompt('Reason for changing relationship ownership (required):');
        if (entered === null) throw new Error('Ownership change cancelled');
        reason = entered.trim();
        if (!reason) throw new Error('A reason is required when transferring or removing ownership.');
      }
      const updated = await apiUpdateAgentOwner(agentId, ownerOperatorId, reason);
      setAgentsData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((a) => (a.id === agentId ? { ...a, ...updated } : a)),
            }
          : prev,
      );
      setSelectedAgent((prev) =>
        prev && prev.id === agentId ? { ...prev, ...updated } : prev,
      );
    },
    [setAgentsData, selectedAgent, agents],
  );

  const handleBulkAssignOwner = useCallback(
    async (ownerOperatorId: string | null) => {
      const ids = [...selectedAgentIds];
      if (ids.length === 0) return;
      const selected = agents.filter((a) => selectedAgentIds.has(a.id));
      const changingExisting = selected.some(
        (a) => a.owner_operator_id && a.owner_operator_id !== ownerOperatorId,
      );
      let reason: string | undefined;
      if (changingExisting) {
        const entered = window.prompt(
          'Reason for bulk ownership change (required when transferring/removing existing ownership):',
        );
        if (entered === null) return;
        reason = entered.trim();
        if (!reason) {
          throw new Error('A reason is required when bulk transferring or removing ownership.');
        }
      }
      await apiBulkUpdateAgentOwner(ids, ownerOperatorId, reason);
      setSelectedAgentIds(new Set());
      await refetchAgents();
    },
    [selectedAgentIds, refetchAgents, agents],
  );

  // Apply a server-returned agent update to the page and the open details
  // modal. When the update moves the agent out of the list being viewed (a
  // status change, Nurture on follow-up, or Call Again), drop it from the local
  // page and close the modal so the table stays consistent without a refetch.
  const applyAgentUpdate = useCallback(
    (agentId: string, updated: AgentListResponse['items'][number]) => {
      const newListId = (updated.list_id ?? null) as string | null;
      const leftCurrentList = Boolean(list.activeListId) && newListId !== list.activeListId;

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
      // Every apply here is a list move (status, Nurture on follow-up, Call
      // Again) and may have emptied the source market list via auto-prune —
      // including a market that is not the active tab (details opened from All
      // Agents). Refresh the sidebar so the pruned list leaves immediately;
      // useTabbedLists then drops any now-missing open tab.
      void refetchCampaignLists();
    },
    [setAgentsData, list.activeListId, refetchCampaignLists],
  );

  const handleScheduleEvent = useCallback(
    async (
      _leadId: string | null,
      agentId: string | null,
      _buyerId: string | null,
      datetime: string,
      notes: string,
      recurrence: RecurrenceConfig | null = null,
      assignedOperatorId: string | null = null,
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
            assigned_operator_id: assignedOperatorId,
            recurrence_weekdays: recurrence.weekdays,
            recurrence_times: recurrence.times,
            recurrence_until: recurrence.until,
          });
        } else if (agentEvent) {
          // Reschedule (PATCH existing event; assignee is immutable)
          await apiUpdateEvent(agentEvent.id, { event_time: datetime, notes });
        } else {
          // Schedule (POST new event)
          await apiCreateEvent({
            lead_id: null,
            agent_id: agentId,
            event_time: datetime,
            notes,
            assigned_operator_id: assignedOperatorId,
          });
        }

        // Scheduling a follow-up parks the agent in Nurture — the partner owns
        // scheduled follow-ups from the Calendar. Active Deals is protected:
        // the event is still created, but the pipeline placement is untouched
        // (global rule, not just the power dialer). Keep the move best-effort:
        // the event already exists, and surfacing its failure as a schedule
        // failure would invite a duplicate resubmit.
        if (agentId) {
          try {
            const current =
              selectedAgent?.id === agentId ? selectedAgent : await apiGetAgent(agentId);
            if (!isAgentInActiveDeals(current)) {
              const updated = await apiUpdateAgent(agentId, {
                connection_status: 'Nurture',
                list_id: 'agent-nurture-list',
                last_contacted_at: new Date().toISOString(),
              });
              applyAgentUpdate(agentId, updated);
            }
          } catch (agentErr) {
            console.error('Failed to move agent to Nurture after scheduling:', agentErr);
          }
        }

        setIsScheduleModalOpen(false);
        setIsDetailsModalOpen(false);
      } catch (err) {
        console.error('Failed to schedule/reschedule meeting', err);
      }
    },
    [agentEvent, selectedAgent, applyAgentUpdate],
  );

  const handleSaveAgent = useCallback(
    async (agentId: string, updates: any) => {
      try {
        // Fire the PATCH request to the backend and merge the normalized
        // server record (lowercased email, title-cased city, updated_at).
        const updated = await apiUpdateAgent(agentId, updates);

        // Update the main agents list in the background so it stays in sync
        setAgentsData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((a) => (a.id === agentId ? { ...a, ...updated } : a)),
              }
            : prev,
        );
        // Keep the details modal in sync with the saved fields too.
        setSelectedAgent((prev) =>
          prev && prev.id === agentId ? { ...prev, ...updated } : prev,
        );
      } catch (err) {
        console.error('Failed to update agent:', err);
        // Re-throw so inline editors (profile/notes) can surface the server's
        // message and stay open with the draft intact.
        throw err instanceof Error ? err : new Error('Failed to update agent');
      }
    },
    [setAgentsData],
  );

  // Explicit relationship status change (relationship API — the single
  // lifecycle writer). Does not implicitly own a contact unless it was
  // unowned Nurture/Active establishment (handled atomically by the backend).
  const handleChangeStatus = useCallback(
    async (agentId: string, status: AgentStatusAction, reason?: string, notes?: string) => {
      try {
        const updated = await apiUpdateAgentRelationship(agentId, {
          status: String(status),
          ...(reason ? { reason } : {}),
          ...(notes ? { notes } : {}),
        });
        applyAgentUpdate(agentId, updated);
      } catch (err) {
        console.error('Failed to change agent relationship status:', err);
        throw err instanceof Error ? err : new Error('Failed to change agent relationship status');
      }
    },
    [applyAgentUpdate],
  );

  const handleUpdateCheckIn = useCallback(
    async (agentId: string, nextCheckInAt: string | null) => {
      const current =
        selectedAgent?.id === agentId
          ? selectedAgent
          : agents.find((a) => a.id === agentId);
      const status = current?.relationship_status || current?.connection_status || 'Cold';
      const updated = await apiUpdateAgentRelationship(agentId, {
        status,
        next_check_in_at: nextCheckInAt,
      });
      applyAgentUpdate(agentId, updated);
    },
    [applyAgentUpdate, selectedAgent, agents],
  );

  const handleRecordMeaningfulInteraction = useCallback(
    async (agentId: string) => {
      const entered = window.prompt('Log the conversation (optional notes):');
      if (entered === null) return;
      const updated = await apiRecordAgentMeaningfulInteraction(agentId, {
        notes: entered.trim() || null,
      });
      applyAgentUpdate(agentId, updated);
    },
    [applyAgentUpdate],
  );

  const handleAddMembership = useCallback(
    async (agentId: string, campaignListId: string) => {
      await apiAddCampaignMembership('agent', agentId, campaignListId);
      const memberships = await apiGetCampaignMemberships('agent', agentId);
      const current = selectedAgent?.id === agentId ? selectedAgent : null;
      if (current) {
        setSelectedAgent({ ...current, campaign_memberships: memberships as any });
      }
    },
    [selectedAgent],
  );

  const handleRemoveMembership = useCallback(
    async (agentId: string, campaignListId: string) => {
      await apiRemoveCampaignMembership('agent', agentId, campaignListId);
      const memberships = await apiGetCampaignMemberships('agent', agentId);
      const current = selectedAgent?.id === agentId ? selectedAgent : null;
      if (current) {
        setSelectedAgent({ ...current, campaign_memberships: memberships as any });
      }
      await refetchAgents();
    },
    [selectedAgent, refetchAgents],
  );

  // Cold-caller re-dial queue. This is intentionally list-only: the agent's
  // connection_status is untouched and no calendar event is created (the
  // employee's follow-up is the Call Again list; the partner's is the Calendar).
  const handleSendToCallAgain = useCallback(
    async (agentId: string) => {
      try {
        const updated = await apiUpdateAgent(agentId, {
          list_id: AGENT_CALL_AGAIN_LIST_ID,
          last_contacted_at: new Date().toISOString(),
        });
        applyAgentUpdate(agentId, updated);
      } catch (err) {
        console.error('Failed to move agent to Call Again:', err);
        throw err instanceof Error ? err : new Error('Failed to move agent to Call Again');
      }
    },
    [applyAgentUpdate],
  );

  // Move a single agent into a custom campaign list (details modal picker).
  // The list_id column doubles as pipeline placement, so this intentionally
  // replaces Nurture/Active Deals/No Answer — list membership is single-valued.
  const handleAssignCampaignList = useCallback(
    async (agentId: string, listId: string) => {
      try {
        const updated = await apiUpdateAgent(agentId, { list_id: listId });
        applyAgentUpdate(agentId, updated);
      } catch (err) {
        console.error('Failed to move agent to campaign list:', err);
        throw err instanceof Error ? err : new Error('Failed to move agent to campaign list');
      }
    },
    [applyAgentUpdate],
  );

  // Create an agent campaign list from the details modal, then refresh the
  // sidebar so the new list is immediately selectable everywhere.
  const handleCreateCampaignList = useCallback(
    async (name: string): Promise<CampaignList> => {
      const created = await apiCreateCampaignList(name, 'AGENT');
      await list.refetchCampaignLists();
      return created;
    },
    [list.refetchCampaignLists],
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
        // Trashing the last member auto-prunes the source market list.
        void refetchCampaignLists();
      } catch (err) {
        console.error('Failed to trash agent:', err);
      }
    },
    [setAgentsData, refetchCampaignLists],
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
        kanban_stage: AGENT_LISTING_STAGE,
        // Pocket listings are attributed so they land in the Listing source
        // table instead of an unattributed bucket.
        lead_source: AGENT_LISTING_STAGE,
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
      // A created agent can add a member to an existing market list; keep the
      // sidebar in sync as well as the grid.
      await Promise.all([refetchAgents(), refetchCampaignLists()]);
    },
    [refetchAgents, refetchCampaignLists],
  );

  return {
    // List data
    campaignLists: list.campaignLists,
    activeListId: list.activeListId,
    agents,
    openTabs: list.openTabs,
    totalCount: list.totalCount,
    currentPage: list.currentPage,
    totalPages: list.totalPages,
    isLoading: list.isLoading,
    // Data-load error surface (S-15).
    error: list.pageError ?? marketsError ?? list.listsError,
    // Tab/page handlers
    onSelectList: list.onSelectList,
    onCloseTab: list.onCloseTab,
    onPageChange: list.onPageChange,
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
    // Relationship lifecycle (Phase 1 — migration 092)
    ownerFilter,
    onOwnerFilterChange: handleOwnerFilterChange,
    relationshipFilter,
    onRelationshipFilterChange: (value: string) => {
      setUrlFilters({ relationship: value });
      setSelectedAgentIds(new Set());
      list.onPageChange(1);
    },
    acquisitionFilter,
    onAcquisitionFilterChange: (value: string) => {
      setUrlFilters({ acquisition: value });
      setSelectedAgentIds(new Set());
      list.onPageChange(1);
    },
    selectedAgentIds,
    onToggleAgentSelect: toggleAgentSelection,
    onToggleSelectAllAgents: toggleSelectAllAgents,
    onBulkAssignOwner: handleBulkAssignOwner,
    onUpdateAgentOwner: handleUpdateAgentOwner,
    durableCampaigns,
    onUpdateCheckIn: handleUpdateCheckIn,
    onRecordMeaningfulInteraction: handleRecordMeaningfulInteraction,
    onAddMembership: handleAddMembership,
    onRemoveMembership: handleRemoveMembership,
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
    handleSendToCallAgain,
    handleAssignCampaignList,
    handleCreateCampaignList,
    onCreateList: list.onCreateList,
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
    canDeleteLists: list.canDeleteLists,
    onDeleteList: list.onDeleteList,
    listDeleteError: list.listDeleteError,
    onClearListDeleteError: list.onClearListDeleteError,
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
    canClaimHere: list.canClaimHere,
    claimBusyListId: list.claimBusyListId,
    claimError: list.claimError,
    onClearClaimError: list.onClearClaimError,
    onClaimList: list.onClaimList,
    onUnclaimList: list.onUnclaimList,
    isClaimedByMe: list.isClaimedByMe,
    canAdminRelease: list.canAdminRelease,
  };
}
