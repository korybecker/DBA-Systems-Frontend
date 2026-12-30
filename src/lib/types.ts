/**
 * Shared TypeScript interfaces matching the backend API responses.
 */

/**
 * Phase 1 relationship-lifecycle vocabulary (migration 092). Mirrors
 * backend/core/relationships.py — status ids are canonical machine values;
 * 'Active Deals' is accepted only as a temporary legacy input alias that the
 * backend normalizes to 'Active'.
 */
export type RelationshipStatus = 'Cold' | 'Nurture' | 'Active' | 'Dormant' | 'Disqualified';

/** Durable original-acquisition methods (backend/core/acquisition.py). */
export type AcquisitionMethod =
  | 'listing_scrape'
  | 'directory_scrape'
  | 'csv_import'
  | 'website_registration'
  | 'referral'
  | 'inbound'
  | 'manual_entry'
  | 'prospect_conversion'
  | 'other'
  | 'unknown';

/** One active durable campaign membership (agent/buyer/lead). */
export interface CampaignMembership {
  id: string;
  entity_type: 'lead' | 'agent' | 'buyer';
  entity_id: string;
  campaign_list_id: string;
  campaign_list_name?: string | null;
  list_type?: string | null;
  added_at: string;
  added_by_operator_id?: string | null;
  membership_origin?: string | null;
  removed_at?: string | null;
  removal_reason?: string | null;
}

export interface PendingCommitment {
  id: string;
  event_time: string;
  is_overdue: boolean;
  status: 'overdue' | 'upcoming' | string;
  assigned_operator_id?: string | null;
  assigned_operator_name?: string | null;
  scheduled_by_operator_id?: string | null;
  scheduled_by_name?: string | null;
  scheduled_at?: string | null;
  notes?: string | null;
}

export interface MeaningfulInteractionRecord {
  id: string;
  entity_type: string;
  entity_id: string;
  source_type: 'call' | 'sms' | 'manual_conversation' | string;
  source_id?: string | null;
  notes?: string | null;
  logged_by_operator_id?: string | null;
  logged_by_name?: string | null;
  occurred_at: string;
  created_at: string;
  source_label?: string;
}

export interface SharedRelationshipFields {
  relationship_status?: RelationshipStatus | string | null;
  relationship_established_at?: string | null;
  relationship_status_changed_at?: string | null;
  relationship_status_reason?: string | null;
  relationship_status_notes?: string | null;
  last_meaningful_interaction_at?: string | null;
  next_check_in_at?: string | null;
  maintenance_interval_days?: number | null;
  maintenance_due_at?: string | null;
  maintenance_overdue?: boolean;
  next_commitment_at?: string | null;
  next_overdue_commitment_at?: string | null;
  commitment_pending?: boolean;
  commitment_overdue?: boolean;
  upcoming_commitment_count?: number;
  overdue_commitment_count?: number;
  pending_commitments?: PendingCommitment[];
  meaningful_interactions?: MeaningfulInteractionRecord[];
  uncontacted?: boolean | null;
  contact_attempted?: boolean | null;
  successfully_contacted?: boolean | null;
  productive_relationship?: boolean | null;
  acquisition_method?: AcquisitionMethod | string | null;
  acquisition_source?: string | null;
  acquired_by_operator_id?: string | null;
  acquired_by_name?: string | null;
  acquired_at?: string | null;
  acquisition_metadata?: string | null;
  referring_operator_id?: string | null;
  referring_external?: string | null;
  campaign_memberships?: CampaignMembership[];
}

export interface Lead extends SharedRelationshipFields {
  id: string;
  source_url: string | null;
  address: string;
  listed_price: number | null;
  arv_override: number | null;
  owner_name: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  lead_source: string | null;
  agent_id: string | null;
  list_id: string | null;
  // Durable buyer-source intent (migration 067). It survives No Answer /
  // Nurture / Call Again list moves, unlike the list-level is_buyer_list flag.
  buyer_intent?: boolean;
  // Meta/Facebook ad attribution (Ad Creative feature). Raw provenance is
  // captured at leadgen ingest; ad_creative_media_type/label are resolved
  // server-side and are null for organic / non-Facebook / unattributed leads.
  facebook_ad_id: string | null;
  facebook_adset_id: string | null;
  facebook_adset_name: string | null;
  facebook_ad_name: string | null;
  ad_creative_media_type: 'image' | 'video' | null;
  ad_creative_label: string | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  year_built: number | null;
  dom: number | null;
  price_cuts: number[] | null;
  raw_description: string | null;
  notes: string | null;
  // Notes attribution (migration 089): last operator to edit notes.
  notes_updated_by_operator_id?: string | null;
  notes_updated_by_name?: string | null;
  // Seller-prospect assignment (Phase 1): employee responsible for working
  // this lead — distinct from property owner (owner_name/owner_phone) and
  // from the related agent's relationship owner (agent_owner_operator_id).
  assigned_representative_id?: string | null;
  assigned_representative_name?: string | null;
  // Phase 5C: authoritative responsible acquisitions representative for the
  // property opportunity, distinct from relationship/outreach ownership.
  opportunity_owner_operator_id?: string | null;
  opportunity_owner_name?: string | null;
  opportunity_reassignment_required?: number | boolean | null;
  // Related agent relationship owner (display convenience when available).
  agent_owner_operator_id?: string | null;
  agent_owner_name?: string | null;
  // Agent-listing context surfaced when this row came from the agents'
  // LATERAL listing join (power-dialer agent mode): the listing's address and
  // price. `property_price` is integer cents (like the DB storage). Null or
  // absent for off-market prospects. (Previously untyped — known drift closed.)
  property_address?: string | null;
  property_price?: number | null;
  kanban_stage: string;
  estimated_repairs: number | null;
  hvac_condition: string | null;
  roof_condition: string | null;
  motivation_level: string | null;
  offer_type: string | null;
  loi_pdf_path: string | null;
  offer_submitted_at: string | null;
  contract_signed_at: string | null;
  verbal_offer_given_at: string | null;
  verbal_offer_given_by: string | null;
  next_follow_up_at: string | null;
  potential_contacts: string | null;
  // Most recent inbound call (derived from call_logs in LeadService.get_leads)
  // — powers the "Last Callback" column on the Callbacks list.
  last_inbound_call_at: string | null;
  // Dial counters derived from call_logs (LeadService): outbound attempts
  // (repeat dials included) and how many the contact answered. Powers the
  // dialer follow-up/touch counter. Required (server always emits them).
  call_count: number;
  answered_count: number;
  // Agent-only (present when the dialer runs in agent mode): the monotonic
  // No-Answer attempt count that gates the No Answer action.
  no_answer_count?: number;
  created_at: string;
  updated_at: string;
}

export interface LeadListResponse {
  items: Lead[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

/**
 * Slim lead shape returned by GET /api/leads/board (the kanban board).
 * Only the fields a board card paints — mirrors the backend BoardLeadCard.
 * Deliberately narrower than Lead so the board never drags the fat row
 * projection (notes, raw_description, Meta attribution) over the wire.
 */
export interface BoardLead {
  id: string;
  address: string;
  owner_name: string | null;
  listed_price: number | null;
  lead_source: string | null;
  kanban_stage: string;
  created_at: string;
  // Agent attribution drives the board's per-stage agent grouping (one card per
  // agent, expandable to its properties). Null for off-market leads with no
  // referring agent, which stay individual cards.
  agent_id: string | null;
  agent_name: string | null;
  // Verbal-offer marker (migration 054 retired its stage): rendered as a badge
  // so the info survives without a dedicated column.
  verbal_offer_given_at: string | null;
}

export interface LeadBoardResponse {
  items: BoardLead[];
  total: number;
}

/**
 * Event lifecycle status — mirrors the events.status CHECK constraint in
 * backend/db/connection.py and VALID_EVENT_STATUSES in backend/events/schemas.py.
 * Update every copy together.
 */
export type EventStatus = 'Pending' | 'Completed' | 'Canceled' | 'No Show';

export type EventPurpose = 'follow_up' | 'appointment' | 'callback';

export interface CalendarDayItem {
  id: string;
  event_time: string;
  status: EventStatus;
  lead_id: string | null;
  agent_id: string | null;
  // Buyer follow-ups (Task 0.6): present on buyer-owned events.
  buyer_id?: string | null;
  // Operator attribution / appointment assignee (migration 086): creator
  // username + assignee id/display name. Assignee fields are null on legacy
  // unassigned rows (visible in every calendar view).
  operator_id?: string | null;
  assigned_operator_id?: string | null;
  assigned_operator_name?: string | null;
  // Follow-up attribution (migration 089): Assigned By / Created By /
  // Completed By stay distinct from the assignee.
  assigned_by_operator_id?: string | null;
  assigned_by_operator_name?: string | null;
  completed_by_operator_id?: string | null;
  completed_by_operator_name?: string | null;
  created_by_operator_name?: string | null;
  address: string | null;
  kanban_stage: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  listed_price: number | null;
  lead_source: string | null;
  lead_notes: string | null;
  agent_name: string | null;
  agent_phone: string | null;
  agent_email: string | null;
  // Joined buyer fields (Task 0.6, from the buyers table).
  buyer_name?: string | null;
  buyer_phone?: string | null;
  buyer_email?: string | null;
  // Recurring-series fields (migration 025): set on every instance of a
  // weekly recurring follow-up, null on plain one-off events.
  recurrence_id?: string | null;
  recurrence_start?: string | null;
  recurrence_weekdays?: number[] | null;
  recurrence_times?: Record<string, string> | null;
  recurrence_until?: string | null;
  recurrence_canceled_at?: string | null;
  // Phase 2D appointment/outcome attribution (migration 102).
  event_purpose?: EventPurpose | string | null;
  callback_obligation_id?: string | null;
  callback_obligation_state?: string | null;
  callback_scheduled_for?: string | null;
  // Phase 5C: pending handoff context linked to this appointment.
  pending_handoff_id?: string | null;
  pending_handoff_to_operator_id?: string | null;
  pending_handoff_from_operator_id?: string | null;
  incoming_pending_handoff?: boolean;
  source_call_log_id?: string | null;
  booked_by_operator_id?: string | null;
  booked_by_operator_name?: string | null;
  booked_at?: string | null;
  rescheduled_at?: string | null;
  reschedule_count?: number | null;
  no_show_at?: string | null;
  conducted_by_operator_id?: string | null;
  conducted_by_operator_name?: string | null;
  no_show_by_operator_id?: string | null;
  completion_evidence_type?: string | null;
  completion_evidence_id?: string | null;
}

export interface CalendarCommitment {
  canonical_id: string;
  canonical_type: string;
  label: string;
  due_at: string;
  overdue?: boolean;
  contact_id?: string;
  assigned_operator_id?: string | null;
  action_url?: string | null;
  detail_href?: string | null;
  source_id?: string | null;
  is_shared_opportunity?: boolean;
}

export interface CalendarResponse {
  year: number;
  month: number;
  days: Record<string, CalendarDayItem[]>;
  total_count: number;
  day_counts: Record<string, number>;
  commitments?: CalendarCommitment[];
  commitments_count?: number;
  commitments_error?: string | null;
}

export type AgentEmailStatus = 'unknown' | 'unverified' | 'verified' | 'bounced';

export interface Agent extends SharedRelationshipFields {
  id: string;
  full_name: string;
  phone: string;
  phone_secondary?: string | null;
  phone_type?: string | null;
  brokerage?: string | null;
  email: string | null;
  email_status?: AgentEmailStatus | null;
  state_licensed: boolean;
  license_number: string | null;
  licensed_city?: string | null;
  licensed_state?: string | null;
  /** Canonical relationstatus (Cold/Nurture/Active/Dormant/Disqualified). */
  connection_status: RelationshipStatus;
  /** Mirrors connection_status (Phase 1 unified field). */
  relationship_status?: RelationshipStatus;
  /** True when the durable acquisition origin is a directory scrape. */
  is_directory_origin?: boolean;
  last_contacted_at: string | null;
  list_id?: string | null;
  description?: string | null;
  source: string | null;
  created_at: string;
  updated_at: string;
  // From the GET /api/agents LATERAL join on the agent's latest lead: the
  // listing's address/price (`property_price` is integer cents). The drift
  // where these were on the wire but untyped is now closed.
  property_source_url?: string | null;
  property_address?: string | null;
  property_price?: number | null;
  // Most recent inbound call (derived from call_logs in AgentService.get_agents)
  // — powers the "Last Callback" column on the Callbacks list.
  last_inbound_call_at?: string | null;
  // Dial counters derived from call_logs (AgentService): outbound attempts
  // (repeat dials included) and how many the agent answered.
  call_count?: number;
  answered_count?: number;
  // Monotonic count of power-dialer No Answer dispositions (migration 058).
  // The No-Answer list dials only the min-count tier and the dialer hides the
  // No Answer action once this reaches AGENT_NO_ANSWER_COUNT_CAP.
  no_answer_count?: number;
  // Relationship ownership (migration 089) — global across markets/lists.
  owner_operator_id?: string | null;
  owner_name?: string | null;
  notes_updated_by_operator_id?: string | null;
  notes_updated_by_name?: string | null;
}

/**
 * Selectable relationship status actions for an agent. 'No Answer' is
 * deliberately NOT selectable: only the power dialer may move an agent onto
 * the No-Answer list (it alone increments no_answer_count, which bounds the
 * redial loop). 'Active Deals' is accepted as a legacy alias by the backend
 * but the UI now speaks 'Active'.
 */
export type AgentStatusAction = RelationshipStatus;

export interface MarketPlatformOverride {
  search_url?: string;
  region_id?: string;
}

export type MarketPlatformConfig = Record<string, MarketPlatformOverride>;

export interface Market {
  id: string;
  city: string;
  state: string;
  median_price: number;
  is_active: boolean;
  platform_config?: MarketPlatformConfig | null;
}

/**
 * Create/update payload for a tracked market. `median_price` is integer cents
 * (mirrors MarketCreateRequest / MarketUpdateRequest in backend/markets/schemas.py).
 */
export interface MarketPayload {
  city: string;
  state: string;
  median_price: number;
  is_active: boolean;
  platform_config?: MarketPlatformConfig | null;
}

/**
 * One market entry for a buyer. `city` null means the buyer wants blasts for
 * the ENTIRE state. Mirrors BuyerMarketResponse in backend/buyers/schemas.py.
 */
export interface BuyerMarket {
  id: string;
  city: string | null;
  state: string;
  /**
   * Attribution provenance (Task 0.4): manual_confirmation,
   * buyer_self_registration, campaign_import, historical_transaction, or
   * legacy_inference for pre-migration rows needing review.
   */
  provenance?: BuyerMarketProvenance | string;
  campaign_list_id?: string | null;
  created_at?: string | null;
}

/** Mirrors backend VALID_MARKET_PROVENANCES. */
export type BuyerMarketProvenance =
  | 'manual_confirmation'
  | 'buyer_self_registration'
  | 'campaign_import'
  | 'historical_transaction'
  | 'legacy_inference';

/**
 * Historically observed transaction location (evidence only, never consent
 * to contact). Mirrors BuyerMarketObservationResponse.
 */
export interface BuyerMarketObservation {
  id: string;
  city: string | null;
  state: string;
  postal_code?: string | null;
  address?: string | null;
  county?: string | null;
  observed_at?: string | null;
  source?: string;
  source_detail?: string | null;
  provenance?: BuyerMarketProvenance | string;
}

/** Explicit investment-market selection (CSV import / profile forms). */
export interface InvestmentMarketSelection {
  city?: string | null;
  state: string;
}

/**
 * One vendor-provided buyer intelligence observation (migration 078).
 * Mirrors BuyerIntelligenceResponse in backend/buyers/schemas.py.
 * Vendor fields are separate from manually verified buyer data: in
 * particular `source_buyer_type` never drives `Buyer.buyer_type`.
 */
export interface BuyerIntelligence {
  id: string;
  provider: string;
  source_buyer_type: string | null;
  total_transactions: number | null;
  avg_sale_price: number | null;
  properties_owned: number | null;
  county: string | null;
  last_transaction_date: string | null;
  contact_name: string | null;
  source_profile_url: string | null;
  source_metadata?: Record<string, unknown> | null;
  first_imported_at: string | null;
  last_imported_at: string | null;
  import_count: number;
}

/**
 * Structured investor profile vocabulary (Task 1.1, migration 084).
 * Every union mirrors backend buyers/schemas.py constants, the DB CHECK
 * constraints and hooks/useBuyers.ts — change all copies together.
 */
export type BuyerQualificationStatus =
  | 'unqualified'
  | 'contacted'
  | 'qualified'
  | 'verified'
  | 'disqualified';

/** Purchasing availability is independent of qualification status. */
export type BuyerPurchasingAvailability =
  | 'unknown'
  | 'actively_buying'
  | 'selectively_buying'
  | 'temporarily_paused'
  | 'no_longer_buying';

export type BuyerInvestmentStrategy =
  | 'fix_and_flip'
  | 'buy_and_hold'
  | 'brrrr'
  | 'developer'
  | 'homebuilder'
  | 'institutional_investor'
  | 'wholesaler_intermediary'
  | 'other';

export type BuyerFundingMethod =
  | 'cash'
  | 'hard_money'
  | 'private_money'
  | 'conventional_financing'
  | 'seller_financing'
  | 'private_equity'
  | 'syndication'
  | 'other';

export type BuyerCommunicationMethod = 'phone' | 'sms' | 'email' | 'mail' | 'other';

export type BuyerClosingTimeframe =
  | 'within_7_days'
  | 'within_14_days'
  | 'within_30_days'
  | 'within_60_days'
  | 'over_60_days'
  | 'flexible';

export type BuyerPurchaseFrequency =
  | 'first_purchase'
  | 'occasional'
  | 'one_to_two_per_year'
  | 'three_to_five_per_year'
  | 'six_to_ten_per_year'
  | 'more_than_ten_per_year';

export type BuyerProofOfFundsStatus =
  | 'unknown'
  | 'not_submitted'
  | 'pending'
  | 'verified'
  | 'rejected';

/** Active operator option for relationship-representative assignment/filter. */
export interface BuyerRepresentative {
  id: string;
  display_name: string;
  username: string;
  role: string;
}

/** One auditable qualification/profile change (GET /api/buyers/{id}/qualification-history). */
export interface BuyerQualificationHistoryEntry {
  id: string;
  buyer_id: string;
  organization_id?: string | null;
  actor_operator_id?: string | null;
  actor_username?: string | null;
  actor_display_name?: string | null;
  action: 'profile_updated' | 'qualification_updated' | 'verification_recorded' | string;
  changes: Record<string, { from?: unknown; to?: unknown }>;
  summary: string;
  note?: string | null;
  created_at: string;
}

/**
 * Structured investment buy boxes (Task 1.2, migration 085). Every union
 * mirrors backend buyers/schemas.py BUY_BOX_* constants, the DB CHECK
 * constraints and hooks/useBuyers.ts — change all copies together.
 */
export type BuyBoxPropertyType =
  | 'single_family'
  | 'duplex'
  | 'triplex'
  | 'fourplex'
  | 'multifamily'
  | 'townhouse'
  | 'condominium'
  | 'manufactured_home'
  | 'vacant_land'
  | 'other';

export type BuyBoxRenovationSeverity =
  | 'turnkey'
  | 'cosmetic'
  | 'moderate'
  | 'heavy'
  | 'full_gut'
  | 'teardown';

export type BuyBoxCoverageScope = 'local' | 'statewide' | 'nationwide';

export type BuyBoxOccupancyPreference =
  | 'vacant'
  | 'occupied'
  | 'owner_occupied'
  | 'tenant_occupied';

export type BuyBoxCriterion =
  | 'geography'
  | 'investment_strategy'
  | 'acquisition_price'
  | 'arv'
  | 'property_types'
  | 'bedrooms'
  | 'bathrooms'
  | 'square_feet'
  | 'year_built'
  | 'lot_size'
  | 'renovation_budget'
  | 'renovation_severity'
  | 'occupancy'
  | 'funding'
  | 'max_percent_of_arv'
  | 'min_projected_profit';

/** Preferred market stored on a buy box (city null = entire state). */
export interface BuyerBuyBoxMarket {
  id?: string | null;
  city: string | null;
  state: string;
}

/** County preference stored on a buy box. */
export interface BuyerBuyBoxCounty {
  id?: string | null;
  county: string;
  state: string;
}

/**
 * One independent buy box. Mirrors backend BuyerBuyBoxResponse (money values
 * are dollars on the wire). Nullable scalars and empty lists mean
 * "unspecified" — never a default restriction.
 */
export interface BuyerBuyBox {
  id: string;
  organization_id: string | null;
  buyer_id: string;
  name: string;
  is_active: boolean;
  is_archived: boolean;
  archived_at: string | null;
  investment_strategy: BuyerInvestmentStrategy | null;
  coverage_scope: BuyBoxCoverageScope;
  preferred_markets: BuyerBuyBoxMarket[];
  preferred_zip_codes: string[];
  excluded_zip_codes: string[];
  counties: BuyerBuyBoxCounty[];
  min_acquisition_price: number | null;
  max_acquisition_price: number | null;
  min_arv: number | null;
  max_arv: number | null;
  max_renovation_budget: number | null;
  max_percent_of_arv: number | null;
  min_projected_profit: number | null;
  min_bedrooms: number | null;
  max_bedrooms: number | null;
  min_bathrooms: number | null;
  max_bathrooms: number | null;
  min_square_feet: number | null;
  max_square_feet: number | null;
  min_year_built: number | null;
  max_year_built: number | null;
  min_lot_size_sqft: number | null;
  max_lot_size_sqft: number | null;
  property_types: BuyBoxPropertyType[];
  renovation_severities: BuyBoxRenovationSeverity[];
  occupancy_preferences: BuyBoxOccupancyPreference[];
  funding_preferences: BuyerFundingMethod[];
  additional_notes: string | null;
  last_confirmed_date: string | null;
  hard_requirements: BuyBoxCriterion[];
  preference_criteria: BuyBoxCriterion[];
  specified_criteria: BuyBoxCriterion[];
  created_at: string | null;
  updated_at: string | null;
  created_by_operator_id: string | null;
  created_by_username: string | null;
  updated_by_operator_id: string | null;
  updated_by_username: string | null;
}

/** Create/update payload for a buy box (PATCH omits unchanged fields). */
export interface BuyerBuyBoxPayload {
  name?: string;
  is_active?: boolean;
  investment_strategy?: BuyerInvestmentStrategy | null;
  coverage_scope?: BuyBoxCoverageScope;
  preferred_markets?: Array<{ city?: string | null; state: string }>;
  preferred_zip_codes?: string[];
  excluded_zip_codes?: string[];
  counties?: Array<{ county: string; state: string }>;
  min_acquisition_price?: number | null;
  max_acquisition_price?: number | null;
  min_arv?: number | null;
  max_arv?: number | null;
  max_renovation_budget?: number | null;
  max_percent_of_arv?: number | null;
  min_projected_profit?: number | null;
  min_bedrooms?: number | null;
  max_bedrooms?: number | null;
  min_bathrooms?: number | null;
  max_bathrooms?: number | null;
  min_square_feet?: number | null;
  max_square_feet?: number | null;
  min_year_built?: number | null;
  max_year_built?: number | null;
  min_lot_size_sqft?: number | null;
  max_lot_size_sqft?: number | null;
  property_types?: BuyBoxPropertyType[];
  renovation_severities?: BuyBoxRenovationSeverity[];
  occupancy_preferences?: BuyBoxOccupancyPreference[];
  funding_preferences?: BuyerFundingMethod[];
  additional_notes?: string | null;
  last_confirmed_date?: string | null;
  hard_requirements?: BuyBoxCriterion[];
}

export interface BuyerBuyBoxListResponse {
  items: BuyerBuyBox[];
  total: number;
}

/** One auditable buy box change with actor, timestamp and field diffs. */
export interface BuyerBuyBoxHistoryEntry {
  id: string;
  buyer_id: string;
  buy_box_id: string | null;
  organization_id?: string | null;
  actor_operator_id?: string | null;
  actor_username?: string | null;
  actor_display_name?: string | null;
  action:
    | 'created'
    | 'updated'
    | 'duplicated'
    | 'deactivated'
    | 'reactivated'
    | 'archived'
    | string;
  changes: Record<string, { from?: unknown; to?: unknown }>;
  summary: string;
  created_at: string;
}

/** One effective buyer market, with its provenance and source buy box. */
export interface BuyerMarketAttributionEntry {
  city: string | null;
  state: string;
  provenance: BuyerMarketProvenance | string;
  buy_box_id?: string | null;
  buy_box_name?: string | null;
}

/**
 * Effective market attribution with manual-buy-box precedence: conflicting
 * inferred rows stay in `existing_markets` and are reported in
 * `shadowed_inferred_markets` when displaced by manual buy box geography.
 */
export interface BuyerMarketAttribution {
  buyer_id: string;
  source: 'manual_buy_box' | 'confirmed_markets' | 'inferred_only' | 'unspecified' | string;
  nationwide: boolean;
  markets: BuyerMarketAttributionEntry[];
  preferred_zip_codes: string[];
  excluded_zip_codes: string[];
  counties: BuyerBuyBoxCounty[];
  existing_markets: BuyerMarket[];
  shadowed_inferred_markets: BuyerMarket[];
}

/**
 * Buyer record with their markets. Mirrors backend BuyerResponse.
 */
export interface Buyer extends SharedRelationshipFields {
  id: string;
  organization_id: string | null;
  full_name: string;
  phone: string;
  email: string | null;
  source: 'manual' | 'public_form' | 'dialer' | 'facebook' | 'import';
  /** 'buyer' or 'developer' (migration 042). Mirrors VALID_BUYER_TYPES. */
  buyer_type: 'buyer' | 'developer';
  /** Receives every blast regardless of market (markets is then empty). */
  is_nationwide: boolean;
  /** Facebook profile URL when source='facebook' (migration 046). */
  facebook_url: string | null;
  /** Buyer dialer queue membership (migration 073). */
  list_id: string | null;
  /** Operator call notes persisted from the buyer dialer (migration 075). */
  notes?: string | null;
  /** Monotonic No Answer counter gating the buyer No Answer action. */
  no_answer_count: number;
  last_contacted_at: string | null;
  last_inbound_call_at: string | null;
  call_count: number;
  answered_count: number;
  /** Mailing location — reference only, never used to match investment markets. */
  mailing_address?: string | null;
  mailing_city?: string | null;
  mailing_state?: string | null;
  mailing_zip?: string | null;
  /** First explicit qualification event (migration 080); NULL = contact only. */
  qualified_at?: string | null;
  qualification_source?:
    | 'dialer'
    | 'manual'
    | 'public_form'
    | 'facebook'
    | 'active_deals_move'
    | 'qualification_update'
    | 'verification'
    | null;
  // ── Structured investor profile (Task 1.1, migration 084) ──────────────
  /** Independent from dialer queue membership. Defaults to 'unqualified'. */
  qualification_status?: BuyerQualificationStatus;
  /** Independent from qualification; defaults to 'unknown'. */
  purchasing_availability?: BuyerPurchasingAvailability;
  investment_strategies?: BuyerInvestmentStrategy[];
  funding_methods?: BuyerFundingMethod[];
  company_name?: string | null;
  primary_decision_maker?: string | null;
  preferred_communication_method?: BuyerCommunicationMethod | null;
  assigned_representative_id?: string | null;
  assigned_representative_name?: string | null;
  // Unified relationship-ownership aliases for buyers (same storage column).
  owner_operator_id?: string | null;
  owner_name?: string | null;
  notes_updated_by_operator_id?: string | null;
  notes_updated_by_name?: string | null;
  typical_closing_timeframe?: BuyerClosingTimeframe | null;
  purchase_frequency?: BuyerPurchaseFrequency | null;
  last_confirmed_acquisition_date?: string | null;
  last_qualification_date?: string | null;
  expected_capital_availability_date?: string | null;
  /** 'unknown' = not assessed; only explicit verification sets 'verified'. */
  proof_of_funds_status?: BuyerProofOfFundsStatus;
  proof_of_funds_verified_at?: string | null;
  qualification_notes?: string | null;
  status_reason?: string | null;
  /** Relationship lifecycle (Phase 1) — independent of qualification and
   * purchasing availability. */
  relationship_status?: RelationshipStatus;
  markets: BuyerMarket[];
  /** Transaction-location observations (evidence, not contact authorization). */
  market_observations?: BuyerMarketObservation[];
  /** Deduped historically observed investment markets. */
  observed_markets?: BuyerMarketOption[];
  /** Vendor observations keyed by provider; older/legacy rows may omit this. */
  intelligence?: BuyerIntelligence[];
  created_at: string;
  updated_at: string;
}

export interface BuyerListResponse {
  items: Buyer[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

/** Distinct market option for the Buyers page filter picker. */
export interface BuyerMarketOption {
  city: string | null;
  state: string;
}

/** Payload for creating a buyer (admin) or the public signup form.
 *  Email is optional — a buyer qualified from a buyer list may have only a
 *  name and phone. Markets are optional explicit investment preferences: an
 *  empty list leaves the buyer unclassified (never inferred from mailing). */
export interface BuyerPayload {
  full_name: string;
  phone: string;
  email: string | null;
  buyer_type: 'buyer' | 'developer';
  is_nationwide: boolean;
  markets: Array<{ city?: string | null; state: string }>;
  /** Mailing location — stored separately from investment markets. */
  mailing_address?: string | null;
  mailing_city?: string | null;
  mailing_state?: string | null;
  mailing_zip?: string | null;
  /** Facebook profile URL; when set the buyer's source becomes 'facebook'. */
  facebook_url?: string | null;
  /** Operator notes (buyer dialer drafts + admin edit, migration 075). */
  notes?: string | null;
  // ── Structured investor relationship/qualification fields (Task 1.1) ────
  // All optional: existing buyers stay accessible without re-entry, and
  // omitted/null values remain explicitly unknown.
  company_name?: string | null;
  primary_decision_maker?: string | null;
  preferred_communication_method?: BuyerCommunicationMethod | null;
  assigned_representative_id?: string | null;
  ownership_reason?: string | null;
  typical_closing_timeframe?: BuyerClosingTimeframe | null;
  purchase_frequency?: BuyerPurchaseFrequency | null;
  last_confirmed_acquisition_date?: string | null;
  last_qualification_date?: string | null;
  expected_capital_availability_date?: string | null;
  proof_of_funds_status?: BuyerProofOfFundsStatus;
  qualification_notes?: string | null;
  status_reason?: string | null;
  qualification_status?: BuyerQualificationStatus;
  purchasing_availability?: BuyerPurchasingAvailability;
  investment_strategies?: BuyerInvestmentStrategy[];
  funding_methods?: BuyerFundingMethod[];
}

/**
 * Status vocabulary for blast_queue. `awaiting_approval` is the human gate:
 * a signed contract queues the blast, and an admin must approve it before the
 * worker sends. Mirrors the migration 070 CHECK constraint.
 */
export type BlastStatus =
  | 'awaiting_approval'
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'cancelled';

/**
 * 202 Accepted response for a queued buyer blast (approval-queue pattern).
 */
export interface BlastResponse {
  blast_id: string;
  lead_id: string;
  status: BlastStatus;
  recipient_count: number;
}

/** One row of the buyer blast history. */
export interface BlastHistoryItem {
  id: string;
  lead_id: string | null;
  lead_address: string | null;
  status: BlastStatus;
  recipient_count: number;
  sent_count: number;
  failed_count?: number;
  suppressed_count?: number;
  error: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface BlastHistoryResponse {
  items: BlastHistoryItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

// ── Buyer-facing distribution (migration 076) ───────────────────────────────
// Buyer-facing terms are separate from the acquisition offer price: the
// backend stores integer cents and exposes dollars on the wire; optional
// fields are nullable. `sale_basis` mirrors the backend
// `buyer_distributions.sale_basis` CHECK and VALID_SALE_BASES — change both
// copies (and BUYER_SALE_BASES in hooks/useBuyers.ts) together.

export type BuyerSaleBasis = 'assignable_contract' | 'owned_property';

export interface BuyerDistributionDocument {
  id: string;
  document_id: string | null;
  title: string | null;
  filename: string;
  is_sensitive: boolean;
  approved_by?: string | null;
  approved_at?: string | null;
}

export interface BuyerAvailableDocument {
  id: string;
  title: string | null;
  kind: string | null;
  template_key: string | null;
  status: string | null;
  has_pdf: boolean;
  sensitive: boolean;
}

export interface BuyerDistribution {
  id: string;
  organization_id: string | null;
  lead_id: string;
  lead_ids: string[];
  contract_document_id: string | null;
  contract_key: string;
  buyer_asking_price: number | null;
  property_description: string | null;
  estimated_arv: number | null;
  estimated_renovation_cost: number | null;
  buyer_earnest_money: number | null;
  closing_deadline: string | null;
  property_information: string | null;
  additional_terms: string | null;
  sale_basis: BuyerSaleBasis;
  disclosure_text: string | null;
  effective_disclosure: string;
  version: number;
  missing_required_fields: string[];
  approved_documents: BuyerDistributionDocument[];
  available_documents: BuyerAvailableDocument[];
  created_at: string | null;
  updated_at: string | null;
}

export interface BuyerDistributionPayload {
  buyer_asking_price?: number | null;
  property_description?: string | null;
  estimated_arv?: number | null;
  estimated_renovation_cost?: number | null;
  buyer_earnest_money?: number | null;
  closing_deadline?: string | null;
  property_information?: string | null;
  additional_terms?: string | null;
  sale_basis?: BuyerSaleBasis;
  disclosure_text?: string | null;
  contract_document_id?: string | null;
  lead_ids?: string[];
  approved_document_ids?: string[];
  allow_sensitive_documents?: boolean;
}

export interface BlastAttachmentPreview {
  document_id: string | null;
  title: string | null;
  filename: string;
  is_sensitive: boolean;
}

export interface BlastApprovalPreview {
  blast_id: string;
  lead_id: string | null;
  lead_addresses: string[];
  status: BlastStatus;
  recipient_count: number;
  subject: string;
  html_body: string;
  buyer_asking_price: number | null;
  buyer_asking_price_display: string;
  selected_attachments: BlastAttachmentPreview[];
  missing_required_fields: string[];
  can_approve: boolean;
  preview_hash: string | null;
  distribution: BuyerDistribution | null;
  available_documents: BuyerAvailableDocument[];
  marketing_readiness?: {
    ready: boolean;
    blockers?: Array<{ code: string; message?: string }>;
    [key: string]: unknown;
  } | null;
  marketing_blockers?: Array<{ code: string; message?: string }>;
  approval_invalidated?: boolean;
  approval_invalidated_reason?: string | null;
}

export interface TrashEvent {
  id: string;
  lead_id: string | null;
  agent_id: string | null;
  buyer_id?: string | null;
  event_time: string;
  notes: string;
  created_at: string;
  // A recurring series is collapsed into one trash entry keyed by its
  // recurrence_id; instance_count is how many occurrences it represents.
  recurrence_id?: string | null;
  instance_count?: number;
}

/**
 * SMS Messaging — mirrors the Sms* interfaces in api/client.ts and the
 * backend/sms/schemas.py models. Update every copy together (root AGENTS.md
 * contract-mirror rule).
 */
export type SmsEntityKind = 'agent' | 'prospect' | 'buyer' | 'unknown';

export interface SmsConversation {
  id: string;
  entity_kind: SmsEntityKind;
  entity_id: string | null;
  contact_name: string | null;
  contact_phone: string;
  status: 'open' | 'closed';
  unread_count: number;
  last_message_at: string;
  last_message_body: string | null;
  last_message_direction: 'inbound' | 'outbound' | null;
  opted_out_at?: string | null;
  // Ownership-aware shared inbox (migration 089): effective responsibility is
  // the explicit conversation assignment, falling back to relationship owner.
  assigned_operator_id?: string | null;
  assigned_operator_name?: string | null;
  assignment_source?: 'conversation' | 'relationship' | 'unassigned' | string;
  conversation_assigned_manually?: boolean;
  relationship_owner_operator_id?: string | null;
  relationship_owner_name?: string | null;
}

export interface SmsMessageMedia {
  id: string;
  content_type: string;
  byte_size: number;
  filename: string | null;
}

export interface SmsMessage {
  id: string;
  conversation_id: string;
  direction: 'inbound' | 'outbound';
  body: string;
  status: 'queued' | 'accepted' | 'sent' | 'delivered' | 'failed' | 'undelivered';
  created_at: string;
  // Attachment count stamped at insert time; media[] fills in as the backend
  // stores each attachment. num_media > media.length means "still loading".
  num_media: number;
  media: SmsMessageMedia[];
  // Outbound attribution (inbound messages keep operator_id null; the
  // external contact is the sender).
  operator_id?: string | null;
  operator_name?: string | null;
  // Phase 2E immutable snapshots / delivery evidence
  sender_operator_id?: string | null;
  from_phone?: string | null;
  to_phone?: string | null;
  company_number?: string | null;
  origin?: string | null;
  classification?: string | null;
  provider_status?: string | null;
  error_code?: string | null;
  batch_id?: string | null;
  template_key?: string | null;
  is_batch?: boolean;
  reply_to_message_id?: string | null;
  retry_of_message_id?: string | null;
  status_updated_at?: string | null;
}

export interface SmsBatchRecipient {
  kind: 'agent' | 'prospect' | 'buyer';
  entity_id: string;
}

export interface SmsBatchResult {
  queued_count: number;
  skipped_count: number;
  /** Recipients skipped because they opted out or are on the DNC list. */
  suppressed_count?: number;
  skipped: { entity_id: string; kind: string; reason: string }[];
}

/**
 * Campaign template key — a stable slug stored on message_logs. Templates are
 * managed at runtime via /api/sms/templates, so this is a plain string.
 * Mirrors SmsTemplateKey in api/client.ts.
 */
export type SmsTemplateKey = string;

// ─────────────────────────────────────────────────────────────────────────────
// Marketing (broadcast fliers to buyers, offers to agents) — mirrors
// backend/marketing/schemas.py + migration 047 CHECK constraints.
// ─────────────────────────────────────────────────────────────────────────────

export type MarketingEntryKind = 'buyer_broadcast' | 'agent_offer';
export type MarketingEntryStatus = 'active' | 'paused' | 'closed';
export type MarketingOfferType = 'Cash' | 'Subject-To' | 'Seller Finance';

export interface MarketingEntry {
  id: string;
  organization_id: string | null;
  kind: MarketingEntryKind;
  title: string | null;
  lead_id: string | null;
  lead_address: string | null;
  agent_id: string | null;
  agent_name: string | null;
  agent_email: string | null;
  market_city: string | null;
  market_state: string | null;
  market_id: string | null;
  offer_type: MarketingOfferType | null;
  /** Forward-compatible parameter bag (future flier/offer generation). */
  params: Record<string, unknown> | null;
  has_document: boolean;
  document_filename: string | null;
  status: MarketingEntryStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** Market-matched buyer count (buyer broadcasts only). */
  buyer_count: number | null;
}

export interface MarketingEntryListResponse {
  items: MarketingEntry[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface MarketingEntryPayload {
  kind: MarketingEntryKind;
  title?: string | null;
  lead_id?: string | null;
  agent_id?: string | null;
  market_city?: string | null;
  market_state?: string | null;
  market_id?: string | null;
  offer_type?: MarketingOfferType | null;
  params?: Record<string, unknown> | null;
  status?: MarketingEntryStatus;
}

export interface MarketingRecipient {
  id: string;
  full_name: string;
  email: string | null;
  is_nationwide: boolean;
  buyer_type: string | null;
  last_sent_at: string | null;
}

export interface MarketingRecipientsResponse {
  items: MarketingRecipient[];
  total: number;
}

export interface MarketToSource {
  market_city: string | null;
  market_state: string;
  entry_count: number;
  buyer_count: number;
}

export interface MarketsToSourceResponse {
  items: MarketToSource[];
}

export interface MarketingSendResult {
  entry_id: string;
  audience: 'buyer' | 'agent';
  queued_count: number;
  skipped_count: number;
  /** Skipped because opted out / suppressed / campaign restricted. */
  suppressed_count?: number;
  skipped: { email: string; reason: string }[];
}

export interface MarketingSendLogItem {
  id: string;
  entry_id: string;
  audience: 'buyer' | 'agent';
  recipient_email: string;
  recipient_name: string | null;
  status: 'queued' | 'sent' | 'failed' | 'skipped';
  error: string | null;
  is_test: boolean;
  created_at: string;
  sent_at: string | null;
  suppressed_at?: string | null;
  suppressed_reason?: string | null;
}

export interface MarketingSendLogResponse {
  items: MarketingSendLogItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface SubscriptionMarket {
  city: string | null;
  state: string;
}

/** Email-subscription context for the public /unsubscribe page (token-gated). */
export interface SubscriptionStatus {
  email: string;
  status: 'subscribed' | 'unsubscribed';
  is_buyer: boolean;
  name: string | null;
  markets: SubscriptionMarket[];
}

/** Test-safety configuration for the admin Marketing page. */
export interface MarketingSettings {
  test_mode: boolean;
  test_buyer_email: string | null;
  test_agent_email: string | null;
}

export interface MarketingContractOptions {
  include_emd: boolean;
  buyer_pays_agent_fees: boolean;
  include_included_items: boolean;
  seller_belongings_days: number | null;
}

/**
 * One generated/attached contract PDF on an agent-offer marketing entry.
 * Mirrors backend/marketing/schemas.py MarketingEntryDocumentResponse.
 * Regenerating a listing creates the next `version`; `is_current` marks the
 * version the send attaches and can be flipped back with a revert.
 */
export interface MarketingEntryDocument {
  id: string;
  entry_id: string;
  lead_id: string | null;
  lead_ids: string[];
  property_addresses: string[];
  contract_key: string;
  lead_address: string | null;
  version: number;
  is_current: boolean;
  filename: string;
  title: string | null;
  source: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** Contract-language modifiers recorded when this version was rendered. */
  contract_options: MarketingContractOptions;
  /** Contract asking price in dollars; null on legacy rows. */
  purchase_price: number | null;
}

export interface MarketingEntryDocumentListResponse {
  items: MarketingEntryDocument[];
  total: number;
}

/** One contract to render (one or more listings for a joint purchase). */
export interface MarketingContractItemPayload {
  lead_ids: string[];
  purchase_price: number;
  property_address?: string | null;
  custom_html?: string | null;
}

/**
 * Body for POST /api/marketing/entries/{id}/documents/generate. Deal economics
 * are shared across the batch; each item is one contract (one or more
 * listings) with its combined asking price.
 * Mirrors backend/marketing/schemas.py MarketingContractGenerateRequest.
 */
export interface MarketingContractGeneratePayload {
  items: MarketingContractItemPayload[];
  include_emd?: boolean;
  buyer_pays_agent_fees?: boolean;
  include_included_items?: boolean;
  seller_belongings_days?: number | null;
  creative_deal?: boolean;
  down_payment?: number | null;
  amortization_period?: number | null;
  interest_rate?: number | null;
  balloon?: number | null;
  novation_deal?: boolean;
  seller_net?: number | null;
  flip_days?: number | null;
  subto_deal?: boolean;
  cash_to_seller?: number | null;
  loan_balance?: number | null;
  existing_interest_rate?: number | null;
  monthly_payment?: number | null;
  arrears_amount?: number | null;
  loan_servicer?: string | null;
  loan_number?: string | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Phase 5C — Acquisition opportunity handoffs
// ═══════════════════════════════════════════════════════════════════════════

export type HandoffStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'withdrawn'
  | 'returned'
  | 'reassigned';

export interface HandoffOperatorRef {
  operator_id: string | null;
  name: string;
}

export interface OpportunityHandoff {
  id: string;
  organization_id: string;
  lead_id: string;
  status: HandoffStatus;
  from_operator_id: string;
  to_operator_id: string;
  appointment_id: string | null;
  transfer_relationship: boolean;
  expected_opportunity_owner_operator_id: string | null;
  expected_relationship_owner_operator_id: string | null;
  expected_appointment_assignee_operator_id: string | null;
  request_note: string | null;
  response_reason: string | null;
  manager_assignment: boolean;
  previous_handoff_id: string | null;
  created_by_operator_id: string | null;
  created_at: string;
  updated_at: string;
  accepted_at: string | null;
  closed_at: string | null;
  lead_address: string | null;
  lead_city: string | null;
  lead_state: string | null;
  lead_source: string | null;
  kanban_stage: string | null;
  lead_status: string | null;
  lead_agent_id: string | null;
  lead_owner_name: string | null;
  lead_owner_phone: string | null;
  opportunity_owner_operator_id: string | null;
  opportunity_owner_name: string | null;
  relationship_owner_operator_id: string | null;
  relationship_owner_name: string | null;
  contract_signed_at: string | null;
  appointment_time: string | null;
  appointment_status: string | null;
  appointment_assigned_operator_id: string | null;
  appointment_purpose: string | null;
  appointment_notes: string | null;
  appointment_assignee: HandoffOperatorRef | null;
  appointment_pending: boolean;
  appointment_overdue: boolean;
  appointment_soon: boolean;
  pending_age_seconds: number | null;
  pending_age_hours: number | null;
  time_sensitive: boolean;
  from_operator?: HandoffOperatorRef | null;
  to_operator?: HandoffOperatorRef | null;
  opportunity_owner?: HandoffOperatorRef | null;
  relationship_owner?: HandoffOperatorRef | null;
  initiated_by?: HandoffOperatorRef | null;
  previous_responsible?: HandoffOperatorRef | null;
  needs_management_reassignment?: boolean;
  is_agent_originated: boolean;
}

export interface HandoffHistoryEvent {
  id: string;
  handoff_id: string;
  lead_id: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  actor_operator_id: string | null;
  from_operator_id: string | null;
  to_operator_id: string | null;
  reason: string | null;
  created_at: string;
  actor?: HandoffOperatorRef | null;
  metadata?: Record<string, unknown> | null;
}

export interface HandoffMutationResponse {
  handoff: OpportunityHandoff;
  history: HandoffHistoryEvent[];
  idempotent_replay?: boolean;
}

export interface HandoffListResponse {
  items: OpportunityHandoff[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface HandoffDetailResponse {
  handoff: OpportunityHandoff;
  history: HandoffHistoryEvent[];
}

export interface EligibleHandoffRecipient {
  operator_id: string;
  name: string;
  username: string | null;
  role: string;
  responsibilities: string[];
  recommended: boolean;
}

export interface HandoffCreatePayload {
  lead_id: string;
  to_operator_id: string;
  appointment_id?: string | null;
  appointment_event_time?: string | null;
  appointment_notes?: string | null;
  request_note?: string | null;
  transfer_relationship?: boolean | null;
}

export interface OpportunityAssignmentResponse {
  lead_id: string;
  opportunity_owner_operator_id: string | null;
  opportunity_owner_name: string | null;
  relationship_owner_operator_id?: string | null;
  relationship_transferred?: boolean;
  moved_appointment_ids?: string[];
  manager_assignment?: boolean;
  changed?: boolean;
}
