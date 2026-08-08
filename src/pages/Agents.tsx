/**
 * frontend/src/pages/Agents.tsx
 * 
 * Container component for the IDE-style Agents layout.
 * Fetches campaign lists and agents data, manages open tabs,
 * and handles all Agent-specific modals.
 */

import { useEffect, useState, useCallback } from 'preact/hooks';
import { getToken } from '../lib/auth';
import { AgentsPresenter } from '../components/presenters/AgentsPresenter';
import { AgentDetailsModal } from '../components/presenters/AgentDetailsModal';
import { MarketSearchModal } from '../components/presenters/MarketSearchModal';
import { FollowUpModal } from '../components/presenters/FollowUpModal';
import { apiGetMarkets, apiCreateEvent, apiUpdateAgent } from '../api/client';
import type { Lead, Market } from '../lib/types';

export interface Agent {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  state_licensed: boolean;
  license_number: string | null;
  connection_status: string;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
  list_id?: string | null;
}

interface CampaignList {
  id: string;
  name: string;
  list_type: string;
  created_at: string;
}

const SYSTEM_AGENT_LISTS: Record<string, string> = {
  'agent-nurture-list': 'Nurture',
  'agent-active-deals-list': 'Active Deals',
  'agent-no-answer-list': 'No Answer',
  'agent-callbacks-list': 'Callbacks',
};

export function Agents() {
  // IDE Layout State
  const [campaignLists, setCampaignLists] = useState<CampaignList[]>([]);
  const [openTabs, setOpenTabs] = useState<CampaignList[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  
  // Data State
  const [agents, setAgents] = useState<Agent[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  
  const PER_PAGE = 50;

  // Modals State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isMarketModalOpen, setIsMarketModalOpen] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [agentProperties, setAgentProperties] = useState<Lead[]>([]);
  const [agentEvent, setAgentEvent] = useState<any | null>(null);
  const [markets, setMarkets] = useState<Market[]>([]);

  // 1. Fetch Agent Campaign Lists (Assuming backend returns all lists, we filter by type in UI for now, 
  // or backend filters if you added a query param. For safety, we just render what we get).
  useEffect(() => {
    const fetchLists = async () => {
      try {
        const token = getToken();
        // Add the query param here!
        const response = await fetch('/api/prospects/lists?list_type=AGENT', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const data: CampaignList[] = await response.json();
          setCampaignLists(data); 
        }
      } catch (e) {
        console.error("Failed to fetch lists", e);
      }
    };
    fetchLists();
  }, []);

  // 2. Fetch Agents for active list
  const fetchAgents = useCallback(async () => {
    setIsLoading(true);
    try {
      const token = getToken();
      const params = new URLSearchParams({ 
        page: String(currentPage), 
        per_page: String(PER_PAGE) 
      });
      if (activeListId) params.set('list_id', activeListId);
      
      const response = await fetch(`/api/agents?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        setAgents(data.items || []);
        setTotalCount(data.total || 0);
        setTotalPages(data.pages || 1);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  }, [activeListId, currentPage]);

  useEffect(() => {
    fetchAgents();
  }, [fetchAgents]);

  // Tab Management
  const handleSelectList = useCallback((listId: string | null) => {
    setCurrentPage(1);
    if (listId === null) {
      setActiveListId(null);
      return;
    }
    setOpenTabs((prev) => {
      const alreadyOpen = prev.find((t) => t.id === listId);
      if (alreadyOpen) return prev;

      let list = campaignLists.find((l) => l.id === listId);
      if (!list && SYSTEM_AGENT_LISTS[listId]) {
        list = {
          id: listId,
          name: SYSTEM_AGENT_LISTS[listId],
          list_type: 'AGENT',
          created_at: new Date().toISOString(),
        };
      }
  return list ? [...prev, list] : prev;
});
    setActiveListId(listId);
  }, [campaignLists]);

  const handleCloseTab = useCallback((listId: string) => {
    setOpenTabs((prev) => {
      const updated = prev.filter((t) => t.id !== listId);
      if (activeListId === listId) {
        setActiveListId(updated.length > 0 ? updated[updated.length - 1].id : null);
      }
      return updated;
    });
  }, [activeListId]);

  // Modals interactions
  const handleRowClick = async (agent: Agent) => {
    setSelectedAgent(agent);
    setAgentEvent(null); // Reset event state
    setIsDetailsModalOpen(true);

    try {
      const token = getToken();
      
      // Fetch associated properties
      const propsRes = await fetch(`/api/leads?agent_id=${encodeURIComponent(agent.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (propsRes.ok) {
        const propsData = await propsRes.json();
        setAgentProperties(propsData.items || []);
      }

      // NEW: Fetch associated events
      const eventsRes = await fetch(`/api/events?agent_id=${encodeURIComponent(agent.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (eventsRes.ok) {
        const eventsData = await eventsRes.json();
        const eventsList = eventsData.items || eventsData || [];
        if (eventsList.length > 0) {
          setAgentEvent(eventsList[0]); // Grab the first pending event
        }
      }
    } catch (e) {
      console.error("Failed to fetch agent data:", e);
      setAgentProperties([]);
    }
  };

  const handleOpenMarketSearch = async () => {
    setIsMarketModalOpen(true);
    if (markets.length === 0) {
      const res = await apiGetMarkets();
      setMarkets(res ?? []);
    }
  };

  const handleScheduleEvent = async (_leadId: string | null, agentId: string | null, datetime: string, notes: string) => {
    try {
      const token = getToken();
      
      if (agentEvent) {
        // Reschedule (PATCH existing event)
        await fetch(`/api/events/${agentEvent.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ event_time: datetime, notes })
        });
      } else {
        // Schedule (POST new event)
        await apiCreateEvent({ lead_id: null, agent_id: agentId, event_time: datetime, notes });
      }
      
      setIsScheduleModalOpen(false);
      setIsDetailsModalOpen(false); // Close details so they can see Nurture tab update
    } catch (err) {
      console.error("Failed to schedule/reschedule meeting", err);
    }
  };

  const handleSaveAgent = async (agentId: string, updates: any) => {
    try {
      // Fire the PATCH request to the backend
      await apiUpdateAgent(agentId, updates);
      
      // Update the main agents list in the background so it stays in sync
      setAgents((prevAgents) => 
        prevAgents.map((a) => a.id === agentId ? { ...a, ...updates } : a)
      );
    } catch (err) {
      console.error("Failed to update agent:", err);
      // Optional: Add a toast or error state here
    }
  };

  const handlePromoteToActiveDeals = async (agentId: string) => {
    // Uses the existing handleSaveAgent to sync to backend and update local array!
    await handleSaveAgent(agentId, { 
      connection_status: 'Active Deals',
      list_id: 'agent-active-deals-list'
    });
    setIsDetailsModalOpen(false); // Close modal on success
  };

  return (
    <>
      <AgentsPresenter
        campaignLists={campaignLists}
        activeListId={activeListId}
        agents={agents}
        openTabs={openTabs}
        totalCount={totalCount}
        currentPage={currentPage}
        totalPages={totalPages}
        isLoading={isLoading}
        onSelectList={handleSelectList}
        onCloseTab={handleCloseTab}
        onPageChange={setCurrentPage}
        onRowClick={handleRowClick}
        onOpenMarketSearch={handleOpenMarketSearch}
        onAddAgent={() => setIsAddModalOpen(true)}
      />

      {/* Put your Add Agent Modal code here (or extract to a separate component) */}
      {/* ... keeping the file concise, assuming you have the AddAgentModal extracted or inline ... */}

      <AgentDetailsModal
        isOpen={isDetailsModalOpen}
        agent={selectedAgent}
        properties={agentProperties}
        event={agentEvent} // <-- NEW PROP
        onClose={() => setIsDetailsModalOpen(false)}
        onEdit={(a) => { /* Handle Edit */ }}
        onDelete={(id) => { /* Handle Delete */ }}
        onPromoteToLead={(id) => { /* Handle Promote */ }}
        onPromoteToActiveDeals={handlePromoteToActiveDeals} // <-- NEW PROP
        onScheduleMeeting={(id) => {
          setSelectedAgent(agents.find(a => a.id === id) || null);
          setIsScheduleModalOpen(true);
        }}
        onSaveAgent={handleSaveAgent}
      />

      <MarketSearchModal
        isOpen={isMarketModalOpen}
        markets={markets}
        onClose={() => setIsMarketModalOpen(false)}
      />

      <FollowUpModal
        isOpen={isScheduleModalOpen}
        leadId={null}
        agentId={selectedAgent?.id || null}
        onClose={() => setIsScheduleModalOpen(false)}
        onSchedule={handleScheduleEvent}
      />
    </>
  );
}