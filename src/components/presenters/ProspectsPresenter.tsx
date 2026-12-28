/**
 * components/presenters/ProspectsPresenter.tsx
 *
 * Presenter component for the IDE-style Prospects layout.
 * Pure UI — receives all data and callbacks as props.
 * Built on the unified ui/ design-system primitives.
 */

import { Link } from 'wouter-preact';
import { useCallbackWorkflowConfig } from '../../hooks/useCallbackWorkflowConfig';
import { usePhase3Config } from '../../hooks/usePhase3Config';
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
} from '../ui';
import { ListClaimControls } from '../common/ListClaimControls';
import { SmsBatchComposer } from '../common/SmsBatchComposer';
import { SourceProspectsModal, type SourceProspectsModalProps } from './SourceProspectsModal';
import { formatDateTimeShort, formatPrice } from '../../lib/format';
import { FACEBOOK_NO_ANSWER_LIST_ID } from '../../api/client';
import { AD_HOC_DIALER_LIST_ID } from '../../lib/campaignLists';
import type { Lead, Market, SmsBatchRecipient, SmsBatchResult, SmsTemplateKey } from '../../lib/types';

interface CampaignList {
  id: string;
  name: string;
  /** Buyer list (migration 037): the dialer offers "Qualify to Buyer". */
  is_buyer_list?: boolean;
  created_at: string;
  claimed_by_user_id?: string | null;
  claimed_by_name?: string | null;
  claimed_at?: string | null;
  /** Stamped by the backend when the list is batch-texted (the "Texted" tag). */
  last_texted_at?: string | null;
}

/** Mirrors backend db/system_lists.py — these render above the divider. */
const PROSPECT_SYSTEM_LIST_IDS = new Set([
  'prospect-nurture-list',
  'prospect-no-answer-list',
  'prospect-texted-back-list',
  'prospect-callbacks-list',
  'prospect-callbacks-unknown-list',
  'prospect-call-again-list',
  'prospect-facebook-list',
  'prospect-facebook-no-answer-list',
]);

interface ProspectLead {
  id: string;
  address: string;
  listed_price: number | null;
  owner_name: string | null;
  owner_phone: string | null;
  lead_source: string | null;
  kanban_stage: string;
  list_id: string | null;
  assigned_representative_id?: string | null;
  assigned_representative_name?: string | null;
  acquisition_method?: string | null;
  acquisition_source?: string | null;
  /** Durable buyer-source intent (survives list moves; migration 067). */
  buyer_intent?: boolean;
  created_at: string;
  // Derived from call_logs on the backend (GET /api/leads): the most recent
  // inbound call — shown in the "Last Callback" column on the Callbacks list.
  last_inbound_call_at?: string | null;
}

interface ProspectsPresenterProps {
  campaignLists: CampaignList[];
  activeListId: string | null;
  markets: Market[];
  selectedMarket: string | null;
  onMarketChange: (market: string | null) => void;
  showMarketFilter: boolean;
  representativeFilter?: string;
  setRepresentativeFilter?: (value: string) => void;
  acquisitionFilter?: string;
  setAcquisitionFilter?: (value: string) => void;
  operators?: Array<{ id: string; display_name?: string | null; username?: string }>;
  leads: ProspectLead[];
  openTabs: CampaignList[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  isLoading: boolean;
  /** Data-load failure surfaced from useProspects (PR 4 §8.3). */
  error?: string | null;
  onSelectList: (listId: string | null) => void;
  onCloseTab: (listId: string) => void;
  onPageChange: (page: number) => void;
  onRowClick: (id: string) => void;
  onDeleteLead: (id: string) => void;
  // Prospect search bar (debounced autocomplete over all leads)
  leadSearch: string;
  onLeadSearchChange: (value: string) => void;
  leadResults: Lead[];
  leadSearching: boolean;
  showLeadDropdown: boolean;
  onShowLeadDropdown: (show: boolean) => void;
  onSearchSelectLead: (lead: Lead) => void;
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
  // Batch text (every open list gets the Batch Text button; No-Answer
  // lists show it INSTEAD of the dial button)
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
  /** "Source Prospects" modal prop-bag from useSourceProspects (optional so
   *  the presenter remains usable in pure-button tests). */
  sourcing?: SourceProspectsModalProps;
  /** Read-only demo account: hide sourcing + batch text actions. */
  isDemo?: boolean;
}

export function ProspectsPresenter({
  campaignLists,
  activeListId,
  markets,
  selectedMarket,
  onMarketChange,
  showMarketFilter,
  representativeFilter = '',
  setRepresentativeFilter,
  acquisitionFilter = '',
  setAcquisitionFilter,
  operators = [],
  leads,
  openTabs,
  totalCount,
  currentPage,
  totalPages,
  isLoading,
  error,
  onSelectList,
  onCloseTab,
  onPageChange,
  onRowClick,
  onDeleteLead,
  leadSearch,
  onLeadSearchChange,
  leadResults,
  leadSearching,
  showLeadDropdown,
  onShowLeadDropdown,
  onSearchSelectLead,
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
  sourcing,
  isDemo = false,
}: ProspectsPresenterProps) {
  const callbackWorkflow = useCallbackWorkflowConfig();
  const callbackWorkflowEnabled = callbackWorkflow?.enabled === true;
  const { allocationEnabled: phase3Allocation, workQueuesEnabled: phase3Work } = usePhase3Config();
  const selectOrWork = (legacyListId: string, queueKey: string) => {
    if (phase3Work) {
      window.location.href = `/work?domain=lead&queue=${queueKey}`;
    } else {
      onSelectList(legacyListId);
    }
  };
  const selectOrInventory = (listId: string) => {
    if (phase3Allocation) {
      window.location.href = `/inventory?domain=lead&campaign=${encodeURIComponent(listId)}`;
    } else {
      onSelectList(listId);
    }
  };
  // The power dialer is exclusive to the claiming caller: block launching
  // into a list another caller has claimed.
  const activeList = campaignLists.find((l) => l.id === activeListId) ?? null;
  const activeListClaimedByOther =
    !!activeList?.claimed_by_user_id && !isClaimedByMe(activeList.claimed_by_user_id);

  // Decision: the All view is dialable only with a market filter. The queue is
  // scoped by the persisted lead city/state, not by list membership, so it
  // includes prospects already sitting in Nurture/Call Again/etc.
  const adHocDialerHref =
    (phase3Allocation || phase3Work)
      ? null
      : !activeListId && selectedMarket && leads.length > 0
        ? `/dialer/${AD_HOC_DIALER_LIST_ID}?market=${encodeURIComponent(selectedMarket)}`
        : null;

  // Callbacks views add a "Last Callback" column (most recent missed inbound
  // call) so callers don't have to open each lead to see when they called.
  // The unknown-caller queue is a callbacks surface too.
  const isCallbacksView =
    activeListId === 'prospect-callbacks-list' ||
    activeListId === 'prospect-callbacks-unknown-list';
  const colSpan = isCallbacksView ? 9 : 8;

  return (
    <div class="drawer lg:drawer-open" data-testid="prospects-drawer">
      <input id="prospects-drawer-toggle" type="checkbox" class="drawer-toggle" />

      {/* Main Content Area */}
      <div class="drawer-content flex flex-col h-[calc(100dvh-6rem)] lg:h-screen">
        {/* Top Tab Bar */}
        <div class="bg-base-100 border-b border-base-300 px-2 sm:px-4 flex flex-wrap items-center justify-between gap-2 min-h-[4rem]">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <label
              htmlFor="prospects-drawer-toggle"
              class="btn btn-primary btn-sm btn-square drawer-button shrink-0 lg:hidden"
              aria-label="Open prospect lists"
              data-testid="drawer-toggle-btn"
            >
              ☰
            </label>
            <div role="tablist" class="tabs tabs-bordered flex-1 min-w-0 overflow-x-auto">
              {openTabs.length === 0 && (
                <span class="hidden sm:inline px-4 py-2 text-sm text-base-content/40">Select a campaign list to begin</span>
              )}
              {openTabs.map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  class={`tab ${activeListId === tab.id ? 'tab-active font-bold' : ''}`}
                  onClick={() => selectOrInventory(tab.id)}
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
          <div class="flex flex-wrap items-center gap-2 sm:flex-shrink-0 sm:ml-2">
            {/* Batch text is available on every open list: the No-Answer
                list blasts it instead of dialing, and campaign lists (e.g.
                a freshly CSV-imported Propwire/DealMachine list) can text
                all numbers on the list. */}
            {activeListId && leads.length > 0 && (!activeListClaimedByOther || phase3Allocation) && !isDemo && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsBatchTextOpen(true)}
                data-testid="batch-text-button"
              >
                💬 Batch Text
              </Button>
            )}
            {/* Concurrent dialing uses backend contact-level reservations, so
                another rep's informational list claim never blocks dialing. */}
            {activeListId && leads.length > 0 && !isBatchTextList && !(phase3Allocation || phase3Work) && (
              <Link
                href={`/dialer/${activeListId}${activeList?.is_buyer_list ? '?type=buyer' : ''}`}
                class="btn btn-success btn-sm"
              >
                📞 Start Dialing
              </Link>
            )}
            {(phase3Allocation || phase3Work) && (
              <>
                <Link href="/work?domain=lead&queue=work_queue" class="btn btn-primary btn-sm">My Work</Link>
                <Link href="/inventory?domain=lead" class="btn btn-ghost btn-sm">Shared Inventory</Link>
              </>
            )}
            {!phase3Allocation && activeListId && activeListClaimedByOther && (
              <span class="text-xs text-warning px-2">
                Claimed by {activeList?.claimed_by_name || 'another caller'}
              </span>
            )}
            {/* The import + sourcing surfaces live on the All Prospects view
                (no list selected), not next to an open campaign list. */}
            {!activeListId && (
              <>
                {adHocDialerHref && (
                  <Link href={adHocDialerHref} class="btn btn-success btn-sm">
                    📞 Start Dialing
                  </Link>
                )}
                <Link href="/import" class="btn btn-secondary btn-sm">
                  Import CSV
                </Link>
                {sourcing && !isDemo && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={sourcing.onOpen}
                    data-testid="source-prospects-button"
                  >
                    ✨ Source Prospects
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Data Grid */}
        <div class="flex-1 overflow-auto p-4 bg-base-200">
          {error && <Alert variant="error" className="mb-4">{error}</Alert>}
          {/* Prospect Search Bar with debounced autocomplete — mirrors the
              Agents page search and searches across ALL prospects, not just
              the open list. Selecting a result opens that lead's detail page. */}
          <div class="flex flex-wrap items-start gap-3 mb-4">
            <div class="relative w-full max-w-md" data-testid="prospect-search-bar">
              <TextInput
                type="text"
                placeholder="🔍 Search prospects by name or address..."
                value={leadSearch}
                onInput={(e: any) => onLeadSearchChange(e.currentTarget.value)}
                onFocus={() => {
                  if (leadResults.length > 0) onShowLeadDropdown(true);
                }}
                onBlur={() => {
                  setTimeout(() => onShowLeadDropdown(false), 200);
                }}
                data-testid="prospect-search-input"
              />
              {leadSearching && (
                <Spinner size="sm" className="absolute right-3 top-3" />
              )}
              {showLeadDropdown && leadResults.length > 0 && (
                <ul
                  class="menu bg-base-100 rounded-box mt-1 max-h-60 overflow-y-auto absolute w-full z-30 shadow-lg border border-base-300"
                  data-testid="prospect-search-dropdown"
                >
                  {leadResults.map((lead) => (
                    <li key={lead.id}>
                      <button
                        type="button"
                        class="text-left"
                        onMouseDown={() => onSearchSelectLead(lead)}
                      >
                        {lead.address}
                        <span class="text-xs text-base-content/60 ml-2">
                          {lead.owner_name || 'No owner'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {showMarketFilter && (
              <label class="flex items-center gap-2 text-sm text-base-content/70 mt-1">
                <span class="whitespace-nowrap">Market:</span>
                <select
                  class="select select-bordered select-sm min-w-44"
                  value={selectedMarket ?? ''}
                  onChange={(e: any) => onMarketChange(e.currentTarget.value || null)}
                  data-testid="prospect-market-filter"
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

            <label class="flex items-center gap-2 text-sm text-base-content/70 mt-1">
              <span class="whitespace-nowrap">Assigned Representative:</span>
              <select
                class="select select-bordered select-sm min-w-40"
                value={representativeFilter}
                onChange={(e: any) => setRepresentativeFilter?.(e.currentTarget.value)}
                data-testid="prospect-representative-filter"
                aria-label="Filter prospects by assigned representative"
              >
                <option value="">All</option>
                <option value="mine">Mine</option>
                <option value="unassigned">Unassigned</option>
                <option value="inactive">Inactive Representatives</option>
                {operators.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.display_name || op.username}
                  </option>
                ))}
              </select>
            </label>

            <label class="flex items-center gap-2 text-sm text-base-content/70 mt-1">
              <span class="whitespace-nowrap">Acquisition:</span>
              <select
                class="select select-bordered select-sm min-w-36"
                value={acquisitionFilter}
                onChange={(e: any) => setAcquisitionFilter?.(e.currentTarget.value)}
                data-testid="prospect-acquisition-filter"
              >
                <option value="">All Sources</option>
                <option value="listing_scrape">Listing Scrape</option>
                <option value="directory_scrape">Directory Scrape</option>
                <option value="csv_import">CSV Import</option>
                <option value="website_registration">Website Registration</option>
                <option value="referral">Referral</option>
                <option value="inbound">Inbound</option>
                <option value="manual_entry">Manual Entry</option>
                <option value="other">Other</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
          </div>

          <DataTable
            framed
            pinRows
            head={
              <>
                <th>Address</th>
                <th>Property Owner</th>
                <th>Assigned Representative</th>
                <th>List Price</th>
                <th>Source</th>
                <th>Stage</th>
                <th>Created</th>
                {isCallbacksView && <th>Last Callback</th>}
                <th>Actions</th>
              </>
            }
          >
            {isLoading ? (
              <TableLoadingRow colSpan={colSpan} />
            ) : leads.length === 0 ? (
              <TableEmptyRow colSpan={colSpan} message="No leads found in this list." />
            ) : (
              leads.map((lead) => (
                <tr
                  key={lead.id}
                  onClick={() => onRowClick(lead.id)}
                  class="cursor-pointer hover:bg-base-200 transition-colors"
                >
                  <td class="font-medium">{lead.address}</td>
                  <td data-testid={`prospect-property-owner-${lead.id}`}>{lead.owner_name || 'N/A'}</td>
                  <td data-testid={`prospect-assigned-rep-${lead.id}`}>
                    {lead.assigned_representative_name || (
                      <span class="text-base-content/50">Unassigned</span>
                    )}
                  </td>
                  <td>{lead.listed_price != null ? formatPrice(lead.listed_price) : '-'}</td>
                  <td>{lead.lead_source || '-'}</td>
                  <td>
                    <Badge variant="ghost">{lead.kanban_stage}</Badge>
                  </td>
                  <td class="text-sm text-base-content/60">
                    {new Date(lead.created_at).toLocaleDateString()}
                  </td>
                  {isCallbacksView && (
                    <td class="text-sm text-base-content/60 whitespace-nowrap">
                      {lead.last_inbound_call_at
                        ? formatDateTimeShort(lead.last_inbound_call_at)
                        : '-'}
                    </td>
                  )}
                  <td>
                    <Button
                      variant="error"
                      size="xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteLead(lead.id);
                      }}
                    >
                      Trash
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </DataTable>

          {/* Row Count Footer */}
          <div class="flex items-center justify-between mt-4 px-1">
            <div class="text-sm text-base-content/50">
              Total: {totalCount} lead{totalCount !== 1 ? 's' : ''}
            </div>
            <Pagination
              page={currentPage}
              totalPages={totalPages}
              onPageChange={onPageChange}
            />
          </div>
        </div>
      </div>

      {/* Left Sidebar — Prospect Lists */}
      <div class="drawer-side z-40 top-16 h-[calc(100dvh-4rem)] lg:top-0 lg:h-full">
        <label htmlFor="prospects-drawer-toggle" aria-label="close sidebar" class="drawer-overlay"></label>
        <aside class="w-80 bg-base-100 border-r border-base-300 min-h-full flex flex-col">
          <div class="p-4 border-b border-base-300">
            <h2 class="font-bold text-xl">Prospect Lists</h2>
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
                  🏢 All Prospects
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-nurture-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrWork('prospect-nurture-list', 'parked')}
                >
                  🌱 Nurture
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-no-answer-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrWork('prospect-no-answer-list', 'no_answer')}
                >
                  🚫 No Answer
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-texted-back-list' ? 'active font-bold' : ''}
                  onClick={() => {
                    window.location.href = '/messages?view=needs_response&kind=prospect';
                  }}
                  data-testid="prospects-texted-back-nav"
                >
                  💬 Texted Back
                </button>
              </li>
              <li>
                <button
                  type="button"
                class={activeListId === 'prospect-callbacks-list' ? 'active font-bold' : ''}
                onClick={() => {
                  if (callbackWorkflowEnabled) {
                    window.location.href = '/calls?view=needs_callback&contact_type=lead';
                  } else {
                    onSelectList('prospect-callbacks-list');
                  }
                }}
                >
                  📞 Callbacks
                </button>
              </li>
              {/* Missed inbound calls from numbers with no CRM match. Hardcoded
                  directly under Callbacks so the queue is always reachable,
                  even before it has any members. */}
              <li>
                <button
                  type="button"
                class={activeListId === 'prospect-callbacks-unknown-list' ? 'active font-bold' : ''}
                onClick={() => {
                  if (callbackWorkflowEnabled) {
                    window.location.href = '/calls?view=needs_callback&contact_type=unknown';
                  } else {
                    onSelectList('prospect-callbacks-unknown-list');
                  }
                }}
                data-testid="callbacks-unknown-nav"
                >
                  📞 Callbacks Unknown
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-call-again-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrWork('prospect-call-again-list', 'call_again')}
                >
                  🔁 Call Again
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-facebook-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrInventory('prospect-facebook-list')}
                >
                  📘 Facebook Inbound
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class={activeListId === 'prospect-facebook-no-answer-list' ? 'active font-bold' : ''}
                  onClick={() => selectOrWork('prospect-facebook-no-answer-list', 'no_answer')}
                >
                  📘 Facebook: No Answer
                </button>
              </li>

              {/* Divider */}
              <li class="menu-title mt-4"><span>Campaign Lists</span></li>
              {campaignLists
                .filter((list) => !PROSPECT_SYSTEM_LIST_IDS.has(list.id))
                .map((list) => (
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

      {/* Batch text modal — prefilled for the active No-Answer list. */}
      {!isDemo && (
        <SmsBatchComposer
          open={isBatchTextOpen}
          onClose={() => setIsBatchTextOpen(false)}
          busy={batchTextSending}
          error={batchTextError}
          prefill={{
            audience: 'prospect',
            listId: activeListId ?? undefined,
            // Facebook/Meta no-answer leads get the ad-lead follow-up. Buyer
            // lists (or a system queue whose current page is entirely buyer
            // leads) get buyer copy; everything else keeps the homeowner offer.
            templateKey:
              activeListId === FACEBOOK_NO_ANSWER_LIST_ID
                ? 'meta_lead_no_pickup'
                : activeList?.is_buyer_list ||
                    (leads.length > 0 && leads.every((lead) => lead.buyer_intent === true))
                  ? 'buyer_outreach'
                  : 'homeowner_offer',
          }}
          onSend={onBatchText}
        />
      )}

      {/* Source Prospects modal — owned state lives in useSourceProspects. */}
      {sourcing && !isDemo && <SourceProspectsModal {...sourcing} />}
    </div>
  );
}
