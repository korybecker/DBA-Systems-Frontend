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
  isLoading: boolean;
  onSelectList: (listId: string | null) => void;
  onCloseTab: (listId: string) => void;
  onPageChange: (page: number) => void;
  onRowClick: (id: string) => void;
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
  isLoading,
  onSelectList,
  onCloseTab,
  onPageChange,
  onRowClick,
  onDeleteLead,
}: ProspectsPresenterProps) {
  return (
    <div class="drawer lg:drawer-open" data-testid="prospects-drawer">
      <input id="prospects-drawer-toggle" type="checkbox" class="drawer-toggle" />

      {/* Main Content Area */}
      <div class="drawer-content flex flex-col h-screen">
        {/* Mobile drawer toggle button */}
        <label
          htmlFor="prospects-drawer-toggle"
          class="btn btn-primary drawer-button lg:hidden m-4 w-12"
          data-testid="drawer-toggle-btn"
        >
          ☰
        </label>

        {/* Top Tab Bar */}
        <div class="bg-base-100 border-b border-base-300 px-4 flex items-center justify-between min-h-[4rem]">
          <div role="tablist" class="tabs tabs-bordered flex-1 overflow-x-auto">
            {openTabs.length === 0 && (
              <span class="px-4 py-2 text-sm text-base-content/40">Select a campaign list to begin</span>
            )}
            {openTabs.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                class={`tab ${activeListId === tab.id ? 'tab-active font-bold' : ''}`}
                onClick={() => onSelectList(tab.id)}
              >
                {tab.name}
                <span
                  class="ml-2 cursor-pointer text-base-content/50 hover:text-error"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                >
                  ✕
                </span>
              </button>
            ))}
          </div>

          {/* Action Buttons */}
          <div class="flex items-center gap-2 flex-shrink-0 ml-4">
            {activeListId && leads.length > 0 && (
              <Link href={`/dialer/${activeListId}`} class="btn btn-success btn-sm">
                📞 Start Dialing
              </Link>
            )}
            <Link href="/import" class="btn btn-secondary btn-sm">
              Import CSV
            </Link>
          </div>
        </div>

        {/* Data Grid */}
        <div class="flex-1 overflow-auto p-4 bg-base-200">
          <div class="bg-base-100 rounded-box shadow overflow-x-auto w-full">
            <table class="table table-zebra table-pin-rows">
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
                {isLoading ? (
                  <tr>
                    <td colSpan={7} class="text-center py-12">
                      <span class="loading loading-spinner loading-md"></span>
                    </td>
                  </tr>
                ) : leads.length === 0 ? (
                  <tr>
                    <td colSpan={7} class="text-center py-12 text-base-content/50">
                      No leads found in this list.
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => (
                    <tr
                      key={lead.id}
                      onClick={() => onRowClick(lead.id)}
                      class="cursor-pointer hover:bg-base-200 transition-colors"
                    >
                      <td class="font-medium">{lead.address}</td>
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
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteLead(lead.id);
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

          {/* Row Count Footer */}
          <div class="flex items-center justify-between mt-4 px-1">
            <div class="text-sm text-base-content/50">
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

      {/* Left Sidebar — Prospect Lists */}
      <div class="drawer-side z-40">
        <label htmlFor="prospects-drawer-toggle" aria-label="close sidebar" class="drawer-overlay"></label>
        <aside class="w-80 bg-base-100 border-r border-base-300 min-h-full flex flex-col">
          <div class="p-4 border-b border-base-300">
            <h2 class="font-bold text-xl">Prospect Lists</h2>
          </div>
          <div class="p-2 overflow-y-auto flex-1">
            <ul class="menu menu-md rounded-box">
              <li>
                <button
                  type="button"
                  class={!activeListId ? 'active font-bold' : ''}
                  onClick={() => onSelectList(null)}
                >
                  🏢 All Prospects
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-no-answer-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('prospect-no-answer-list')}
                >
                  🚫 No Answer
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-no-answer-text-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('prospect-no-answer-text-list')}
                >
                  💬 No Answer (Text)
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-callbacks-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('prospect-callbacks-list')}
                >
                  📞 Callbacks
                </button>
              </li>

              {/* Divider */}
              <li class="menu-title mt-4"><span>Campaign Lists</span></li>
              {campaignLists
                .filter(
                  (list) =>
                    list.id !== 'prospect-no-answer-list' &&
                    list.id !== 'prospect-no-answer-text-list' &&
                    list.id !== 'prospect-callbacks-list'
                )
                .map((list) => (
                  <li key={list.id}>
                    <button
                      type="button"
                      class={activeListId === list.id ? 'active font-bold' : ''}
                      onClick={() => onSelectList(list.id)}
                    >
                      📍 {list.name}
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