import { useEffect, useState, useCallback } from 'preact/hooks';
import {
  apiGetTrashedLeads,
  apiBulkRestoreLeads,
  apiBulkPermanentDeleteLeads,
  apiEmptyLeadsTrash,
  apiGetTrashedAgents,
  apiBulkRestoreAgents,
  apiBulkPermanentDeleteAgents,
  apiEmptyAgentsTrash,
  apiGetTrashedEvents,
  apiBulkRestoreEvents,
  apiBulkPermanentDeleteEvents,
  apiEmptyEventsTrash,
} from '../api/client';
import type { Lead, Agent, TrashEvent } from '../lib/types';

type Section = 'leads' | 'prospects' | 'agents' | 'events';

export function Trash() {
  const [activeSection, setActiveSection] = useState<Section>('leads');

  return (
    <div class="space-y-6">
      <h1 class="text-3xl font-bold">Trash</h1>

      {/* Section Tabs */}
      <div class="tabs tabs-boxed bg-base-200">
        <button
          type="button"
          class={`tab ${activeSection === 'leads' ? 'tab-active font-bold' : ''}`}
          onClick={() => setActiveSection('leads')}
        >
          Leads
        </button>
        <button
          type="button"
          class={`tab ${activeSection === 'prospects' ? 'tab-active font-bold' : ''}`}
          onClick={() => setActiveSection('prospects')}
        >
          Prospects
        </button>
        <button
          type="button"
          class={`tab ${activeSection === 'agents' ? 'tab-active font-bold' : ''}`}
          onClick={() => setActiveSection('agents')}
        >
          Agents
        </button>
        <button
          type="button"
          class={`tab ${activeSection === 'events' ? 'tab-active font-bold' : ''}`}
          onClick={() => setActiveSection('events')}
        >
          Events
        </button>
      </div>

      <div class="card bg-base-100 shadow-xl border border-base-300">
        <div class="card-body p-0">
          {activeSection === 'leads' && <TrashedLeads isProspect={false} />}
          {activeSection === 'prospects' && <TrashedLeads isProspect={true} />}
          {activeSection === 'agents' && <TrashedAgents />}
          {activeSection === 'events' && <TrashedEvents />}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Reusable Sub-components & Formatting
// ─────────────────────────────────────────────────────────────────────────────

function PaginationControls({ page, pages, onPageChange }: { page: number, pages: number, onPageChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div class="flex justify-between items-center p-4 bg-base-200 rounded-b-2xl">
      <span class="text-sm text-base-content/70">Page {page} of {pages}</span>
      <div class="join">
        <button class="join-item btn btn-sm" disabled={page === 1} onClick={() => onPageChange(page - 1)}>« Prev</button>
        <button class="join-item btn btn-sm" disabled={page === pages} onClick={() => onPageChange(page + 1)}>Next »</button>
      </div>
    </div>
  );
}

function ActionBar({ 
  selectedCount, 
  onRestore, 
  onDelete, 
  onEmpty 
}: { 
  selectedCount: number, 
  onRestore: () => void, 
  onDelete: () => void, 
  onEmpty: () => void 
}) {
  return (
    <div class="flex justify-between items-center p-4 bg-base-200 border-b border-base-300 rounded-t-2xl">
      <div class="flex gap-2 items-center">
        <span class="text-sm font-semibold mr-2">{selectedCount} Selected</span>
        <button class="btn btn-sm btn-success" disabled={selectedCount === 0} onClick={onRestore}>
          Restore Selected
        </button>
        <button class="btn btn-sm btn-error" disabled={selectedCount === 0} onClick={onDelete}>
          Delete Selected
        </button>
      </div>
      <button class="btn btn-sm btn-outline btn-error" onClick={onEmpty}>
        🗑️ Empty Trash
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trashed Leads & Prospects
// ─────────────────────────────────────────────────────────────────────────────

function TrashedLeads({ isProspect }: { isProspect: boolean }) {
  const [items, setItems] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const fetchLeads = useCallback(async (p: number) => {
    setLoading(true);
    try {
      const data = await apiGetTrashedLeads(isProspect, p, 50);
      setItems(data.items);
      setTotal(data.total);
      setPages(data.pages);
      setPage(data.page);
      setSelectedIds(new Set());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [isProspect]);

  useEffect(() => { fetchLeads(1); }, [fetchLeads]);

  const toggleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? new Set(items.map(i => i.id)) : new Set());
  };

  const toggleSelect = (id: string, checked: boolean) => {
    const next = new Set(selectedIds);
    checked ? next.add(id) : next.delete(id);
    setSelectedIds(next);
  };

  const handleBulkRestore = async () => {
    await apiBulkRestoreLeads(Array.from(selectedIds));
    fetchLeads(page);
  };

  const handleBulkDelete = async () => {
    if (!confirm('Permanently delete selected items? This cannot be undone.')) return;
    await apiBulkPermanentDeleteLeads(Array.from(selectedIds));
    fetchLeads(page);
  };

  const handleEmptyTrash = async () => {
    if (!confirm(`Permanently delete ALL trashed ${isProspect ? 'prospects' : 'leads'}? This cannot be undone.`)) return;
    await apiEmptyLeadsTrash(isProspect);
    fetchLeads(1);
  };

  if (loading) return <div class="flex justify-center py-12"><span class="loading loading-spinner loading-lg"></span></div>;
  if (total === 0) return <div class="text-center py-12 text-base-content/50">Trash is empty.</div>;

  return (
    <div class="flex flex-col">
      <ActionBar selectedCount={selectedIds.size} onRestore={handleBulkRestore} onDelete={handleBulkDelete} onEmpty={handleEmptyTrash} />
      <div class="overflow-x-auto">
        <table class="table table-zebra w-full">
          <thead>
            <tr>
              <th><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.size === items.length && items.length > 0} onChange={(e: any) => toggleSelectAll(e.target.checked)} /></th>
              <th>Address</th>
              <th>Price</th>
              <th>Stage</th>
            </tr>
          </thead>
          <tbody>
            {items.map((lead) => (
              <tr key={lead.id}>
                <td><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.has(lead.id)} onChange={(e: any) => toggleSelect(lead.id, e.target.checked)} /></td>
                <td class="font-medium">{lead.address}</td>
                <td>{lead.listed_price ? `$${(lead.listed_price / 100).toLocaleString()}` : '-'}</td>
                <td><span class="badge badge-ghost">{lead.kanban_stage}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaginationControls page={page} pages={pages} onPageChange={fetchLeads} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trashed Agents
// ─────────────────────────────────────────────────────────────────────────────

function TrashedAgents() {
  const [items, setItems] = useState<Agent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const fetchAgents = useCallback(async (p: number) => {
    setLoading(true);
    try {
      const data = await apiGetTrashedAgents(p, 50);
      setItems(data.items);
      setTotal(data.total);
      setPages(data.pages);
      setPage(data.page);
      setSelectedIds(new Set());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAgents(1); }, [fetchAgents]);

  const toggleSelectAll = (checked: boolean) => setSelectedIds(checked ? new Set(items.map(i => i.id)) : new Set());
  const toggleSelect = (id: string, checked: boolean) => {
    const next = new Set(selectedIds);
    checked ? next.add(id) : next.delete(id);
    setSelectedIds(next);
  };

  const handleBulkRestore = async () => { await apiBulkRestoreAgents(Array.from(selectedIds)); fetchAgents(page); };
  const handleBulkDelete = async () => {
    if (!confirm('Permanently delete selected agents? This cannot be undone.')) return;
    await apiBulkPermanentDeleteAgents(Array.from(selectedIds));
    fetchAgents(page);
  };
  const handleEmptyTrash = async () => {
    if (!confirm('Permanently delete ALL trashed agents? This cannot be undone.')) return;
    await apiEmptyAgentsTrash();
    fetchAgents(1);
  };

  if (loading) return <div class="flex justify-center py-12"><span class="loading loading-spinner loading-lg"></span></div>;
  if (total === 0) return <div class="text-center py-12 text-base-content/50">Trash is empty.</div>;

  return (
    <div class="flex flex-col">
      <ActionBar selectedCount={selectedIds.size} onRestore={handleBulkRestore} onDelete={handleBulkDelete} onEmpty={handleEmptyTrash} />
      <div class="overflow-x-auto">
        <table class="table table-zebra w-full">
          <thead>
            <tr>
              <th><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.size === items.length && items.length > 0} onChange={(e: any) => toggleSelectAll(e.target.checked)} /></th>
              <th>Name</th>
              <th>Email</th>
              <th>Phone</th>
            </tr>
          </thead>
          <tbody>
            {items.map((agent) => (
              <tr key={agent.id}>
                <td><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.has(agent.id)} onChange={(e: any) => toggleSelect(agent.id, e.target.checked)} /></td>
                <td class="font-medium">{agent.full_name}</td>
                <td>{agent.email}</td>
                <td>{agent.phone}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaginationControls page={page} pages={pages} onPageChange={fetchAgents} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trashed Events
// ─────────────────────────────────────────────────────────────────────────────

function TrashedEvents() {
  const [items, setItems] = useState<TrashEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const fetchEvents = useCallback(async (p: number) => {
    setLoading(true);
    try {
      const data = await apiGetTrashedEvents(p, 50);
      setItems(data.items);
      setTotal(data.total);
      setPages(data.pages);
      setPage(data.page);
      setSelectedIds(new Set());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchEvents(1); }, [fetchEvents]);

  const toggleSelectAll = (checked: boolean) => setSelectedIds(checked ? new Set(items.map(i => i.id)) : new Set());
  const toggleSelect = (id: string, checked: boolean) => {
    const next = new Set(selectedIds);
    checked ? next.add(id) : next.delete(id);
    setSelectedIds(next);
  };

  const handleBulkRestore = async () => { await apiBulkRestoreEvents(Array.from(selectedIds)); fetchEvents(page); };
  const handleBulkDelete = async () => {
    if (!confirm('Permanently delete selected events? This cannot be undone.')) return;
    await apiBulkPermanentDeleteEvents(Array.from(selectedIds));
    fetchEvents(page);
  };
  const handleEmptyTrash = async () => {
    if (!confirm('Permanently delete ALL trashed events? This cannot be undone.')) return;
    await apiEmptyEventsTrash();
    fetchEvents(1);
  };

  const formatDateTime = (iso: string) => {
    const d = new Date(iso);
    const h = String(d.getUTCHours()).padStart(2, '0');
    const m = String(d.getUTCMinutes()).padStart(2, '0');
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${h}:${m}`;
  };

  if (loading) return <div class="flex justify-center py-12"><span class="loading loading-spinner loading-lg"></span></div>;
  if (total === 0) return <div class="text-center py-12 text-base-content/50">Trash is empty.</div>;

  return (
    <div class="flex flex-col">
      <ActionBar selectedCount={selectedIds.size} onRestore={handleBulkRestore} onDelete={handleBulkDelete} onEmpty={handleEmptyTrash} />
      <div class="overflow-x-auto">
        <table class="table table-zebra w-full">
          <thead>
            <tr>
              <th><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.size === items.length && items.length > 0} onChange={(e: any) => toggleSelectAll(e.target.checked)} /></th>
              <th>Date/Time</th>
              <th>Notes</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>
            {items.map((event) => (
              <tr key={event.id}>
                <td><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.has(event.id)} onChange={(e: any) => toggleSelect(event.id, e.target.checked)} /></td>
                <td class="font-medium">{formatDateTime(event.event_time)}</td>
                <td class="truncate max-w-xs">{event.notes}</td>
                <td>
                  <span class="badge badge-outline badge-sm">
                    {event.lead_id ? 'Lead Follow-up' : 'Agent Meeting'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaginationControls page={page} pages={pages} onPageChange={fetchEvents} />
    </div>
  );
}