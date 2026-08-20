/**
 * frontend/src/components/presenters/AgentsPresenter.tsx
 *
 * Presenter component for the IDE-style Agents layout.
 * Pure UI — receives all data and callbacks as props.
 * Built on the unified ui/ design-system primitives.
 */

import { Link } from 'wouter-preact';
import type { Agent, Market, SmsBatchRecipient, SmsBatchResult, SmsTemplateKey } from '../../lib/types';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  Pagination,
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
  type BadgeVariant,
} from '../ui';
import { ListClaimControls } from '../common/ListClaimControls';
import { SmsBatchComposer } from '../common/SmsBatchComposer';
import { formatDateTimeShort } from '../../lib/format';

interface CampaignList {
  id: string;
  name: string;
  created_at: string;
  claimed_by_user_id?: string | null;
  claimed_by_name?: string | null;
  claimed_at?: string | null;
  /** Stamped by the backend when the list is batch-texted (the "Texted" tag). */
  last_texted_at?: string | null;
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
  // Agent search bar (debounced autocomplete)
  agentSearch: string;
  onAgentSearchChange: (value: string) => void;
  agentResults: Agent[];
  agentSearching: boolean;
  showAgentDropdown: boolean;
  onShowAgentDropdown: (show: boolean) => void;
  onSearchSelectAgent: (agent: Agent) => void;
  // Market filter (system views only — All Agents / Nurture / Active Deals /
  // No Answer / Callbacks; campaign lists never filter by market)
  markets: Market[];
  selectedMarket: string | null;
  onMarketChange: (market: string | null) => void;
  showMarketFilter: boolean;
  // List deletion (ADMIN only)
  canDeleteLists: boolean;
  onDeleteList: (listId: string) => void;
  listDeleteError: string | null;
  onClearListDeleteError: () => void;
  // List claiming
  canClaimHere: boolean;
  claimBusyListId: string | null;
  claimError: string | null;
  onClearClaimError: () => void;
  onClaimList: (listId: string) => void;
  onUnclaimList: (listId: string) => void;
  isClaimedByMe: (claimedByUserId: string | null | undefined) => boolean;
  canAdminRelease: boolean;
  // Batch text (Agent No-Answer list shows Batch Text instead of dialing)
  isBatchTextList: boolean;
  isBatchTextOpen: boolean;
  setIsBatchTextOpen: (open: boolean) => void;
  batchTextSending: boolean;
  batchTextError: string | null;
  onBatchText: (
    templateKey: SmsTemplateKey | null,
    recipients: SmsBatchRecipient[],
    body?: string,
    listIds?: string[],
  ) => Promise<SmsBatchResult>;
}

function getStatusBadgeVariant(status: string): BadgeVariant {
  switch (status) {
    case 'Active Deals': return 'success';
    case 'Nurture': return 'warning';
    case 'Cold': return 'ghost';
    default: return 'ghost';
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
  agentSearch,
  onAgentSearchChange,
  agentResults,
  agentSearching,
  showAgentDropdown,
  onShowAgentDropdown,
  onSearchSelectAgent,
  markets,
  selectedMarket,
  onMarketChange,
  showMarketFilter,
  canDeleteLists,
  onDeleteList,
  listDeleteError,
  onClearListDeleteError,
  canClaimHere,
  claimBusyListId,
  claimError,
  onClearClaimError,
  onClaimList,
  onUnclaimList,
  isClaimedByMe,
  canAdminRelease,
  isBatchTextList,
  isBatchTextOpen,
  setIsBatchTextOpen,
  batchTextSending,
  batchTextError,
  onBatchText,
}: AgentsPresenterProps) {
  // The power dialer is exclusive to the claiming caller: block launching
  // into a list another caller has claimed.
  const activeList = campaignLists.find((l) => l.id === activeListId) ?? null;
  const activeListClaimedByOther =
    !!activeList?.claimed_by_user_id && !isClaimedByMe(activeList.claimed_by_user_id);

  // Callbacks view adds a "Last Callback" column (most recent missed inbound
  // call) so callers don't have to open each agent to see when they called.
  const isCallbacksView = activeListId === 'agent-callbacks-list';
  const colSpan = isCallbacksView ? 5 : 4;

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
        <div class="bg-base-100 border-b border-base-300 px-4 py-2 flex flex-wrap items-center justify-between gap-y-2 min-h-[4rem]">
          <div role="tablist" class="tabs tabs-bordered flex-1 overflow-x-auto">
            {openTabs.length === 0 && (
              <span class="hidden sm:inline px-4 py-2 text-sm text-base-content/40">Select a market list to begin</span>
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
                {tab.last_texted_at && (
                  <Badge variant="success" size="xs" className="ml-1 flex-shrink-0">
                    Texted
                  </Badge>
                )}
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
          <div class="flex items-center gap-2 flex-wrap">
            {activeListId && agents.length > 0 && !activeListClaimedByOther && isBatchTextList && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsBatchTextOpen(true)}
                data-testid="batch-text-button"
              >
                💬 Batch Text
              </Button>
            )}
            {activeListId && agents.length > 0 && !activeListClaimedByOther && !isBatchTextList && (
              <Link href={`/dialer/${activeListId}?type=agent`} class="btn btn-success btn-sm">
                📞 Start Dialing
              </Link>
            )}
            {activeListId && activeListClaimedByOther && (
              <span class="text-xs text-warning px-2">
                Claimed by {activeList?.claimed_by_name || 'another caller'}
              </span>
            )}
            <Button variant="neutral" outline size="sm" onClick={onOpenMarketSearch}>
              Market Search
            </Button>
            <Button size="sm" onClick={onAddAgent}>
              + Add Agent
            </Button>
          </div>
        </div>

        {/* Data Grid */}
        <div class="flex-1 overflow-auto p-4 bg-base-200">
          {/* Agent Search Bar with debounced autocomplete + market filter */}
          <div class="flex flex-wrap items-start gap-3 mb-4">
            <div class="relative w-full max-w-md" data-testid="agent-search-bar">
              <TextInput
                type="text"
                placeholder="🔍 Search agents by name..."
                value={agentSearch}
                onInput={(e: any) => onAgentSearchChange(e.currentTarget.value)}
                onFocus={() => {
                  if (agentResults.length > 0) onShowAgentDropdown(true);
                }}
                onBlur={() => {
                  setTimeout(() => onShowAgentDropdown(false), 200);
                }}
                data-testid="agent-search-input"
              />
              {agentSearching && (
                <span class="loading loading-spinner loading-sm absolute right-3 top-3"></span>
              )}
              {showAgentDropdown && agentResults.length > 0 && (
                <ul
                  class="menu bg-base-100 rounded-box mt-1 max-h-60 overflow-y-auto absolute w-full z-30 shadow-lg border border-base-300"
                  data-testid="agent-search-dropdown"
                >
                  {agentResults.map((agent) => (
                    <li key={agent.id}>
                      <button
                        type="button"
                        class="text-left"
                        onMouseDown={() => onSearchSelectAgent(agent)}
                      >
                        {agent.full_name}
                        <span class="text-xs text-base-content/60 ml-2">{agent.email}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {showMarketFilter && (
              <label class="flex items-center gap-2 text-sm text-base-content/70">
                <span class="whitespace-nowrap">Market:</span>
                <select
                  class="select select-bordered select-sm min-w-44"
                  value={selectedMarket ?? ''}
                  onChange={(e: any) => onMarketChange(e.currentTarget.value || null)}
                  data-testid="agent-market-filter"
                >
                  <option value="">All Markets</option>
                  {[...markets]
                    .sort((a, b) => a.city.localeCompare(b.city))
                    .map((m) => (
                      <option key={m.id} value={`${m.city}, ${m.state}`}>
                        {m.city}, {m.state}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>

          <DataTable
            framed
            pinRows
            head={
              <>
                <th>Full Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Status</th>
                {isCallbacksView && <th>Last Callback</th>}
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={colSpan} />
            ) : agents.length === 0 ? (
              <TableEmptyRow colSpan={colSpan} message="No agents found in this list." />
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
                    <Badge variant={getStatusBadgeVariant(agent.connection_status)}>
                      {agent.connection_status}
                    </Badge>
                  </td>
                  {isCallbacksView && (
                    <td class="text-sm text-base-content/60 whitespace-nowrap">
                      {agent.last_inbound_call_at
                        ? formatDateTimeShort(agent.last_inbound_call_at)
                        : '-'}
                    </td>
                  )}
                </tr>
              ))
            )}
          </DataTable>

          {/* Row Count Footer */}
          <div class="flex items-center justify-between mt-4 px-1">
            <div class="text-sm text-base-content/50">
              Total: {totalCount} agent{totalCount !== 1 ? 's' : ''}
            </div>
            <Pagination
              page={currentPage}
              totalPages={totalPages}
              onPageChange={onPageChange}
            />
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
          {claimError && (
            <div class="p-2">
              <Alert variant="warning" className="text-sm" role="alert">
                {claimError}
                <button
                  type="button"
                  class="btn btn-ghost btn-xs ml-2"
                  onClick={onClearClaimError}
                  aria-label="Dismiss"
                >
                  ✕
                </button>
              </Alert>
            </div>
          )}
          {listDeleteError && (
            <div class="p-2">
              <Alert variant="error" className="text-sm" role="alert">
                {listDeleteError}
                <button
                  type="button"
                  class="btn btn-ghost btn-xs ml-2"
                  onClick={onClearListDeleteError}
                  aria-label="Dismiss"
                >
                  ✕
                </button>
              </Alert>
            </div>
          )}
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
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-facebook-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('agent-facebook-list')}
                >
                  📘 Facebook
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-referral-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('agent-referral-list')}
                >
                  🤝 Referral
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-website-list' ? 'active font-bold' : ''}
                  onClick={() => onSelectList('agent-website-list')}
                >
                  🌐 Website
                </button>
              </li>
              {/* Divider */}
              <li class="menu-title mt-4"><span>Campaign Lists</span></li>
              {campaignLists
                .filter(list =>
                  list.id !== 'agent-nurture-list' &&
                  list.id !== 'agent-active-deals-list' &&
                  list.id !== 'agent-no-answer-list' &&
                  list.id !== 'agent-callbacks-list' &&
                  list.id !== 'agent-facebook-list' &&
                  list.id !== 'agent-referral-list' &&
                  list.id !== 'agent-website-list'
                )
                .map((list) => (
                <li key={list.id}>
                    <button
                      type="button"
                      class={activeListId === list.id ? 'active font-bold' : ''}
                      onClick={() => onSelectList(list.id)}
                    >
                      <span class="flex-1 min-w-0 truncate text-left">{list.name}</span>
                      {list.last_texted_at && (
                        <Badge variant="success" size="xs" className="ml-1 flex-shrink-0">
                          Texted
                        </Badge>
                      )}
                      <ListClaimControls
                        list={list}
                        busyListId={claimBusyListId}
                        canClaimHere={canClaimHere}
                        canAdminRelease={canAdminRelease}
                        isClaimedByMe={isClaimedByMe}
                        onClaimList={onClaimList}
                        onUnclaimList={onUnclaimList}
                      />
                      {canDeleteLists && (
                        <span
                          role="button"
                          tabIndex={0}
                          title="Delete list and move members to trash"
                          aria-label={`Delete list ${list.name}`}
                          class="btn btn-ghost btn-xs text-error flex-shrink-0"
                          data-testid={`delete-list-${list.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onDeleteList(list.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              onDeleteList(list.id);
                            }
                          }}
                        >
                          🗑
                        </span>
                      )}
                    </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* Batch text modal — prefilled for the active Agent No-Answer list. */}
      <SmsBatchComposer
        open={isBatchTextOpen}
        onClose={() => setIsBatchTextOpen(false)}
        busy={batchTextSending}
        error={batchTextError}
        prefill={{
          audience: 'agent',
          listId: activeListId ?? undefined,
          templateKey: 'agent_missed_call',
        }}
        onSend={onBatchText}
      />
    </div>
  );
}
