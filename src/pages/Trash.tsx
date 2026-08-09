/**
 * frontend/src/pages/Trash.tsx
 *
 * Trash page with four sections (leads, prospects, agents, events).
 * All fetch/selection/bulk-action logic lives in hooks/useTrashSection.ts;
 * each section only declares its API config and table columns.
 */

import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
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
import { useTrashSection, type TrashSectionConfig } from '../hooks/useTrashSection';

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
    fetchPage,
    toggleSelectAll,
    toggleSelect,
    handleBulkRestore,
    handleBulkDelete,
    handleEmptyTrash,
  } = useTrashSection(config, deps);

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
              {columns.map((col) => (
                <th key={col.header}>{col.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td><input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.has(item.id)} onChange={(e: any) => toggleSelect(item.id, e.target.checked)} /></td>
                {columns.map((col) => (
                  <td key={col.header} class={col.className}>{col.render(item)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaginationControls page={page} pages={pages} onPageChange={fetchPage} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Trashed Leads & Prospects
// ─────────────────────────────────────────────────────────────────────────────

const leadColumns: ColumnDef<Lead>[] = [
  { header: 'Address', className: 'font-medium', render: (lead) => lead.address },
  { header: 'Price', render: (lead) => (lead.listed_price ? `$${(lead.listed_price / 100).toLocaleString()}` : '-') },
  { header: 'Stage', render: (lead) => <span class="badge badge-ghost">{lead.kanban_stage}</span> },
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
// Trashed Agents
// ─────────────────────────────────────────────────────────────────────────────

const agentColumns: ColumnDef<Agent>[] = [
  { header: 'Name', className: 'font-medium', render: (agent) => agent.full_name },
  { header: 'Email', render: (agent) => agent.email },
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

function formatEventDateTime(iso: string): string {
  const d = new Date(iso);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${h}:${m}`;
}

const eventColumns: ColumnDef<TrashEvent>[] = [
  { header: 'Date/Time', className: 'font-medium', render: (event) => formatEventDateTime(event.event_time) },
  { header: 'Notes', className: 'truncate max-w-xs', render: (event) => event.notes },
  {
    header: 'Type',
    render: (event) => (
      <span class="badge badge-outline badge-sm">
        {event.lead_id ? 'Lead Follow-up' : 'Agent Meeting'}
      </span>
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
