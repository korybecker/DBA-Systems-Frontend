/**
 * pages/Prospects.tsx
 *
 * Container component for the IDE-style Prospects layout.
 * Fetches campaign lists and leads data, manages open tabs and active list state.
 * Renders via ProspectsPresenter.
 */

import { useEffect, useState, useCallback } from 'preact/hooks';
import { getToken } from '../lib/auth';
import { ProspectsPresenter } from '../components/presenters/ProspectsPresenter';
import { apiDeleteLead } from '../api/client';

interface CampaignList {
  id: string;
  name: string;
  created_at: string;
}

interface ProspectLead {
  id: string;
  address: string;
  listed_price: number | null;
  owner_name: string | null;
  owner_phone: string | null;
  lead_source: string | null;
  kanban_stage: string;
  list_id: string | null;
  created_at: string;
}

interface LeadsResponse {
  items: ProspectLead[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export function Prospects() {
  const [campaignLists, setCampaignLists] = useState<CampaignList[]>([]);
  const [leads, setLeads] = useState<ProspectLead[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<CampaignList[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const PER_PAGE = 50;

  // Fetch campaign lists on mount
  useEffect(() => {
    const fetchLists = async () => {
      try {
        const token = getToken();
        const response = await fetch('/api/prospects/lists?list_type=PROSPECT', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const data: CampaignList[] = await response.json();
          setCampaignLists(data);
        }
      } catch {
        // Silently fail — lists are optional display
      }
    };
    fetchLists();
  }, []);

  // Fetch leads when activeListId or currentPage changes
  useEffect(() => {
    const fetchLeads = async () => {
      const token = getToken();
      const params = new URLSearchParams({ stage: 'Prospect', page: String(currentPage), per_page: String(PER_PAGE) });
      if (activeListId) params.set('list_id', activeListId);
      const url = `/api/leads?${params.toString()}`;
      try {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (response.ok) {
          const data: LeadsResponse = await response.json();
          setLeads(data.items);
          setTotalCount(data.total);
          setTotalPages(data.pages || 1);
        }
      } catch {
        // Silently fail
      }
    };
    fetchLeads();
  }, [activeListId, currentPage]);

  // When a sidebar list is clicked, open its tab and make it active
  const handleSelectList = useCallback((listId: string | null) => {
    setCurrentPage(1);
    if (listId === null) {
      setActiveListId(null);
      return;
    }
    setOpenTabs((prev) => {
      const alreadyOpen = prev.find((t) => t.id === listId);
      if (alreadyOpen) return prev;
      const list = campaignLists.find((l) => l.id === listId);
      return list ? [...prev, list] : prev;
    });
    setActiveListId(listId);
  }, [campaignLists]);

  // Close a tab; switch to last remaining tab if the closed one was active
  const handleCloseTab = useCallback((listId: string) => {
    setOpenTabs((prev) => {
      const updated = prev.filter((t) => t.id !== listId);
      if (activeListId === listId) {
        // Switch to the last remaining open tab, or null
        setActiveListId(updated.length > 0 ? updated[updated.length - 1].id : null);
      }
      return updated;
    });
  }, [activeListId]);

  const handleDeleteLead = useCallback(async (leadId: string) => {
    if (!confirm('Move this lead to trash?')) return;
    try {
      await apiDeleteLead(leadId);
      setLeads((prev) => prev.filter((l) => l.id !== leadId));
      setTotalCount((prev) => prev - 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete lead');
    }
  }, []);

  return (
    <ProspectsPresenter
      campaignLists={campaignLists}
      activeListId={activeListId}
      leads={leads}
      openTabs={openTabs}
      totalCount={totalCount}
      currentPage={currentPage}
      totalPages={totalPages}
      onSelectList={handleSelectList}
      onCloseTab={handleCloseTab}
      onPageChange={setCurrentPage}
      onDeleteLead={handleDeleteLead}
    />
  );
}
