/**
 * frontend/src/hooks/useBuyers.ts
 *
 * Buyer dialer page state. Buyers are first-class dialer entities (migration
 * 073): the page mirrors the Agents list/dialer surface with All Buyers +
 * Active Deals / Nurture / No Answer / Call Again / Texted Back / Callbacks
 * system queues and custom BUYER campaign lists. Blast History is a page tab,
 * and its table is the approval queue where an admin approves or cancels the
 * blast queued by a signed contract (nothing is emailed automatically).
 *
 * Server state: buyer page rows, campaign lists, list claims, markets, blast
 * history. Local state: dialer filters, modals, batch-text composer.
 *
 * Buyer follow-up state (Task 0.6) lives here alongside the buyer profile:
 * the BuyerDetailsModal Follow-ups section lists buyer-owned events and
 * schedules/reschedules/completes/cancels them through the shared
 * FollowUpModal + /api/events (buyer_id), keyed on the buyer so list moves
 * never detach a callback. A /buyers?buyer=<id> deep-link opens the buyer's
 * profile (calendar day list + dashboard reminders).
 *
 * The No-Answer market filter is passed through to GET /api/buyers; the
 * backend computes the min-count floor inside that market so a market-scoped
 * redial queue drains independently of other markets.
 *
 * Task 1.1 adds structured investor profile filters (qualification status,
 * purchasing availability, investment strategy, funding method, relationship
 * representative) mirroring the backend query params. These filters are
 * server-side and never alter queue membership or buyer statuses; a filtered
 * All view carries them into the ad-hoc queue.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  apiApproveBlast,
  apiCancelBlast,
  apiCreateBuyer,
  apiCreateEvent,
  apiCreateRecordingAudioUrl,
  apiDeleteBuyer,
  apiDeleteEvent,
  apiGetBlastPreview,
  apiGetBuyers,
  apiGetBuyer,
  apiGetBuyerEvents,
  apiGetBlastHistory,
  apiGetBuyerMarkets,
  apiGetBuyerRepresentatives,
  apiGetCallLogs,
  apiSendSmsBatch,
  apiStopRecurringEvents,
  apiTriggerBlast,
  apiUpdateBuyer,
  apiUpdateBuyerOwner,
  apiBulkUpdateBuyerOwner,
  apiUpdateBuyerRelationship,
  apiRecordBuyerMeaningfulInteraction,
  apiUpdateBuyerDistribution,
  apiUpdateEvent,
  type CallLog,
  type EventRecord,
} from '../api/client';
import type { RecurrenceConfig } from '../lib/recurrence';
import type {
  BlastApprovalPreview,
  BlastHistoryItem,
  Buyer,
  EventStatus,
  BuyerDistributionPayload,
  BuyerIntelligence,
  BuyerListResponse,
  BuyerMarketOption,
  BuyerPayload,
  BuyerQualificationStatus,
  BuyerPurchasingAvailability,
  BuyerInvestmentStrategy,
  BuyerFundingMethod,
  BuyerRepresentative,
  BuyBoxCriterion,
  SmsBatchRecipient,
  SmsBatchResult,
  SmsTemplateKey,
} from '../lib/types';
import { formatPrice } from '../lib/format';
import { useApiData } from './useApiData';
import { useDebounce } from './useDebounce';
import { useListPage } from './useListPage';
import type { UseListPageResult } from './useListPage';
import { SYSTEM_BUYER_LISTS } from '../lib/campaignLists';

const BLASTS_PER_PAGE = 10;

// Buyer vocabulary mirrors backend VALID_BUYER_TYPES / VALID_BUYER_SOURCES
// (buyers/schemas.py) and the DB CHECK constraints — change all copies together.
export const BUYER_TYPES = ['buyer', 'developer'] as const;
export const BUYER_SOURCES = ['manual', 'public_form', 'dialer', 'facebook', 'import'] as const;
// Mirrors backend VALID_SALE_BASES (buyers/schemas.py) and the
// buyer_distributions.sale_basis DB CHECK — change all copies together.
export const BUYER_SALE_BASES = ['assignable_contract', 'owned_property'] as const;
export type BuyerTypeFilter = (typeof BUYER_TYPES)[number] | 'all';
export type BuyerSourceFilter = (typeof BUYER_SOURCES)[number] | 'all';

// ── Structured investor profile vocabulary (Task 1.1) ─────────────────——
// Mirrors backend buyers/schemas.py constants + migration 084 CHECK
// constraints + lib/types.ts unions — change all copies together.
export const BUYER_QUALIFICATION_STATUSES = [
  'unqualified', 'contacted', 'qualified', 'verified', 'disqualified',
] as const;
export const BUYER_PURCHASING_AVAILABILITIES = [
  'unknown', 'actively_buying', 'selectively_buying', 'temporarily_paused', 'no_longer_buying',
] as const;
export const BUYER_INVESTMENT_STRATEGIES = [
  'fix_and_flip', 'buy_and_hold', 'brrrr', 'developer',
  'homebuilder', 'institutional_investor', 'wholesaler_intermediary', 'other',
] as const;
export const BUYER_FUNDING_METHODS = [
  'cash', 'hard_money', 'private_money', 'conventional_financing',
  'seller_financing', 'private_equity', 'syndication', 'other',
] as const;
export const BUYER_COMMUNICATION_METHODS = ['phone', 'sms', 'email', 'mail', 'other'] as const;
export const BUYER_CLOSING_TIMEFRAMES = [
  'within_7_days', 'within_14_days', 'within_30_days', 'within_60_days', 'over_60_days', 'flexible',
] as const;
export const BUYER_PURCHASE_FREQUENCIES = [
  'first_purchase', 'occasional', 'one_to_two_per_year',
  'three_to_five_per_year', 'six_to_ten_per_year', 'more_than_ten_per_year',
] as const;
export const BUYER_PROOF_OF_FUNDS_STATUSES = [
  'unknown', 'not_submitted', 'pending', 'verified', 'rejected',
] as const;

export type BuyerQualificationFilter = BuyerQualificationStatus | 'all';
export type BuyerAvailabilityFilter = BuyerPurchasingAvailability | 'all';
export type BuyerStrategyFilter = BuyerInvestmentStrategy | 'all';
export type BuyerFundingFilter = BuyerFundingMethod | 'all';

export function buyerQualificationStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'contacted': return 'Contacted';
    case 'qualified': return 'Qualified';
    case 'verified': return 'Verified';
    case 'disqualified': return 'Disqualified';
    default: return 'Unqualified';
  }
}

export function buyerPurchasingAvailabilityLabel(availability: string | null | undefined): string {
  switch (availability) {
    case 'actively_buying': return 'Actively buying';
    case 'selectively_buying': return 'Selectively buying';
    case 'temporarily_paused': return 'Temporarily paused';
    case 'no_longer_buying': return 'No longer buying';
    default: return 'Unknown';
  }
}

export function buyerInvestmentStrategyLabel(strategy: string): string {
  switch (strategy) {
    case 'fix_and_flip': return 'Fix and flip';
    case 'buy_and_hold': return 'Buy and hold';
    case 'brrrr': return 'BRRRR';
    case 'developer': return 'Developer';
    case 'homebuilder': return 'Homebuilder';
    case 'institutional_investor': return 'Institutional investor';
    case 'wholesaler_intermediary': return 'Wholesaler / intermediary';
    case 'other': return 'Other';
    default: return strategy;
  }
}

export function buyerFundingMethodLabel(method: string): string {
  switch (method) {
    case 'cash': return 'Cash';
    case 'hard_money': return 'Hard money';
    case 'private_money': return 'Private money';
    case 'conventional_financing': return 'Conventional financing';
    case 'seller_financing': return 'Seller financing';
    case 'private_equity': return 'Private equity';
    case 'syndication': return 'Syndication';
    case 'other': return 'Other';
    default: return method;
  }
}

export function buyerCommunicationMethodLabel(method: string | null | undefined): string {
  switch (method) {
    case 'phone': return 'Phone';
    case 'sms': return 'SMS / text';
    case 'email': return 'Email';
    case 'mail': return 'Mail';
    case 'other': return 'Other';
    default: return 'Unknown';
  }
}

export function buyerClosingTimeframeLabel(timeframe: string | null | undefined): string {
  switch (timeframe) {
    case 'within_7_days': return 'Within 7 days';
    case 'within_14_days': return 'Within 14 days';
    case 'within_30_days': return 'Within 30 days';
    case 'within_60_days': return 'Within 60 days';
    case 'over_60_days': return 'Over 60 days';
    case 'flexible': return 'Flexible';
    default: return 'Unknown';
  }
}

export function buyerPurchaseFrequencyLabel(frequency: string | null | undefined): string {
  switch (frequency) {
    case 'first_purchase': return 'First purchase';
    case 'occasional': return 'Occasional';
    case 'one_to_two_per_year': return '1–2 per year';
    case 'three_to_five_per_year': return '3–5 per year';
    case 'six_to_ten_per_year': return '6–10 per year';
    case 'more_than_ten_per_year': return 'More than 10 per year';
    default: return 'Unknown';
  }
}

export function buyerProofOfFundsLabel(status: string | null | undefined): string {
  switch (status) {
    case 'not_submitted': return 'Not submitted';
    case 'pending': return 'Pending review';
    case 'verified': return 'Verified';
    case 'rejected': return 'Rejected';
    default: return 'Unknown';
  }
}

export function buyerQualificationStatusBadgeVariant(
  status: string | null | undefined,
): 'neutral' | 'info' | 'success' | 'error' | 'warning' | 'primary' {
  switch (status) {
    case 'verified': return 'success';
    case 'qualified': return 'primary';
    case 'contacted': return 'info';
    case 'disqualified': return 'error';
    default: return 'neutral';
  }
}

export function buyerAvailabilityBadgeVariant(
  availability: string | null | undefined,
): 'neutral' | 'info' | 'success' | 'error' | 'warning' | 'primary' {
  switch (availability) {
    case 'actively_buying': return 'success';
    case 'selectively_buying': return 'info';
    case 'temporarily_paused': return 'warning';
    case 'no_longer_buying': return 'error';
    default: return 'neutral';
  }
}

/** Defaults for legacy buyer rows that predate migration 084. */
export function buyerQualificationStatus(buyer: Pick<Buyer, 'qualification_status'> | null | undefined): BuyerQualificationStatus {
  return buyer?.qualification_status ?? 'unqualified';
}

export function buyerPurchasingAvailability(buyer: Pick<Buyer, 'purchasing_availability'> | null | undefined): BuyerPurchasingAvailability {
  return buyer?.purchasing_availability ?? 'unknown';
}

/** Well-known buyer dialer queues (mirror backend db/system_lists.py). */
export const BUYER_SYSTEM_LISTS = SYSTEM_BUYER_LISTS;

/** Human label for a buyer source badge (self-signed = public_form). */
export function buyerSourceLabel(source: Buyer['source']): string {
  switch (source) {
    case 'public_form':
      return 'self-signed';
    case 'dialer':
      return 'dialer';
    case 'facebook':
      return 'facebook';
    case 'import':
      return 'imported';
    default:
      return 'manual';
  }
}

export const BUYER_INTEL_SORT_OPTIONS = [
  { value: '', label: 'Default order' },
  { value: 'total_transactions_desc', label: 'Transactions: high → low' },
  { value: 'total_transactions_asc', label: 'Transactions: low → high' },
  { value: 'properties_owned_desc', label: 'Properties owned: high → low' },
  { value: 'properties_owned_asc', label: 'Properties owned: low → high' },
  { value: 'avg_sale_price_desc', label: 'Avg sale price: high → low' },
  { value: 'avg_sale_price_asc', label: 'Avg sale price: low → high' },
] as const;

export type BuyerIntelSortOption =
  | ''
  | 'total_transactions_desc'
  | 'total_transactions_asc'
  | 'properties_owned_desc'
  | 'properties_owned_asc'
  | 'avg_sale_price_desc'
  | 'avg_sale_price_asc';

function parseOptionalNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return parsed;
}

/** Latest vendor observation (by last_imported_at) for display/filtering UI. */
export function latestBuyerIntelligence(
  buyer: Pick<Buyer, 'intelligence'> | null | undefined,
): BuyerIntelligence | null {
  const list = buyer?.intelligence ?? [];
  if (list.length === 0) return null;
  return [...list].sort((a, b) => {
    const aTime = a.last_imported_at ?? '';
    const bTime = b.last_imported_at ?? '';
    if (aTime !== bTime) return bTime.localeCompare(aTime);
    return b.id.localeCompare(a.id);
  })[0];
}

/** Human label for the original vendor data provider. */
export function buyerProviderLabel(provider: string): string {
  if (provider.toLowerCase() === 'propwire') return 'PropWire';
  if (!provider) return 'Vendor';
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

/** Compact numeric highlights; NULL (unknown) values are omitted, not zeroed. */
export function buyerIntelligenceHighlights(
  intel: BuyerIntelligence | null | undefined,
): string[] {
  if (!intel) return [];
  const parts: string[] = [];
  if (intel.total_transactions != null) {
    parts.push(`${intel.total_transactions} tx`);
  }
  if (intel.properties_owned != null) {
    parts.push(`${intel.properties_owned} props`);
  }
  if (intel.avg_sale_price != null) {
    parts.push(`Avg ${formatPrice(intel.avg_sale_price)}`);
  }
  return parts;
}

export interface UseBuyersResult {
  // Page-level tab (dialer vs blast history)
  activeTab: 'buyers' | 'blasts';
  setActiveTab: (tab: 'buyers' | 'blasts') => void;
  // List page (tabs, sidebar, pagination, claims, custom lists)
  list: UseListPageResult<Buyer, BuyerListResponse>;
  // Search + filters (server-side, mirroring the agents page)
  search: string;
  setSearch: (value: string) => void;
  typeFilter: BuyerTypeFilter;
  setTypeFilter: (value: BuyerTypeFilter) => void;
  sourceFilter: BuyerSourceFilter;
  setSourceFilter: (value: BuyerSourceFilter) => void;
  marketFilter: string | null;
  setMarketFilter: (value: string | null) => void;
  // Structured investor profile filters (Task 1.1)
  qualificationFilter: BuyerQualificationFilter;
  setQualificationFilter: (value: BuyerQualificationFilter) => void;
  relationshipFilter?: string;
  setRelationshipFilter?: (value: string) => void;
  acquisitionFilter?: string;
  setAcquisitionFilter?: (value: string) => void;
  availabilityFilter: BuyerAvailabilityFilter;
  setAvailabilityFilter: (value: BuyerAvailabilityFilter) => void;
  strategyFilter: BuyerStrategyFilter;
  setStrategyFilter: (value: BuyerStrategyFilter) => void;
  fundingFilter: BuyerFundingFilter;
  setFundingFilter: (value: BuyerFundingFilter) => void;
  representativeFilter: string;
  setRepresentativeFilter: (value: string) => void;
  representatives: BuyerRepresentative[];
  // Relationship ownership (migration 089)
  selectedBuyerIds?: Set<string>;
  toggleBuyerSelection?: (buyerId: string, checked: boolean) => void;
  toggleSelectAllBuyers?: (checked: boolean) => void;
  updateBuyerOwner?: (buyerId: string, ownerOperatorId: string | null) => Promise<void>;
  bulkAssignOwner?: (ownerOperatorId: string | null) => Promise<void>;
  updateBuyerRelationship?: (
    buyerId: string,
    status: string,
    reason?: string | null,
    notes?: string | null,
  ) => Promise<Buyer>;
  recordBuyerMeaningfulInteraction?: (
    buyerId: string,
    notes?: string | null,
  ) => Promise<Buyer>;
  // Investment intelligence numeric filters + sorting (latest vendor data)
  minTransactions: string;
  setMinTransactions: (value: string) => void;
  maxTransactions: string;
  setMaxTransactions: (value: string) => void;
  minPropertiesOwned: string;
  setMinPropertiesOwned: (value: string) => void;
  maxPropertiesOwned: string;
  setMaxPropertiesOwned: (value: string) => void;
  minAvgSalePrice: string;
  setMinAvgSalePrice: (value: string) => void;
  maxAvgSalePrice: string;
  setMaxAvgSalePrice: (value: string) => void;
  intelSort: BuyerIntelSortOption;
  setIntelSort: (value: BuyerIntelSortOption) => void;
  hasActiveFilters: boolean;
  clearFilters: () => void;
  // Details modal (profile + call recordings)
  isDetailsOpen: boolean;
  detailsBuyer: Buyer | null;
  openDetailsModal: (buyer: Buyer) => void;
  closeDetailsModal: () => void;
  /** Inline profile save from the details modal (admin only). */
  saveBuyerDetails: (buyerId: string, updates: Partial<BuyerPayload>) => Promise<Buyer>;
  // Buyer follow-ups (Task 0.6) — shared events keyed by buyer_id
  detailsEvents: EventRecord[];
  detailsEventsLoading: boolean;
  buyerFollowUpError: string | null;
  isBuyerFollowUpOpen: boolean;
  buyerFollowUpTargetId: string | null;
  buyerFollowUpEditingEvent: EventRecord | null;
  buyerFollowUpInitialDate: string;
  buyerFollowUpInitialTime: string;
  buyerFollowUpInitialNotes: string;
  openScheduleBuyerFollowUp: (buyerId: string) => void;
  openRescheduleBuyerFollowUp: (event: EventRecord) => void;
  closeBuyerFollowUpModal: () => void;
  scheduleBuyerFollowUp: (
    leadId: string | null,
    agentId: string | null,
    buyerId: string | null,
    datetime: string,
    notes: string,
    recurrence: RecurrenceConfig | null,
  ) => Promise<void>;
  setBuyerFollowUpStatus: (eventId: string, status: EventStatus) => Promise<void>;
  deleteBuyerFollowUp: (eventId: string) => Promise<void>;
  stopBuyerRecurringFollowUp: (recurrenceId: string) => Promise<void>;
  loadCallLogs: (params: {
    leadId?: string | null;
    agentId?: string | null;
    buyerId?: string | null;
  }) => Promise<CallLog[]>;
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
  // Editor modal (create + edit share one form)
  isEditorOpen: boolean;
  editingBuyer: Buyer | null;
  openCreateModal: () => void;
  openEditModal: (buyer: Buyer) => void;
  closeEditor: () => void;
  saveBuyer: (payload: BuyerPayload) => Promise<void>;
  isSaving: boolean;
  saveError: string | null;
  // Soft-delete
  deleteBuyer: (buyer: Buyer) => Promise<void>;
  busyBuyerId: string | null;
  // Blast history
  blasts: BlastHistoryItem[];
  blastTotal: number;
  blastPage: number;
  blastPages: number;
  blastLoading: boolean;
  blastError: string | null;
  goToBlastPage: (page: number) => void;
  resendBlast: (blast: BlastHistoryItem) => Promise<void>;
  resendingBlastId: string | null;
  approveBlast: (blast: BlastHistoryItem) => Promise<void>;
  previewBlast: (blast: BlastHistoryItem) => Promise<void>;
  approvingBlastId: string | null;
  cancelBlast: (blast: BlastHistoryItem) => Promise<void>;
  cancellingBlastId: string | null;
  blastNotice: string | null;
  blastActionError: string | null;
  // Buyer-facing distribution approval preview (Task 0.1)
  isBlastPreviewOpen: boolean;
  blastPreview: BlastApprovalPreview | null;
  blastPreviewLoading: boolean;
  blastPreviewError: string | null;
  closeBlastPreview: () => void;
  saveBlastDistribution: (leadId: string, payload: BuyerDistributionPayload) => Promise<void>;
  savingBlastDistribution: boolean;
  confirmApproveBlast: () => Promise<void>;
  confirmingBlastApproval: boolean;
  // Market picker data for the editor form
  markets: BuyerMarketOption[];
  marketsError: string | null;
  // Batch text buyers (admin toolbar)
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

export function useBuyers(canViewBlasts = false): UseBuyersResult {
  const [activeTab, setActiveTab] = useState<'buyers' | 'blasts'>('buyers');
  const [blastPage, setBlastPage] = useState(1);

  // ── Search + filters (server-side) ─────────────────────────────────────
  const [search, setSearchValue] = useState('');
  const [typeFilter, setTypeFilterValue] = useState<BuyerTypeFilter>('all');
  const [sourceFilter, setSourceFilterValue] = useState<BuyerSourceFilter>('all');
  const [marketFilter, setMarketFilterValue] = useState<string | null>(null);
  const [qualificationFilter, setQualificationFilterValue] =
    useState<BuyerQualificationFilter>('all');
  const [relationshipFilter, setRelationshipFilterValue] = useState<string>('all');
  const [acquisitionFilter, setAcquisitionFilterValue] = useState<string>('all');
  const [availabilityFilter, setAvailabilityFilterValue] =
    useState<BuyerAvailabilityFilter>('all');
  const [strategyFilter, setStrategyFilterValue] = useState<BuyerStrategyFilter>('all');
  const [fundingFilter, setFundingFilterValue] = useState<BuyerFundingFilter>('all');
  const [representativeFilter, setRepresentativeFilterValue] = useState('');
  const [selectedBuyerIds, setSelectedBuyerIds] = useState<Set<string>>(() => new Set());
  const [minTransactions, setMinTransactions] = useState('');
  const [maxTransactions, setMaxTransactions] = useState('');
  const [minPropertiesOwned, setMinPropertiesOwned] = useState('');
  const [maxPropertiesOwned, setMaxPropertiesOwned] = useState('');
  const [minAvgSalePrice, setMinAvgSalePrice] = useState('');
  const [maxAvgSalePrice, setMaxAvgSalePrice] = useState('');
  const [intelSort, setIntelSort] = useState<BuyerIntelSortOption>('');
  const debouncedSearch = useDebounce(search, 300);

  // Any filter change resets to page 1 so the results stay coherent.
  const setSearch = useCallback((value: string) => {
    setSearchValue(value);
  }, []);
  const setTypeFilter = useCallback((value: BuyerTypeFilter) => {
    setTypeFilterValue(value);
  }, []);
  const setSourceFilter = useCallback((value: BuyerSourceFilter) => {
    setSourceFilterValue(value);
  }, []);
  const setMarketFilter = useCallback((value: string | null) => {
    setMarketFilterValue(value);
  }, []);
  const setRelationshipFilter = useCallback((value: string) => {
    setRelationshipFilterValue(value);
    setSelectedBuyerIds(new Set());
  }, []);

  const setAcquisitionFilter = useCallback((value: string) => {
    setAcquisitionFilterValue(value);
    setSelectedBuyerIds(new Set());
  }, []);

  const setQualificationFilter = useCallback((value: BuyerQualificationFilter) => {
    setQualificationFilterValue(value);
  }, []);
  const setAvailabilityFilter = useCallback((value: BuyerAvailabilityFilter) => {
    setAvailabilityFilterValue(value);
  }, []);
  const setStrategyFilter = useCallback((value: BuyerStrategyFilter) => {
    setStrategyFilterValue(value);
  }, []);
  const setFundingFilter = useCallback((value: BuyerFundingFilter) => {
    setFundingFilterValue(value);
  }, []);
  const setRepresentativeFilter = useCallback((value: string) => {
    setRepresentativeFilterValue(value);
  }, []);
  const clearFilters = useCallback(() => {
    setSearchValue('');
    setTypeFilterValue('all');
    setSourceFilterValue('all');
    setMarketFilterValue(null);
    setQualificationFilterValue('all');
    setRelationshipFilterValue('all');
    setAcquisitionFilterValue('all');
    setAvailabilityFilterValue('all');
    setStrategyFilterValue('all');
    setFundingFilterValue('all');
    setRepresentativeFilterValue('');
    setSelectedBuyerIds(new Set());
    setMinTransactions('');
    setMaxTransactions('');
    setMinPropertiesOwned('');
    setMaxPropertiesOwned('');
    setMinAvgSalePrice('');
    setMaxAvgSalePrice('');
    setIntelSort('');
  }, []);

  // ── Buyer list page (tabs, claims, pagination) ─────────────────────────
  const list = useListPage<Buyer, BuyerListResponse>({
    listType: 'BUYER',
    systemLists: BUYER_SYSTEM_LISTS,
    systemListType: 'BUYER',
    accessFlag: 'buyer_dialer_access',
    deleteListConfirm:
      'Delete this buyer list? Every buyer on it leaves the dialer and is soft-deleted.',
    rowsPerPage: 50,
    fetchPage: ({ activeListId, currentPage, perPage }) => {
      const sortParts = intelSort ? intelSort.split('_') : [];
      const sortDir = sortParts.pop();
      const sortBy = sortParts.join('_');
      // '' = all, '__mine' = mine, '__unassigned' = unassigned, else rep id.
      const representativeIsSentinel =
        representativeFilter === '__mine' || representativeFilter === '__unassigned';
      const ownerParam =
        representativeFilter === '__mine'
          ? 'mine'
          : representativeFilter === '__unassigned'
            ? 'unassigned'
            : representativeFilter || undefined;
      return apiGetBuyers({
        page: currentPage,
        per_page: perPage,
        list_id: activeListId ?? undefined,
        search: debouncedSearch.trim() || undefined,
        buyer_type: typeFilter === 'all' ? undefined : typeFilter,
        source: sourceFilter === 'all' ? undefined : sourceFilter,
        market: marketFilter ?? undefined,
        qualification_status:
          qualificationFilter === 'all' ? undefined : qualificationFilter,
        relationship_status:
          relationshipFilter === 'all' ? undefined : relationshipFilter,
        acquisition_method:
          acquisitionFilter === 'all' ? undefined : acquisitionFilter,
        purchasing_availability:
          availabilityFilter === 'all' ? undefined : availabilityFilter,
        investment_strategy: strategyFilter === 'all' ? undefined : strategyFilter,
        funding_method: fundingFilter === 'all' ? undefined : fundingFilter,
        assigned_representative_id:
          representativeFilter && !representativeIsSentinel
            ? representativeFilter
            : undefined,
        owner: ownerParam,
        min_transactions: parseOptionalNumber(minTransactions),
        max_transactions: parseOptionalNumber(maxTransactions),
        min_properties_owned: parseOptionalNumber(minPropertiesOwned),
        max_properties_owned: parseOptionalNumber(maxPropertiesOwned),
        min_avg_sale_price: parseOptionalNumber(minAvgSalePrice),
        max_avg_sale_price: parseOptionalNumber(maxAvgSalePrice),
        sort_by: sortBy === 'total_transactions' || sortBy === 'properties_owned' || sortBy === 'avg_sale_price'
          ? sortBy
          : undefined,
        sort_dir: sortDir === 'asc' || sortDir === 'desc' ? sortDir : undefined,
      });
    },
    pageDeps: () => [
      debouncedSearch, typeFilter, sourceFilter, marketFilter,
      qualificationFilter, relationshipFilter, acquisitionFilter, availabilityFilter, strategyFilter, fundingFilter,
      representativeFilter,
      minTransactions, maxTransactions, minPropertiesOwned, maxPropertiesOwned,
      minAvgSalePrice, maxAvgSalePrice, intelSort,
    ],
  });
  const { onPageChange } = list;

  // Any filter change resets the page (the list hook owns the page counter).
  useEffect(() => {
    onPageChange(1);
    // Filter values are the trigger; onPageChange is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    debouncedSearch, typeFilter, sourceFilter, marketFilter,
    qualificationFilter, relationshipFilter, acquisitionFilter, availabilityFilter, strategyFilter, fundingFilter,
    representativeFilter,
    minTransactions, maxTransactions, minPropertiesOwned, maxPropertiesOwned,
    minAvgSalePrice, maxAvgSalePrice, intelSort,
  ]);

  // ── Relationship representative options (buyer scope, static) ──────────
  const { data: representatives } = useApiData<BuyerRepresentative[]>(
    () => apiGetBuyerRepresentatives(),
    [],
  );

  // ── Blast history ──────────────────────────────────────────────────────
  const {
    data: blastsData,
    error: blastError,
    isLoading: blastLoading,
    refetch: refetchBlasts,
  } = useApiData(
    () =>
      canViewBlasts
        ? apiGetBlastHistory({ page: blastPage, per_page: BLASTS_PER_PAGE })
        : Promise.resolve({ items: [], total: 0, page: 1, per_page: BLASTS_PER_PAGE, pages: 0 }),
    [blastPage, canViewBlasts],
  );

  // ── Market picker data (static — loads once) ───────────────────────────
  const { data: markets, error: marketsError } = useApiData<BuyerMarketOption[]>(
    () => apiGetBuyerMarkets(),
    [],
  );

  // ── Batch text buyers (admin toolbar) ──────────────────────────────────
  const [isBatchTextOpen, setIsBatchTextOpen] = useState(false);
  const [batchTextSending, setBatchTextSending] = useState(false);
  const [batchTextError, setBatchTextError] = useState<string | null>(null);

  const handleBatchText = useCallback(
    async (
      templateKey: SmsTemplateKey | null,
      recipients: SmsBatchRecipient[],
      body?: string,
      listIds?: string[],
    ): Promise<SmsBatchResult> => {
      setBatchTextSending(true);
      setBatchTextError(null);
      try {
        return await apiSendSmsBatch(templateKey, recipients, body, listIds);
      } catch (err) {
        setBatchTextError(err instanceof Error ? err.message : 'Failed to queue batch text.');
        throw err;
      } finally {
        setBatchTextSending(false);
      }
    },
    [],
  );

  // ── Editor modal ───────────────────────────────────────────────────────
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingBuyer, setEditingBuyer] = useState<Buyer | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const openCreateModal = useCallback(() => {
    setEditingBuyer(null);
    setSaveError(null);
    setIsEditorOpen(true);
  }, []);

  const openEditModal = useCallback((buyer: Buyer) => {
    setEditingBuyer(buyer);
    setSaveError(null);
    setIsEditorOpen(true);
  }, []);

  const closeEditor = useCallback(() => {
    setIsEditorOpen(false);
    setEditingBuyer(null);
    setSaveError(null);
  }, []);

  const saveBuyer = useCallback(
    async (payload: BuyerPayload) => {
      setIsSaving(true);
      setSaveError(null);
      try {
        if (editingBuyer) {
          await apiUpdateBuyer(editingBuyer.id, payload);
        } else {
          await apiCreateBuyer(payload);
        }
        setIsEditorOpen(false);
        setEditingBuyer(null);
        await list.refetchPage();
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Failed to save buyer');
      } finally {
        setIsSaving(false);
      }
    },
    [editingBuyer, list],
  );

  // ── Details modal (read-only profile + call history) ───────────────────
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [detailsBuyer, setDetailsBuyer] = useState<Buyer | null>(null);

  const openDetailsModal = useCallback((buyer: Buyer) => {
    setDetailsBuyer(buyer);
    setIsDetailsOpen(true);
  }, []);

  const closeDetailsModal = useCallback(() => {
    setIsDetailsOpen(false);
    setDetailsBuyer(null);
  }, []);

  // Relationship ownership handlers (migration 089)
  const toggleBuyerSelection = useCallback((buyerId: string, checked: boolean) => {
    setSelectedBuyerIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(buyerId);
      else next.delete(buyerId);
      return next;
    });
  }, []);

  const toggleSelectAllBuyers = useCallback((checked: boolean) => {
    setSelectedBuyerIds(
      checked ? new Set(list.items.map((b) => b.id)) : new Set(),
    );
  }, [list.items]);

  const updateBuyerOwner = useCallback(
    async (buyerId: string, ownerOperatorId: string | null) => {
      const current =
        detailsBuyer?.id === buyerId
          ? detailsBuyer
          : list.items.find((b) => b.id === buyerId);
      let reason: string | undefined;
      if (current?.assigned_representative_id) {
        const entered = window.prompt('Reason for changing relationship ownership (required):');
        if (entered === null) throw new Error('Ownership change cancelled');
        reason = entered.trim();
        if (!reason) throw new Error('A reason is required when transferring or removing ownership.');
      }
      const updated = await apiUpdateBuyerOwner(buyerId, ownerOperatorId, reason);
      list.setPageData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((b) => (b.id === buyerId ? { ...b, ...updated } : b)),
            }
          : prev,
      );
      setDetailsBuyer((prev) =>
        prev && prev.id === buyerId ? { ...prev, ...updated } : prev,
      );
    },
    [list.setPageData, detailsBuyer, list.items],
  );

  const bulkAssignOwner = useCallback(
    async (ownerOperatorId: string | null) => {
      const ids = [...selectedBuyerIds];
      if (ids.length === 0) return;
      const changingExisting = list.items.some(
        (b) =>
          selectedBuyerIds.has(b.id) &&
          b.assigned_representative_id &&
          b.assigned_representative_id !== ownerOperatorId,
      );
      let reason: string | undefined;
      if (changingExisting) {
        const entered = window.prompt(
          'Reason for bulk ownership change (required when transferring/removing existing ownership):',
        );
        if (entered === null) return;
        reason = entered.trim();
        if (!reason) {
          throw new Error('A reason is required when bulk transferring or removing ownership.');
        }
      }
      await apiBulkUpdateBuyerOwner(ids, ownerOperatorId, reason);
      setSelectedBuyerIds(new Set());
      await list.refetchPage();
    },
    [selectedBuyerIds, list],
  );

  // Phase 1: explicit relationship status change — independent of
  // qualification and purchasing availability.
  const updateBuyerRelationship = useCallback(
    async (buyerId: string, status: string, reason?: string | null, notes?: string | null) => {
      const updated = await apiUpdateBuyerRelationship(buyerId, {
        status,
        ...(reason ? { reason } : {}),
        ...(notes ? { notes } : {}),
      });
      list.setPageData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((b) => (b.id === buyerId ? { ...b, ...updated } : b)),
            }
          : prev,
      );
      setDetailsBuyer((prev) =>
        prev && prev.id === buyerId ? { ...prev, ...updated } : prev,
      );
      return updated;
    },
    [list.setPageData],
  );

  const recordBuyerMeaningfulInteraction = useCallback(
    async (buyerId: string, notes?: string | null) => {
      const updated = await apiRecordBuyerMeaningfulInteraction(buyerId, {
        notes: notes ?? null,
      });
      list.setPageData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((b) => (b.id === buyerId ? { ...b, ...updated } : b)),
            }
          : prev,
      );
      setDetailsBuyer((prev) =>
        prev && prev.id === buyerId ? { ...prev, ...updated } : prev,
      );
      return updated;
    },
    [list.setPageData],
  );

  // ── Buyer follow-ups (Task 0.6: shared events via buyer_id) ─────────────
  const [detailsEvents, setDetailsEvents] = useState<EventRecord[]>([]);
  const [detailsEventsLoading, setDetailsEventsLoading] = useState(false);
  const [buyerFollowUpError, setBuyerFollowUpError] = useState<string | null>(null);
  const [isBuyerFollowUpOpen, setIsBuyerFollowUpOpen] = useState(false);
  const [buyerFollowUpTargetId, setBuyerFollowUpTargetId] = useState<string | null>(null);
  const [buyerFollowUpEditingEvent, setBuyerFollowUpEditingEvent] = useState<EventRecord | null>(null);
  const [buyerFollowUpInitialDate, setBuyerFollowUpInitialDate] = useState('');
  const [buyerFollowUpInitialTime, setBuyerFollowUpInitialTime] = useState('');
  const [buyerFollowUpInitialNotes, setBuyerFollowUpInitialNotes] = useState('');

  const reloadDetailsEvents = useCallback(async (buyerId: string) => {
    try {
      const events = await apiGetBuyerEvents(buyerId);
      setDetailsEvents(events);
    } catch {
      setDetailsEvents([]);
    }
  }, []);

  // Load the opened buyer's scheduled callbacks/reminders; the API hides
  // events for soft-deleted buyers, so deleted profiles show none. Restoring
  // the buyer brings the same events back automatically.
  useEffect(() => {
    if (!isDetailsOpen || !detailsBuyer?.id) {
      setDetailsEvents([]);
      return;
    }
    let cancelled = false;
    setDetailsEventsLoading(true);
    apiGetBuyerEvents(detailsBuyer.id)
      .then((events) => {
        if (!cancelled) setDetailsEvents(events);
      })
      .catch(() => {
        if (!cancelled) setDetailsEvents([]);
      })
      .finally(() => {
        if (!cancelled) setDetailsEventsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDetailsOpen, detailsBuyer?.id]);

  // Deep-link support: the calendar day list and dashboard reminders navigate
  // to /buyers?buyer=<id> to open a specific buyer's details modal. Read the
  // param once on mount, fetch the full record, then hand off to the same
  // modal-opening path as a table row click (mirrors /agents?agent=).
  useEffect(() => {
    const buyerId = new URLSearchParams(window.location.search).get('buyer');
    if (!buyerId) return;
    apiGetBuyer(buyerId)
      .then((buyer) => {
        setDetailsBuyer(buyer);
        setIsDetailsOpen(true);
      })
      .catch((e) => console.error('Failed to open deep-linked buyer:', e));
    // Mount-only — the param stays in the URL so a reload reopens the modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeBuyerFollowUpModal = useCallback(() => {
    setIsBuyerFollowUpOpen(false);
    setBuyerFollowUpEditingEvent(null);
    setBuyerFollowUpTargetId(null);
    setBuyerFollowUpInitialDate('');
    setBuyerFollowUpInitialTime('');
    setBuyerFollowUpInitialNotes('');
  }, []);

  const openScheduleBuyerFollowUp = useCallback((buyerId: string) => {
    setBuyerFollowUpError(null);
    setBuyerFollowUpTargetId(buyerId);
    setBuyerFollowUpEditingEvent(null);
    setBuyerFollowUpInitialDate('');
    setBuyerFollowUpInitialTime('');
    setBuyerFollowUpInitialNotes('');
    setIsBuyerFollowUpOpen(true);
  }, []);

  const openRescheduleBuyerFollowUp = useCallback(
    (event: EventRecord) => {
      setBuyerFollowUpError(null);
      const dt = new Date(event.event_time);
      const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      setBuyerFollowUpTargetId(event.buyer_id ?? detailsBuyer?.id ?? null);
      setBuyerFollowUpEditingEvent(event);
      setBuyerFollowUpInitialDate(dateStr);
      setBuyerFollowUpInitialTime(timeStr);
      setBuyerFollowUpInitialNotes(event.notes || '');
      setIsBuyerFollowUpOpen(true);
    },
    [detailsBuyer?.id],
  );

  const scheduleBuyerFollowUp = useCallback(
    async (
      _leadId: string | null,
      _agentId: string | null,
      buyerId: string | null,
      datetime: string,
      notes: string,
      recurrence: RecurrenceConfig | null,
      assignedOperatorId: string | null = null,
    ) => {
      const targetBuyerId = buyerId ?? buyerFollowUpTargetId ?? detailsBuyer?.id ?? null;
      if (!targetBuyerId) return;
      setBuyerFollowUpError(null);
      try {
        if (buyerFollowUpEditingEvent) {
          await apiUpdateEvent(buyerFollowUpEditingEvent.id, {
            event_time: datetime,
            notes,
          });
        } else {
          await apiCreateEvent({
            lead_id: null,
            agent_id: null,
            buyer_id: targetBuyerId,
            event_time: datetime,
            notes,
            assigned_operator_id: assignedOperatorId,
            ...(recurrence
              ? {
                  recurrence_weekdays: recurrence.weekdays,
                  recurrence_times: recurrence.times,
                  recurrence_until: recurrence.until,
                }
              : {}),
          });
        }
        closeBuyerFollowUpModal();
        await reloadDetailsEvents(targetBuyerId);
      } catch (err) {
        setBuyerFollowUpError(
          err instanceof Error ? err.message : 'Failed to schedule the buyer follow-up.',
        );
        closeBuyerFollowUpModal();
      }
    },
    [
      buyerFollowUpEditingEvent,
      buyerFollowUpTargetId,
      detailsBuyer?.id,
      closeBuyerFollowUpModal,
      reloadDetailsEvents,
    ],
  );

  const setBuyerFollowUpStatus = useCallback(
    async (eventId: string, status: EventStatus) => {
      setBuyerFollowUpError(null);
      try {
        await apiUpdateEvent(eventId, { status });
        if (detailsBuyer?.id) await reloadDetailsEvents(detailsBuyer.id);
      } catch (err) {
        setBuyerFollowUpError(
          err instanceof Error ? err.message : 'Failed to update the buyer follow-up.',
        );
      }
    },
    [detailsBuyer?.id, reloadDetailsEvents],
  );

  const deleteBuyerFollowUp = useCallback(
    async (eventId: string) => {
      if (!confirm('Move this buyer follow-up to trash?')) return;
      setBuyerFollowUpError(null);
      try {
        await apiDeleteEvent(eventId);
        if (detailsBuyer?.id) await reloadDetailsEvents(detailsBuyer.id);
      } catch (err) {
        setBuyerFollowUpError(
          err instanceof Error ? err.message : 'Failed to delete the buyer follow-up.',
        );
      }
    },
    [detailsBuyer?.id, reloadDetailsEvents],
  );

  const stopBuyerRecurringFollowUp = useCallback(
    async (recurrenceId: string) => {
      if (
        !confirm(
          'Stop this recurring buyer follow-up? All occurrences will be removed from the calendar and no new ones will be scheduled.',
        )
      ) {
        return;
      }
      setBuyerFollowUpError(null);
      try {
        await apiStopRecurringEvents(recurrenceId);
        if (detailsBuyer?.id) await reloadDetailsEvents(detailsBuyer.id);
      } catch (err) {
        setBuyerFollowUpError(
          err instanceof Error ? err.message : 'Failed to stop the recurring buyer follow-up.',
        );
      }
    },
    [detailsBuyer?.id, reloadDetailsEvents],
  );

  // Inline profile edit from the details modal. PATCH returns the normalized
  // buyer; sync both the details view and the visible list row without a
  // full refetch. Errors propagate so the modal keeps the draft open.
  const saveBuyerDetails = useCallback(
    async (buyerId: string, updates: Partial<BuyerPayload>): Promise<Buyer> => {
      const updated = await apiUpdateBuyer(buyerId, updates);
      setDetailsBuyer((prev) => (prev && prev.id === buyerId ? updated : prev));
      list.setPageData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((b) => (b.id === buyerId ? updated : b)),
            }
          : prev,
      );
      return updated;
    },
    [list],
  );

  const loadCallLogs = useCallback(
    (params: { leadId?: string | null; agentId?: string | null; buyerId?: string | null }) =>
      apiGetCallLogs(params),
    [],
  );

  // ── Soft-delete ────────────────────────────────────────────────────────
  const [busyBuyerId, setBusyBuyerId] = useState<string | null>(null);

  const deleteBuyer = useCallback(
    async (buyer: Buyer) => {
      if (!window.confirm(`Remove ${buyer.full_name} from the buyer list?`)) return;
      setBusyBuyerId(buyer.id);
      try {
        await apiDeleteBuyer(buyer.id);
        await list.refetchPage();
      } finally {
        setBusyBuyerId(null);
      }
    },
    [list],
  );

  // ── Blast history + approval actions ───────────────────────────────────
  const [resendingBlastId, setResendingBlastId] = useState<string | null>(null);
  const [approvingBlastId, setApprovingBlastId] = useState<string | null>(null);
  const [cancellingBlastId, setCancellingBlastId] = useState<string | null>(null);
  const [blastNotice, setBlastNotice] = useState<string | null>(null);
  const [blastActionError, setBlastActionError] = useState<string | null>(null);
  const [isBlastPreviewOpen, setIsBlastPreviewOpen] = useState(false);
  const [blastPreview, setBlastPreview] = useState<BlastApprovalPreview | null>(null);
  const [blastPreviewLoading, setBlastPreviewLoading] = useState(false);
  const [blastPreviewError, setBlastPreviewError] = useState<string | null>(null);
  const [savingBlastDistribution, setSavingBlastDistribution] = useState(false);
  const [confirmingBlastApproval, setConfirmingBlastApproval] = useState(false);

  const loadBlastPreview = useCallback(async (blast: BlastHistoryItem) => {
    setApprovingBlastId(blast.id);
    setBlastPreview(null);
    setBlastPreviewError(null);
    setBlastPreviewLoading(true);
    setIsBlastPreviewOpen(true);
    setBlastNotice(null);
    setBlastActionError(null);
    try {
      const preview = await apiGetBlastPreview(blast.id);
      setBlastPreview(preview);
    } catch (err) {
      setBlastPreviewError(err instanceof Error ? err.message : 'Failed to load blast preview');
    } finally {
      setBlastPreviewLoading(false);
      setApprovingBlastId(null);
    }
  }, []);

  const resendBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      if (!blast.lead_id) return;
      if (
        !window.confirm(
          `Queue a fresh buyer blast for "${blast.lead_address ?? blast.lead_id}"? ` +
            'This cancels the active blast and waits for approval again.',
        )
      ) {
        return;
      }
      setResendingBlastId(blast.id);
      setBlastNotice(null);
      setBlastActionError(null);
      try {
        const result = await apiTriggerBlast(blast.lead_id, true);
        setBlastNotice(
          `Blast queued for approval — ${result.recipient_count} buyer(s) matched. ` +
            'Approve it to send.',
        );
        await refetchBlasts();
      } catch (err) {
        setBlastActionError(err instanceof Error ? err.message : 'Failed to queue blast');
      } finally {
        setResendingBlastId(null);
      }
    },
    [refetchBlasts],
  );

  const approveBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      // The approval button now opens the review preview instead of sending
      // immediately: buyer-facing price, content, recipients, and attachments
      // must be explicitly reviewed before confirmation.
      await loadBlastPreview(blast);
    },
    [loadBlastPreview],
  );

  const previewBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      await loadBlastPreview(blast);
    },
    [loadBlastPreview],
  );

  const closeBlastPreview = useCallback(() => {
    setIsBlastPreviewOpen(false);
    setBlastPreview(null);
    setBlastPreviewError(null);
    setBlastPreviewLoading(false);
  }, []);

  const saveBlastDistribution = useCallback(
    async (leadId: string, payload: BuyerDistributionPayload) => {
      setSavingBlastDistribution(true);
      setBlastPreviewError(null);
      setBlastActionError(null);
      try {
        await apiUpdateBuyerDistribution(leadId, payload);
        if (blastPreview?.blast_id) {
          const refreshed = await apiGetBlastPreview(blastPreview.blast_id);
          setBlastPreview(refreshed);
        }
        setBlastNotice(
          'Buyer-facing terms saved — review the refreshed preview before approving.',
        );
        await refetchBlasts();
      } catch (err) {
        setBlastPreviewError(
          err instanceof Error ? err.message : 'Failed to save buyer-facing terms',
        );
      } finally {
        setSavingBlastDistribution(false);
      }
    },
    [blastPreview, refetchBlasts],
  );

  const confirmApproveBlast = useCallback(async () => {
    if (!blastPreview) return;
    const blastId = blastPreview.blast_id;
    const recipientCount = blastPreview.recipient_count;
    setConfirmingBlastApproval(true);
    setApprovingBlastId(blastId);
    setBlastPreviewError(null);
    setBlastActionError(null);
    try {
      await apiApproveBlast(blastId, blastPreview.preview_hash);
      setBlastNotice(
        `Blast approved — emails to ${recipientCount} buyer(s) are being sent.`,
      );
      setIsBlastPreviewOpen(false);
      setBlastPreview(null);
      await refetchBlasts();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to approve blast';
      setBlastPreviewError(message);
      setBlastActionError(message);
      // Terms may have changed since the preview was generated; refresh it so
      // the admin reviews the current content before trying again.
      try {
        const refreshed = await apiGetBlastPreview(blastId);
        setBlastPreview(refreshed);
      } catch {
        // Keep the original error and current preview visible.
      }
    } finally {
      setConfirmingBlastApproval(false);
      setApprovingBlastId(null);
    }
  }, [blastPreview, refetchBlasts]);

  const cancelBlast = useCallback(
    async (blast: BlastHistoryItem) => {
      if (!window.confirm(
        `Cancel the queued blast for "${blast.lead_address ?? blast.lead_id}"? ` +
          'No buyer will be emailed.',
      )) {
        return;
      }
      setCancellingBlastId(blast.id);
      setBlastNotice(null);
      setBlastActionError(null);
      try {
        await apiCancelBlast(blast.id);
        setBlastNotice('Blast cancelled — no buyer was emailed.');
        await refetchBlasts();
      } catch (err) {
        setBlastActionError(err instanceof Error ? err.message : 'Failed to cancel blast');
      } finally {
        setCancellingBlastId(null);
      }
    },
    [refetchBlasts],
  );

  const blasts = blastsData?.items ?? [];
  const blastTotal = blastsData?.total ?? 0;
  const blastPages = blastsData?.pages ?? 1;

  const hasActiveFilters =
    search.trim().length > 0 ||
    typeFilter !== 'all' ||
    sourceFilter !== 'all' ||
    marketFilter !== null ||
    qualificationFilter !== 'all' ||
    relationshipFilter !== 'all' ||
    acquisitionFilter !== 'all' ||
    availabilityFilter !== 'all' ||
    strategyFilter !== 'all' ||
    fundingFilter !== 'all' ||
    representativeFilter.length > 0 ||
    minTransactions.trim().length > 0 ||
    maxTransactions.trim().length > 0 ||
    minPropertiesOwned.trim().length > 0 ||
    maxPropertiesOwned.trim().length > 0 ||
    minAvgSalePrice.trim().length > 0 ||
    maxAvgSalePrice.trim().length > 0 ||
    intelSort !== '';

  return {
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
    relationshipFilter,
    setRelationshipFilter,
    acquisitionFilter,
    setAcquisitionFilter,
    availabilityFilter,
    setAvailabilityFilter,
    strategyFilter,
    setStrategyFilter,
    fundingFilter,
    setFundingFilter,
    representativeFilter,
    setRepresentativeFilter,
    representatives: representatives ?? [],
    selectedBuyerIds,
    toggleBuyerSelection,
    toggleSelectAllBuyers,
    updateBuyerOwner,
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
    loadCallLogs,
    createRecordingAudioUrl: apiCreateRecordingAudioUrl,
    isEditorOpen,
    editingBuyer,
    openCreateModal,
    openEditModal,
    closeEditor,
    saveBuyer,
    isSaving,
    saveError,
    deleteBuyer,
    busyBuyerId,
    blasts,
    blastTotal,
    blastPage,
    blastPages,
    blastLoading,
    blastError,
    goToBlastPage: setBlastPage,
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
    markets: markets ?? [],
    marketsError,
    isBatchTextOpen,
    setIsBatchTextOpen,
    batchTextSending,
    batchTextError,
    onBatchText: handleBatchText,
  };
}


// ── Structured investment buy box vocabulary (Task 1.2, migration 085) ────
// Mirrors backend buyers/schemas.py BUY_BOX_* constants, the migration 085
// CHECK constraints and lib/types.ts unions — change all copies together.
export const BUY_BOX_PROPERTY_TYPES = [
  'single_family',
  'duplex',
  'triplex',
  'fourplex',
  'multifamily',
  'townhouse',
  'condominium',
  'manufactured_home',
  'vacant_land',
  'other',
] as const;

export const BUY_BOX_RENOVATION_SEVERITIES = [
  'turnkey',
  'cosmetic',
  'moderate',
  'heavy',
  'full_gut',
  'teardown',
] as const;

export const BUY_BOX_COVERAGE_SCOPES = ['local', 'statewide', 'nationwide'] as const;

export const BUY_BOX_OCCUPANCY_PREFERENCES = [
  'vacant',
  'occupied',
  'owner_occupied',
  'tenant_occupied',
] as const;

export const BUY_BOX_CRITERIA = [
  'geography',
  'investment_strategy',
  'acquisition_price',
  'arv',
  'property_types',
  'bedrooms',
  'bathrooms',
  'square_feet',
  'year_built',
  'lot_size',
  'renovation_budget',
  'renovation_severity',
  'occupancy',
  'funding',
  'max_percent_of_arv',
  'min_projected_profit',
] as const;

export const DEFAULT_BUY_BOX_HARD_REQUIREMENTS: BuyBoxCriterion[] = [
  'geography',
  'investment_strategy',
  'acquisition_price',
  'property_types',
];

export const BUY_BOX_PROPERTY_TYPE_LABELS: Record<string, string> = {
  single_family: 'Single-family',
  duplex: 'Duplex',
  triplex: 'Triplex',
  fourplex: 'Fourplex',
  multifamily: 'Multifamily',
  townhouse: 'Townhouse',
  condominium: 'Condominium',
  manufactured_home: 'Manufactured home',
  vacant_land: 'Vacant land',
  other: 'Other',
};

export const BUY_BOX_RENOVATION_SEVERITY_LABELS: Record<string, string> = {
  turnkey: 'Turnkey',
  cosmetic: 'Cosmetic',
  moderate: 'Moderate',
  heavy: 'Heavy',
  full_gut: 'Full gut',
  teardown: 'Teardown',
};

export const BUY_BOX_COVERAGE_SCOPE_LABELS: Record<string, string> = {
  local: 'Specific markets / ZIPs / counties',
  statewide: 'Statewide',
  nationwide: 'Nationwide',
};

export const BUY_BOX_OCCUPANCY_PREFERENCE_LABELS: Record<string, string> = {
  vacant: 'Vacant',
  occupied: 'Occupied',
  owner_occupied: 'Owner-occupied',
  tenant_occupied: 'Tenant-occupied',
};

export const BUY_BOX_CRITERION_LABELS: Record<string, string> = {
  geography: 'Geography (markets, ZIPs, counties)',
  investment_strategy: 'Investment strategy',
  acquisition_price: 'Acquisition price',
  arv: 'ARV',
  property_types: 'Property types',
  bedrooms: 'Bedrooms',
  bathrooms: 'Bathrooms',
  square_feet: 'Square footage',
  year_built: 'Year built',
  lot_size: 'Lot size',
  renovation_budget: 'Renovation budget',
  renovation_severity: 'Renovation severity',
  occupancy: 'Occupancy',
  funding: 'Funding',
  max_percent_of_arv: 'Maximum % of ARV',
  min_projected_profit: 'Minimum projected profit',
};

export function buyBoxPropertyTypeLabel(value: string): string {
  return BUY_BOX_PROPERTY_TYPE_LABELS[value] ?? value;
}

export function buyBoxRenovationSeverityLabel(value: string): string {
  return BUY_BOX_RENOVATION_SEVERITY_LABELS[value] ?? value;
}

export function buyBoxCoverageScopeLabel(value: string): string {
  return BUY_BOX_COVERAGE_SCOPE_LABELS[value] ?? value;
}

export function buyBoxOccupancyPreferenceLabel(value: string): string {
  return BUY_BOX_OCCUPANCY_PREFERENCE_LABELS[value] ?? value;
}

export function buyBoxCriterionLabel(value: string): string {
  return BUY_BOX_CRITERION_LABELS[value] ?? value;
}

/** Human-readable "City, ST" / "Entire state" label for a buy box market. */
export function buyBoxMarketLabel(market: { city?: string | null; state: string }): string {
  return market.city ? `${market.city}, ${market.state}` : `${market.state} (statewide)`;
}
