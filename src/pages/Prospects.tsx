/**
 * pages/Prospects.tsx
 *
 * Container component for the IDE-style Prospects layout.
 * Fetches campaign lists and leads data, manages open tabs and active list state.
 * Renders via ProspectsPresenter.
 */

import { useEffect, useState, useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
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

const SYSTEM_PROSPECT_LISTS: Record<string, string> = {
  'prospect-no-answer-list': 'No Answer',
  'prospect-no-answer-text-list': 'No Answer (Text)',
  'prospect-callbacks-list': 'Callbacks',
};

export function Prospects() {
  const [, setLocation] = useLocation();
  const [campaignLists, setCampaignLists] = useState<CampaignList[]>([]);
  const [leads, setLeads] = useState<ProspectLead[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<CampaignList[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);

  const PER_PAGE = 50;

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
        // Silently fail
      }
    };
    fetchLists();
  }, []);

  useEffect(() => {
    const fetchLeads = async () => {
      setIsLoading(true);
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
          setLeads(data.items || []);
          setTotalCount(data.total || 0);
          setTotalPages(data.pages || 1);
        }
      } catch {
        // Silently fail
      } finally {
        setIsLoading(false);
      }
    };
    fetchLeads();
  }, [activeListId, currentPage]);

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
      if (!list && SYSTEM_PROSPECT_LISTS[listId]) {
        list = {
          id: listId,
          name: SYSTEM_PROSPECT_LISTS[listId],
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

  const handleRowClick = useCallback((leadId: string) => {
    setLocation(`/leads/${leadId}`);
  }, [setLocation]);

  const handleDeleteLead = useCallback(async (leadId: string) => {
    if (!confirm('Move this lead to trash?')) return;
    try {
      await apiDeleteLead(leadId);
      setLeads((prev) => prev.filter((l) => l.id !== leadId));
      setTotalCount((prev) => prev - 1);
    } catch {
      // Handle error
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
      isLoading={isLoading}
      onSelectList={handleSelectList}
      onCloseTab={handleCloseTab}
      onPageChange={setCurrentPage}
      onRowClick={handleRowClick}
      onDeleteLead={handleDeleteLead}
    />
  );
}