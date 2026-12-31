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
import type { BoardLead } from '../lib/types';
import { formatPrice } from '../lib/format';
import { authState } from '../lib/auth';
import { leadDisplayTitle } from '../lib/leads';
import { agentEmailDisplay } from '../lib/email';
import { useLeads, KANBAN_STAGES, LEAD_SOURCES } from '../hooks/useLeads';
import type { BoardAgentGroup } from '../hooks/useLeads';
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

// Canonical lead-source string (single source of truth in hooks/useLeads):
// picking the 'Agent Listing' source reveals the agent search field.
const AGENT_LISTING_SOURCE = LEAD_SOURCES[0];

interface LeadCardProps {
  lead: BoardLead;
  /** Suppress the agent caption when the card is nested in an agent group. */
  hideAgent?: boolean;
}

function LeadCard({ lead, hideAgent = false }: LeadCardProps) {
  return (
    <div class="card bg-base-100 shadow-sm hover:shadow-md transition-shadow">
      <Link href={`/leads/${lead.id}`}>
        <div class="card-body p-2 md:p-4 cursor-pointer">
          <h3 class="card-title text-sm">{leadDisplayTitle(lead)}</h3>
          {/* Agent attribution — a draft offer email targets the agent, so the
              card names them (hidden when an enclosing group header already
              does). */}
          {!hideAgent && lead.agent_name && (
            <p class="text-xs text-base-content/60 truncate">{lead.agent_name}</p>
          )}
          <p class="text-primary font-semibold">
            {lead.listed_price != null ? formatPrice(lead.listed_price) : '—'}
          </p>
          <div class="flex items-center gap-2 text-xs text-base-content/60">
            <span>{new Date(lead.created_at).toLocaleDateString()}</span>
            {/* Source marker so Meta-ad leads in 'Ingested' are identifiable at
                a glance. lead_source is free text, so the same badge pattern
                can cover other sources later. */}
            {lead.lead_source === 'Facebook' && (
              <Badge variant="info" size="sm" testId="facebook-source-badge">Facebook</Badge>
            )}
            {/* Verbal-offer marker: migration 054 retired its stage, so the
                badge preserves the signal without a dedicated column. */}
            {lead.verbal_offer_given_at && (
              <Badge variant="success" size="sm" testId="verbal-offer-badge">Verbal</Badge>
            )}
          </div>
        </div>
      </Link>
    </div>
  );
}

interface AgentGroupCardProps {
  group: BoardAgentGroup;
}

/**
 * One agent's properties collapsed into a single card (an agent's offer email
 * covers several listings at once). Expanding reveals each property. Only used
 * when the agent has 2+ leads in the column — a lone lead renders as a normal
 * card (with the agent caption) so a single-property agent adds no extra click.
 */
function AgentGroupCard({ group }: AgentGroupCardProps) {
  const [expanded, setExpanded] = useState(false);
  const hasVerbal = group.leads.some((lead) => lead.verbal_offer_given_at);
  return (
    <div class="card bg-base-100 shadow-sm" data-testid="agent-group-card">
      <div class="card-body p-2 md:p-4">
        <button
          type="button"
          class="flex items-start justify-between gap-2 w-full text-left"
          data-testid="agent-group-toggle"
          onClick={() => setExpanded((v) => !v)}
        >
          <span class="min-w-0">
            <span class="block text-sm font-semibold truncate">
              {group.agent_name || 'Agent'}
            </span>
            <span class="block text-xs text-base-content/60">
              {group.leads.length} properties
            </span>
          </span>
          <span class="flex items-center gap-1 shrink-0">
            {hasVerbal && (
              <Badge variant="success" size="sm" testId="verbal-offer-badge">Verbal</Badge>
            )}
            <span class="text-base-content/50 text-xs">{expanded ? '▲' : '▼'}</span>
          </span>
        </button>
        {expanded && (
          <div class="mt-2 space-y-1.5 border-t border-base-200 pt-2">
            {group.leads.map((lead) => (
              <Link key={lead.id} href={`/leads/${lead.id}`}>
                <div class="rounded-box bg-base-200/60 px-2 py-1.5 cursor-pointer hover:bg-base-200">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs truncate">{leadDisplayTitle(lead)}</span>
                    <span class="text-xs text-primary font-semibold shrink-0">
                      {lead.listed_price != null ? formatPrice(lead.listed_price) : '—'}
                    </span>
                  </div>
                  <div class="flex items-center gap-1.5 mt-0.5 text-[10px] text-base-content/50">
                    <span>{lead.lead_source || ''}</span>
                    {lead.verbal_offer_given_at && (
                      <Badge variant="success" size="xs">Verbal</Badge>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface KanbanColumnProps {
  stage: string;
  groups: BoardAgentGroup[];
}

function KanbanColumn({ stage, groups }: KanbanColumnProps) {
  // Header count is total properties, not cards — grouping must not hide leads.
  const total = groups.reduce((n, group) => n + group.leads.length, 0);
  return (
    <div
      key={stage}
      class="flex-shrink-0 w-[85vw] min-w-0 snap-start sm:w-72 sm:min-w-[320px]"
    >
      <div class="bg-base-300 rounded-t-lg px-4 py-2 font-semibold">
        <div class="flex justify-between items-center">
          <span>{stage}</span>
          <Badge variant="ghost">{total}</Badge>
        </div>
      </div>

      <div class="bg-base-200 rounded-b-lg p-2 space-y-2 min-h-[200px]">
        {groups.length === 0 ? (
          <div class="text-center text-base-content/50 py-8">
            No leads
          </div>
        ) : (
          groups.map((group) =>
            group.agent_id && group.leads.length > 1 ? (
              <AgentGroupCard key={group.key} group={group} />
            ) : (
              <LeadCard key={group.key} lead={group.leads[0]} />
            ),
          )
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
    if (leadSource === AGENT_LISTING_SOURCE) {
      setShowAgentSearch(true);
    } else {
      setShowAgentSearch(false);
      resetAgentSearch();
    }
  }, [leadSource]);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (!address || !leadSource) return;
    setSubmitting(true);
    setError(null);

    try {
      await apiCreateLead({
        address,
        listed_price: listedPrice ? parseFloat(listedPrice) : null,
        // Required: every manual lead must be attributed, so source performance never
        // has an 'Unknown' bucket. Pocket listings pick 'Agent Listing', which
        // also reveals the agent search below.
        lead_source: leadSource,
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
            disabled={!address || !leadSource}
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

        <FormField label="Lead Source *" className="mb-3">
          <SelectInput
            value={leadSource}
            required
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
                <span class="flex-1">
                  {selectedAgent.full_name} ({agentEmailDisplay(selectedAgent.email)})
                </span>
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
                          <span class="text-xs text-base-content/60 ml-2">
                            {agentEmailDisplay(agent.email)}
                          </span>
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
    groupsByStage,
    listLeads,
    listTotal,
    totalPages,
    error,
    isLoading,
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
    filterOpportunityOwner,
    setFilterOpportunityOwner,
    filterPersonalSeller,
    clearPersonalSeller,
    listPage,
    setListPage,
    handleSort,
    sortArrow,
    fetchLeads,
    deleteLead,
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
        // Outer flex centers the column strip; the inner strip keeps
        // overflow-x-auto so wide boards scroll instead of shrinking.
        <div class="flex justify-center pb-4">
          <div
            class="overflow-x-auto flex space-x-4 snap-x snap-mandatory sm:snap-none"
            data-testid="kanban-scroll-container"
          >
            {KANBAN_STAGES.map((stage) => (
              <KanbanColumn
                key={stage}
                stage={stage}
                groups={groupsByStage[stage]}
              />
            ))}
          </div>
        </div>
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
            <div class="form-control">
              <SelectInput
                className="select-sm"
                value={filterOpportunityOwner}
                data-testid="leads-opportunity-owner-filter"
                onChange={(e: any) => setFilterOpportunityOwner(e.currentTarget.value)}
              >
                <option value="">All Opportunities</option>
                <option value="mine">My Opportunities</option>
                <option value="unassigned">Unassigned Opportunities</option>
                {authState.value.profile && ['admin', 'manager'].includes(authState.value.profile.role || '') && (
                  <option value="needs_reassignment">Needs Management Reassignment</option>
                )}
              </SelectInput>
            </div>
            {filterPersonalSeller && (
              <div class="form-control justify-center">
                <div
                  class="flex items-center gap-2 rounded-box border border-primary/40 bg-primary/10 px-2 py-1"
                  data-testid="leads-personal-seller-filter"
                >
                  <span class="text-xs font-medium">Direct-to-Seller opportunities</span>
                  <Button size="xs" variant="ghost" onClick={clearPersonalSeller}>
                    Clear
                  </Button>
                </div>
              </div>
            )}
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
            {listLeads.length === 0 ? (
              <TableEmptyRow colSpan={6} message="No leads match the current filters." />
            ) : (
              listLeads.map((lead) => (
                <tr key={lead.id} class="hover">
                  <td>
                    <Link href={`/leads/${lead.id}`} class="link link-hover">
                      {leadDisplayTitle(lead)}
                    </Link>
                  </td>
                  <td class="text-primary font-semibold">
                    {lead.listed_price ? formatPrice(lead.listed_price) : '-'}
                  </td>
                  <td>{lead.lead_source || '-'}</td>
                  <td>
                    <div class="flex items-center gap-1">
                      <Badge variant="ghost">{lead.kanban_stage}</Badge>
                      {lead.verbal_offer_given_at && (
                        <Badge variant="success" size="sm" testId="verbal-offer-badge">Verbal</Badge>
                      )}
                    </div>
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
              Showing {listLeads.length} of {listTotal} leads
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
