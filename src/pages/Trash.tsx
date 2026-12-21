/**
 * frontend/src/pages/Trash.tsx
 *
 * Trash page with five sections (leads, prospects, buyers, agents, events).
 * All fetch/selection/bulk-action logic lives in hooks/useTrashSection.ts;
 * each section only declares its API config and table columns.
 *
 * Sections are filtered by the operator's domain scopes (admins bypass):
 * leads/prospects need prospect access, buyers need buyer access, agents need
 * agent access — matching the backend scope gates on /api/leads/trash,
 * /api/buyers/trash and /api/agents/trash. The Events section stays visible
 * for every domain; the backend filters trashed events to the caller's scopes.
 */

import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { canAccessAgents, canAccessBuyers, canAccessProspects } from '../lib/auth';
import {
  apiGetTrashedLeads,
  apiBulkRestoreLeads,
  apiBulkPermanentDeleteLeads,
  apiEmptyLeadsTrash,
  apiGetTrashedAgents,
  apiBulkRestoreAgents,
  apiBulkPermanentDeleteAgents,
  apiEmptyAgentsTrash,
  apiGetTrashedBuyers,
  apiBulkRestoreBuyers,
  apiBulkPermanentDeleteBuyers,
  apiEmptyBuyersTrash,
  apiGetTrashedEvents,
  apiBulkRestoreEvents,
  apiBulkPermanentDeleteEvents,
  apiEmptyEventsTrash,
} from '../api/client';
import type { Lead, Agent, Buyer, TrashEvent } from '../lib/types';
import { agentEmailDisplay, usableAgentEmail } from '../lib/email';
import { formatPrice } from '../lib/format';
import { formatDateTime } from '../lib/format';
import { useTrashSection, type TrashSectionConfig } from '../hooks/useTrashSection';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  DataTable,
  EmptyState,
  LoadingBlock,
  PageHeader,
  Pagination,
} from '../components/ui';

type Section = 'leads' | 'prospects' | 'buyers' | 'agents' | 'events';

// Events span all domains, so that section stays visible with any scope.
const SECTIONS: Array<{ id: Section; label: string; show: () => boolean }> = [
  { id: 'leads', label: 'Leads', show: () => canAccessProspects.value },
  { id: 'prospects', label: 'Prospects', show: () => canAccessProspects.value },
  { id: 'buyers', label: 'Buyers', show: () => canAccessBuyers.value },
  { id: 'agents', label: 'Agents', show: () => canAccessAgents.value },
  { id: 'events', label: 'Events', show: () => true },
];

export function Trash() {
  const [activeSection, setActiveSection] = useState<Section>('leads');

  const visibleSections = SECTIONS.filter((s) => s.show());
  // Fall back to the first visible section when the active one is
  // scope-hidden (e.g. an agent-only caller lands on the default tab).
  const effectiveSection = visibleSections.some((s) => s.id === activeSection)
    ? activeSection
    : visibleSections[0].id;

  return (
    <div class="space-y-6">
      <PageHeader title="Trash" />

      {/* Section Tabs */}
      <div class="tabs tabs-boxed bg-base-200">
        {visibleSections.map((section) => (
          <button
            key={section.id}
            type="button"
            class={`tab ${effectiveSection === section.id ? 'tab-active font-bold' : ''}`}
            onClick={() => setActiveSection(section.id)}
          >
            {section.label}
          </button>
        ))}
      </div>

      <Card class="shadow-xl border border-base-300">
        <CardBody class="p-0">
          {effectiveSection === 'leads' && <TrashedLeads isProspect={false} />}
          {effectiveSection === 'prospects' && <TrashedLeads isProspect={true} />}
          {effectiveSection === 'buyers' && <TrashedBuyers />}
          {effectiveSection === 'agents' && <TrashedAgents />}
          {effectiveSection === 'events' && <TrashedEvents />}
        </CardBody>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Reusable Sub-components & Formatting
// ─────────────────────────────────────────────────────────────────────────────

function PaginationControls({ page, pages, onPageChange }: { page: number, pages: number, onPageChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div class="flex justify-end items-center p-4 bg-base-200 rounded-b-2xl">
      <Pagination page={page} totalPages={pages} onPageChange={onPageChange} />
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
    <div class="flex flex-wrap justify-between items-center gap-2 p-4 bg-base-200 border-b border-base-300 rounded-t-2xl">
      <div class="flex flex-wrap gap-2 items-center">
        <span class="text-sm font-semibold mr-2">{selectedCount} Selected</span>
        <Button variant="success" size="sm" disabled={selectedCount === 0} onClick={onRestore}>
          Restore Selected
        </Button>
        <Button variant="error" size="sm" disabled={selectedCount === 0} onClick={onDelete}>
          Delete Selected
        </Button>
      </div>
      <Button variant="error" outline size="sm" onClick={onEmpty}>
        Empty Trash
      </Button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Generic Trash Section
// ─────────────────────────────────────────────────────────────────────────────

interface ColumnDef<T> {
  header: string;
  /** Optional class applied to the body <td> (matches the original markup). */
  className?: string;
  render: (item: T) => ComponentChildren;
}

function TrashSection<T extends { id: string }>({
  config,
  columns,
  deps = [],
}: {
  config: TrashSectionConfig<T>;
  columns: ColumnDef<T>[];
  deps?: readonly unknown[];
}) {
  const {
    items,
    total,
    page,
    pages,
    selectedIds,
    loading,
    error,
    fetchPage,
    toggleSelectAll,
    toggleSelect,
    handleBulkRestore,
    handleBulkDelete,
    handleEmptyTrash,
  } = useTrashSection(config, deps);

  if (loading) return <LoadingBlock height="py-12" />;
  if (error) return <Alert variant="error" className="m-4">{error}</Alert>;
  if (total === 0) return <EmptyState className="py-12">Trash is empty.</EmptyState>;

  return (
    <div class="flex flex-col">
      <ActionBar selectedCount={selectedIds.size} onRestore={handleBulkRestore} onDelete={handleBulkDelete} onEmpty={handleEmptyTrash} />
      <DataTable
        head={
          <>
            <th><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.size === items.length && items.length > 0} onChange={(e: any) => toggleSelectAll(e.target.checked)} /></th>
            {columns.map((col) => (
              <th key={col.header}>{col.header}</th>
            ))}
          </>
        }
      >
        {items.map((item) => (
          <tr key={item.id}>
            <td><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.has(item.id)} onChange={(e: any) => toggleSelect(item.id, e.target.checked)} /></td>
            {columns.map((col) => (
              <td key={col.header} class={col.className}>{col.render(item)}</td>
            ))}
          </tr>
        ))}
      </DataTable>
      <PaginationControls page={page} pages={pages} onPageChange={fetchPage} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trashed Leads & Prospects
// ─────────────────────────────────────────────────────────────────────────────

const leadColumns: ColumnDef<Lead>[] = [
  { header: 'Address', className: 'font-medium', render: (lead) => lead.address },
  { header: 'Price', render: (lead) => (lead.listed_price ? formatPrice(lead.listed_price) : '-') },
  { header: 'Stage', render: (lead) => <Badge variant="ghost">{lead.kanban_stage}</Badge> },
];

function TrashedLeads({ isProspect }: { isProspect: boolean }) {
  return (
    <TrashSection<Lead>
      config={{
        fetchPage: (p, perPage) => apiGetTrashedLeads(isProspect, p, perPage),
        bulkRestore: apiBulkRestoreLeads,
        bulkPermanentDelete: apiBulkPermanentDeleteLeads,
        emptyTrash: () => apiEmptyLeadsTrash(isProspect),
        confirms: {
          deleteSelected: 'Permanently delete selected items? This cannot be undone.',
          empty: `Permanently delete ALL trashed ${isProspect ? 'prospects' : 'leads'}? This cannot be undone.`,
        },
      }}
      columns={leadColumns}
      deps={[isProspect]}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trashed Buyers
// ─────────────────────────────────────────────────────────────────────────────

const buyerColumns: ColumnDef<Buyer>[] = [
  { header: 'Name', className: 'font-medium', render: (buyer) => buyer.full_name },
  { header: 'Email', render: (buyer) => (
    <span class={buyer.email ? '' : 'text-base-content/50 italic'}>
      {buyer.email || '—'}
    </span>
  ) },
  { header: 'Phone', render: (buyer) => buyer.phone },
];

function TrashedBuyers() {
  return (
    <TrashSection<Buyer>
      config={{
        fetchPage: apiGetTrashedBuyers,
        bulkRestore: apiBulkRestoreBuyers,
        bulkPermanentDelete: apiBulkPermanentDeleteBuyers,
        emptyTrash: apiEmptyBuyersTrash,
        confirms: {
          deleteSelected: 'Permanently delete selected buyers? This cannot be undone.',
          empty: 'Permanently delete ALL trashed buyers? This cannot be undone.',
        },
      }}
      columns={buyerColumns}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trashed Agents
// ─────────────────────────────────────────────────────────────────────────────

const agentColumns: ColumnDef<Agent>[] = [
  { header: 'Name', className: 'font-medium', render: (agent) => agent.full_name },
  { header: 'Email', render: (agent) => (
    <span class={usableAgentEmail(agent.email) ? '' : 'text-base-content/50 italic'}>
      {agentEmailDisplay(agent.email)}
    </span>
  ) },
  { header: 'Phone', render: (agent) => agent.phone },
];

function TrashedAgents() {
  return (
    <TrashSection<Agent>
      config={{
        fetchPage: apiGetTrashedAgents,
        bulkRestore: apiBulkRestoreAgents,
        bulkPermanentDelete: apiBulkPermanentDeleteAgents,
        emptyTrash: apiEmptyAgentsTrash,
        confirms: {
          deleteSelected: 'Permanently delete selected agents? This cannot be undone.',
          empty: 'Permanently delete ALL trashed agents? This cannot be undone.',
        },
      }}
      columns={agentColumns}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trashed Events
// ─────────────────────────────────────────────────────────────────────────────

const eventColumns: ColumnDef<TrashEvent>[] = [
  {
    header: 'Date/Time',
    className: 'font-medium',
    // A stopped recurring series is collapsed to a single entry keyed by its
    // recurrence_id — show that it stands for multiple occurrences instead of
    // a single representative date.
    render: (event) =>
      event.recurrence_id ? (
        <Badge variant="info" size="sm">
          ↻ Recurring{event.instance_count && event.instance_count > 1 ? ` ×${event.instance_count}` : ''}
        </Badge>
      ) : (
        formatDateTime(event.event_time)
      ),
  },
  { header: 'Notes', className: 'truncate max-w-xs', render: (event) => event.notes },
  {
    header: 'Type',
    render: (event) => (
      <Badge variant="outline" size="sm">
        {event.buyer_id ? 'Buyer Follow-up' : event.lead_id ? 'Lead Follow-up' : 'Agent Meeting'}
      </Badge>
    ),
  },
];

function TrashedEvents() {
  return (
    <TrashSection<TrashEvent>
      config={{
        fetchPage: apiGetTrashedEvents,
        bulkRestore: apiBulkRestoreEvents,
        bulkPermanentDelete: apiBulkPermanentDeleteEvents,
        emptyTrash: apiEmptyEventsTrash,
        confirms: {
          deleteSelected: 'Permanently delete selected events? This cannot be undone.',
          empty: 'Permanently delete ALL trashed events? This cannot be undone.',
        },
      }}
      columns={eventColumns}
    />
  );
}
