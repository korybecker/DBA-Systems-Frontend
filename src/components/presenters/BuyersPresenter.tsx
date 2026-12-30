/**
 * frontend/src/components/presenters/BuyersPresenter.tsx
 *
 * Presenter for the Buyers dialer page (/buyers). Pure UI — every prop comes
 * from hooks/useBuyers.ts.
 *
 * Mirrors the Agents/Prospects IDE-style list layout: All Buyers + the seeded
 * buyer system queues (Active Relationships, Nurture, No Answer, Call Again, Texted
 * Back, Callbacks), operator-created BUYER lists, the market filter (which
 * scopes the No Answer min-count floor server-side), and the power-dialer
 * launch. Blast History lives on a separate page tab so the dialing surface
 * stays uncluttered; its table is the approval queue where an admin approves
 * or cancels the blast queued by a signed contract (nothing is emailed
 * automatically). The admin buyer editor and batch-text composer stay here.
 */

import { useState } from 'preact/hooks';
import { useCallbackWorkflowConfig } from '../../hooks/useCallbackWorkflowConfig';
import { usePhase3Config } from '../../hooks/usePhase3Config';
import { Link } from 'wouter-preact';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  FormField,
  Modal,
  PageHeader,
  Pagination,
  SelectInput,
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
} from '../ui';
import { SmsBatchComposer } from '../common/SmsBatchComposer';
import { FacebookIcon } from '../common/FacebookIcon';
import { CampaignListPicker } from '../common/CampaignListPicker';
import { BlastApprovalModal } from './BlastApprovalModal';
import { ListClaimControls } from '../common/ListClaimControls';
import { BuyerDetailsModal } from './BuyerDetailsModal';
import { FollowUpModal } from './FollowUpModal';
import type { Buyer, BuyerPayload } from '../../lib/types';
import { customBuyerLists, AD_HOC_DIALER_LIST_ID } from '../../lib/campaignLists';
import {
  BUYER_INTEL_SORT_OPTIONS,
  BUYER_INVESTMENT_STRATEGIES,
  BUYER_FUNDING_METHODS,
  BUYER_PURCHASING_AVAILABILITIES,
  BUYER_QUALIFICATION_STATUSES,
  BUYER_SOURCES,
  BUYER_SYSTEM_LISTS,
  BUYER_TYPES,
  buyerFundingMethodLabel,
  buyerIntelligenceHighlights,
  buyerInvestmentStrategyLabel,
  buyerProviderLabel,
  buyerPurchasingAvailability,
  buyerPurchasingAvailabilityLabel,
  buyerQualificationStatus,
  buyerQualificationStatusBadgeVariant,
  buyerQualificationStatusLabel,
  buyerSourceLabel,
  latestBuyerIntelligence,
  type BuyerAvailabilityFilter,
  type BuyerFundingFilter,
  type BuyerIntelSortOption,
  type BuyerQualificationFilter,
  type BuyerSourceFilter,
  type BuyerStrategyFilter,
  type BuyerTypeFilter,
  type UseBuyersResult,
} from '../../hooks/useBuyers';
import type { OrgOperator } from '../../api/client';
import { formatBuyerMarket, formatDateTime, formatDateTimeShort } from '../../lib/format';
import { US_STATES } from '../../lib/geography';

const SOURCE_BADGE_VARIANT: Record<Buyer['source'], 'success' | 'primary' | 'neutral' | 'info'> = {
  manual: 'neutral',
  public_form: 'success',
  dialer: 'primary',
  facebook: 'info',
  import: 'neutral',
};

// Defensive XSS guard for the Facebook profile href (only http(s) links).
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

interface MarketRowState {
  city: string;
  state: string;
  entireState: boolean;
}

interface BuyerFormProps {
  buyer: Buyer | null;
  isSaving: boolean;
  saveError: string | null;
  onSave: (payload: BuyerPayload) => Promise<void>;
  onClose: () => void;
}

function BuyerForm({ buyer, isSaving, saveError, onSave, onClose }: BuyerFormProps) {
  const [fullName, setFullName] = useState(buyer?.full_name ?? '');
  const [phone, setPhone] = useState(buyer?.phone ?? '');
  const [email, setEmail] = useState(buyer?.email ?? '');
  const [buyerType, setBuyerType] = useState<'buyer' | 'developer'>(
    buyer?.buyer_type ?? 'buyer',
  );
  const [isNationwide, setIsNationwide] = useState(buyer?.is_nationwide ?? false);
  const [facebookUrl, setFacebookUrl] = useState(buyer?.facebook_url ?? '');
  const [mailingAddress, setMailingAddress] = useState(buyer?.mailing_address ?? '');
  const [mailingCity, setMailingCity] = useState(buyer?.mailing_city ?? '');
  const [mailingState, setMailingState] = useState(buyer?.mailing_state ?? '');
  const [mailingZip, setMailingZip] = useState(buyer?.mailing_zip ?? '');
  const [markets, setMarkets] = useState<MarketRowState[]>(
    buyer && buyer.markets.length > 0
      ? buyer.markets.map((m) => ({
          city: m.city ?? '',
          state: m.state,
          entireState: !m.city,
        }))
      : [{ city: '', state: 'TN', entireState: false }],
  );
  const [formError, setFormError] = useState<string | null>(null);

  const updateMarket = (index: number, patch: Partial<MarketRowState>) => {
    setMarkets((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const addMarket = () => {
    setMarkets((prev) => [...prev, { city: '', state: 'TN', entireState: false }]);
  };

  const removeMarket = (index: number) => {
    setMarkets((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    const cleanMarkets = markets
      .filter((m) => m.state.trim())
      .map((m) => ({
        city: m.entireState ? null : (m.city.trim() || null),
        state: m.state.trim().toUpperCase(),
      }));
    if (!fullName.trim() || !phone.trim()) {
      setFormError('Name and phone are required.');
      return;
    }
    setFormError(null);
    await onSave({
      full_name: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || null,
      buyer_type: buyerType,
      is_nationwide: isNationwide,
      markets: isNationwide ? [] : cleanMarkets,
      mailing_address: mailingAddress.trim() || null,
      mailing_city: mailingCity.trim() || null,
      mailing_state: mailingState.trim() || null,
      mailing_zip: mailingZip.trim() || null,
      facebook_url: facebookUrl.trim() || null,
    });
  };

  return (
    <form onSubmit={handleSubmit} class="space-y-3">
      {saveError && <Alert variant="error">{saveError}</Alert>}
      {formError && <Alert variant="error">{formError}</Alert>}

      <FormField label="Full name">
        <TextInput value={fullName} onInput={(e: any) => setFullName(e.target.value)} placeholder="John Buyer" required />
      </FormField>

      <div class="grid grid-cols-2 gap-3">
        <FormField label="Phone">
          <TextInput value={phone} onInput={(e: any) => setPhone(e.target.value)} placeholder="(615) 555-0123" required />
        </FormField>
        <FormField label="Email" hint="Optional">
          <TextInput type="email" value={email} onInput={(e: any) => setEmail(e.target.value)} placeholder="buyer@example.com" />
        </FormField>
      </div>

      <FormField label="Buyer type">
        <SelectInput value={buyerType} onChange={(e: any) => setBuyerType(e.target.value)}>
          <option value="buyer">Buyer</option>
          <option value="developer">Developer</option>
        </SelectInput>
      </FormField>

      <FormField
        label="Mailing address"
        hint="Stored separately from investment markets and never used to classify where the buyer invests."
      >
        <div class="grid grid-cols-2 gap-2">
          <TextInput
            value={mailingAddress}
            onInput={(e: any) => setMailingAddress(e.target.value)}
            placeholder="Street address"
            data-testid="buyer-mailing-address-input"
          />
          <TextInput
            value={mailingCity}
            onInput={(e: any) => setMailingCity(e.target.value)}
            placeholder="City"
            data-testid="buyer-mailing-city-input"
          />
          <SelectInput
            value={mailingState}
            onChange={(e: any) => setMailingState(e.target.value)}
            data-testid="buyer-mailing-state-input"
          >
            <option value="">State</option>
            {US_STATES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </SelectInput>
          <TextInput
            value={mailingZip}
            onInput={(e: any) => setMailingZip(e.target.value)}
            placeholder="ZIP"
            data-testid="buyer-mailing-zip-input"
          />
        </div>
      </FormField>

      <FormField
        label="Facebook URL"
        hint="Optional — a buyer with a profile link is tagged as a Facebook source."
      >
        <TextInput
          type="url"
          value={facebookUrl}
          onInput={(e: any) => setFacebookUrl(e.target.value)}
          placeholder="https://facebook.com/john.buyer"
          data-testid="buyer-facebook-url-input"
        />
      </FormField>

      <label class="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          class="checkbox checkbox-sm"
          checked={isNationwide}
          onChange={(e: any) => setIsNationwide(e.target.checked)}
        />
        Nationwide — receives every blast regardless of market
      </label>

      <FormField
        label="Markets"
        hint={
          isNationwide
            ? 'Nationwide buyers cover every market; the picker is disabled.'
            : "Confirmed investment markets. A buyer can have several; 'All' covers every city in that state. Leave empty to keep the buyer unclassified."
        }
      >
        <div class="space-y-2">
          {markets.map((market, index) => (
            <div key={index} class="grid grid-cols-[1fr_6rem_auto] gap-2 items-center">
              <TextInput
                value={market.city}
                disabled={isNationwide || market.entireState}
                onInput={(e: any) => updateMarket(index, { city: e.target.value })}
                placeholder={market.entireState ? 'Entire state' : 'City (e.g. Nashville)'}
              />
              <SelectInput
                value={market.state}
                disabled={isNationwide}
                onChange={(e: any) => updateMarket(index, { state: e.target.value })}
              >
                {US_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </SelectInput>
              <div class="flex items-center gap-1">
                <label class="flex items-center gap-1 text-xs text-base-content/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={market.entireState}
                    disabled={isNationwide}
                    onChange={(e: any) => updateMarket(index, { entireState: e.target.checked })}
                    class="checkbox checkbox-xs"
                  />
                  All
                </label>
                {markets.length > 1 && (
                  <Button size="xs" variant="ghost" disabled={isNationwide} onClick={() => removeMarket(index)}>
                    ✕
                  </Button>
                )}
              </div>
            </div>
          ))}
          <Button size="sm" variant="secondary" outline disabled={isNationwide} onClick={addMarket}>
            + Add Market
          </Button>
        </div>
      </FormField>

      <div class="modal-action">
        <Button variant="ghost" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" loading={isSaving}>
          {buyer ? 'Save Changes' : 'Add Buyer'}
        </Button>
      </div>
    </form>
  );
}

const BLAST_STATUS_BADGE: Record<string, 'info' | 'success' | 'error' | 'warning' | 'neutral'> = {
  awaiting_approval: 'warning',
  pending: 'info',
  in_progress: 'info',
  completed: 'success',
  failed: 'error',
  cancelled: 'neutral',
};

export interface BuyersPresenterProps extends UseBuyersResult {
  /** Buyer CRUD, list deletion, markets editing, and batch text remain admin-only. */
  isAdmin: boolean;
  /** Phase 5D.3 marketing preparation capability (defaults to admin). */
  canPrepareMarketing?: boolean;
  /** Phase 5D.3 explicit marketing approval capability (defaults to admin). */
  canApproveMarketing?: boolean;
  /**
   * Buyer-scoped operators may edit approved buyer relationship fields via
   * the details modal (defaults to the admin flag for legacy callers).
   */
  canEditProfile?: boolean;
  /** Organization operators for the follow-up assignee picker (optional). */
  orgOperators?: OrgOperator[];
  /** Viewing operator id — default assignee for new follow-ups. */
  currentOperatorId?: string | null;
  /** Phase 5A unified contact timeline render slot (wired by container). */
  renderTimeline?: (buyerId: string) => import('preact').ComponentChildren;
}

export function BuyersPresenter({
  isAdmin,
  canPrepareMarketing = isAdmin,
  canApproveMarketing = isAdmin,
  canEditProfile = isAdmin,
  orgOperators = [],
  currentOperatorId = null,
  renderTimeline,
  activeTab,
  setActiveTab,
  list,
  search,
  setSearch,
  typeFilter,
  setTypeFilter,
  sourceFilter,
  setSourceFilter,
  marketFilter,
  setMarketFilter,
  qualificationFilter,
  setQualificationFilter,
  relationshipFilter = 'all',
  setRelationshipFilter,
  acquisitionFilter = 'all',
  setAcquisitionFilter,
  availabilityFilter,
  setAvailabilityFilter,
  strategyFilter,
  setStrategyFilter,
  fundingFilter,
  setFundingFilter,
  representativeFilter,
  setRepresentativeFilter,
  representatives,
  selectedBuyerIds,
  toggleBuyerSelection,
  toggleSelectAllBuyers,
  bulkAssignOwner,
  updateBuyerRelationship,
  recordBuyerMeaningfulInteraction,
  minTransactions,
  setMinTransactions,
  maxTransactions,
  setMaxTransactions,
  minPropertiesOwned,
  setMinPropertiesOwned,
  maxPropertiesOwned,
  setMaxPropertiesOwned,
  minAvgSalePrice,
  setMinAvgSalePrice,
  maxAvgSalePrice,
  setMaxAvgSalePrice,
  intelSort,
  setIntelSort,
  hasActiveFilters,
  clearFilters,
  isDetailsOpen,
  detailsBuyer,
  openDetailsModal,
  closeDetailsModal,
  saveBuyerDetails,
  detailsEvents,
  detailsEventsLoading,
  buyerFollowUpError,
  isBuyerFollowUpOpen,
  buyerFollowUpTargetId,
  buyerFollowUpEditingEvent,
  buyerFollowUpInitialDate,
  buyerFollowUpInitialTime,
  buyerFollowUpInitialNotes,
  openScheduleBuyerFollowUp,
  openRescheduleBuyerFollowUp,
  closeBuyerFollowUpModal,
  scheduleBuyerFollowUp,
  setBuyerFollowUpStatus,
  deleteBuyerFollowUp,
  stopBuyerRecurringFollowUp,
  openEditModal,
  loadCallLogs,
  createRecordingAudioUrl,
  isEditorOpen,
  editingBuyer,
  openCreateModal,
  closeEditor,
  saveBuyer,
  isSaving,
  saveError,
  deleteBuyer,
  busyBuyerId,
  blasts,
  blastPage,
  blastPages,
  blastLoading,
  blastError,
  goToBlastPage,
  resendBlast,
  resendingBlastId,
  approveBlast,
  previewBlast,
  approvingBlastId,
  cancelBlast,
  cancellingBlastId,
  blastNotice,
  blastActionError,
  isBlastPreviewOpen,
  blastPreview,
  blastPreviewLoading,
  blastPreviewError,
  closeBlastPreview,
  saveBlastDistribution,
  savingBlastDistribution,
  confirmApproveBlast,
  confirmingBlastApproval,
  markets,
  isBatchTextOpen,
  setIsBatchTextOpen,
  batchTextSending,
  batchTextError,
  onBatchText,
}: BuyersPresenterProps) {
  const callbackWorkflow = useCallbackWorkflowConfig();
  const callbackWorkflowEnabled = callbackWorkflow?.enabled === true;
  const { allocationEnabled: phase3Allocation, workQueuesEnabled: phase3Work } = usePhase3Config();
  const selectOrWork = (legacyListId: string, queueKey: string) => {
    if (phase3Work) {
      window.location.href = `/work?domain=buyer&queue=${queueKey}`;
    } else {
      onSelectList(legacyListId);
    }
  };
  const selectOrInventory = (listId: string) => {
    if (phase3Allocation) {
      window.location.href = `/inventory?domain=buyer&campaign=${encodeURIComponent(listId)}`;
    } else {
      onSelectList(listId);
    }
  };
  const {
    campaignLists,
    openTabs,
    activeListId,
    currentPage,
    totalPages,
    totalCount,
    isLoading,
    items: buyers,
    isSystemView,
    pageError,
    listsError,
    onSelectList,
    onCloseTab,
    onCreateList,
    onPageChange,
    canClaimHere,
    claimBusyListId,
    claimError,
    onClearClaimError,
    onClaimList,
    onUnclaimList,
    isClaimedByMe,
    canAdminRelease,
    canDeleteLists,
    onDeleteList,
    listDeleteError,
    onClearListDeleteError,
  } = list;

  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // The power dialer is exclusive to the claiming caller: block launching
  // into a custom list another caller has claimed.
  const activeList = campaignLists.find((l) => l.id === activeListId) ?? null;
  const activeListClaimedByOther =
    !!activeList?.claimed_by_user_id && !isClaimedByMe(activeList.claimed_by_user_id);
  // Claims remain informational; concurrent dialing uses contact reservations.
  const selectedCount = selectedBuyerIds?.size ?? 0;
  const allSelected = buyers.length > 0 && buyers.every((b) => selectedBuyerIds?.has(b.id));
  const ownerFor = (buyer: Buyer) => {
    const ownerId = buyer.owner_operator_id ?? buyer.assigned_representative_id;
    if (!ownerId) return null;
    const rep = representatives.find((r) => r.id === ownerId);
    const name = buyer.owner_name || buyer.assigned_representative_name || rep?.display_name || rep?.username || 'Representative';
    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?';
    return { name, initials };
  };

  // No Answer adds an attempt-count column; the market filter is the queue
  // scope (floor is computed server-side inside that market).
  const isNoAnswerView = activeListId === 'buyer-no-answer-list';
  // Checkbox, Full Name, Phone, Email, Qualification, Investor Intel, Markets,
  // Source, Owner, Last Contacted, actions (+ No Answer attempt count).
  const colSpan = 11 + (isNoAnswerView ? 1 : 0);

  // A real list keeps its existing queue URL. The All view becomes dialable
  // only once at least one server-side filter is active (decision: no
  // unfiltered all-buyer queue), and all filters are carried into the queue so
  // it matches the visible rows.
  const adHocParams = new URLSearchParams();
  if (search.trim()) adHocParams.set('search', search.trim());
  if (typeFilter !== 'all') adHocParams.set('buyer_type', typeFilter);
  if (sourceFilter !== 'all') adHocParams.set('source', sourceFilter);
  if (marketFilter) adHocParams.set('market', marketFilter);
  if (qualificationFilter !== 'all') adHocParams.set('qualification_status', qualificationFilter);
  if (relationshipFilter !== 'all') adHocParams.set('relationship_status', relationshipFilter);
  if (acquisitionFilter !== 'all') adHocParams.set('acquisition_method', acquisitionFilter);
  if (availabilityFilter !== 'all') adHocParams.set('purchasing_availability', availabilityFilter);
  if (strategyFilter !== 'all') adHocParams.set('investment_strategy', strategyFilter);
  if (fundingFilter !== 'all') adHocParams.set('funding_method', fundingFilter);
  const adHocOwnerParam =
    representativeFilter === '__mine'
      ? 'mine'
      : representativeFilter === '__unassigned'
        ? 'unassigned'
        : representativeFilter || '';
  if (adHocOwnerParam) adHocParams.set('owner', adHocOwnerParam);
  if (representativeFilter && !representativeFilter.startsWith('__')) {
    adHocParams.set('assigned_representative_id', representativeFilter);
  }
  if (minTransactions.trim()) adHocParams.set('min_transactions', minTransactions.trim());
  if (maxTransactions.trim()) adHocParams.set('max_transactions', maxTransactions.trim());
  if (minPropertiesOwned.trim()) adHocParams.set('min_properties_owned', minPropertiesOwned.trim());
  if (maxPropertiesOwned.trim()) adHocParams.set('max_properties_owned', maxPropertiesOwned.trim());
  if (minAvgSalePrice.trim()) adHocParams.set('min_avg_sale_price', minAvgSalePrice.trim());
  if (maxAvgSalePrice.trim()) adHocParams.set('max_avg_sale_price', maxAvgSalePrice.trim());
  if (intelSort) {
    const sortParts = intelSort.split('_');
    const sortDir = sortParts.pop();
    const sortBy = sortParts.join('_');
    if (sortDir === 'asc' || sortDir === 'desc') adHocParams.set('sort_dir', sortDir);
    if (sortBy === 'total_transactions' || sortBy === 'properties_owned' || sortBy === 'avg_sale_price') {
      adHocParams.set('sort_by', sortBy);
    }
  }
  const adHocQuery = adHocParams.toString();
  const buyerOwnerIsRepresentative =
    !!representativeFilter &&
    !representativeFilter.startsWith('__') &&
    representatives.some((r) => r.id === representativeFilter);
  const ownerQueueQuery =
    representativeFilter === '__mine'
      ? 'mode=mine'
      : buyerOwnerIsRepresentative
        ? `mode=owner&owner=${encodeURIComponent(representativeFilter)}`
        : representativeFilter === '__inactive'
          ? ''
          : 'mode=shared';
  const inactiveBuyerOwnerView = representativeFilter === '__inactive';

  const dialerHref =
    (phase3Allocation || phase3Work)
      ? null
      : inactiveBuyerOwnerView
      ? null
      : activeListId && buyers.length > 0
        ? `/dialer/${activeListId}?type=buyer&${ownerQueueQuery}${
            marketFilter ? `&market=${encodeURIComponent(marketFilter)}` : ''
          }`
        : !activeListId && hasActiveFilters && buyers.length > 0
          ? `/dialer/${AD_HOC_DIALER_LIST_ID}?type=buyer&${ownerQueueQuery}${adHocQuery ? `&${adHocQuery}` : ''}`
          : null;

  const detailsListName = detailsBuyer?.list_id
    ? (BUYER_SYSTEM_LISTS[detailsBuyer.list_id] ??
        campaignLists.find((l) => l.id === detailsBuyer.list_id)?.name ??
        detailsBuyer.list_id)
    : undefined;

  return (
    <div class="space-y-4">
      <PageHeader
        title="Buyers"
        actions={
          <div class="flex flex-wrap items-center gap-2">
            <div role="tablist" class="tabs tabs-boxed tabs-sm">
              <button
                type="button"
                role="tab"
                class={`tab ${activeTab === 'buyers' ? 'tab-active' : ''}`}
                onClick={() => setActiveTab('buyers')}
              >
                Buyers
              </button>
              {(isAdmin || canPrepareMarketing || canApproveMarketing) && (
                <button
                  type="button"
                  role="tab"
                  class={`tab ${activeTab === 'blasts' ? 'tab-active' : ''}`}
                  onClick={() => setActiveTab('blasts')}
                >
                  Blast History
                </button>
              )}
            </div>
            <Link
              href="/import?mode=buyers"
              class="btn btn-secondary btn-sm"
              data-testid="buyers-import-csv-link"
            >
              📥 Import CSV
            </Link>
            {isAdmin && activeTab === 'buyers' && (
              <>
                <Button size="sm" variant="primary" outline onClick={() => setIsBatchTextOpen(true)} data-testid="batch-text-buyers-button">
                  💬 Batch Text
                </Button>
                <Button size="sm" onClick={openCreateModal}>
                  + Add Buyer
                </Button>
              </>
            )}
          </div>
        }
      />

      {activeTab === 'blasts' && (isAdmin || canPrepareMarketing || canApproveMarketing) ? (
        <Card>
          <CardBody>
            <CardTitle>Buyer Blast History</CardTitle>
            <p class="text-sm text-base-content/50 mb-3">
              A signed contract queues its market's buyers here and waits for
              approval — nothing is emailed automatically. Review the buyer-facing
              price, email content, recipients, and attachments before approving;
              cancel to dismiss the queued blast.
            </p>
            {blastNotice && <Alert variant="info">{blastNotice}</Alert>}
            {blastError && <Alert variant="error">{blastError}</Alert>}
            {blastActionError && <Alert variant="error">{blastActionError}</Alert>}
            <DataTable
              framed={false}
              className="min-w-[720px]"
              head={
                <>
                  <th>Lead</th>
                  <th>Status</th>
                  <th>Recipients</th>
                  <th>Sent</th>
                  <th>Suppressed</th>
                  <th>Started</th>
                  <th>Completed</th>
                  <th></th>
                </>
              }
            >
              {blastLoading ? (
                <TableLoadingRow colSpan={8} />
              ) : blasts.length === 0 ? (
                <TableEmptyRow colSpan={8} message="No blasts yet — a signed contract queues a blast here for approval." />
              ) : (
                blasts.map((blast) => (
                  <tr key={blast.id}>
                    <td class="max-w-64 truncate" title={blast.lead_address ?? ''}>
                      {blast.lead_address ?? blast.lead_id ?? '—'}
                    </td>
                    <td>
                      <Badge variant={BLAST_STATUS_BADGE[blast.status] ?? 'neutral'} size="sm">
                        {blast.status === 'awaiting_approval' ? 'awaiting approval' : blast.status}
                      </Badge>
                    </td>
                    <td>
                      {blast.recipient_count}
                      {blast.status === 'awaiting_approval' && blast.recipient_count === 0 && (
                        <span class="ml-2 text-xs text-warning whitespace-nowrap">
                          no buyers matched
                        </span>
                      )}
                    </td>
                    <td>{blast.sent_count}</td>
                    <td
                      title="Recipients skipped at dispatch because they opted out or are on the do-not-contact/suppression list."
                    >
                      {blast.suppressed_count ? (
                        <Badge variant="warning" size="sm">
                          {blast.suppressed_count}
                        </Badge>
                      ) : (
                        '0'
                      )}
                    </td>
                    <td class="whitespace-nowrap">{blast.started_at ? formatDateTime(blast.started_at) : '—'}</td>
                    <td class="whitespace-nowrap">{blast.completed_at ? formatDateTime(blast.completed_at) : '—'}</td>
                    <td class="text-right">
                      <div class="flex justify-end gap-2">
                        {blast.status === 'awaiting_approval' && (
                          <>
                            {canApproveMarketing && (
                              <Button
                                size="xs"
                                variant="success"
                                loading={approvingBlastId === blast.id}
                                disabled={blast.recipient_count === 0}
                                title={
                                  blast.recipient_count === 0
                                    ? 'No buyers match this market — add buyer markets before sending.'
                                    : 'Review buyer-facing terms and preview the email before approving.'
                                }
                                onClick={() => approveBlast(blast)}
                              >
                                Review &amp; Approve
                              </Button>
                            )}
                            {canPrepareMarketing && (
                              <Button
                                size="xs"
                                variant="ghost"
                                outline
                                loading={cancellingBlastId === blast.id}
                                onClick={() => cancelBlast(blast)}
                              >
                                Cancel
                              </Button>
                            )}
                          </>
                        )}
                        {blast.lead_id
                          && blast.status !== 'awaiting_approval'
                          && blast.status !== 'pending'
                          && blast.status !== 'in_progress' && (
                          <>
                            <Button
                              size="xs"
                              variant="ghost"
                              outline
                              loading={approvingBlastId === blast.id}
                              title="Preview the exact content that was or will be emailed."
                              onClick={() => previewBlast(blast)}
                            >
                              Preview
                            </Button>
                            {canPrepareMarketing && (
                              <Button
                                size="xs"
                                variant="secondary"
                                outline
                                loading={resendingBlastId === blast.id}
                                title="Queue a fresh blast for this lead; it will wait for approval."
                                onClick={() => resendBlast(blast)}
                              >
                                Requeue
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </DataTable>
            <div class="mt-4 flex justify-end">
              <Pagination page={blastPage} totalPages={blastPages} onPageChange={goToBlastPage} />
            </div>
          </CardBody>
        </Card>
      ) : (
        <div class="drawer lg:drawer-open" data-testid="buyers-drawer">
          <input id="buyers-drawer-toggle" type="checkbox" class="drawer-toggle" />

          <div class="drawer-content flex flex-col h-[calc(100dvh-9rem)] lg:h-[calc(100vh-7rem)]">
            {/* Top bar: tabs + dialing */}
            <div class="bg-base-100 border border-base-300 rounded-box px-2 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 min-h-[4rem]">
              <div class="flex items-center gap-2 min-w-0 flex-1">
                <label
                  htmlFor="buyers-drawer-toggle"
                  class="btn btn-primary btn-sm btn-square drawer-button shrink-0 lg:hidden"
                  aria-label="Open buyer lists"
                  data-testid="buyer-drawer-toggle-btn"
                >
                  ☰
                </label>
                <div role="tablist" class="tabs tabs-bordered flex-1 min-w-0 overflow-x-auto">
                  {openTabs.length === 0 && (
                    <span class="hidden sm:inline px-4 py-2 text-sm text-base-content/40">
                      All Buyers — select a queue to begin
                    </span>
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

              <div class="flex flex-wrap items-center gap-2">
                {dialerHref && (
                  <Link href={dialerHref} class="btn btn-success btn-sm">
                    📞 Start Dialing
                  </Link>
                )}
                {(phase3Allocation || phase3Work) && (
                  <>
                    <Link href="/work?domain=buyer&queue=work_queue" class="btn btn-primary btn-sm">My Work</Link>
                    <Link href="/inventory?domain=buyer" class="btn btn-ghost btn-sm">Shared Inventory</Link>
                  </>
                )}
                {!phase3Allocation && activeListId && activeListClaimedByOther && (
                  <span class="text-xs text-warning px-2">
                    Claimed by {activeList?.claimed_by_name || 'another caller'}
                  </span>
                )}
              </div>
            </div>

            {/* Data Grid */}
            <div class="flex-1 overflow-auto p-4 bg-base-200 rounded-box mt-3">
              {(pageError || listsError) && (
                <Alert variant="error" className="mb-4">{pageError || listsError}</Alert>
              )}

              <div class="flex flex-wrap items-center gap-2 mb-4">
                <div class="relative w-full max-w-sm">
                  <TextInput
                    type="text"
                    placeholder="🔍 Search buyers by name, phone, or email..."
                    value={search}
                    onInput={(e: any) => setSearch(e.currentTarget.value)}
                    data-testid="buyer-search-input"
                  />
                </div>

                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Type:</span>
                  <select
                    class="select select-bordered select-sm"
                    value={typeFilter}
                    onChange={(e: any) => setTypeFilter(e.currentTarget.value as BuyerTypeFilter)}
                    data-testid="buyer-type-filter"
                  >
                    <option value="all">All Types</option>
                    {BUYER_TYPES.map((t) => (
                      <option key={t} value={t}>{t === 'developer' ? 'Developer' : 'Buyer'}</option>
                    ))}
                  </select>
                </label>

                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Market:</span>
                  <select
                    class="select select-bordered select-sm min-w-40"
                    value={marketFilter ?? ''}
                    onChange={(e: any) => setMarketFilter(e.currentTarget.value || null)}
                    data-testid="buyer-market-filter"
                  >
                    <option value="">All Markets</option>
                    {[...markets]
                      .filter((m) => !!m.city)
                      .sort((a, b) => (a.city ?? '').localeCompare(b.city ?? ''))
                      .map((m) => (
                        <option key={`${m.state}-${m.city ?? ''}`} value={`${m.city}, ${m.state}`}>
                          {m.city}, {m.state}
                        </option>
                      ))}
                  </select>
                </label>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowMoreFilters((prev) => !prev)}
                  data-testid="buyer-toggle-more-filters"
                >
                  {showMoreFilters ? 'Hide' : 'Show more'}
                </Button>

                {showMoreFilters && (
                  <>
                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Source:</span>
                  <select
                    class="select select-bordered select-sm"
                    value={sourceFilter}
                    onChange={(e: any) => setSourceFilter(e.currentTarget.value as BuyerSourceFilter)}
                    data-testid="buyer-source-filter"
                  >
                    <option value="all">All Sources</option>
                    {BUYER_SOURCES.map((s) => (
                      <option key={s} value={s}>{buyerSourceLabel(s)}</option>
                    ))}
                  </select>
                </label>

                {/* Structured investor qualification filters (Task 1.1) */}
                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Qualification:</span>
                  <select
                    class="select select-bordered select-sm"
                    value={qualificationFilter}
                    onChange={(e: any) =>
                      setQualificationFilter(e.currentTarget.value as BuyerQualificationFilter)
                    }
                    data-testid="buyer-qualification-filter"
                  >
                    <option value="all">All</option>
                    {BUYER_QUALIFICATION_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {buyerQualificationStatusLabel(status)}
                      </option>
                    ))}
                  </select>
                </label>

                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Relationship:</span>
                  <select
                    class="select select-bordered select-sm"
                    value={relationshipFilter}
                    onChange={(e: any) => setRelationshipFilter?.(e.currentTarget.value)}
                    data-testid="buyer-relationship-filter"
                  >
                    <option value="all">All</option>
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
                    class="select select-bordered select-sm"
                    value={acquisitionFilter}
                    onChange={(e: any) => setAcquisitionFilter?.(e.currentTarget.value)}
                    data-testid="buyer-acquisition-filter"
                  >
                    <option value="all">All Sources</option>
                    <option value="csv_import">CSV Import</option>
                    <option value="directory_scrape">Directory Scrape</option>
                    <option value="website_registration">Website Registration</option>
                    <option value="inbound">Inbound</option>
                    <option value="manual_entry">Manual Entry</option>
                    <option value="prospect_conversion">Prospect Conversion</option>
                    <option value="other">Other</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </label>

                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Availability:</span>
                  <select
                    class="select select-bordered select-sm"
                    value={availabilityFilter}
                    onChange={(e: any) =>
                      setAvailabilityFilter(e.currentTarget.value as BuyerAvailabilityFilter)
                    }
                    data-testid="buyer-availability-filter"
                  >
                    <option value="all">All</option>
                    {BUYER_PURCHASING_AVAILABILITIES.map((availability) => (
                      <option key={availability} value={availability}>
                        {buyerPurchasingAvailabilityLabel(availability)}
                      </option>
                    ))}
                  </select>
                </label>

                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Strategy:</span>
                  <select
                    class="select select-bordered select-sm"
                    value={strategyFilter}
                    onChange={(e: any) =>
                      setStrategyFilter(e.currentTarget.value as BuyerStrategyFilter)
                    }
                    data-testid="buyer-strategy-filter"
                  >
                    <option value="all">All Strategies</option>
                    {BUYER_INVESTMENT_STRATEGIES.map((strategy) => (
                      <option key={strategy} value={strategy}>
                        {buyerInvestmentStrategyLabel(strategy)}
                      </option>
                    ))}
                  </select>
                </label>

                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Funding:</span>
                  <select
                    class="select select-bordered select-sm"
                    value={fundingFilter}
                    onChange={(e: any) =>
                      setFundingFilter(e.currentTarget.value as BuyerFundingFilter)
                    }
                    data-testid="buyer-funding-filter"
                  >
                    <option value="all">All Funding</option>
                    {BUYER_FUNDING_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {buyerFundingMethodLabel(method)}
                      </option>
                    ))}
                  </select>
                </label>

                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Relationship Owner:</span>
                  <select
                    class="select select-bordered select-sm max-w-44"
                    value={representativeFilter}
                    onChange={(e: any) => setRepresentativeFilter(e.currentTarget.value)}
                    data-testid="buyer-representative-filter"
                  >
                    <option value="">All Relationship Owners</option>
                    <option value="__mine">Mine</option>
                    <option value="__unassigned">Unassigned</option>
                    {representatives.map((rep) => (
                      <option key={rep.id} value={rep.id}>
                        {rep.display_name}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Investment intelligence numeric bounds (latest vendor observation) */}
                <label class="flex items-center gap-1 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Min Tx:</span>
                  <input
                    type="number"
                    min="0"
                    class="input input-bordered input-sm w-20"
                    placeholder="Any"
                    value={minTransactions}
                    onInput={(e: any) => setMinTransactions(e.currentTarget.value)}
                    data-testid="buyer-min-transactions"
                  />
                </label>
                <label class="flex items-center gap-1 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Max Tx:</span>
                  <input
                    type="number"
                    min="0"
                    class="input input-bordered input-sm w-20"
                    placeholder="Any"
                    value={maxTransactions}
                    onInput={(e: any) => setMaxTransactions(e.currentTarget.value)}
                    data-testid="buyer-max-transactions"
                  />
                </label>
                <label class="flex items-center gap-1 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Min Props:</span>
                  <input
                    type="number"
                    min="0"
                    class="input input-bordered input-sm w-20"
                    placeholder="Any"
                    value={minPropertiesOwned}
                    onInput={(e: any) => setMinPropertiesOwned(e.currentTarget.value)}
                    data-testid="buyer-min-properties"
                  />
                </label>
                <label class="flex items-center gap-1 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Max Props:</span>
                  <input
                    type="number"
                    min="0"
                    class="input input-bordered input-sm w-20"
                    placeholder="Any"
                    value={maxPropertiesOwned}
                    onInput={(e: any) => setMaxPropertiesOwned(e.currentTarget.value)}
                    data-testid="buyer-max-properties"
                  />
                </label>
                <label class="flex items-center gap-1 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Min Avg Sale $:</span>
                  <input
                    type="number"
                    min="0"
                    class="input input-bordered input-sm w-28"
                    placeholder="Any"
                    value={minAvgSalePrice}
                    onInput={(e: any) => setMinAvgSalePrice(e.currentTarget.value)}
                    data-testid="buyer-min-avg-sale"
                  />
                </label>
                <label class="flex items-center gap-1 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Max Avg Sale $:</span>
                  <input
                    type="number"
                    min="0"
                    class="input input-bordered input-sm w-28"
                    placeholder="Any"
                    value={maxAvgSalePrice}
                    onInput={(e: any) => setMaxAvgSalePrice(e.currentTarget.value)}
                    data-testid="buyer-max-avg-sale"
                  />
                </label>
                <label class="flex items-center gap-2 text-sm text-base-content/70">
                  <span class="whitespace-nowrap">Sort:</span>
                  <select
                    class="select select-bordered select-sm"
                    value={intelSort}
                    onChange={(e: any) => setIntelSort(e.currentTarget.value as BuyerIntelSortOption)}
                    data-testid="buyer-intel-sort"
                  >
                    {BUYER_INTEL_SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                  </>
                )}

                {hasActiveFilters && (
                  <Button size="sm" variant="ghost" onClick={clearFilters} data-testid="buyer-clear-filters">
                    Clear
                  </Button>
                )}
              </div>

              {isNoAnswerView && (
                <p class="text-xs text-base-content/50 mb-3">
                  No Answer redials are scoped to the selected market; each buyer is
                  hidden after two No Answer dispositions.
                </p>
              )}

              {selectedCount > 0 && (
                <div
                  class="flex flex-wrap items-center gap-2 mb-3 p-2 rounded-lg bg-base-100 border border-base-300"
                  data-testid="buyers-bulk-owner-bar"
                >
                  <span class="text-sm font-medium">{selectedCount} selected</span>
                  <select
                    class="select select-bordered select-sm"
                    value=""
                    aria-label="Bulk assign buyer relationship owner"
                    data-testid="buyers-bulk-owner-select"
                    onChange={(e: any) => {
                      if (e.currentTarget.value) bulkAssignOwner?.(e.currentTarget.value);
                    }}
                  >
                    <option value="">Assign owner…</option>
                    {representatives.map((rep) => (
                      <option key={rep.id} value={rep.id}>
                        {rep.display_name}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="neutral"
                    outline
                    size="sm"
                    onClick={() => bulkAssignOwner?.(null)}
                    data-testid="buyers-bulk-unassign"
                  >
                    Unassign
                  </Button>
                </div>
              )}

              <DataTable
                framed
                pinRows
                className="min-w-[900px]"
                head={
                  <>
                    <th class="w-8">
                      <input
                        type="checkbox"
                        class="checkbox checkbox-sm"
                        checked={allSelected}
                        aria-label="Select all buyers"
                        onChange={(e: any) => toggleSelectAllBuyers?.(e.currentTarget.checked)}
                      />
                    </th>
                    <th>Full Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Qualification</th>
                    <th>Investor Intel</th>
                    <th>Markets</th>
                    <th>Source</th>
                    <th>Relationship Owner</th>
                    <th>Last Contacted</th>
                    {isNoAnswerView && <th>No Answer</th>}
                    <th></th>
                  </>
                }
              >
                {isLoading ? (
                  <TableLoadingRow colSpan={colSpan} />
                ) : buyers.length === 0 ? (
                  <TableEmptyRow colSpan={colSpan} message="No buyers in this list." />
                ) : (
                  buyers.map((buyer) => {
                    const intel = latestBuyerIntelligence(buyer);
                    const highlights = buyerIntelligenceHighlights(intel);
                    const owner = ownerFor(buyer);
                    return (
                    <tr
                      key={buyer.id}
                      class="cursor-pointer hover:bg-base-200 transition-colors"
                      onClick={() => openDetailsModal(buyer)}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          class="checkbox checkbox-sm"
                          checked={selectedBuyerIds?.has(buyer.id) ?? false}
                          aria-label={`Select ${buyer.full_name}`}
                          onChange={(e: any) => toggleBuyerSelection?.(buyer.id, e.currentTarget.checked)}
                        />
                      </td>
                      <td class="font-semibold whitespace-nowrap">{buyer.full_name}</td>
                      <td class="whitespace-nowrap">{buyer.phone}</td>
                      <td class="whitespace-nowrap">{buyer.email || '—'}</td>
                      <td class="whitespace-nowrap" data-testid={`buyer-status-${buyer.id}`}>
                        <div class="flex flex-col gap-0.5 items-start">
                          <Badge
                            variant={buyerQualificationStatusBadgeVariant(buyerQualificationStatus(buyer))}
                            size="sm"
                          >
                            {buyerQualificationStatusLabel(buyerQualificationStatus(buyer))}
                          </Badge>
                          <span class="text-xs text-base-content/60">
                            {buyerPurchasingAvailabilityLabel(buyerPurchasingAvailability(buyer))}
                          </span>
                        </div>
                      </td>
                      <td class="text-sm whitespace-nowrap" data-testid={`buyer-intel-${buyer.id}`}>
                        {intel && (intel.source_buyer_type || highlights.length > 0) ? (
                          <div
                            class="flex items-center gap-1 flex-wrap"
                            title={`${buyerProviderLabel(intel.provider)} vendor data (unverified)`}
                          >
                            {intel.source_buyer_type && (
                              <Badge variant="neutral" size="sm">{intel.source_buyer_type}</Badge>
                            )}
                            {highlights.length > 0 && (
                              <span class="text-xs text-base-content/70">
                                {highlights.join(' · ')}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span class="text-base-content/40">—</span>
                        )}
                      </td>
                      <td>
                        {buyer.is_nationwide ? (
                          <Badge variant="warning" size="sm">Nationwide</Badge>
                        ) : (
                          <div class="flex flex-wrap gap-1">
                            {buyer.markets.map((market) => (
                              <Badge key={market.id} variant="info" size="sm">
                                {formatBuyerMarket(market)}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>
                      <td class="whitespace-nowrap">
                        {buyer.source === 'facebook' && buyer.facebook_url && isHttpUrl(buyer.facebook_url) ? (
                          <a
                            href={buyer.facebook_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open Facebook profile in a new tab"
                            class="inline-flex items-center gap-1 text-info hover:underline"
                            data-testid="buyer-facebook-link"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <FacebookIcon size={16} />
                            <span class="text-xs">Facebook ↗</span>
                          </a>
                        ) : (
                          <Badge variant={SOURCE_BADGE_VARIANT[buyer.source] ?? 'neutral'} size="sm">
                            {buyerSourceLabel(buyer.source)}
                          </Badge>
                        )}
                      </td>
                      <td data-testid={`buyer-owner-${buyer.id}`}>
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
                      <td class="text-sm text-base-content/60 whitespace-nowrap">
                        {buyer.last_contacted_at ? formatDateTimeShort(buyer.last_contacted_at) : '—'}
                      </td>
                      {isNoAnswerView && (
                        <td class="text-sm text-base-content/60">{buyer.no_answer_count}</td>
                      )}
                      <td class="text-right whitespace-nowrap">
                        <Link
                          href={`/buyers/${buyer.id}`}
                          class="btn btn-ghost btn-xs"
                          onClick={(e: any) => e.stopPropagation()}
                          data-testid="buyer-profile-link"
                        >
                          Profile
                        </Link>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={(e: any) => {
                            e.stopPropagation();
                            openDetailsModal(buyer);
                          }}
                          data-testid="buyer-details-button"
                        >
                          Details
                        </Button>
                        {isAdmin && (
                          <>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={(e: any) => {
                                e.stopPropagation();
                                openEditModal(buyer);
                              }}
                            >
                              Edit
                            </Button>
                            <Button
                              size="xs"
                              variant="error"
                              outline
                              loading={busyBuyerId === buyer.id}
                              onClick={(e: any) => {
                                e.stopPropagation();
                                void deleteBuyer(buyer);
                              }}
                            >
                              Delete
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                    );
                  })
                )}
              </DataTable>

              <div class="flex items-center justify-between mt-4 px-1">
                <div class="text-sm text-base-content/50">
                  Total: {totalCount} buyer{totalCount !== 1 ? 's' : ''}
                  {isSystemView && activeListId ? ' in this queue' : ''}
                </div>
                <Pagination page={currentPage} totalPages={totalPages} onPageChange={onPageChange} />
              </div>
            </div>
          </div>

          {/* Left Sidebar — Buyer Lists */}
          <div class="drawer-side z-40 top-16 h-[calc(100dvh-4rem)] lg:top-0 lg:h-full">
            <label htmlFor="buyers-drawer-toggle" aria-label="close sidebar" class="drawer-overlay"></label>
            <aside class="w-80 bg-base-100 border-r border-base-300 min-h-full flex flex-col">
              <div class="p-4 border-b border-base-300">
                <h2 class="font-bold text-xl">Buyer Lists</h2>
              </div>
              {claimError && (
                <div class="p-2">
                  <Alert variant="warning" className="text-sm" role="alert">
                    {claimError}
                    <button type="button" class="btn btn-ghost btn-xs ml-2" onClick={onClearClaimError} aria-label="Dismiss">
                      ✕
                    </button>
                  </Alert>
                </div>
              )}
              {listDeleteError && (
                <div class="p-2">
                  <Alert variant="error" className="text-sm" role="alert">
                    {listDeleteError}
                    <button type="button" class="btn btn-ghost btn-xs ml-2" onClick={onClearListDeleteError} aria-label="Dismiss">
                      ✕
                    </button>
                  </Alert>
                </div>
              )}
              <div class="p-2 overflow-y-auto flex-1">
                <div class="px-2 pt-1 pb-2">
                  <CampaignListPicker
                    lists={customBuyerLists(campaignLists)}
                    value={activeListId}
                    onSelect={(listId) => (listId ? selectOrInventory(listId) : onSelectList(listId))}
                    onCreate={onCreateList}
                    placeholder="Jump to a custom buyer list…"
                    testId="buyers-custom-list-picker"
                  />
                </div>
                <ul class="menu menu-md rounded-box">
                  <li>
                    <button
                      type="button"
                      class={!activeListId ? 'active font-bold' : ''}
                      onClick={() => onSelectList(null)}
                    >
                      👥 All Buyers
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      class={activeListId === 'buyer-active-deals-list' ? 'active font-bold' : ''}
                      onClick={() => selectOrWork('buyer-active-deals-list', 'relationship_active')}
                    >
                      🤝 Active Relationships
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      class={activeListId === 'buyer-nurture-list' ? 'active font-bold' : ''}
                      onClick={() => selectOrWork('buyer-nurture-list', 'relationship_nurture')}
                    >
                      🌱 Nurture
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      class={activeListId === 'buyer-no-answer-list' ? 'active font-bold' : ''}
                      onClick={() => selectOrWork('buyer-no-answer-list', 'no_answer')}
                    >
                      🚫 No Answer
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      class={activeListId === 'buyer-call-again-list' ? 'active font-bold' : ''}
                      onClick={() => selectOrWork('buyer-call-again-list', 'call_again')}
                    >
                      🔁 Call Again
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      class={activeListId === 'buyer-texted-back-list' ? 'active font-bold' : ''}
                      onClick={() => {
                        window.location.href = '/messages?view=needs_response&kind=buyer';
                      }}
                      data-testid="buyers-texted-back-nav"
                    >
                      💬 Texted Back
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                    class={activeListId === 'buyer-callbacks-list' ? 'active font-bold' : ''}
                    onClick={() => {
                      if (callbackWorkflowEnabled) {
                        window.location.href = '/calls?view=needs_callback&contact_type=buyer';
                      } else {
                        onSelectList('buyer-callbacks-list');
                      }
                    }}
                    >
                      📞 Callbacks
                    </button>
                  </li>
                  <li class="menu-title mt-4"><span>Campaign Lists</span></li>
                  {customBuyerLists(campaignLists).map((listItem) => (
                    <li key={listItem.id}>
                      <button
                        type="button"
                        class={activeListId === listItem.id ? 'active font-bold' : ''}
                        onClick={() => selectOrInventory(listItem.id)}
                      >
                        <span class="flex-1 min-w-0 truncate text-left">{listItem.name}</span>
                        {listItem.last_texted_at && (
                          <Badge variant="success" size="xs" className="ml-1 flex-shrink-0">
                            Texted
                          </Badge>
                        )}
                        <ListClaimControls
                          list={listItem}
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
                            aria-label={`Delete list ${listItem.name}`}
                            class="btn btn-ghost btn-xs text-error flex-shrink-0"
                            data-testid={`delete-list-${listItem.id}`}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onDeleteList(listItem.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                onDeleteList(listItem.id);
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
      )}

      {/* Create/edit buyer (admin) */}
      <Modal open={isEditorOpen} onClose={closeEditor} maxWidth="2xl" testId="buyer-editor-modal">
        <h2 class="font-bold text-xl mb-4">{editingBuyer ? 'Edit Buyer' : 'Add Buyer'}</h2>
        <BuyerForm
          buyer={editingBuyer}
          isSaving={isSaving}
          saveError={saveError}
          onSave={saveBuyer}
          onClose={closeEditor}
        />
      </Modal>

      <BuyerDetailsModal
        isOpen={isDetailsOpen}
        buyer={detailsBuyer}
        timeline={detailsBuyer && renderTimeline ? renderTimeline(detailsBuyer.id) : null}
        onClose={closeDetailsModal}
        onSaveBuyer={saveBuyerDetails}
        canEdit={canEditProfile}
        canEditMarkets={isAdmin}
        listName={detailsListName}
        loadCallLogs={loadCallLogs}
        createRecordingAudioUrl={createRecordingAudioUrl}
        events={detailsEvents}
        eventsLoading={detailsEventsLoading}
        followUpError={buyerFollowUpError}
        onScheduleFollowUp={openScheduleBuyerFollowUp}
        onRescheduleFollowUp={openRescheduleBuyerFollowUp}
        onSetFollowUpStatus={setBuyerFollowUpStatus}
        onDeleteFollowUp={deleteBuyerFollowUp}
        onStopRecurringFollowUp={stopBuyerRecurringFollowUp}
        onChangeRelationship={async (status, reason, notes) => {
          if (!detailsBuyer) return;
          await updateBuyerRelationship?.(detailsBuyer.id, status, reason, notes);
        }}
        onRecordMeaningfulInteraction={async () => {
          if (!detailsBuyer) return;
          const entered = window.prompt('Briefly describe the meaningful conversation (optional):');
          if (entered === null) return;
          await recordBuyerMeaningfulInteraction?.(detailsBuyer.id, entered.trim() || null);
        }}
      />

      {/* Buyer follow-up create/reschedule: reuses the shared FollowUpModal
          (one-time callbacks + weekly recurring reminders) against buyer_id. */}
      <FollowUpModal
        isOpen={isBuyerFollowUpOpen}
        leadId={null}
        agentId={null}
        buyerId={buyerFollowUpTargetId}
        initialDate={buyerFollowUpInitialDate}
        initialTime={buyerFollowUpInitialTime}
        initialNotes={buyerFollowUpInitialNotes}
        editingEventId={buyerFollowUpEditingEvent?.id ?? null}
        allowRecurring={buyerFollowUpEditingEvent === null}
        assignees={orgOperators}
        defaultAssigneeId={currentOperatorId}
        initialAssigneeId={buyerFollowUpEditingEvent?.assigned_operator_id ?? null}
        initialAssigneeName={buyerFollowUpEditingEvent?.assigned_operator_name ?? null}
        initialAssignedByName={buyerFollowUpEditingEvent?.assigned_by_operator_name ?? null}
        initialCreatedByName={buyerFollowUpEditingEvent?.created_by_operator_name ?? null}
        initialCompletedByName={buyerFollowUpEditingEvent?.completed_by_operator_name ?? null}
        onClose={closeBuyerFollowUpModal}
        onSchedule={scheduleBuyerFollowUp}
      />

      <SmsBatchComposer
        open={isBatchTextOpen}
        onClose={() => setIsBatchTextOpen(false)}
        onSend={onBatchText}
        busy={batchTextSending}
        error={batchTextError}
        prefill={{ audience: 'buyer' }}
      />

      {isBlastPreviewOpen && (
        <BlastApprovalModal
          preview={blastPreview}
          loading={blastPreviewLoading}
          error={blastPreviewError}
          saving={savingBlastDistribution}
          approving={confirmingBlastApproval}
          onClose={closeBlastPreview}
          onSaveDistribution={saveBlastDistribution}
          onConfirmApprove={confirmApproveBlast}
          canApproveMarketing={canApproveMarketing}
        />
      )}
    </div>
  );
}
