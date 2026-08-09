/**
 * frontend/src/pages/Leads.tsx
 *
 * Leads pipeline page (kanban board + list view).
 * Pure presentation — all state, side effects, and API calls live in
 * hooks/useLeads.ts and hooks/useAgentSearch.ts.
 */

import { useState, useEffect } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { apiCreateLead } from '../api/client';
import type { Lead } from '../lib/types';
import { formatPrice } from '../lib/format';
import {
  DndContext,
  useDraggable,
  useDroppable,
  DragOverlay,
} from '@dnd-kit/core';
import { useLeads, KANBAN_STAGES, LEAD_SOURCES } from '../hooks/useLeads';
import { useAgentSearch } from '../hooks/useAgentSearch';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  FormField,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  SelectInput,
  TableEmptyRow,
  TextInput,
} from '../components/ui';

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
        role={attributes.role as any}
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
            {formatPrice(lead.listed_price ?? 0)}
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
          <Badge variant="ghost">{leads.length}</Badge>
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

  const {
    agentSearch,
    setAgentSearch,
    agentResults,
    selectedAgent,
    selectAgent,
    agentSearching,
    showAgentDropdown,
    setShowAgentDropdown,
    reset: resetAgentSearch,
  } = useAgentSearch();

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
    resetAgentSearch();
    setShowAgentSearch(false);
  }, [isOpen]);

  useEffect(() => {
    if (leadSource === 'Agent Listing') {
      setShowAgentSearch(true);
    } else {
      setShowAgentSearch(false);
      resetAgentSearch();
    }
  }, [leadSource]);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (!address) return;
    setSubmitting(true);
    setError(null);

    try {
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

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Add Lead"
      maxWidth="lg"
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="add-lead-form"
            loading={submitting}
            disabled={!address}
          >
            Create Lead
          </Button>
        </>
      }
    >
      {error && (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      )}

      <form id="add-lead-form" onSubmit={handleSubmit}>
        <FormField label="Address *" className="mb-3">
          <TextInput
            type="text"
            placeholder="123 Main St"
            value={address}
            onInput={(e: any) => setAddress(e.currentTarget.value)}
            required
          />
        </FormField>

        <FormField label="Listed Price ($)" className="mb-3">
          <TextInput
            type="number"
            placeholder="250000"
            value={listedPrice}
            onInput={(e: any) => setListedPrice(e.currentTarget.value)}
            min="0"
            step="0.01"
          />
        </FormField>

        <FormField label="Lead Source" className="mb-3">
          <SelectInput
            value={leadSource}
            onChange={(e: any) => setLeadSource(e.currentTarget.value)}
          >
            <option value="">Select source...</option>
            {LEAD_SOURCES.map((src) => (
              <option key={src} value={src}>{src}</option>
            ))}
          </SelectInput>
        </FormField>

        {showAgentSearch && (
          <FormField label="Search Agent" className="mb-3">
            {selectedAgent ? (
              <div class="flex items-center gap-2 p-2 bg-base-200 rounded-box">
                <span class="flex-1">{selectedAgent.full_name} ({selectedAgent.email})</span>
                <Button variant="ghost" size="xs" onClick={() => selectAgent(null)}>
                  Clear
                </Button>
              </div>
            ) : (
              <div class="relative">
                <TextInput
                  type="text"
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
                          onMouseDown={() => selectAgent(agent)}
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
          </FormField>
        )}

        <div class="grid grid-cols-3 gap-3 mb-3">
          <FormField label="Beds">
            <TextInput
              type="number"
              placeholder="3"
              value={beds}
              onInput={(e: any) => setBeds(e.currentTarget.value)}
              min="0"
            />
          </FormField>
          <FormField label="Baths">
            <TextInput
              type="number"
              placeholder="2"
              value={baths}
              onInput={(e: any) => setBaths(e.currentTarget.value)}
              min="0"
              step="0.5"
            />
          </FormField>
          <FormField label="Sq Ft">
            <TextInput
              type="number"
              placeholder="1500"
              value={sqft}
              onInput={(e: any) => setSqft(e.currentTarget.value)}
              min="0"
            />
          </FormField>
        </div>

        <FormField label="Owner Name" className="mb-3">
          <TextInput
            type="text"
            placeholder="John Doe"
            value={ownerName}
            onInput={(e: any) => setOwnerName(e.currentTarget.value)}
          />
        </FormField>

        <FormField label="Owner Phone">
          <TextInput
            type="text"
            placeholder="555-0123"
            value={ownerPhone}
            onInput={(e: any) => setOwnerPhone(e.currentTarget.value)}
          />
        </FormField>
      </form>
    </Modal>
  );
}

export function Leads() {
  const {
    leadsByStage,
    paginatedLeads,
    filteredLeads,
    totalPages,
    activeLead,
    error,
    isLoading,
    setActiveId,
    viewMode,
    toggleViewMode,
    showAddModal,
    setShowAddModal,
    filterSearch,
    setFilterSearch,
    filterStage,
    setFilterStage,
    filterSource,
    setFilterSource,
    listPage,
    setListPage,
    handleSort,
    sortArrow,
    fetchLeads,
    deleteLead,
    handleDragEnd,
  } = useLeads();

  if (isLoading) {
    return <LoadingBlock />;
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>;
  }

  return (
    <div class="space-y-4">
      <PageHeader
        title="Leads Pipeline"
        actions={
          <>
            <Button
              size="sm"
              data-testid="add-lead-btn"
              onClick={() => setShowAddModal(true)}
            >
              Add Lead
            </Button>
            <Button
              variant="ghost"
              size="sm"
              data-testid="view-mode-toggle"
              onClick={toggleViewMode}
            >
              {viewMode === 'board' ? 'List View' : 'Board View'}
            </Button>
          </>
        }
      />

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
                    {formatPrice(activeLead.listed_price ?? 0)}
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
              <TextInput
                type="text"
                className="input-sm"
                placeholder="Search address..."
                value={filterSearch}
                onInput={(e: any) => setFilterSearch(e.currentTarget.value)}
              />
            </div>
            <div class="form-control">
              <SelectInput
                className="select-sm"
                value={filterStage}
                onChange={(e: any) => setFilterStage(e.currentTarget.value)}
              >
                <option value="">All Stages</option>
                {KANBAN_STAGES.map((stage) => (
                  <option key={stage} value={stage}>{stage}</option>
                ))}
              </SelectInput>
            </div>
            <div class="form-control">
              <SelectInput
                className="select-sm"
                value={filterSource}
                onChange={(e: any) => setFilterSource(e.currentTarget.value)}
              >
                <option value="">All Sources</option>
                {LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>{src}</option>
                ))}
              </SelectInput>
            </div>
          </div>

          {/* Table */}
          <DataTable
            pinRows
            head={
              <>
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
              </>
            }
          >
            {paginatedLeads.length === 0 ? (
              <TableEmptyRow colSpan={6} message="No leads match the current filters." />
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
                    <Badge variant="ghost">{lead.kanban_stage}</Badge>
                  </td>
                  <td class="text-sm text-base-content/60">
                    {new Date(lead.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    <Button
                      variant="error"
                      size="xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteLead(lead.id);
                      }}
                    >
                      Trash
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </DataTable>

          <div class="flex items-center justify-between mt-2">
            <p class="text-sm text-base-content/50">
              Showing {paginatedLeads.length} of {filteredLeads.length} leads
            </p>
            <Pagination
              page={listPage}
              totalPages={totalPages}
              onPageChange={(p) => setListPage(() => Math.min(totalPages, Math.max(1, p)))}
            />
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
