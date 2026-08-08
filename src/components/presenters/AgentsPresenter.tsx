/**
 * frontend/src/components/presenters/AgentsPresenter.tsx
 *
 * Presenter component for the IDE-style Agents layout.
 * Pure UI — receives all data and callbacks as props.
 * Uses DaisyUI classes for all styling.
 */

import { Link } from 'wouter-preact';
import type { Agent } from '../../pages/Agents';

interface CampaignList {
  id: string;
  name: string;
  created_at: string;
}

interface AgentsPresenterProps {
  campaignLists: CampaignList[];
  activeListId: string | null;
  agents: Agent[];
  openTabs: CampaignList[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  isLoading: boolean;
  onSelectList: (listId: string | null) => void;
  onCloseTab: (listId: string) => void;
  onPageChange: (page: number) => void;
  onRowClick: (agent: Agent) => void;
  onOpenMarketSearch: () => void;
  onAddAgent: () => void;
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Active Deals': return 'badge-success';
    case 'Nurture': return 'badge-warning';
    case 'Cold': return 'badge-ghost';
    default: return 'badge-ghost';
  }
}

export function AgentsPresenter({
  campaignLists,
  activeListId,
  agents,
  openTabs,
  totalCount,
  currentPage,
  totalPages,
  isLoading,
  onSelectList,
  onCloseTab,
  onPageChange,
  onRowClick,
  onOpenMarketSearch,
  onAddAgent,
}: AgentsPresenterProps) {
  return (
    <div class="drawer lg:drawer-open" data-testid="agents-drawer">
      <input id="agents-drawer-toggle" type="checkbox" class="drawer-toggle" />

      {/* Main Content Area */}
      <div class="drawer-content flex flex-col h-screen">
        {/* Mobile drawer toggle button */}
        <label
          htmlFor="agents-drawer-toggle"
          class="btn btn-primary drawer-button lg:hidden m-4 w-12"
          data-testid="drawer-toggle-btn"
        >
          ☰
        </label>

        {/* Top Tab Bar */}
        <div class="bg-base-100 border-b border-base-300 px-4 flex items-center justify-between min-h-[4rem]">
          <div role="tablist" class="tabs tabs-bordered flex-1 overflow-x-auto">
            {openTabs.length === 0 && (
              <span class="px-4 py-2 text-sm text-base-content/40">Select a market list to begin</span>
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
            {activeListId && agents.length > 0 && (
              <Link href={`/dialer/${activeListId}?type=agent`} class="btn btn-success btn-sm">
                📞 Start Dialing
              </Link>
            )}
            <button class="btn btn-outline btn-sm" onClick={onOpenMarketSearch}>
              Market Search
            </button>
            <button class="btn btn-primary btn-sm" onClick={onAddAgent}>
              + Add Agent
            </button>
          </div>
        </div>

        {/* Data Grid */}
        <div class="flex-1 overflow-auto p-4 bg-base-200">
          <div class="bg-base-100 rounded-box shadow overflow-x-auto w-full">
            <table class="table table-zebra table-pin-rows">
              <thead>
                <tr>
                  <th>Full Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={4} class="text-center py-12">
                      <span class="loading loading-spinner loading-md"></span>
                    </td>
                  </tr>
                ) : agents.length === 0 ? (
                  <tr>
                    <td colSpan={4} class="text-center py-12 text-base-content/50">
                      No agents found in this list.
                    </td>
                  </tr>
                ) : (
                  agents.map((agent) => (
                    <tr 
                      key={agent.id} 
                      onClick={() => onRowClick(agent)}
                      class="cursor-pointer hover:bg-base-200 transition-colors"
                    >
                      <td class="font-medium">{agent.full_name}</td>
                      <td>{agent.email}</td>
                      <td>{agent.phone}</td>
                      <td>
                        <span class={`badge ${getStatusBadgeClass(agent.connection_status)}`}>
                          {agent.connection_status}
                        </span>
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
              Total: {totalCount} agent{totalCount !== 1 ? 's' : ''}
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

      {/* Left Sidebar — Agent Lists */}
      <div class="drawer-side z-40">
        <label htmlFor="agents-drawer-toggle" aria-label="close sidebar" class="drawer-overlay"></label>
        <aside class="w-80 bg-base-100 border-r border-base-300 min-h-full flex flex-col">
          <div class="p-4 border-b border-base-300">
            <h2 class="font-bold text-xl">Agent Markets</h2>
          </div>
          <div class="p-2 overflow-y-auto flex-1">
            <ul class="menu menu-md rounded-box">
              <li>
                <button
                  type="button"
                  class={!activeListId ? 'active font-bold' : ''}
                  onClick={() => onSelectList(null)}
                >
                  🏢 All Agents
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-nurture-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('agent-nurture-list')}
                >
                  🌱 Nurture
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-active-deals-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('agent-active-deals-list')}
                >
                  🤝 Active Deals
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-no-answer-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('agent-no-answer-list')}
                >
                  🚫 No Answer
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-callbacks-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('agent-callbacks-list')}
                >
                  📞 Callbacks
                </button>
              </li>
              {/* Divider */}
              <li class="menu-title mt-4"><span>Campaign Lists</span></li>
              {campaignLists
                .filter(list => 
                  list.id !== 'agent-nurture-list' && 
                  list.id !== 'agent-active-deals-list' &&
                  list.id !== 'agent-no-answer-list' &&
                  list.id !== 'agent-callbacks-list'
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