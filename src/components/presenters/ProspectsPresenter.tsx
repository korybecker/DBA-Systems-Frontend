/**
 * components/presenters/ProspectsPresenter.tsx
 *
 * Presenter component for the IDE-style Prospects layout.
 * Pure UI — receives all data and callbacks as props.
 * Uses DaisyUI classes for all styling.
 */

import { Link } from 'wouter-preact';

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

interface ProspectsPresenterProps {
  campaignLists: CampaignList[];
  activeListId: string | null;
  leads: ProspectLead[];
  openTabs: CampaignList[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  onSelectList: (listId: string | null) => void;
  onCloseTab: (listId: string) => void;
  onPageChange: (page: number) => void;
  onDeleteLead: (id: string) => void;
}

function formatPrice(cents: number | null): string {
  if (cents === null || cents === undefined) return '-';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(cents);
}

export function ProspectsPresenter({
  campaignLists,
  activeListId,
  leads,
  openTabs,
  totalCount,
  currentPage,
  totalPages,
  onSelectList,
  onCloseTab,
  onPageChange,
  onDeleteLead,
}: ProspectsPresenterProps) {
  return (
    <div class="drawer lg:drawer-open" data-testid="prospects-drawer">
      <input id="prospects-drawer-toggle" type="checkbox" class="drawer-toggle" />

      {/* Main Content Area */}
      <div class="drawer-content flex flex-col">
        {/* Mobile drawer toggle button */}
        <label
          htmlFor="prospects-drawer-toggle"
          class="btn btn-primary drawer-button lg:hidden"
          data-testid="drawer-toggle-btn"
        >
          ☰
        </label>

        {/* Top Tab Bar */}
        <div class="bg-base-100 border-b border-base-300 px-4 flex items-center justify-between">
          <div role="tablist" class="tabs tabs-bordered">
            {openTabs.length === 0 && (
              <span class="px-4 py-2 text-sm text-base-content/40">Select a campaign list to begin</span>
            )}
            {openTabs.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                class={`tab ${activeListId === tab.id ? 'tab-active' : ''}`}
                aria-selected={activeListId === tab.id ? 'true' : 'false'}
                onClick={() => onSelectList(tab.id)}
              >
                {tab.name}
                <span
                  class="ml-2 cursor-pointer text-base-content/50 hover:text-base-content"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  aria-label={`Close ${tab.name} tab`}
                >
                  ✕
                </span>
              </button>
            ))}
          </div>
          <div class="flex items-center gap-2">
            {activeListId && leads.length > 0 && (
              <Link href={`/dialer/${activeListId}`} class="btn btn-primary btn-sm ml-2">
                📞 Start Dialing
              </Link>
            )}
            <Link href="/import" class="btn btn-secondary btn-sm">Import CSV</Link>
          </div>
        </div>

        {/* Data Grid */}
        <div class="flex-1 overflow-auto p-4">
          <div class="overflow-x-auto w-full" data-testid="responsive-table-wrapper">
            <table class="table table-zebra">
              <thead>
                <tr>
                  <th>Address</th>
                  <th>Owner</th>
                  <th>List Price</th>
                  <th>Source</th>
                  <th>Stage</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {leads.length === 0 ? (
                  <tr>
                    <td colSpan={7} class="text-center py-8 text-base-content/50">
                      No leads found.
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => (
                    <tr key={lead.id}>
                      <td>{lead.address}</td>
                      <td>{lead.owner_name || 'N/A'}</td>
                      <td>{formatPrice(lead.listed_price)}</td>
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
                          onClick={() => onDeleteLead(lead.id)}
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

          {/* Row Count Footer */}
          <div class="flex items-center justify-between mt-2 px-1">
            <div data-testid="total-count" class="text-sm text-base-content/50">
              Total: {totalCount} lead{totalCount !== 1 ? 's' : ''}
            </div>
            {totalPages > 1 && (
              <div class="join">
                <button
                  class="join-item btn btn-sm"
                  disabled={currentPage <= 1}
                  onClick={() => onPageChange(currentPage - 1)}
                >
                  Prev
                </button>
                <span class="join-item btn btn-sm btn-disabled">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  class="join-item btn btn-sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => onPageChange(currentPage + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Left Sidebar — Campaign Lists */}
      <div class="drawer-side">
        <label htmlFor="prospects-drawer-toggle" aria-label="close sidebar" class="drawer-overlay"></label>
        <aside class="w-80 bg-base-200 min-h-full">
          <div class="p-4">
            <h2 class="font-bold text-lg mb-3">Campaign Lists</h2>
            <ul class="menu menu-sm rounded-box">
              <li>
                <button
                  type="button"
                  class={!activeListId ? 'menu-active bg-primary text-primary-content' : ''}
                  onClick={() => onSelectList(null)}
                >
                  All
                </button>
              </li>
              {campaignLists.map((list) => (
                <li key={list.id}>
                    <button
                      type="button"
                      class={activeListId === list.id ? 'menu-active bg-primary text-primary-content' : ''}
                      onClick={() => onSelectList(list.id)}
                    >
                      {list.name}
                    </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
