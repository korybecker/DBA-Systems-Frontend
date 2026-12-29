/**
 * frontend/src/components/presenters/AgentsPresenter.tsx
 *
 * Presenter component for the IDE-style Agents layout.
 * Pure UI — receives all data and callbacks as props.
 * Built on the unified ui/ design-system primitives.
 */

import { Link } from 'wouter-preact';
import { useCallbackWorkflowConfig } from '../../hooks/useCallbackWorkflowConfig';
import { usePhase3Config } from '../../hooks/usePhase3Config';
import type { Agent, Market } from '../../lib/types';
import type { OrgOperator } from '../../api/client';
import type { CampaignList } from '../../api/client';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  Pagination,
  Spinner,
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
  type BadgeVariant,
} from '../ui';
import { ListClaimControls } from '../common/ListClaimControls';
import { CampaignListPicker } from '../common/CampaignListPicker';
import { customAgentLists, directoryAgentLists, AD_HOC_DIALER_LIST_ID } from '../../lib/campaignLists';
import { formatDateTimeShort } from '../../lib/format';
import { agentEmailDisplay, usableAgentEmail } from '../../lib/email';

interface AgentsPresenterProps {
  campaignLists: CampaignList[];
  activeListId: string | null;
  agents: Agent[];
  openTabs: CampaignList[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  isLoading: boolean;
  /** Data-load failure surfaced from useAgents (PR 4 §8.3). */
  error?: string | null;
  onSelectList: (listId: string | null) => void;
  onCloseTab: (listId: string) => void;
  /** Create a custom list, refresh the sidebar, and open its tab. */
  onCreateList: (name: string) => Promise<CampaignList>;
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
  // Market filter (system views only — All Agents / Nurture / Active Relationships /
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
  // Relationship ownership (migration 089)
  operators?: OrgOperator[];
  ownerFilter?: string;
  onOwnerFilterChange?: (value: string) => void;
  relationshipFilter?: string;
  onRelationshipFilterChange?: (value: string) => void;
  acquisitionFilter?: string;
  onAcquisitionFilterChange?: (value: string) => void;
  selectedAgentIds?: Set<string>;
  onToggleAgentSelect?: (agentId: string, checked: boolean) => void;
  onToggleSelectAllAgents?: (checked: boolean) => void;
  onBulkAssignOwner?: (ownerOperatorId: string | null) => void;
  onUpdateAgentOwner?: (agentId: string, ownerOperatorId: string | null) => void;
  currentOperatorId?: string | null;
}

function ownerDisplay(
  ownerId: string | null | undefined,
  ownerName: string | null | undefined,
  operators: OrgOperator[],
): { name: string; initials: string } | null {
  if (!ownerId) return null;
  const match = operators.find((op) => op.id === ownerId);
  const name = ownerName || match?.display_name || match?.username || 'Representative';
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?';
  return { name, initials };
}

function getStatusBadgeVariant(status: string): BadgeVariant {
  switch (status) {
    case 'Active':
    case 'Active Relationships': return 'success';
    case 'Nurture': return 'warning';
    case 'Dormant': return 'info';
    case 'Disqualified': return 'error';
    case 'No Answer': return 'info';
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
  error,
  onSelectList,
  onCloseTab,
  onCreateList,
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
  operators = [],
  ownerFilter = '',
  onOwnerFilterChange,
  relationshipFilter = '',
  onRelationshipFilterChange,
  acquisitionFilter = '',
  onAcquisitionFilterChange,
  selectedAgentIds,
  onToggleAgentSelect,
  onToggleSelectAllAgents,
  onBulkAssignOwner,
}: AgentsPresenterProps) {
  const callbackWorkflow = useCallbackWorkflowConfig();
  const callbackWorkflowEnabled = callbackWorkflow?.enabled === true;
  const { allocationEnabled: phase3Allocation, workQueuesEnabled: phase3Work } = usePhase3Config();
  const selectOrWork = (legacyListId: string, queueKey: string) => {
    if (phase3Work) {
      window.location.href = `/work?domain=agent&queue=${queueKey}`;
    } else {
      onSelectList(legacyListId);
    }
  };
  const selectOrInventory = (listId: string) => {
    if (phase3Allocation) {
      window.location.href = `/inventory?domain=agent&campaign=${encodeURIComponent(listId)}`;
    } else {
      onSelectList(listId);
    }
  };
  // List claims remain informational/exclusive for administrative assignment;
  // concurrent dialing uses backend contact-level reservations, so a claim by
  // another representative no longer blocks launching the dialer.
  const activeList = campaignLists.find((l) => l.id === activeListId) ?? null;
  const activeListClaimedByOther =
    !!activeList?.claimed_by_user_id && !isClaimedByMe(activeList.claimed_by_user_id);
  const selectedCount = selectedAgentIds?.size ?? 0;
  const allSelected = agents.length > 0 && agents.every((a) => selectedAgentIds?.has(a.id));

  // Decision: the All view is dialable only when a filter is active. A real
  // list keeps its existing queue URL; the All view uses the synthetic ad-hoc
  // marker plus the selected market so the queue is built from filters.
  // 'inactive' is a view-only filter for unassigned ineligible owners; it is
  // NEVER a representative id. Only explicit operator ids from the org list
  // may become mode=owner.
  const ownerFilterIsRepresentative =
    !!ownerFilter &&
    ownerFilter !== 'mine' &&
    ownerFilter !== 'unassigned' &&
    ownerFilter !== 'inactive' &&
    operators.some((op) => op.id === ownerFilter);
  const ownerQueueQuery =
    ownerFilter === 'mine'
      ? '&mode=mine'
      : ownerFilterIsRepresentative
        ? `&mode=owner&owner=${encodeURIComponent(ownerFilter)}`
        : '';
  const inactiveOwnerView = ownerFilter === 'inactive';
  const dialerHref = (phase3Allocation || phase3Work)
    ? null
    : inactiveOwnerView
    ? null
    : activeListId
      ? `/dialer/${activeListId}?type=agent${ownerQueueQuery}`
      : selectedMarket && agents.length > 0
        ? `/dialer/${AD_HOC_DIALER_LIST_ID}?type=agent&market=${encodeURIComponent(selectedMarket)}${ownerQueueQuery}`
        : null;

  // Callbacks view adds a "Last Callback" column (most recent missed inbound
  // call) so callers don't have to open each agent to see when they called.
  const isCallbacksView = activeListId === 'agent-callbacks-list';
  const colSpan = isCallbacksView ? 7 : 6;

  return (
    <div class="drawer lg:drawer-open" data-testid="agents-drawer">
      <input id="agents-drawer-toggle" type="checkbox" class="drawer-toggle" />

      {/* Main Content Area */}
      <div class="drawer-content flex flex-col h-[calc(100dvh-6rem)] lg:h-screen">
        {/* Top Tab Bar */}
        <div class="bg-base-100 border-b border-base-300 px-2 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 min-h-[4rem]">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <label
              htmlFor="agents-drawer-toggle"
              class="btn btn-primary btn-sm btn-square drawer-button shrink-0 lg:hidden"
              aria-label="Open agent markets"
              data-testid="drawer-toggle-btn"
            >
              ☰
            </label>
            <div role="tablist" class="tabs tabs-bordered flex-1 min-w-0 overflow-x-auto">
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
          </div>

          {/* Action Buttons */}
          <div class="flex flex-wrap items-center gap-2">
            {dialerHref && agents.length > 0 && (
              <Link href={dialerHref} class="btn btn-success btn-sm">
                📞 Start Dialing
              </Link>
            )}
            {(phase3Allocation || phase3Work) && (
              <>
                <Link href="/work?domain=agent&queue=work_queue" class="btn btn-primary btn-sm">My Work</Link>
                <Link href="/inventory?domain=agent" class="btn btn-ghost btn-sm">Shared Inventory</Link>
              </>
            )}
            {!phase3Allocation && activeListId && activeListClaimedByOther && (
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
          {error && <Alert variant="error" className="mb-4">{error}</Alert>}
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
                <Spinner size="sm" className="absolute right-3 top-3" />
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
                        <span class={`text-xs ml-2 ${usableAgentEmail(agent.email) ? 'text-base-content/60' : 'text-base-content/50 italic'}`}>
                          {agentEmailDisplay(agent.email)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <label class="flex items-center gap-2 text-sm text-base-content/70">
                <span class="whitespace-nowrap">Relationship Owner:</span>
              <select
                class="select select-bordered select-sm min-w-40"
                value={ownerFilter}
                onChange={(e: any) => onOwnerFilterChange?.(e.currentTarget.value)}
                data-testid="agent-owner-filter"
                aria-label="Filter agents by relationship owner"
              >
                <option value="">All Relationship Owners</option>
                <option value="mine">Mine</option>
                <option value="unassigned">Unassigned</option>
                <option value="inactive">Inactive Relationship Owners</option>
                {operators.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.display_name || op.username}
                  </option>
                ))}
              </select>
            </label>

            <label class="flex items-center gap-2 text-sm text-base-content/70">
              <span class="whitespace-nowrap">Relationship:</span>
              <select
                class="select select-bordered select-sm min-w-32"
                value={relationshipFilter}
                onChange={(e: any) => onRelationshipFilterChange?.(e.currentTarget.value)}
                data-testid="agent-relationship-filter"
                aria-label="Filter agents by relationship status"
              >
                <option value="">All</option>
                <option value="Cold">Cold</option>
                <option value="Nurture">Nurture</option>
                <option value="Active">Active</option>
                <option value="Dormant">Dormant</option>
                <option value="Disqualified">Disqualified</option>
              </select>
            </label>

            <label class="flex items-center gap-2 text-sm text-base-content/70">
              <span class="whitespace-nowrap">Acquisition:</span>
              <select
                class="select select-bordered select-sm min-w-36"
                value={acquisitionFilter}
                onChange={(e: any) => onAcquisitionFilterChange?.(e.currentTarget.value)}
                data-testid="agent-acquisition-filter"
                aria-label="Filter agents by acquisition method"
              >
                <option value="">All Sources</option>
                <option value="directory">Directory</option>
                <option value="listing_scrape">Listing Scrape</option>
                <option value="csv_import">CSV Import</option>
                <option value="website_registration">Website Registration</option>
                <option value="referral">Referral</option>
                <option value="inbound">Inbound</option>
                <option value="manual_entry">Manual Entry</option>
                <option value="other">Other</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>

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

          {selectedCount > 0 && (
            <div
              class="flex flex-wrap items-center gap-2 mb-3 p-2 rounded-lg bg-base-100 border border-base-300"
              data-testid="agents-bulk-owner-bar"
            >
              <span class="text-sm font-medium">{selectedCount} selected</span>
              <select
                class="select select-bordered select-sm"
                value=""
                aria-label="Bulk assign relationship owner"
                data-testid="agents-bulk-owner-select"
                onChange={(e: any) => {
                  if (e.currentTarget.value) onBulkAssignOwner?.(e.currentTarget.value);
                }}
              >
                <option value="">Assign owner…</option>
                {operators.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.display_name || op.username}
                  </option>
                ))}
              </select>
              <Button
                variant="neutral"
                outline
                size="sm"
                onClick={() => onBulkAssignOwner?.(null)}
                data-testid="agents-bulk-unassign"
              >
                Unassign
              </Button>
            </div>
          )}

          <DataTable
            framed
            pinRows
            head={
              <>
                <th class="w-8">
                  <input
                    type="checkbox"
                    class="checkbox checkbox-sm"
                    checked={allSelected}
                    aria-label="Select all agents"
                    onChange={(e: any) => onToggleSelectAllAgents?.(e.currentTarget.checked)}
                  />
                </th>
                <th>Full Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Relationship Owner</th>
                {isCallbacksView && <th>Last Callback</th>}
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={colSpan} />
            ) : agents.length === 0 ? (
              <TableEmptyRow colSpan={colSpan} message="No agents found in this list." />
            ) : (
              agents.map((agent) => {
                const owner = ownerDisplay(agent.owner_operator_id, agent.owner_name, operators);
                const isSelected = selectedAgentIds?.has(agent.id) ?? false;
                return (
                <tr
                  key={agent.id}
                  onClick={() => onRowClick(agent)}
                  class="cursor-pointer hover:bg-base-200 transition-colors"
                >
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      class="checkbox checkbox-sm"
                      checked={isSelected}
                      aria-label={`Select ${agent.full_name}`}
                      onChange={(e: any) => onToggleAgentSelect?.(agent.id, e.currentTarget.checked)}
                    />
                  </td>
                  <td class="font-medium">{agent.full_name}</td>
                  <td class={usableAgentEmail(agent.email) ? '' : 'text-base-content/50 italic'}>
                    {agentEmailDisplay(agent.email)}
                  </td>
                  <td>{agent.phone}</td>
                  <td>
                    <Badge variant={getStatusBadgeVariant(agent.connection_status)}>
                      {agent.connection_status}
                    </Badge>
                  </td>
                  <td data-testid={`agent-owner-${agent.id}`}>
                    {owner ? (
                      <span class="inline-flex items-center gap-1.5">
                        <span
                          class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-content text-[10px] font-semibold"
                          aria-hidden="true"
                        >
                          {owner.initials}
                        </span>
                        <span class="text-sm whitespace-nowrap">{owner.name}</span>
                      </span>
                    ) : (
                      <span class="text-xs text-base-content/40">Unassigned</span>
                    )}
                  </td>
                  {isCallbacksView && (
                    <td class="text-sm text-base-content/60 whitespace-nowrap">
                      {agent.last_inbound_call_at
                        ? formatDateTimeShort(agent.last_inbound_call_at)
                        : '-'}
                    </td>
                  )}
                </tr>
                );
              })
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
      <div class="drawer-side z-40 top-16 h-[calc(100dvh-4rem)] lg:top-0 lg:h-full">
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
            <div class="px-2 pt-1 pb-2">
              <CampaignListPicker
                lists={customAgentLists(campaignLists)}
                value={activeListId}
                onSelect={(listId) => onSelectList(listId)}
                onCreate={onCreateList}
                placeholder="Jump to a custom list…"
                testId="agents-custom-list-picker"
              />
            </div>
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
                  onClick={() => selectOrWork('agent-nurture-list', 'relationship_nurture')}
                >
                  🌱 Nurture
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-active-deals-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrWork('agent-active-deals-list', 'relationship_active')}
                >
                  🤝 Active Relationships
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-no-answer-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrWork('agent-no-answer-list', 'no_answer')}
                >
                  🚫 No Answer
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-texted-back-list' ? 'active font-bold' : ''}
                  onClick={() => {
                    window.location.href = '/messages?view=needs_response&kind=agent';
                  }}
                  data-testid="agents-texted-back-nav"
                >
                  💬 Texted Back
                </button>
              </li>
              <li>
                <button
                  type="button"
                class={activeListId === 'agent-callbacks-list' ? 'active font-bold' : ''}
                onClick={() => {
                  if (callbackWorkflowEnabled) {
                    window.location.href = '/calls?view=needs_callback&contact_type=agent';
                  } else {
                    onSelectList('agent-callbacks-list');
                  }
                }}
                >
                  📞 Callbacks
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-call-again-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrWork('agent-call-again-list', 'call_again')}
                >
                  🔁 Call Again
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-facebook-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrInventory('agent-facebook-list')}
                >
                  📘 Facebook
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-referral-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrInventory('agent-referral-list')}
                >
                  🤝 Referral
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'agent-website-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrInventory('agent-website-list')}
                >
                  🌐 Website
                </button>
              </li>
              {/* Directory lists are unconfirmed agents scraped from a
                  directory; they are claimable/dialable but kept out of the
                  confirmed Campaign Lists section. The whole section vanishes
                  when the backend auto-prunes the last emptied directory list. */}
              {directoryAgentLists(campaignLists).length > 0 && (
                <>
                  <li class="menu-title mt-4"><span>Directory</span></li>
                  {directoryAgentLists(campaignLists).map((list) => (
                    <li key={list.id}>
                      <button
                        type="button"
                        class={activeListId === list.id ? 'active font-bold' : ''}
                        onClick={() => selectOrInventory(list.id)}
                      >
                        <span class="flex-1 min-w-0 truncate text-left">{list.name}</span>
                        {list.last_texted_at && (
                          <Badge variant="success" size="xs" className="ml-1 flex-shrink-0">
                            Texted
                          </Badge>
                        )}
                        <ListClaimControls
                          list={list}
                          busyListId={claimBusyListId} hidden={phase3Allocation}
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
                            ✕
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </>
              )}
              {/* Divider */}
              <li class="menu-title mt-4"><span>Campaign Lists</span></li>
              {customAgentLists(campaignLists).map((list) => (
                <li key={list.id}>
                    <button
                      type="button"
                      class={activeListId === list.id ? 'active font-bold' : ''}
                      onClick={() => selectOrInventory(list.id)}
                    >
                      <span class="flex-1 min-w-0 truncate text-left">{list.name}</span>
                      {list.last_texted_at && (
                        <Badge variant="success" size="xs" className="ml-1 flex-shrink-0">
                          Texted
                        </Badge>
                      )}
                      <ListClaimControls
                        list={list}
                        busyListId={claimBusyListId} hidden={phase3Allocation}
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
    </div>
  );
}
