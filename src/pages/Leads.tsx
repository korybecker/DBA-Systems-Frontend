import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { getToken } from '../lib/auth';
import { apiDeleteLead } from '../api/client';
import {
  DndContext,
  useDraggable,
  useDroppable,
  DragOverlay,
  type DragEndEvent,
} from '@dnd-kit/core';
import { useWindowFocusSync } from '../hooks/useWindowFocusSync';

interface Lead {
  id: string;
  address: string;
  listed_price: number;
  kanban_stage: string;
  created_at: string;
  lead_source: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  agent_id: string | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
}

interface Agent {
  id: string;
  full_name: string;
  email: string;
  phone: string;
}

interface LeadsResponse {
  items: Lead[];
  total: number;
  page: number;
  size: number;
}

const KANBAN_STAGES = [
  'Ingested',
  'Underwriting',
  'Offer Generated',
  'Offer Submitted',
  'Under Contract',
  'Dead',
] as const;

const LEAD_SOURCES = [
  'Agent Listing',
  'Zillow',
  'Propwire',
  'DealMachine',
  'Referral',
  'Drive for Dollars',
  'Other',
] as const;

type SortKey = 'address' | 'listed_price' | 'lead_source' | 'kanban_stage' | 'created_at';
type SortDir = 'asc' | 'desc';

const PER_PAGE = 50;

function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(cents);
}

interface DraggableCardProps {
  lead: Lead;
}

function DraggableCard({ lead }: DraggableCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: lead.id,
  });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      class={`card bg-base-100 shadow-sm hover:shadow-md transition-shadow ${
        isDragging ? 'opacity-50' : ''
      }`}
      style={style}
    >
      <div
        {...listeners}
        {...attributes}
        data-testid="drag-handle"
        class="flex justify-center cursor-grab active:cursor-grabbing py-1 text-base-content/30 hover:text-base-content/50 transition-colors"
        aria-label="Drag to reorder"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <circle cx="7" cy="5" r="1.5" />
          <circle cx="13" cy="5" r="1.5" />
          <circle cx="7" cy="10" r="1.5" />
          <circle cx="13" cy="10" r="1.5" />
          <circle cx="7" cy="15" r="1.5" />
          <circle cx="13" cy="15" r="1.5" />
        </svg>
      </div>

      <Link href={`/leads/${lead.id}`}>
          <div class="card-body p-2 md:p-4 cursor-pointer">
          <h3 class="card-title text-sm">{lead.address}</h3>
          <p class="text-primary font-semibold">
            {formatPrice(lead.listed_price)}
          </p>
          <p class="text-xs text-base-content/60">
            {new Date(lead.created_at).toLocaleDateString()}
          </p>
        </div>
      </Link>
    </div>
  );
}

interface DroppableColumnProps {
  stage: string;
  leads: Lead[];
}

function DroppableColumn({ stage, leads }: DroppableColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: stage,
  });

  return (
    <div key={stage} class="flex-shrink-0 w-72 min-w-[320px]">
      <div class="bg-base-300 rounded-t-lg px-4 py-2 font-semibold">
        <div class="flex justify-between items-center">
          <span>{stage}</span>
          <span class="badge badge-ghost">{leads.length}</span>
        </div>
      </div>

      <div
        ref={setNodeRef}
        class={`bg-base-200 rounded-b-lg p-2 space-y-2 min-h-[200px] transition-colors ${
          isOver ? 'bg-base-300' : ''
        }`}
      >
        {leads.length === 0 ? (
          <div class="text-center text-base-content/50 py-8">
            No leads
          </div>
        ) : (
          leads.map((lead) => <DraggableCard key={lead.id} lead={lead} />)
        )}
      </div>
    </div>
  );
}

function AddLeadModal({
  isOpen,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [address, setAddress] = useState('');
  const [listedPrice, setListedPrice] = useState('');
  const [leadSource, setLeadSource] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [beds, setBeds] = useState('');
  const [baths, setBaths] = useState('');
  const [sqft, setSqft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAgentSearch, setShowAgentSearch] = useState(false);

  const [agentSearch, setAgentSearch] = useState('');
  const [agentResults, setAgentResults] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [agentSearching, setAgentSearching] = useState(false);
  const [showAgentDropdown, setShowAgentDropdown] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAddress('');
    setListedPrice('');
    setLeadSource('');
    setOwnerName('');
    setOwnerPhone('');
    setBeds('');
    setBaths('');
    setSqft('');
    setSubmitting(false);
    setError(null);
    setAgentSearch('');
    setAgentResults([]);
    setSelectedAgent(null);
    setShowAgentSearch(false);
    setShowAgentDropdown(false);
  }, [isOpen]);

  useEffect(() => {
    if (leadSource === 'Agent Listing') {
      setShowAgentSearch(true);
    } else {
      setShowAgentSearch(false);
      setAgentSearch('');
      setAgentResults([]);
      setSelectedAgent(null);
      setShowAgentDropdown(false);
    }
  }, [leadSource]);

  useEffect(() => {
    if (!agentSearch || agentSearch.length < 2) {
      setAgentResults([]);
      setShowAgentDropdown(false);
      return;
    }
    const timer = setTimeout(async () => {
      setAgentSearching(true);
      try {
        const { apiSearchAgents } = await import('../api/client');
        const results = await apiSearchAgents(agentSearch);
        setAgentResults(results);
        setShowAgentDropdown(results.length > 0);
      } catch {
        setAgentResults([]);
      } finally {
        setAgentSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [agentSearch]);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (!address) return;
    setSubmitting(true);
    setError(null);

    try {
      const { apiCreateLead } = await import('../api/client');
      await apiCreateLead({
        address,
        listed_price: listedPrice ? parseFloat(listedPrice) : null,
        lead_source: leadSource || null,
        owner_name: ownerName || null,
        owner_phone: ownerPhone || null,
        beds: beds ? parseInt(beds, 10) : null,
        baths: baths ? parseFloat(baths) : null,
        sqft: sqft ? parseInt(sqft, 10) : null,
        agent_id: selectedAgent?.id || null,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create lead');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div class="modal modal-open" role="dialog" aria-modal="true">
      <div class="modal-box max-w-lg">
        <h3 class="font-bold text-lg mb-4">Add Lead</h3>

        {error && (
          <div class="alert alert-error mb-4">
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div class="form-control mb-3">
            <label class="label">
              <span class="label-text">Address *</span>
            </label>
            <input
              type="text"
              class="input input-bordered w-full"
              placeholder="123 Main St"
              value={address}
              onInput={(e: any) => setAddress(e.currentTarget.value)}
              required
            />
          </div>

          <div class="form-control mb-3">
            <label class="label">
              <span class="label-text">Listed Price ($)</span>
            </label>
            <input
              type="number"
              class="input input-bordered w-full"
              placeholder="250000"
              value={listedPrice}
              onInput={(e: any) => setListedPrice(e.currentTarget.value)}
              min="0"
              step="0.01"
            />
          </div>

          <div class="form-control mb-3">
            <label class="label">
              <span class="label-text">Lead Source</span>
            </label>
            <select
              class="select select-bordered w-full"
              value={leadSource}
              onChange={(e: any) => setLeadSource(e.currentTarget.value)}
            >
              <option value="">Select source...</option>
              {LEAD_SOURCES.map((src) => (
                <option key={src} value={src}>{src}</option>
              ))}
            </select>
          </div>

          {showAgentSearch && (
            <div class="form-control mb-3">
              <label class="label">
                <span class="label-text">Search Agent</span>
              </label>
              {selectedAgent ? (
                <div class="flex items-center gap-2 p-2 bg-base-200 rounded-box">
                  <span class="flex-1">{selectedAgent.full_name} ({selectedAgent.email})</span>
                  <button
                    type="button"
                    class="btn btn-ghost btn-xs"
                    onClick={() => {
                      setSelectedAgent(null);
                      setAgentSearch('');
                    }}
                  >
                    Clear
                  </button>
                </div>
              ) : (
                <div class="relative">
                  <input
                    type="text"
                    class="input input-bordered w-full"
                    placeholder="Type agent name..."
                    value={agentSearch}
                    onInput={(e: any) => setAgentSearch(e.currentTarget.value)}
                    onFocus={() => {
                      if (agentResults.length > 0) setShowAgentDropdown(true);
                    }}
                    onBlur={() => {
                      setTimeout(() => setShowAgentDropdown(false), 200);
                    }}
                  />
                  {agentSearching && (
                    <span class="loading loading-spinner loading-sm absolute right-3 top-3"></span>
                  )}
                  {showAgentDropdown && agentResults.length > 0 && (
                    <ul class="menu bg-base-200 rounded-box mt-1 max-h-40 overflow-y-auto absolute w-full z-10 shadow-lg">
                      {agentResults.map((agent) => (
                        <li key={agent.id}>
                          <button
                            type="button"
                            class="text-left"
                            onMouseDown={() => {
                              setSelectedAgent(agent);
                              setAgentSearch(agent.full_name);
                              setShowAgentDropdown(false);
                            }}
                          >
                            {agent.full_name}
                            <span class="text-xs text-base-content/60 ml-2">{agent.email}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          <div class="grid grid-cols-3 gap-3 mb-3">
            <div class="form-control">
              <label class="label">
                <span class="label-text">Beds</span>
              </label>
              <input
                type="number"
                class="input input-bordered w-full"
                placeholder="3"
                value={beds}
                onInput={(e: any) => setBeds(e.currentTarget.value)}
                min="0"
              />
            </div>
            <div class="form-control">
              <label class="label">
                <span class="label-text">Baths</span>
              </label>
              <input
                type="number"
                class="input input-bordered w-full"
                placeholder="2"
                value={baths}
                onInput={(e: any) => setBaths(e.currentTarget.value)}
                min="0"
                step="0.5"
              />
            </div>
            <div class="form-control">
              <label class="label">
                <span class="label-text">Sq Ft</span>
              </label>
              <input
                type="number"
                class="input input-bordered w-full"
                placeholder="1500"
                value={sqft}
                onInput={(e: any) => setSqft(e.currentTarget.value)}
                min="0"
              />
            </div>
          </div>

          <div class="form-control mb-3">
            <label class="label">
              <span class="label-text">Owner Name</span>
            </label>
            <input
              type="text"
              class="input input-bordered w-full"
              placeholder="John Doe"
              value={ownerName}
              onInput={(e: any) => setOwnerName(e.currentTarget.value)}
            />
          </div>

          <div class="form-control mb-6">
            <label class="label">
              <span class="label-text">Owner Phone</span>
            </label>
            <input
              type="text"
              class="input input-bordered w-full"
              placeholder="555-0123"
              value={ownerPhone}
              onInput={(e: any) => setOwnerPhone(e.currentTarget.value)}
            />
          </div>

          <div class="modal-action">
            <button type="button" class="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              class="btn btn-primary"
              disabled={submitting || !address}
            >
              {submitting ? (
                <span class="loading loading-spinner loading-sm"></span>
              ) : (
                'Create Lead'
              )}
            </button>
          </div>
        </form>
      </div>
      <div class="modal-backdrop" onClick={onClose}></div>
    </div>
  );
}

export function Leads() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [showAddModal, setShowAddModal] = useState(false);

  const [filterSearch, setFilterSearch] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [filterSource, setFilterSource] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [listPage, setListPage] = useState(1);

  const handleDeleteLead = async (leadId: string) => {
    if (!confirm('Move this lead to trash?')) return;
    try {
      await apiDeleteLead(leadId);
      fetchLeads();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete lead');
    }
  };

  const fetchLeads = async () => {
    try {
      const token = getToken();
      const response = await fetch('/api/leads', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch leads');
      }

      const result: LeadsResponse = await response.json();
      const filtered = result.items.filter(
        (lead) => lead.kanban_stage !== 'Prospect' && lead.kanban_stage !== 'Agent Listing',
      );
      setLeads(filtered);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLeads();
  }, []);

  useWindowFocusSync(() => {
    fetchLeads();
  });

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over) return;

    const leadId = active.id as string;
    const newStage = over.id as string;

    const draggedLead = leads.find((l) => l.id === leadId);
    if (!draggedLead) return;

    if (draggedLead.kanban_stage === newStage) return;

    const oldStage = draggedLead.kanban_stage;

    setLeads((prev) =>
      prev.map((l) =>
        l.id === leadId ? { ...l, kanban_stage: newStage } : l,
      ),
    );

    try {
      const token = getToken();
      const response = await fetch(`/api/leads/${leadId}/stage`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ kanban_stage: newStage }),
      });

      if (!response.ok) {
        throw new Error('Failed to update lead stage');
      }
    } catch {
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadId ? { ...l, kanban_stage: oldStage } : l,
        ),
      );
      setError('Failed to update lead stage. Please try again.');
    }
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sortArrow = (key: SortKey) => {
    if (sortKey !== key) return '';
    return sortDir === 'asc' ? ' ▲' : ' ▼';
  };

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

  useEffect(() => {
    setListPage(1);
  }, [filterSearch, filterStage, filterSource]);

  if (isLoading) {
    return (
      <div class="flex justify-center items-center h-64">
        <span class="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  if (error) {
    return (
      <div class="alert alert-error">
        <span>{error}</span>
      </div>
    );
  }

  const leadsByStage = KANBAN_STAGES.reduce((acc, stage) => {
    acc[stage] = leads.filter((lead) => lead.kanban_stage === stage);
    return acc;
  }, {} as Record<string, Lead[]>);

  const activeLead = activeId ? leads.find((l) => l.id === activeId) : null;

  const toggleViewMode = () => {
    setViewMode(viewMode === 'board' ? 'list' : 'board');
  };

  return (
    <div class="space-y-4">
      <div class="flex items-center justify-between">
        <h1 class="text-3xl font-bold">Leads Pipeline</h1>
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="btn btn-primary btn-sm"
            data-testid="add-lead-btn"
            onClick={() => setShowAddModal(true)}
          >
            Add Lead
          </button>
          <button
            type="button"
            data-testid="view-mode-toggle"
            class="btn btn-ghost btn-sm"
            onClick={toggleViewMode}
          >
            {viewMode === 'board' ? 'List View' : 'Board View'}
          </button>
        </div>
      </div>

      {viewMode === 'board' ? (
        <>
          <DndContext
            onDragStart={(event: any) => setActiveId(event.active.id as string)}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setActiveId(null)}
          >
            <div class="overflow-x-auto flex space-x-4 pb-4" data-testid="kanban-scroll-container">
              {KANBAN_STAGES.map((stage) => (
                <DroppableColumn
                  key={stage}
                  stage={stage}
                  leads={leadsByStage[stage]}
                />
              ))}
            </div>

            <DragOverlay>
              {activeLead ? (
                <div class="card bg-base-100 shadow-lg p-3 w-72">
                  <h3 class="card-title text-sm">{activeLead.address}</h3>
                  <p class="text-primary font-semibold">
                    {formatPrice(activeLead.listed_price)}
                  </p>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </>
      ) : (
        <div data-testid="list-view-container">
          {/* Filters */}
          <div class="flex flex-wrap gap-3 mb-4">
            <div class="form-control">
              <input
                type="text"
                class="input input-bordered input-sm"
                placeholder="Search address..."
                value={filterSearch}
                onInput={(e: any) => setFilterSearch(e.currentTarget.value)}
              />
            </div>
            <div class="form-control">
              <select
                class="select select-bordered select-sm"
                value={filterStage}
                onChange={(e: any) => setFilterStage(e.currentTarget.value)}
              >
                <option value="">All Stages</option>
                {KANBAN_STAGES.map((stage) => (
                  <option key={stage} value={stage}>{stage}</option>
                ))}
              </select>
            </div>
            <div class="form-control">
              <select
                class="select select-bordered select-sm"
                value={filterSource}
                onChange={(e: any) => setFilterSource(e.currentTarget.value)}
              >
                <option value="">All Sources</option>
                {LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>{src}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Table */}
          <div class="overflow-x-auto">
            <table class="table table-zebra table-pin-rows">
              <thead>
                <tr>
                  <th
                    class="cursor-pointer hover:text-primary"
                    onClick={() => handleSort('address')}
                  >
                    Address{sortArrow('address')}
                  </th>
                  <th
                    class="cursor-pointer hover:text-primary"
                    onClick={() => handleSort('listed_price')}
                  >
                    Listed Price{sortArrow('listed_price')}
                  </th>
                  <th
                    class="cursor-pointer hover:text-primary"
                    onClick={() => handleSort('lead_source')}
                  >
                    Source{sortArrow('lead_source')}
                  </th>
                  <th
                    class="cursor-pointer hover:text-primary"
                    onClick={() => handleSort('kanban_stage')}
                  >
                    Stage{sortArrow('kanban_stage')}
                  </th>
                  <th
                    class="cursor-pointer hover:text-primary"
                    onClick={() => handleSort('created_at')}
                  >
                    Created{sortArrow('created_at')}
                  </th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedLeads.length === 0 ? (
                  <tr>
                    <td colSpan={6} class="text-center text-base-content/50 py-8">
                      No leads match the current filters.
                    </td>
                  </tr>
                ) : (
                  paginatedLeads.map((lead) => (
                    <tr key={lead.id} class="hover">
                      <td>
                        <Link href={`/leads/${lead.id}`} class="link link-hover">
                          {lead.address}
                        </Link>
                      </td>
                      <td class="text-primary font-semibold">
                        {lead.listed_price ? formatPrice(lead.listed_price) : '-'}
                      </td>
                      <td>{lead.lead_source || '-'}</td>
                      <td>
                        <span class="badge badge-ghost">{lead.kanban_stage}</span>
                      </td>
                      <td class="text-sm text-base-content/60">
                        {new Date(lead.created_at).toLocaleDateString()}
                      </td>
                      <td>
                        <button
                          type="button"
                          class="btn btn-error btn-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteLead(lead.id);
                          }}
                        >
                          Trash
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div class="flex items-center justify-between mt-2">
            <p class="text-sm text-base-content/50">
              Showing {paginatedLeads.length} of {filteredLeads.length} leads
            </p>
            {totalPages > 1 && (
              <div class="join">
                <button
                  class="join-item btn btn-sm"
                  disabled={listPage <= 1}
                  onClick={() => setListPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </button>
                <span class="join-item btn btn-sm btn-disabled">
                  Page {listPage} of {totalPages}
                </span>
                <button
                  class="join-item btn btn-sm"
                  disabled={listPage >= totalPages}
                  onClick={() => setListPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <AddLeadModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onCreated={fetchLeads}
      />
    </div>
  );
}