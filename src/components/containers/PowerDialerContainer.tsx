/**
 * frontend/src/components/containers/PowerDialerContainer.tsx
 *
 * Universal Container component for the Power Dialer.
 * Handles both Prospect leads and Agent records based on isAgentList prop.
 */

import { useEffect, useState, useCallback, useRef } from 'preact/hooks';
import { usePhase3Config } from '../../hooks/usePhase3Config';
import { PowerDialerPresenter } from '../presenters/PowerDialerPresenter';
import { FollowUpModal } from '../presenters/FollowUpModal';
import { OfferModal } from '../presenters/OfferModal';
import { QualifyLeadsModal } from '../presenters/QualifyLeadsModal';
import {
  apiAcquireNextDialerContact,
  apiCheckCampaignDispatch,
  apiGetDialerQueueEligibility,
  apiAssignToNoAnswerList,
  apiCreateCampaignList,
  apiCreateEvent,
  apiScheduleFollowUp,
  apiDeleteAgent,
  apiDeleteLead,
  apiGetAgentEvents,
  apiGetCampaignLists,
  apiGetLeadsFiltered,
  apiGetPostCallContext,
  apiReleaseDialerReservation,
  apiRenewDialerReservation,
  type DialerQueueEntityType,
  type DialerQueueEligibilityResponse,
  type DialerQueueMode,
  type DialerQueueReservation,
  apiUpdateLead,
  apiUpdateLeadStage,
  apiCreateLead,
  apiUpdateAgent,
  apiUpdateAgentRelationship,
  apiUpdateBuyerRelationship,
  apiSetAgentPersonalPhone,
  apiUpdateBuyer,
  apiVerifyBuyer,
  apiRecordAgentNoAnswer,
  apiRecordBuyerNoAnswer,
  apiMarkWorkCallAgain,
  apiParkWorkContact,
  apiAllocateInventory,
  apiMoveBuyer,
  apiDeleteBuyer,
  apiRecordVerbalOffer,
  apiQualifyBuyerFromLead,
  AGENT_CALL_AGAIN_LIST_ID,
  BUYER_CALL_AGAIN_LIST_ID,
  BUYER_NO_ANSWER_LIST_ID,
  PROSPECT_NURTURE_LIST_ID,
  PROSPECT_CALL_AGAIN_LIST_ID,
  NO_ANSWER_LIST_ID,
  FACEBOOK_DIAL_LISTS,
  FACEBOOK_NO_ANSWER_LIST_ID,
  type CampaignList,
} from '../../api/client';
import type {
  Buyer,
  BuyerFundingMethod,
  BuyerIntelligence,
  BuyerInvestmentStrategy,
  BuyerPayload,
  BuyerProofOfFundsStatus,
  BuyerPurchasingAvailability,
  BuyerQualificationStatus,
  Lead,
} from '../../lib/types';
import type { BuyerQualificationDraft } from '../presenters/BuyerQualificationForm';
import type { RecurrenceConfig } from '../../lib/recurrence';
import { useVoice } from '../../hooks/useVoice';
import { useDisclosure } from '../../hooks/useDisclosure';
import { useOfferModalTarget } from '../../hooks/useOfferModalTarget';
import { latestBuyerIntelligence } from '../../hooks/useBuyers';
import { useBuyerBuyBoxes } from '../../hooks/useBuyerBuyBoxes';
import { useOrgOperators } from '../../hooks/useOrgOperators';
import { authState, canUseOfferTools, isAdmin, isDemo } from '../../lib/auth';
import { KANBAN_STAGES, LEAD_SOURCES } from '../../hooks/useLeads';
import { isBuyerInActiveDeals, isDirectoryAgent } from '../../lib/campaignLists';
import { continuousPreferenceKeys } from '../../lib/workQueues';
import { centsToDollars, formatPrice } from '../../lib/format';
import { agentEmailDisplay, usableAgentEmail } from '../../lib/email';
import { Alert, LoadingBlock } from '../ui';
import { PostCallForm } from '../common/PostCallForm';
import {
  POST_CALL_OUTCOME_LABELS,
  type PostCallContext,
  type PostCallOutcome,
  type PostCallOutcomeResponse,
} from '../../lib/postCall';
import {
  notifyPostCallChanged,
  powerDialerEndedCall,
} from '../../lib/postCallQueue';

export interface PowerDialerContainerProps {
  listId: string;
  isAgentList?: boolean;
  /** Legacy buyer-intent lead queue: offer "Qualify to Buyer". */
  isBuyerList?: boolean;
  /** First-class buyer queue (buyers table). */
  isBuyerEntity?: boolean;
  /** Optional "City, ST" market scope for the queue. */
  market?: string | null;
  /**
   * Filtered/ad-hoc queue launched from an "All" view. The queue is built
   * from page filters instead of a campaign list; No Answer/Call Again are
   * hidden and dispositions never move a contact out of an existing list.
   */
  adHoc?: boolean;
  /** Buyer search filter carried into an ad-hoc buyer queue. */
  search?: string | null;
  /** Buyer type filter carried into an ad-hoc buyer queue. */
  buyerType?: string | null;
  /** Buyer source filter carried into an ad-hoc buyer queue. */
  buyerSource?: string | null;
  /** Structured investor profile filters carried into an ad-hoc buyer queue. */
  qualificationStatus?: string | null;
  purchasingAvailability?: string | null;
  investmentStrategy?: string | null;
  fundingMethod?: string | null;
  assignedRepresentativeId?: string | null;
  /** Investment intelligence numeric filters carried into an ad-hoc queue. */
  minTransactions?: string | null;
  maxTransactions?: string | null;
  minPropertiesOwned?: string | null;
  maxPropertiesOwned?: string | null;
  minAvgSalePrice?: string | null;
  maxAvgSalePrice?: string | null;
  sortBy?: string | null;
  sortDir?: string | null;
  /** Ownership-based queue mode (migration 089). */
  queueMode?: DialerQueueMode;
  /** Representative queue to cover when queueMode === 'owner'. */
  ownerQueueOperatorId?: string | null;
}

/**
 * Pocket listings are leads tagged with the 'Agent Listing' pipeline marker.
 * The string is shared via the lead-source vocabulary in hooks/useLeads; keep a
 * single named reference here instead of re-inlining the literal (PR 4 Â§8.7).
 */
const AGENT_LISTING_STAGE = LEAD_SOURCES[0];

/**
 * Resolves the target phone number and contact name from either direct fields
 * or DealMachine's potential_contacts JSON array.
 */
function getPrimaryPhoneDetails(entity: any, isAgent: boolean): { phone: string | null; name: string | null } {
  if (!entity) return { phone: null, name: null };
  if (isAgent) return { phone: entity.phone || null, name: entity.full_name || null };

  if (entity.owner_phone) {
    return { phone: entity.owner_phone, name: entity.owner_name || null };
  }

  if (entity.potential_contacts) {
    try {
      const parsed = JSON.parse(entity.potential_contacts);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const primaryContact = parsed[0];
        if (primaryContact && Array.isArray(primaryContact.phones) && primaryContact.phones.length > 0) {
          return {
            phone: primaryContact.phones[0],
            name: primaryContact.name || null,
          };
        }
      }
    } catch {
      // Ignore JSON parsing errors
    }
  }

  return { phone: null, name: null };
}

/**
 * True when a keyboard event is aimed at a text-entry surface where a DTMF
 * digit must NOT be intercepted (the operator typing notes/agent email, or a
 * modal form). Shift is deliberately not treated as a modifier â€” '*' and '#'
 * are Shift chords on most layouts.
 */
function isTextEntryTarget(el: Element | null): boolean {
  if (!el) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    (el as HTMLElement).isContentEditable === true
  );
}

/** Physical keys that map to a DTMF digit (upper 'W' allowed, lowercased). */
const DTMF_KEY_PATTERN = /^[0-9*#wW]$/;

/** An active outbound leg (dialing/ringing/connected) â€” the DTMF pad window. */
const isActiveCallStatus = (status: string | undefined) =>
  ['dialing', 'ringing', 'connected'].includes(status || '');

/**
 * Adapter: the dialer presenter is Lead-shaped. Buyers are first-class records
 * with no lead fields, so project a buyer into the view model the presenter
 * needs (name as the title, markets/email as the subtitle, dial stats/counts).
 * The latest vendor intelligence observation rides along for the compact
 * unverified-investor summary in the buyer dialer.
 */
type BuyerDialerEntity = Lead & {
  buyer_intelligence?: BuyerIntelligence | null;
  // Relationship ownership carried from the buyer row (migration 089).
  relationship_owner_operator_id?: string | null;
  relationship_owner_name?: string | null;
  assigned_representative_id?: string | null;
  assigned_representative_name?: string | null;
  // Structured investor profile fields carried on the queue entity so the
  // compact dialer qualification panel can save without losing call state.
  qualification_status?: BuyerQualificationStatus;
  purchasing_availability?: BuyerPurchasingAvailability;
  investment_strategies?: BuyerInvestmentStrategy[];
  funding_methods?: BuyerFundingMethod[];
  qualification_notes?: string | null;
  status_reason?: string | null;
  proof_of_funds_status?: BuyerProofOfFundsStatus;
};

function parseDialerNumber(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function buyerToDialerEntity(buyer: Buyer): BuyerDialerEntity {
  const marketLabel = buyer.is_nationwide
    ? 'Nationwide buyer'
    : buyer.markets
        .map((m) => (m.city ? `${m.city}, ${m.state}` : `${m.state} (statewide)`))
        .join(' Â· ');
  return {
    buyer_intelligence: latestBuyerIntelligence(buyer),
    relationship_owner_operator_id:
      buyer.owner_operator_id ?? buyer.assigned_representative_id ?? null,
    relationship_owner_name:
      buyer.owner_name ?? buyer.assigned_representative_name ?? null,
    assigned_representative_id: buyer.assigned_representative_id ?? null,
    assigned_representative_name: buyer.assigned_representative_name ?? null,
    qualification_status: buyer.qualification_status ?? 'unqualified',
    purchasing_availability: buyer.purchasing_availability ?? 'unknown',
    investment_strategies: buyer.investment_strategies ?? [],
    funding_methods: buyer.funding_methods ?? [],
    qualification_notes: buyer.qualification_notes ?? null,
    status_reason: buyer.status_reason ?? null,
    proof_of_funds_status: buyer.proof_of_funds_status ?? 'unknown',
    id: buyer.id,
    source_url: buyer.facebook_url,
    address: buyer.full_name,
    listed_price: null,
    arv_override: null,
    owner_name: marketLabel || null,
    owner_phone: buyer.phone,
    owner_email: buyer.email,
    lead_source: buyer.source,
    agent_id: null,
    list_id: buyer.list_id,
    facebook_ad_id: null,
    facebook_adset_id: null,
    facebook_adset_name: null,
    facebook_ad_name: null,
    ad_creative_media_type: null,
    ad_creative_label: null,
    beds: null,
    baths: null,
    sqft: null,
    year_built: null,
    dom: null,
    price_cuts: null,
    raw_description: null,
    notes: buyer.notes ?? null,
    kanban_stage: 'Buyer',
    estimated_repairs: null,
    hvac_condition: null,
    roof_condition: null,
    motivation_level: null,
    offer_type: null,
    loi_pdf_path: null,
    offer_submitted_at: null,
    contract_signed_at: null,
    verbal_offer_given_at: null,
    verbal_offer_given_by: null,
    next_follow_up_at: null,
    potential_contacts: null,
    last_inbound_call_at: buyer.last_inbound_call_at,
    call_count: buyer.call_count,
    answered_count: buyer.answered_count,
    no_answer_count: buyer.no_answer_count,
    created_at: buyer.created_at,
    updated_at: buyer.updated_at,
  };
}

/**
 * One recorded forward move in the dialer queue. Going backward pops the last
 * entry and rewinds the index to view the previous entity â€” history is
 * navigation-only, never an undo of the action that advanced the queue.
 */
interface DialerHistoryEntry {
  /** Queue index the user was on before this forward move. */
  index: number;
}

export function PowerDialerContainer(props: PowerDialerContainerProps) {
  const {
    listId,
    isAgentList = false,
    isBuyerList = false,
    isBuyerEntity = false,
    market = null,
    adHoc = false,
    search = null,
    buyerType = null,
    buyerSource = null,
    qualificationStatus = null,
    purchasingAvailability = null,
    investmentStrategy = null,
    fundingMethod = null,
    assignedRepresentativeId = null,
    minTransactions = null,
    maxTransactions = null,
    minPropertiesOwned = null,
    maxPropertiesOwned = null,
    minAvgSalePrice = null,
    maxAvgSalePrice = null,
    sortBy = null,
    sortDir = null,
    queueMode: initialQueueModeProp = 'shared',
    ownerQueueOperatorId: initialOwnerQueueOperatorId = null,
  } = props;

  const { status: callStatus, makeCall, hangup, isMuted, toggleMute, tagDisposition, sendDTMF, sentDigits,
    clearSentDigits, isMock } = useVoice();
  const { operators: orgOperators } = useOrgOperators();
  const currentOperatorId = authState.value.profile?.id ?? null;
  const currentOperatorRole = authState.value.profile?.role;
  const { allocationEnabled, workQueuesEnabled: phase3Work, phase3: phase3Config } = usePhase3Config();
  const phase3Domain: 'agent' | 'buyer' | 'lead' = isAgentList ? 'agent' : (isBuyerEntity || isBuyerList) ? 'buyer' : 'lead';
  const phase3Ref = useRef({ work: phase3Work, domain: phase3Domain, config: phase3Config });
  phase3Ref.current = { work: phase3Work, domain: phase3Domain, config: phase3Config };
  const canCoverOtherQueues = isAdmin.value || currentOperatorRole === 'manager';
  const [queueMode, setQueueMode] = useState<DialerQueueMode>(
    initialQueueModeProp === 'shared' && allocationEnabled ? 'mine' : initialQueueModeProp,
  );
  useEffect(() => {
    if (allocationEnabled && queueMode === 'shared') {
      setQueueMode('mine');
    }
  }, [allocationEnabled, queueMode]);
  const [ownerQueueOperatorId, setOwnerQueueOperatorId] = useState<string | null>(
    initialOwnerQueueOperatorId,
  );

  const [queue, setQueue] = useState<any[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  // Contact-level reservations acquired by this dialer session, keyed by
  // entity id. Released when the operator advances past a contact, when the
  // queue resets, or on unmount so abandoned sessions don't lock contacts.
  const reservationsRef = useRef<Map<string, DialerQueueReservation>>(new Map());
  const allocatedIdsRef = useRef<Set<string>>(new Set());
  const queueModeRef = useRef<DialerQueueMode>(queueMode);
  queueModeRef.current = queueMode;
  const ownerQueueRef = useRef<string | null>(ownerQueueOperatorId);
  ownerQueueRef.current = ownerQueueOperatorId;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Phase 2E corrections: empty-state eligibility counts, retry tick, skip notice.
  const [queueReloadTick, setQueueReloadTick] = useState(0);
  const [queueEligibility, setQueueEligibility] = useState<DialerQueueEligibilityResponse | null>(null);
  const [queueEligibilityLoading, setQueueEligibilityLoading] = useState(false);
  const [skipNotice, setSkipNotice] = useState<string | null>(null);
  const lastQueueParamsRef = useRef<any>(null);
  // Paged queue loading: the endpoints clamp per_page to 100, so All-view
  // ad-hoc queues (and large lists) fetch the next page as the operator
  // approaches the end instead of silently stopping at the first 100.
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMorePages, setHasMorePages] = useState(false);
  const nextPageRef = useRef(2);
  const hasMorePagesRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const fetchGenerationRef = useRef(0);

  // Custom agent campaign lists for the dialer's pick/create control. Loaded
  // only in agent mode; the dialer itself is scoped to the URL's list.
  const [campaignLists, setCampaignLists] = useState<CampaignList[]>([]);
  const campaignListsRef = useRef<CampaignList[]>([]);
  campaignListsRef.current = campaignLists;

  const [autoDialEnabled, setAutoDialEnabled] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  // â”€â”€ Modal state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const followUpModal = useDisclosure();
  const [modalEntityId, setModalEntityId] = useState<string | null>(null);
  const offerModal = useDisclosure();

  const [notesDraft, setNotesDraft] = useState('');
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const [postCallContext, setPostCallContext] = useState<PostCallContext | null>(null);
  const [postCallError, setPostCallError] = useState<string | null>(null);
  const [postCallGate, setPostCallGate] = useState(false);
  const [autoOutcomeNotice, setAutoOutcomeNotice] = useState<string | null>(null);
  const [isRecordingVerbalOffer, setIsRecordingVerbalOffer] = useState(false);

  // â”€â”€ Agent email editing state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [emailDraft, setEmailDraft] = useState('');
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [emailSaveMessage, setEmailSaveMessage] = useState<string | null>(null);
  const [emailSaveError, setEmailSaveError] = useState(false);

  // â”€â”€ Agent personal phone editing state (directory agents) â”€â”€
  const [phoneDraft, setPhoneDraft] = useState('');
  const [isSavingPhone, setIsSavingPhone] = useState(false);
  const [phoneSaveMessage, setPhoneSaveMessage] = useState<string | null>(null);
  const [phoneSaveError, setPhoneSaveError] = useState(false);

  // â”€â”€ Property Association State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [agentProperties, setAgentProperties] = useState<Lead[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  // True when the current agent already has a Pending calendar event. The
  // Nurture (no follow-up) action is disabled in that case â€” the partner
  // already owns the scheduled follow-up.
  const [agentHasUpcomingEvent, setAgentHasUpcomingEvent] = useState(false);
  const addPropertyModal = useDisclosure();
  const [newPropertyAddress, setNewPropertyAddress] = useState('');

  // â”€â”€ Qualify-to-Lead listing picker (agent lists) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const qualifyLeadsModal = useDisclosure();
  const [qualifySelectedIds, setQualifySelectedIds] = useState<string[]>([]);
  const [isQualifyingListings, setIsQualifyingListings] = useState(false);

  // â”€â”€ In-call DTMF keypad â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Collapsible 12-key pad for navigating brokerage/IVR menus; the physical
  // keyboard mirror (below) is active whenever a call is live.
  const [isKeypadOpen, setIsKeypadOpen] = useState(false);
  const toggleKeypad = useCallback(() => setIsKeypadOpen((prev) => !prev), []);

  // Structured buy boxes for the current buyer (Task 1.2). The hook is
  // unconditional; it fetches nothing unless a buyer entity is active.
  const currentBuyerEntityId =
    isBuyerEntity && queueIndex < queue.length
      ? (queue[queueIndex]?.id ?? null)
      : null;
  const dialerBuyBoxes = useBuyerBuyBoxes(currentBuyerEntityId);

  const timerRef = useRef<number | null>(null);
  const prevCallStatusRef = useRef(callStatus);

  // ðŸ‘ˆ SYNCHRONOUS MEMORY GUARDS
  const isTransitioningRef = useRef(false);
  const lastDialedIndexRef = useRef<number | null>(null);

  // â”€â”€ Back/forward navigation history â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // A ref keeps the stack synchronous (pop is race-free on double-clicks);
  // canGoBack mirrors the stack depth in state so the button reactively
  // enables/disables.
  const historyRef = useRef<DialerHistoryEntry[]>([]);
  const [canGoBack, setCanGoBack] = useState(false);
  const queueIndexRef = useRef(queueIndex);

  const pushHistory = useCallback((entry: DialerHistoryEntry) => {
    historyRef.current.push(entry);
    setCanGoBack(true);
  }, []);

  const popHistory = useCallback((): DialerHistoryEntry | undefined => {
    const entry = historyRef.current.pop();
    setCanGoBack(historyRef.current.length > 0);
    return entry;
  }, []);

  // Patch a queue entry in place after a server mutation succeeds, so that
  // view-only back-navigation re-syncs notes/state from fresh values instead of
  // the initial snapshot (mirrors the handleVerifyContact/handleSaveEmail pattern).
  const updateQueueEntity = useCallback((entityId: string, patch: Record<string, unknown>) => {
    setQueue((prev) =>
      prev.map((item) => (item.id === entityId ? { ...item, ...patch } : item))
    );
  }, []);

  // Keep a synchronous mirror of queueIndex for the countdown interval closure
  useEffect(() => {
    queueIndexRef.current = queueIndex;
  }, [queueIndex]);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCountdown(null);
  }, []);

  // Reset transition guard whenever the index actually changes
  useEffect(() => {
    isTransitioningRef.current = false;
  }, [queueIndex]);

  // Trigger 3-Second Auto-Advance Countdown
  const startAutoAdvanceCountdown = useCallback(() => {
    if (!autoDialEnabled) return;

    // ðŸ‘ˆ SYNCHRONOUS LOCK: Blocks auto-dial in this exact frame before re-render
    isTransitioningRef.current = true;

    clearTimer();
    let secondsLeft = 3;
    setCountdown(secondsLeft);

    timerRef.current = window.setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        clearTimer();
        setActionSuccessMessage(null);
        pushHistory({ index: queueIndexRef.current });
        setQueueIndex((prev) => prev + 1);
      } else {
        setCountdown(secondsLeft);
      }
    }, 1000);
  }, [autoDialEnabled, clearTimer, pushHistory]);

  // Listen for WebRTC Disconnects (e.g. AMD VM Drop or Call End)
  useEffect(() => {
    const prevStatus = prevCallStatusRef.current;

    if (
      ['dialing', 'ringing', 'connected'].includes(prevStatus) &&
      ['ready', 'uninitialized'].includes(callStatus)
    ) {
      if (!actionSuccessMessage && !powerDialerEndedCall.value && !postCallContext && !postCallGate) {
        startAutoAdvanceCountdown();
      }
    }

    prevCallStatusRef.current = callStatus;
  }, [callStatus, actionSuccessMessage, startAutoAdvanceCountdown, postCallContext, postCallGate]);

  // â”€â”€ Physical-keyboard DTMF (active call only) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // While a call is live, a digit key sends the tone so the caller can navigate
  // a brokerage IVR without reaching for the pad. Guarded so typing never fires
  // a tone: ignore events aimed at a text field or an open modal (Modal renders
  // role="dialog"), and ignore Ctrl/Alt/Meta â€” Shift stays allowed because '*'
  // and '#' are Shift chords. Scoped to this container's mount, so it only runs
  // on the dialer page.
  useEffect(() => {
    if (!isActiveCallStatus(callStatus)) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (isTextEntryTarget(document.activeElement)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (!DTMF_KEY_PATTERN.test(e.key)) return;
      e.preventDefault();
      sendDTMF(e.key.toLowerCase());
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [callStatus, sendDTMF]);

  // Trigger a Twilio WebRTC Call (Auto-promotes unverified DealMachine contacts)
  const handleCall = useCallback(async (phoneNumber?: string) => {
    // Read-only demo account: do not promote contacts or attempt a call.
    if (isDemo.value) return;
    const currentEntity = queue[queueIndex];
    if (!currentEntity) return;

    // Extend/renew this contact's reservation while the call is being placed.
    const activeReservation = reservationsRef.current.get(currentEntity.id);
    if (activeReservation) {
      void apiRenewDialerReservation(activeReservation.id).catch(() => {});
    }

    let targetPhone = phoneNumber || '';

    if (!isAgentList && !currentEntity.owner_phone) {
      const { phone: resolvedPhone, name: resolvedName } = getPrimaryPhoneDetails(currentEntity, false);
      targetPhone = phoneNumber || resolvedPhone || '';

      if (targetPhone) {
        const promotedName = resolvedName || 'Primary Contact';
        try {
          await apiUpdateLead(currentEntity.id, {
            owner_name: promotedName,
            owner_phone: targetPhone,
            potential_contacts: null,
          });

          setQueue((prev) =>
            prev.map((item, idx) =>
              idx === queueIndex
                ? { ...item, owner_name: promotedName, owner_phone: targetPhone, potential_contacts: null }
                : item
            )
          );
        } catch (err) {
          console.error('Failed to auto-verify contact on call:', err);
        }
      }
    }

    if (!targetPhone) return;

    const dialMode: 'queue' | 'adhoc' = adHoc ? 'adhoc' : 'queue';
    const queueContext = {
      queueMode: queueModeRef.current,
      queueOwnerOperatorId:
        queueModeRef.current === 'owner'
          ? ownerQueueRef.current || currentOperatorId
          : null,
      queueListId: adHoc ? null : listId,
    };
    // Preflight revalidation informs the employee and skips to the next
    // eligible contact before the provider is invoked. The backend performs
    // the authoritative revalidation again immediately before dispatch.
    try {
      const eligible = await apiCheckCampaignDispatch({
        entity_type: isBuyerEntity ? 'buyer' : isAgentList ? 'agent' : 'lead',
        entity_id: String(currentEntity.id),
        dial_mode: dialMode,
        queue_mode: queueModeRef.current,
        queue_owner_operator_id: queueContext.queueOwnerOperatorId,
        queue_list_id: queueContext.queueListId,
        to_number: targetPhone,
      });
      if (!eligible.allowed) {
        const label = isAgentList ? 'Agent' : isBuyerEntity ? 'Buyer' : 'Prospect';
        setSkipNotice(
          `${label} ${currentEntity.full_name || currentEntity.owner_name || currentEntity.name || 'contact'} was skipped: ${eligible.detail || 'no longer eligible for this queue.'}`,
        );
        // Release only this contact's unused prefetch reservation and move on
        // without recording an outreach attempt or disposition counters.
        if (activeReservation) {
          reservationsRef.current.delete(currentEntity.id);
          void apiReleaseDialerReservation(activeReservation.id).catch(() => {});
        }
        setQueueIndex((prev) => prev + 1);
        return;
      }
    } catch {
      // Advisory preflight: fail open to the server-side dispatch guard.
    }

    if (isAgentList) {
      makeCall(targetPhone, {
        agentId: currentEntity.id,
        dialMode,
        postCallSurface: 'power_dialer',
        queueMode: queueContext.queueMode,
        queueOwnerOperatorId: queueContext.queueOwnerOperatorId,
        queueListId: queueContext.queueListId,
      });
    } else if (isBuyerEntity) {
      makeCall(targetPhone, {
        buyerId: currentEntity.id,
        dialMode,
        postCallSurface: 'power_dialer',
        queueMode: queueContext.queueMode,
        queueOwnerOperatorId: queueContext.queueOwnerOperatorId,
        queueListId: queueContext.queueListId,
      });
    } else {
      makeCall(targetPhone, {
        leadId: currentEntity.id,
        dialMode,
        postCallSurface: 'power_dialer',
        queueMode: queueContext.queueMode,
        queueOwnerOperatorId: queueContext.queueOwnerOperatorId,
        queueListId: queueContext.queueListId,
      });
    }
  }, [queue, queueIndex, isAgentList, isBuyerEntity, adHoc, makeCall, listId, currentOperatorId]);

  // ðŸ‘ˆ FIX: Auto-Dial Effect with Synchronous Guard & Duplicate Protection
  useEffect(() => {
    if (!autoDialEnabled) return;
    if (isTransitioningRef.current) return; // ðŸ›‘ Blocked synchronously during countdown

    if (queue.length > 0 && queueIndex < queue.length) {
      // ðŸ›‘ Block re-dialing the same queue index repeatedly
      if (lastDialedIndexRef.current === queueIndex) return;

      const currentEntity = queue[queueIndex];
      if (currentEntity) {
        const { phone } = getPrimaryPhoneDetails(currentEntity, isAgentList);
        if (phone && callStatus === 'ready') {
          lastDialedIndexRef.current = queueIndex;
          handleCall(phone);
        }
      }
    }
  }, [queueIndex, autoDialEnabled, callStatus, isAgentList, queue, handleCall]);

  // End active call when moving to the next lead
  const autoHangup = useCallback(() => {
    if (['dialing', 'ringing', 'connected'].includes(callStatus)) {
      hangup();
    }
  }, [callStatus, hangup]);

  // Advance queue & reset wrap-up state (recorded as plain navigation so the
  // back arrow can simply rewind without undoing any action).
  const handleNextLead = useCallback(() => {
    autoHangup();
    clearTimer();
    setActionSuccessMessage(null);
    pushHistory({ index: queueIndex });
    setQueueIndex((prev) => prev + 1);
  }, [autoHangup, clearTimer, pushHistory, queueIndex]);

  // ── Phase 2D unified post-call outcome flow ─────────────────────────────
  const moveEntityToCallAgainList = useCallback(async (entityId: string, notes: string) => {
    if (phase3Work) {
      await apiMarkWorkCallAgain(phase3Domain, entityId);
      updateQueueEntity(entityId, { notes });
      return;
    }
    if (isAgentList) {
      const updated = await apiUpdateAgent(entityId, {
        list_id: AGENT_CALL_AGAIN_LIST_ID,
        description: notes,
        last_contacted_at: new Date().toISOString(),
      });
      updateQueueEntity(entityId, {
        list_id: updated.list_id ?? AGENT_CALL_AGAIN_LIST_ID,
        description: notes,
      });
    } else if (isBuyerEntity) {
      const updated = await apiMoveBuyer(entityId, BUYER_CALL_AGAIN_LIST_ID, notes);
      updateQueueEntity(entityId, {
        list_id: updated.list_id ?? BUYER_CALL_AGAIN_LIST_ID,
        notes: updated.notes ?? notes,
        last_contacted_at: updated.last_contacted_at,
      });
    } else {
      const updated = await apiUpdateLead(entityId, {
        list_id: PROSPECT_CALL_AGAIN_LIST_ID,
        notes,
      });
      updateQueueEntity(entityId, {
        list_id: updated.list_id ?? PROSPECT_CALL_AGAIN_LIST_ID,
        notes,
      });
    }
  }, [isAgentList, isBuyerEntity, updateQueueEntity, phase3Work, phase3Domain]);

  const advanceAfterOutcome = useCallback(async (moveToCallAgain: boolean) => {
    clearTimer();
    const idx = queueIndexRef.current;
    const entity = queue[idx];
    if (moveToCallAgain && entity && !adHoc) {
      try {
        await moveEntityToCallAgainList(entity.id, notesDraft);
      } catch (err) {
        console.error('Failed to move contact to Call Again queue:', err);
      }
    }
    setPostCallContext(null);
    setPostCallError(null);
    setPostCallGate(false);
    setAutoOutcomeNotice(null);
    powerDialerEndedCall.value = null;
    setActionSuccessMessage(null);
    pushHistory({ index: idx });
    setQueueIndex((prev) => prev + 1);
    notifyPostCallChanged();
  }, [clearTimer, queue, adHoc, notesDraft, moveEntityToCallAgainList, pushHistory]);

  const handleOutcomeSubmitted = useCallback(
    (result: PostCallOutcomeResponse, options: { moveToCallAgain: boolean }) => {
      // Keep an accessible record in the queue snapshot before moving on.
      const idx = queueIndexRef.current;
      const entity = queue[idx];
      if (entity) {
        const patch: Record<string, unknown> = {
          business_outcome: result.business_outcome,
        };
        if (result.actions?.relationship_change) {
          const rc = result.actions.relationship_change as Record<string, any>;
          patch.relationship_status = rc.new_status;
          patch.connection_status = rc.new_status;
        }
        if (result.actions?.lead_assigned_operator_id) {
          patch.assigned_representative_id = result.actions.lead_assigned_operator_id;
        }
        updateQueueEntity(entity.id, patch);
      }
      void advanceAfterOutcome(options.moveToCallAgain);
    },
    [queue, updateQueueEntity, advanceAfterOutcome],
  );

  const endedPowerCall = powerDialerEndedCall.value;

  useEffect(() => {
    if (!endedPowerCall || !endedPowerCall.callSid) return;
    let cancelled = false;
    setPostCallGate(true);
    setPostCallError(null);
    setPostCallContext(null);
    apiGetPostCallContext({ callSid: endedPowerCall.callSid })
      .then((ctx) => {
        if (cancelled) return;
        if (ctx.outcome_state === 'recorded') {
          if (ctx.business_outcome_source && ctx.business_outcome_source !== 'employee') {
            const label = ctx.business_outcome
              ? POST_CALL_OUTCOME_LABELS[ctx.business_outcome as PostCallOutcome] ||
                ctx.business_outcome
              : 'Technical result';
            setAutoOutcomeNotice(`Recorded automatically: ${label} — moving to next contact.`);
            window.setTimeout(() => {
              if (!cancelled) void advanceAfterOutcome(false);
            }, 900);
          } else {
            void advanceAfterOutcome(false);
          }
        } else if (ctx.outcome_state === 'required') {
          setPostCallContext(ctx);
        } else {
          void advanceAfterOutcome(false);
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        setPostCallError(
          err?.detail?.detail || err?.detail || err?.message || 'Unable to load post-call details',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [endedPowerCall?.at]);

  // Reset success message when queue changes
  useEffect(() => {
    setActionSuccessMessage(null);
  }, [queueIndex]);

  // Identity of the dialed entity. Draft sync keys off this (not the queue
  // array) so in-place queue patches â€” email/phone saves, dispositions â€” do
  // not wipe an in-progress notes draft; navigation still re-syncs.
  const currentEntityId =
    queueIndex < queue.length ? (queue[queueIndex]?.id ?? null) : null;

  useEffect(() => {
    const currentEntity = queue[queueIndex];
    if (currentEntity) {
      setNotesDraft(isAgentList ? (currentEntity.description || '') : (currentEntity.notes || ''));
      setEmailDraft(isAgentList ? (usableAgentEmail(currentEntity.email) || '') : '');
      // Directory agents start blank (the stored number is the directory line);
      // once promoted to direct, the saved personal number prefills for edits.
      setPhoneDraft(
        isAgentList && currentEntity.phone_type !== 'directory'
          ? (currentEntity.phone || '')
          : '',
      );
    } else {
      setNotesDraft('');
      setEmailDraft('');
      setPhoneDraft('');
    }
    setEmailSaveMessage(null);
    setEmailSaveError(false);
    setPhoneSaveMessage(null);
    setPhoneSaveError(false);
  }, [queueIndex, isAgentList, currentEntityId]);

  // Release the reservation held for one contact (no-op for ad-hoc/none).
  const releaseReservationForEntity = useCallback((entityId: string) => {
    const reservation = reservationsRef.current.get(entityId);
    if (!reservation) return;
    reservationsRef.current.delete(entityId);
    void apiReleaseDialerReservation(reservation.id).catch(() => {});
  }, []);

  const releaseAllReservations = useCallback(() => {
    const pending = [...reservationsRef.current.values()];
    reservationsRef.current.clear();
    for (const reservation of pending) {
      void apiReleaseDialerReservation(reservation.id).catch(() => {});
    }
  }, []);

  // â”€â”€ Fetch the queue: backend atomically allocates contact reservations â”€â”€â”€
  // Each call acquires a small batch (3) of individually-reserved contacts.
  // The backend guarantees no other representative can receive the same
  // contact across overlapping lists/queues via a partial unique index.
  // Release the reservation for the contact being left. Backend active-call
  // protection still prevents a duplicate live call, and TTL recovers any
  // abandoned session that never advances.
  const previousQueueEntityIdRef = useRef<string | null>(null);
  useEffect(() => {
    const currentId =
      queueIndex < queue.length ? (queue[queueIndex]?.id ?? null) : null;
    const previousId = previousQueueEntityIdRef.current;
    if (previousId && previousId !== currentId) {
      releaseReservationForEntity(previousId);
    }
    previousQueueEntityIdRef.current = currentId;
  }, [queueIndex, queue, releaseReservationForEntity]);

  // Unmounting/skipping the dialer releases all contacts reserved by this
  // session so other representatives can pick them up immediately.
  useEffect(() => () => releaseAllReservations(), [releaseAllReservations]);

  const ACQUIRE_BATCH_SIZE = 3;
  const fetchQueuePage = useCallback(
    async (_page: number): Promise<{ items: any[]; pages: number }> => {
      const entityType: DialerQueueEntityType = isBuyerEntity
        ? 'buyer'
        : isAgentList
          ? 'agent'
          : 'lead';
      const adHocFilters = isBuyerEntity
        ? {
            ...(search ? { search } : {}),
            ...(buyerType ? { buyer_type: buyerType } : {}),
            ...(buyerSource ? { source: buyerSource } : {}),
            ...(qualificationStatus ? { qualification_status: qualificationStatus } : {}),
            ...(purchasingAvailability
              ? { purchasing_availability: purchasingAvailability }
              : {}),
            ...(investmentStrategy ? { investment_strategy: investmentStrategy } : {}),
            ...(fundingMethod ? { funding_method: fundingMethod } : {}),
            ...(parseDialerNumber(minTransactions) !== undefined
              ? { min_transactions: parseDialerNumber(minTransactions) }
              : {}),
            ...(parseDialerNumber(maxTransactions) !== undefined
              ? { max_transactions: parseDialerNumber(maxTransactions) }
              : {}),
            ...(parseDialerNumber(minPropertiesOwned) !== undefined
              ? { min_properties_owned: parseDialerNumber(minPropertiesOwned) }
              : {}),
            ...(parseDialerNumber(maxPropertiesOwned) !== undefined
              ? { max_properties_owned: parseDialerNumber(maxPropertiesOwned) }
              : {}),
            ...(parseDialerNumber(minAvgSalePrice) !== undefined
              ? { min_avg_sale_price: parseDialerNumber(minAvgSalePrice) }
              : {}),
            ...(parseDialerNumber(maxAvgSalePrice) !== undefined
              ? { max_avg_sale_price: parseDialerNumber(maxAvgSalePrice) }
              : {}),
            ...(sortBy === 'total_transactions' ||
            sortBy === 'properties_owned' ||
            sortBy === 'avg_sale_price'
              ? { sort_by: sortBy }
              : {}),
            ...(sortDir === 'asc' || sortDir === 'desc' ? { sort_dir: sortDir } : {}),
          }
        : undefined;

      const eligibilityBase = {
        entity_type: entityType,
        list_id: adHoc ? null : listId,
        market: market || null,
        mode: queueModeRef.current,
        owner_operator_id:
          queueModeRef.current === 'owner'
            ? ownerQueueRef.current || currentOperatorId
            : null,
        ad_hoc: adHoc,
        filters: adHoc ? adHocFilters : undefined,
      };
      lastQueueParamsRef.current = eligibilityBase;

      const items: any[] = [];
      for (let i = 0; i < ACQUIRE_BATCH_SIZE; i += 1) {
        let response = await apiAcquireNextDialerContact({
          ...eligibilityBase,
          exclude_ids: [...allocatedIdsRef.current],
        });
        // Phase 3 optional continuous allocation: when the personal Work
        // Queue is empty and explicitly enabled/bounded for this domain,
        // pull the configured batch from the selected shared campaign.
        if (
          !response.contact && i === 0 && phase3Ref.current.work &&
          decodeURIComponent(listId || '') === 'work:work_queue' &&
          phase3Ref.current.config.config.continuous_allocation_enabled &&
          typeof window !== 'undefined' &&
          window.localStorage.getItem(
            continuousPreferenceKeys(
              phase3Ref.current.domain,
              authState.value.profile?.organization?.id,
              authState.value.profile?.id,
            ).enabled,
          ) === '1'
        ) {
          const contCampaign = window.localStorage.getItem(
            continuousPreferenceKeys(
              phase3Ref.current.domain,
              authState.value.profile?.organization?.id,
              authState.value.profile?.id,
            ).campaign,
          );
          if (contCampaign) {
            try {
              const alloc = await apiAllocateInventory({
                domain: phase3Ref.current.domain,
                campaign_id: contCampaign,
                count: phase3Ref.current.config.config.continuous_allocation_batch_size,
                continuous: true,
                idempotency_key: `continuous-${phase3Ref.current.domain}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              });
              if (!('batches' in alloc) && alloc.allocated_count > 0) {
                response = await apiAcquireNextDialerContact({
                  ...eligibilityBase,
                  exclude_ids: [...allocatedIdsRef.current],
                });
              }
            } catch {
              // Continuous allocation is best-effort; fall through to the
              // normal empty-queue state with eligibility/exclusion reasons.
            }
          }
        }
        const contact = response.contact;
        if (!contact) break;
        const contactId = String(contact.id);
        if (allocatedIdsRef.current.has(contactId)) break;
        allocatedIdsRef.current.add(contactId);
        if (response.reservation) {
          reservationsRef.current.set(contactId, response.reservation);
        }
        items.push(
          isBuyerEntity ? buyerToDialerEntity(contact as unknown as Buyer) : contact,
        );
      }
      // If a full batch came back there may be more contacts to allocate.
      return { items, pages: items.length >= ACQUIRE_BATCH_SIZE ? 2 : 1 };
    },
    [
      listId,
      isAgentList,
      isBuyerEntity,
      adHoc,
      market,
      search,
      buyerType,
      buyerSource,
      qualificationStatus,
      purchasingAvailability,
      investmentStrategy,
      fundingMethod,
      assignedRepresentativeId,
      minTransactions,
      maxTransactions,
      minPropertiesOwned,
      maxPropertiesOwned,
      minAvgSalePrice,
      maxAvgSalePrice,
      sortBy,
      sortDir,
      queueMode,
      ownerQueueOperatorId,
      currentOperatorId,
    ],
  );

  useEffect(() => {
    let cancelled = false;
    const generation = ++fetchGenerationRef.current;

    async function fetchFirstPage() {
      setLoading(true);
      setError(null);
      // Release any prior session's contact reservations before reloading.
      releaseAllReservations();
      allocatedIdsRef.current = new Set();
      setQueue([]);
      setQueueIndex(0);
      lastDialedIndexRef.current = null;
      nextPageRef.current = 2;
      hasMorePagesRef.current = false;
      loadingMoreRef.current = false;
      setHasMorePages(false);
      setLoadingMore(false);
      // New list = fresh navigation history (old entries reference stale data)
      historyRef.current = [];
      setCanGoBack(false);

      // Decision: a filtered All queue needs at least one real filter. This is
      // also enforced by hiding Start Dialing on the source pages; the guard
      // here blocks hand-typed /dialer/all URLs from queueing the whole DB.
      const hasIntelFilter = Boolean(
        minTransactions || maxTransactions || minPropertiesOwned ||
        maxPropertiesOwned || minAvgSalePrice || maxAvgSalePrice || sortBy,
      );
      const hasProfileFilter = Boolean(
        qualificationStatus || purchasingAvailability || investmentStrategy ||
        fundingMethod || assignedRepresentativeId,
      );
      if (
        adHoc && !market && !search && !buyerType && !buyerSource && !hasIntelFilter &&
        !hasProfileFilter
      ) {
        setError(
          'Select at least one filter on the All view before starting an ad-hoc dialing session.',
        );
        setLoading(false);
        return;
      }

      try {
        const { items, pages } = await fetchQueuePage(1);
        if (cancelled || generation !== fetchGenerationRef.current) return;
        setQueue(items);
        const more = pages > 1;
        hasMorePagesRef.current = more;
        setHasMorePages(more);
        setLoading(false);
      } catch (err) {
        if (cancelled || generation !== fetchGenerationRef.current) return;
        setError(err instanceof Error ? err.message : 'Unknown error');
        setLoading(false);
      }
    }

    fetchFirstPage();

    return () => {
      cancelled = true;
    };
  }, [fetchQueuePage, releaseAllReservations, queueReloadTick]);

  // Backend-derived eligibility explanations when the loaded session queue is
  // empty (empty campaign vs campaign with no currently eligible contacts).
  useEffect(() => {
    if (loading || error || queue.length > 0) {
      setQueueEligibilityLoading(false);
      if (queue.length > 0 || loading) setQueueEligibility(null);
      return;
    }
    let cancelled = false;
    const base = lastQueueParamsRef.current || {
      entity_type: isBuyerEntity ? 'buyer' : isAgentList ? 'agent' : 'lead',
      list_id: adHoc ? null : listId,
      market: market || null,
      mode: queueModeRef.current,
      owner_operator_id:
        queueModeRef.current === 'owner'
          ? ownerQueueRef.current || currentOperatorId
          : null,
      ad_hoc: adHoc,
      filters: undefined,
    };
    setQueueEligibilityLoading(true);
    apiGetDialerQueueEligibility({
      ...base,
      exclude_ids: [...allocatedIdsRef.current],
    })
      .then((result) => {
        if (!cancelled) setQueueEligibility(result);
      })
      .catch(() => {
        if (!cancelled) setQueueEligibility(null);
      })
      .finally(() => {
        if (!cancelled) setQueueEligibilityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    loading, error, queue.length, queueReloadTick, queueMode, ownerQueueOperatorId,
    adHoc, listId, market, isAgentList, isBuyerEntity, currentOperatorId,
  ]);

  const handleRetryQueue = useCallback(async () => {
    setSkipNotice(null);
    if (queue.length > 0) {
      // Exhausted session: fetch more unworked eligible contacts without
      // clearing the session's allocated-id exclusion set.
      setLoadingMore(true);
      try {
        const { items } = await fetchQueuePage(2);
        if (items.length > 0) {
          const previousLength = queue.length;
          setQueue((prev) => [...prev, ...items]);
          setQueueIndex(previousLength);
        }
      } catch {
        // keep the current exhausted state
      } finally {
        setLoadingMore(false);
      }
      return;
    }
    setError(null);
    setQueueEligibility(null);
    setQueueReloadTick((tick) => tick + 1);
  }, [queue.length, fetchQueuePage]);

  const loadMoreQueue = useCallback(async () => {
    if (!hasMorePagesRef.current || loadingMoreRef.current) return;
    const generation = fetchGenerationRef.current;
    const page = nextPageRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const { items, pages } = await fetchQueuePage(page);
      if (generation !== fetchGenerationRef.current) return;
      setQueue((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...items.filter((item) => !seen.has(item.id))];
      });
      nextPageRef.current = page + 1;
      const more = page < pages;
      hasMorePagesRef.current = more;
      setHasMorePages(more);
    } catch (err) {
      if (generation !== fetchGenerationRef.current) return;
      // Keep the already-loaded queue usable; stop paging rather than retrying
      // in a loop against an endpoint that just failed.
      console.error('Failed to load the next dialer page:', err);
      hasMorePagesRef.current = false;
      setHasMorePages(false);
    } finally {
      if (generation === fetchGenerationRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [fetchQueuePage]);

  // Prefetch a few rows before the end so Next/auto-dial never hits a gap.
  useEffect(() => {
    if (queue.length === 0) return;
    if (queueIndex >= queue.length - 2) {
      void loadMoreQueue();
    }
  }, [queue.length, queueIndex, loadMoreQueue]);

  // â”€â”€ Fetch custom campaign lists (agent mode picker) â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    let cancelled = false;
    const listType = isAgentList ? 'AGENT' : isBuyerEntity ? 'BUYER' : 'PROSPECT';
    apiGetCampaignLists(listType as 'AGENT' | 'BUYER' | 'PROSPECT')
      .then((lists) => {
        if (!cancelled) setCampaignLists(lists);
      })
      .catch((err) => {
        // The selector/picker is supplementary: a failed load must not block dialing.
        console.error('Failed to load campaign lists:', err);
        if (!cancelled) setCampaignLists([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isAgentList, isBuyerEntity]);

  // â”€â”€ Fetch Agent Properties â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    if (!isAgentList) return;
    const currentEntity = queue[queueIndex];
    if (!currentEntity) return;

    const fetchProperties = async () => {
      try {
        const data = await apiGetLeadsFiltered({ agent_id: currentEntity.id });
        setAgentProperties(data.items || []);
        // Auto-select the first property if it exists
        if (data.items && data.items.length > 0) {
          setSelectedPropertyId(data.items[0].id);
        } else {
          setSelectedPropertyId(null);
        }
      } catch (err) {
        console.error("Failed to fetch agent properties:", err);
      }
    };
    fetchProperties();
  }, [queueIndex, queue, isAgentList]);

  // â”€â”€ Upcoming-event gate for the Nurture action â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Load the current agent's Pending event so "Nurture (no follow-up)" can be
  // disabled when a partner follow-up is already scheduled. Completed/Canceled
  // events are history (DIAGRAMS.md 6c); missing status means Pending.
  useEffect(() => {
    setAgentHasUpcomingEvent(false);
    if (!isAgentList) return;
    const currentEntity = queue[queueIndex];
    if (!currentEntity) return;

    let cancelled = false;
    apiGetAgentEvents(currentEntity.id)
      .then((data) => {
        if (cancelled) return;
        const events = Array.isArray(data) ? data : data.items || [];
        setAgentHasUpcomingEvent(events.some((e) => (e.status ?? 'Pending') === 'Pending'));
      })
      .catch((err) => console.error('Failed to fetch agent events:', err));

    return () => {
      cancelled = true;
    };
  }, [queueIndex, queue, isAgentList]);

  // â”€â”€ Disposition handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleDisposition = useCallback(async (entityId: string, newStage: string) => {
    autoHangup();
    clearTimer();
    // Tag the call for analytics before any async work
    tagDisposition('Answered');
    try {
      if (isAgentList) {
        if (newStage === 'Ingested') {
          await apiUpdateAgent(entityId, {
            description: notesDraft,
            last_contacted_at: new Date().toISOString(),
          });
          const updated = await apiUpdateAgentRelationship(entityId, { status: 'Active' });
          updateQueueEntity(entityId, {
            connection_status: updated.connection_status,
            relationship_status: updated.relationship_status,
            list_id: updated.list_id,
            description: notesDraft,
          });
        }
      } else {
        await apiUpdateLead(entityId, { notes: notesDraft });
        await apiUpdateLeadStage(entityId, newStage);
        updateQueueEntity(entityId, { notes: notesDraft, kanban_stage: newStage });
      }

      pushHistory({ index: queueIndex });
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disposition');
    }
  }, [isAgentList, notesDraft, tagDisposition, autoHangup, clearTimer, pushHistory, updateQueueEntity, queueIndex]);

  // â”€â”€ Nurture without a follow-up â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Parks the contact long-term. Agents also set connection_status; leads are
  // list-only. The agent path is guarded when a Pending event exists: the
  // presenter disables the button, and this guard keeps a stale click safe.
  // Phase 1: explicit Nurture relationship action for agents/buyers
  // (independent of follow-up state and campaign memberships). Seller
  // prospects keep the legacy Nurture queue move.
  const handleNurture = useCallback(async (entityId: string) => {
    tagDisposition('Answered');
    clearTimer();
    try {
      if (isAgentList) {
        await apiUpdateAgent(entityId, { description: notesDraft });
        const updated = await apiUpdateAgentRelationship(entityId, { status: 'Nurture' });
        updateQueueEntity(entityId, {
          connection_status: updated.connection_status,
          relationship_status: updated.relationship_status,
          list_id: updated.list_id,
          description: notesDraft,
        });
        setActionSuccessMessage('Relationship set to Nurture.');
      } else if (isBuyerEntity) {
        await apiUpdateBuyer(entityId, { notes: notesDraft });
        const updated = await apiUpdateBuyerRelationship(entityId, { status: 'Nurture' });
        updateQueueEntity(entityId, {
          relationship_status: updated.relationship_status,
          list_id: updated.list_id,
          notes: updated.notes ?? notesDraft,
          last_contacted_at: updated.last_contacted_at,
        });
        setActionSuccessMessage('Relationship set to Nurture.');
      } else {
        // Seller prospects have no relationship lifecycle: Nurture remains the
        // legacy prospect queue move. Active-pipeline leads stay put (notes
        // only) so a qualified opportunity is not demoted to the prospect queue.
        const entity = queue.find((item) => item.id === entityId) as any;
        const inActivePipeline =
          entity &&
          typeof entity.kanban_stage === 'string' &&
          (KANBAN_STAGES as readonly string[]).includes(entity.kanban_stage);
        if (inActivePipeline) {
          await apiUpdateLead(entityId, { notes: notesDraft });
          updateQueueEntity(entityId, { notes: notesDraft });
        } else if (phase3Work) {
          await apiParkWorkContact('lead', entityId, { note: notesDraft || undefined });
          updateQueueEntity(entityId, { notes: notesDraft });
          setActionSuccessMessage('Contact parked.');
        } else {
          const updated = await apiUpdateLead(entityId, {
            list_id: PROSPECT_NURTURE_LIST_ID,
            notes: notesDraft,
          });
          updateQueueEntity(entityId, {
            list_id: updated.list_id ?? PROSPECT_NURTURE_LIST_ID,
            notes: notesDraft,
          });
        }
      }
      pushHistory({ index: queueIndex });
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move to Nurture');
    }
  }, [
    isAgentList, isBuyerEntity, tagDisposition, clearTimer, notesDraft,
    updateQueueEntity, pushHistory, queueIndex, queue, phase3Work,
  ]);

  // â”€â”€ Call Again â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // List-only employee follow-up: no event, and for agents no
  // connection_status change either.
  const handleCallAgain = useCallback(async (entityId: string) => {
    tagDisposition('Follow-up');
    clearTimer();
    try {
      if (phase3Work) {
        await apiMarkWorkCallAgain(phase3Domain, entityId);
        updateQueueEntity(entityId, { notes: notesDraft });
      } else if (isAgentList) {
        const updated = await apiUpdateAgent(entityId, {
          list_id: AGENT_CALL_AGAIN_LIST_ID,
          description: notesDraft,
          last_contacted_at: new Date().toISOString(),
        });
        updateQueueEntity(entityId, {
          list_id: updated.list_id ?? AGENT_CALL_AGAIN_LIST_ID,
          description: notesDraft,
        });
      } else if (isBuyerEntity) {
        const updated = await apiMoveBuyer(entityId, BUYER_CALL_AGAIN_LIST_ID, notesDraft);
        updateQueueEntity(entityId, {
          list_id: updated.list_id ?? BUYER_CALL_AGAIN_LIST_ID,
          notes: updated.notes ?? notesDraft,
          last_contacted_at: updated.last_contacted_at,
        });
      } else {
        const updated = await apiUpdateLead(entityId, {
          list_id: PROSPECT_CALL_AGAIN_LIST_ID,
          notes: notesDraft,
        });
        updateQueueEntity(entityId, {
          list_id: updated.list_id ?? PROSPECT_CALL_AGAIN_LIST_ID,
          notes: notesDraft,
        });
      }
      pushHistory({ index: queueIndex });
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move to Call Again');
    }
  }, [isAgentList, isBuyerEntity, tagDisposition, clearTimer, notesDraft, updateQueueEntity, pushHistory, queueIndex, phase3Work, phase3Domain]);

  // â”€â”€ Send buyer to Active Deals (qualified pool) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Explicit qualification action in the buyer power dialer: moves the buyer
  // to the buyer Active Deals queue and persists the dialer notes draft. The
  // entity stays on screen with a success message (same pattern as offer /
  // campaign-list moves) so the operator can confirm, then hit Next Lead.
  // Phase 1: explicit Active relationship action â€” never qualifies the buyer,
  // never changes purchasing availability, never transfers ownership.
  const handleSendBuyerToActiveDeals = useCallback(async (buyerId: string) => {
    try {
      await apiUpdateBuyer(buyerId, { notes: notesDraft });
      const updated = await apiUpdateBuyerRelationship(buyerId, { status: 'Active' });
      updateQueueEntity(buyerId, {
        relationship_status: updated.relationship_status,
        list_id: updated.list_id,
        notes: updated.notes ?? notesDraft,
        last_contacted_at: updated.last_contacted_at,
      });
      setActionSuccessMessage('Buyer relationship set to Active.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set buyer relationship to Active');
    }
  }, [notesDraft, updateQueueEntity]);

  // â”€â”€ Compact in-call investor qualification (Task 1.1) â”€â”€â”€â”€â”€â”€
  // Updates the buyer record in place and syncs the queue entity fields
  // without touching queueIndex, call status, timer, or notes draft.
  const handleSaveBuyerQualification = useCallback(
    async (buyerId: string, updates: Partial<BuyerPayload>) => {
      const updated = await apiUpdateBuyer(buyerId, updates);
      updateQueueEntity(buyerId, {
        qualification_status: updated.qualification_status,
        purchasing_availability: updated.purchasing_availability,
        investment_strategies: updated.investment_strategies ?? [],
        funding_methods: updated.funding_methods ?? [],
        qualification_notes: updated.qualification_notes ?? null,
        status_reason: updated.status_reason ?? null,
        proof_of_funds_status: updated.proof_of_funds_status,
      });
      setActionSuccessMessage('Investor qualification saved.');
    },
    [updateQueueEntity],
  );

  // Explicit authorized verification action during a buyer dialing session.
  const handleVerifyBuyer = useCallback(
    async (buyerId: string, note?: string) => {
      const updated = await apiVerifyBuyer(buyerId, { note: note?.trim() || null });
      updateQueueEntity(buyerId, {
        qualification_status: updated.qualification_status,
        purchasing_availability: updated.purchasing_availability,
        investment_strategies: updated.investment_strategies ?? [],
        funding_methods: updated.funding_methods ?? [],
        qualification_notes: updated.qualification_notes ?? null,
        status_reason: updated.status_reason ?? null,
        proof_of_funds_status: updated.proof_of_funds_status,
      });
      setActionSuccessMessage('Investor verified â€” proof of funds recorded.');
    },
    [updateQueueEntity],
  );

  // â”€â”€ Custom campaign-list move (agent mode) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Assigning a custom list replaces the agent's current pipeline list (the
  // backend stores one list per agent). The entity stays on screen with a
  // success message so the operator can confirm, then advance with Next Lead.
  const handleAssignCampaignList = useCallback(
    async (targetListId: string, list?: CampaignList) => {
      const entity = queue[queueIndex];
      if (!entity) return;
      const listName =
        list?.name ??
        campaignListsRef.current.find((entry) => entry.id === targetListId)?.name ??
        'the selected list';
      try {
        const updated = await apiUpdateAgent(entity.id, { list_id: targetListId });
        updateQueueEntity(entity.id, { list_id: updated.list_id ?? targetListId });
        setActionSuccessMessage(`Moved to ${listName}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to move agent to campaign list');
      }
    },
    [queue, queueIndex, updateQueueEntity],
  );

  // Create the list, add it to the local picker options, and return it so the
  // picker can immediately assign the current agent to it.
  const handleCreateCampaignList = useCallback(async (name: string) => {
    const created = await apiCreateCampaignList(name, 'AGENT');
    setCampaignLists((prev) => [...prev, created]);
    return created;
  }, []);

  // â”€â”€ Qualify to Buyer (buyer lists) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Upgrades the prospect into a buyer on the Buyers page and soft-deletes the
  // prospect server-side. The entity stays on screen so the confirmation is
  // visible; the success block's "Next Lead" advances the queue.
  const handleQualifyBuyer = useCallback(async (entityId: string) => {
    autoHangup();
    clearTimer();
    tagDisposition('Answered');
    try {
      await apiQualifyBuyerFromLead(entityId);
      pushHistory({ index: queueIndex });
      setActionSuccessMessage('Buyer qualified and sent to the Buyers page.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to qualify buyer');
    }
  }, [tagDisposition, autoHangup, clearTimer, pushHistory, queueIndex]);

  // â”€â”€ Qualify to Lead (agent lists) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Pocket listings are leads in the 'Agent Listing' kanban stage, which the
  // Leads page hides (useLeads filters that stage out). Pressing Qualify to
  // Lead opens a picker so the operator chooses which of the agent's listings
  // advance onto the pipeline ('Ingested'); the agent itself is moved to Active
  // Deals regardless â€” the same promotion the plain disposition always did.
  const handleQualifyToLead = useCallback(() => {
    if (!isAgentList) return;
    const pending = agentProperties.filter((p) => p.kanban_stage === AGENT_LISTING_STAGE);
    if (pending.length === 0) {
      // No pocket listings â€” keep the original agent disposition path.
      const agentId = queue[queueIndex]?.id;
      if (agentId) handleDisposition(agentId, 'Ingested');
      return;
    }
    setQualifySelectedIds(pending.map((p) => p.id));
    qualifyLeadsModal.open();
  }, [isAgentList, agentProperties, queue, queueIndex, handleDisposition]);

  const handleToggleQualifyListing = useCallback((id: string) => {
    setQualifySelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }, []);

  const handleSelectAllQualifyListings = useCallback(() => {
    setQualifySelectedIds(
      agentProperties.filter((p) => p.kanban_stage === AGENT_LISTING_STAGE).map((p) => p.id),
    );
  }, [agentProperties]);

  const handleClearQualifyListings = useCallback(() => setQualifySelectedIds([]), []);

  const handleConfirmQualifyListings = useCallback(async () => {
    if (!isAgentList) return;
    const agentId = queue[queueIndex]?.id;
    const toSend = agentProperties.filter(
      (p) => p.kanban_stage === AGENT_LISTING_STAGE && qualifySelectedIds.includes(p.id),
    );

    autoHangup();
    clearTimer();
    tagDisposition('Answered');
    setIsQualifyingListings(true);
    try {
      // Advance each selected pocket listing onto the Leads pipeline.
      await Promise.all(toSend.map((p) => apiUpdateLeadStage(p.id, 'Ingested')));

      // Agent promotion â€” identical to the plain Qualify to Lead behavior.
      if (agentId) {
        await apiUpdateAgent(agentId, {
          description: notesDraft,
          last_contacted_at: new Date().toISOString(),
        });
        const promoted = await apiUpdateAgentRelationship(agentId, { status: 'Active' });
        updateQueueEntity(agentId, {
          connection_status: promoted.connection_status,
          relationship_status: promoted.relationship_status,
          list_id: promoted.list_id,
          description: notesDraft,
        });
      }

      // Reflect the stage locally so the picker no longer offers sent listings.
      const sent = new Set(toSend.map((p) => p.id));
      setAgentProperties((prev) =>
        prev.map((p) => (sent.has(p.id) ? { ...p, kanban_stage: 'Ingested' } : p)),
      );

      qualifyLeadsModal.close();
      setActionSuccessMessage(
        toSend.length > 0
          ? `${toSend.length} listing${toSend.length === 1 ? '' : 's'} sent to Leads!`
          : 'Agent relationship set to Active!',
      );
      pushHistory({ index: queueIndex });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send listings to Leads');
    } finally {
      setIsQualifyingListings(false);
    }
  }, [
    isAgentList, queue, queueIndex, agentProperties, qualifySelectedIds,
    autoHangup, clearTimer, tagDisposition, notesDraft, updateQueueEntity, pushHistory,
  ]);

  // â”€â”€ Follow-up modal handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleOpenFollowUpModal = useCallback((entityId: string) => {
    setModalEntityId(entityId);
    followUpModal.open();
  }, []);

  const handleCloseModal = useCallback(() => {
    followUpModal.close();
    setModalEntityId(null);
  }, []);


  // Phase 1: scheduling a follow-up NEVER changes relationship status,
  // ownership, campaign membership or qualification. It creates a scheduled
  // responsibility and saves the dialer notes; the pending commitment itself
  // suppresses conflicting outreach/maintenance reminders on the backend.
  const handleScheduleFollowUp = useCallback(async (
    leadId: string | null,
    agentId: string | null,
    buyerId: string | null,
    followUpAt: string,
    notes: string,
    recurrence: RecurrenceConfig | null = null,
    assignedOperatorId: string | null = null,
  ) => {
    tagDisposition('Follow-up');
    clearTimer();
    try {
      const targetId = isBuyerEntity ? buyerId : isAgentList ? agentId : leadId;
      if (!targetId) return;
      if (isBuyerEntity) {
        await apiCreateEvent({
          lead_id: null,
          agent_id: null,
          buyer_id: targetId,
          event_time: followUpAt,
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
        await apiUpdateBuyer(targetId, { notes: notesDraft });
        updateQueueEntity(targetId, { notes: notesDraft });
      } else if (isAgentList) {
        await apiCreateEvent({
          lead_id: null,
          agent_id: targetId,
          event_time: followUpAt,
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
        await apiUpdateAgent(targetId, { description: notesDraft });
        updateQueueEntity(targetId, { description: notesDraft });
        setAgentHasUpcomingEvent(true);
      } else {
        const created = await apiCreateEvent({
          lead_id: targetId,
          agent_id: null,
          event_time: followUpAt,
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
        if (recurrence) {
          const nextOccurrence =
            'next_occurrence' in created ? created.next_occurrence : followUpAt;
          await apiScheduleFollowUp(targetId, nextOccurrence);
        } else {
          await apiScheduleFollowUp(targetId, followUpAt);
        }
        await apiUpdateLead(targetId, { notes: notesDraft });
        updateQueueEntity(targetId, { notes: notesDraft });
      }
      pushHistory({ index: queueIndex });
      followUpModal.close();
      setModalEntityId(null);
      setActionSuccessMessage('Follow-up Scheduled Successfully!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule follow-up');
    }
  }, [
    isAgentList, isBuyerEntity, notesDraft, tagDisposition, clearTimer, pushHistory, updateQueueEntity,
    queueIndex, followUpModal,
  ]);

  // â”€â”€ Add Pocket Listing Handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleAddPocketListing = useCallback(async () => {
    const currentEntity = queue[queueIndex];
    if (!currentEntity || !newPropertyAddress) return;

    try {
      const newLead = await apiCreateLead({
        address: newPropertyAddress,
        agent_id: currentEntity.id,
        kanban_stage: AGENT_LISTING_STAGE,
        // Attribute the listing so source performance reports it as a listing source.
        lead_source: AGENT_LISTING_STAGE,
        owner_name: currentEntity.full_name,
        owner_phone: currentEntity.phone
      });

      // Immediately push to state and auto-select it
      setAgentProperties(prev => [...prev, newLead]);
      setSelectedPropertyId(newLead.id);
      addPropertyModal.close();
      setNewPropertyAddress('');
    } catch (err) {
      console.error("Failed to add pocket listing:", err);
    }
  }, [queue, queueIndex, newPropertyAddress]);

  // â”€â”€ Verbal Offer handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Prospect mode records on the lead itself. Agent mode records on the
  // SELECTED property lead â€” the same entity the cash-offer modal targets â€”
  // because offers are made on properties, not on the agent. No property
  // selected (agent with no listings) is a no-op; the presenter disables the
  // button with a hint. The backend is idempotent per lead, so a second
  // press on the same property â€” from this dialer or the lead-details page â€”
  // never creates a second record; the response simply re-syncs the
  // already-set timestamp. The marker never moves the lead's stage (migration
  // 054 retired the 'Verbal Offer Submitted' stage; the board shows a badge).
  const handleRecordVerbalOffer = useCallback(async (entityId: string) => {
    const targetId = isAgentList ? selectedPropertyId : entityId;
    if (!targetId) return;
    setIsRecordingVerbalOffer(true);
    try {
      const updated = await apiRecordVerbalOffer(targetId);
      const patch = {
        verbal_offer_given_at: updated.verbal_offer_given_at,
        verbal_offer_given_by: updated.verbal_offer_given_by,
      };
      if (isAgentList) {
        // The queue holds agents, not properties â€” patch the property lead
        // in agentProperties so the button state re-syncs on this screen.
        setAgentProperties((prev) =>
          prev.map((p) => (p.id === targetId ? { ...p, ...patch } : p))
        );
      } else {
        updateQueueEntity(targetId, patch);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record verbal offer');
    } finally {
      setIsRecordingVerbalOffer(false);
    }
  }, [isAgentList, selectedPropertyId, updateQueueEntity]);

  // â”€â”€ No Answer handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleNoAnswer = useCallback(async (entityId: string) => {
    tagDisposition('No Answer');
    clearTimer();
    try {
      if (isAgentList) {
        // Dedicated endpoint: increments the monotonic no_answer_count (the
        // ONLY surface that may), reassigns to the No-Answer list, and stamps
        // last_contacted_at. The returned count gates the button on the next
        // pass (hidden at AGENT_NO_ANSWER_COUNT_CAP).
        const updated = await apiRecordAgentNoAnswer(entityId, { description: notesDraft });
        updateQueueEntity(entityId, {
          list_id: updated.list_id ?? 'agent-no-answer-list',
          description: notesDraft,
          no_answer_count: updated.no_answer_count ?? 0,
        });

        pushHistory({ index: queueIndex });
        setQueueIndex((prev) => prev + 1);
        return;
      }

      if (isBuyerEntity) {
        // Same contract as agents, scoped to buyers. The market is not part of
        // the counter write; it scopes the queue floor when the No Answer list
        // is re-entered from the Buyers page.
        const updated = await apiRecordBuyerNoAnswer(entityId, market, notesDraft);
        updateQueueEntity(entityId, {
          list_id: updated.list_id ?? BUYER_NO_ANSWER_LIST_ID,
          no_answer_count: updated.no_answer_count ?? 0,
          notes: updated.notes ?? notesDraft,
          last_contacted_at: updated.last_contacted_at,
        });
        pushHistory({ index: queueIndex });
        setQueueIndex((prev) => prev + 1);
        return;
      }

      // Option B (A-series decision 1): Facebook inbound leads keep a DIALABLE
      // no-answer list so they are reworked after the main list finishes; all
      // other prospect lists keep the generic batch-text-only No Answer list.
      // Drive the choice off the ENTITY's list_id (not the dialed listId) so it
      // stays correct when the queue was entered from elsewhere.
      const entity = queue.find((e) => e.id === entityId) ?? queue[queueIndex];
      const onFacebookList = FACEBOOK_DIAL_LISTS.has(entity?.list_id ?? '');
      const targetListId = onFacebookList ? FACEBOOK_NO_ANSWER_LIST_ID : NO_ANSWER_LIST_ID;
      await apiAssignToNoAnswerList(entityId, targetListId);
      updateQueueEntity(entityId, { list_id: targetListId });
      pushHistory({ index: queueIndex });
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reassign No Answer');
    }
  }, [isAgentList, isBuyerEntity, market, notesDraft, tagDisposition, clearTimer, pushHistory, updateQueueEntity, queueIndex, queue]);

  // â”€â”€ Dead (trash) handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // 'Dead' is not a disposition â€” the VALID_DISPOSITIONS registry dropped it
  // because trash replaces it (backend/twilio_integration/schemas.py), so this
  // soft-deletes the entity into the trash page instead of tagging the call.
  // The confirm() gate mirrors the leads/agents pages' trash pattern.
  const handleDead = useCallback(async (entityId: string) => {
    if (!confirm(isAgentList ? 'Move this agent to trash?' : isBuyerEntity ? 'Move this buyer to trash?' : 'Move this lead to trash?')) return;
    autoHangup();
    clearTimer();
    try {
      if (isAgentList) {
        await apiDeleteAgent(entityId);
      } else if (isBuyerEntity) {
        await apiDeleteBuyer(entityId);
      } else {
        await apiDeleteLead(entityId);
      }
      pushHistory({ index: queueIndex });
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move to trash');
    }
  }, [isAgentList, isBuyerEntity, autoHangup, clearTimer, pushHistory, queueIndex]);

  // â”€â”€ Verify Contact handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleVerifyContact = useCallback(async (entityId: string, name: string, phone: string) => {
    try {
      if (isAgentList) return;
      await apiUpdateLead(entityId, { owner_name: name, owner_phone: phone, potential_contacts: null });
      setQueue((prevQueue) => 
        prevQueue.map(item => 
          item.id === entityId 
            ? { ...item, owner_name: name, owner_phone: phone, potential_contacts: null } 
            : item
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify contact');
    }
  }, [isAgentList]);

  // â”€â”€ Save Agent Email handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSaveEmail = useCallback(async (entityId: string, email: string) => {
    if (!isAgentList) return;

    setIsSavingEmail(true);
    setEmailSaveMessage(null);
    setEmailSaveError(false);
    try {
      const updated = await apiUpdateAgent(entityId, { email });
      setQueue((prevQueue) =>
        prevQueue.map(item =>
          item.id === entityId
            ? { ...item, email: updated.email, email_status: (updated as any).email_status ?? item.email_status }
            : item
        )
      );
      setEmailDraft(usableAgentEmail(updated.email) || '');
      setEmailSaveMessage('Email saved.');
    } catch (err) {
      setEmailSaveError(true);
      setEmailSaveMessage(err instanceof Error ? err.message : 'Failed to save email');
    } finally {
      setIsSavingEmail(false);
    }
  }, [isAgentList]);

  // â”€â”€ Save Agent Personal Phone handler (directory agents) â”€â”€
  // Promotes the personal number to the dialed primary and patches the queue
  // entity so the Call button targets it immediately (auto-dial reads the
  // entity's phone too).
  const handleSavePersonalPhone = useCallback(async (entityId: string, phone: string) => {
    if (!isAgentList) return;
    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      setPhoneSaveError(true);
      setPhoneSaveMessage('Enter a phone number.');
      return;
    }

    setIsSavingPhone(true);
    setPhoneSaveMessage(null);
    setPhoneSaveError(false);
    try {
      const updated = await apiSetAgentPersonalPhone(entityId, trimmedPhone);
      setQueue((prevQueue) =>
        prevQueue.map((item) =>
          item.id === entityId
            ? {
                ...item,
                phone: updated.phone ?? trimmedPhone,
                phone_type: updated.phone_type ?? 'direct',
                phone_secondary: updated.phone_secondary ?? item.phone_secondary ?? null,
              }
            : item
        )
      );
      setPhoneDraft(updated.phone || trimmedPhone);
      setPhoneSaveMessage('Personal phone saved.');
    } catch (err) {
      setPhoneSaveError(true);
      setPhoneSaveMessage(
        err instanceof Error ? err.message : 'Failed to save personal phone',
      );
    } finally {
      setIsSavingPhone(false);
    }
  }, [isAgentList]);

  // â”€â”€ Back navigation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // View-only: pops the history entry and rewinds the queue index to re-see a
  // previous entity. It never mutates server state â€” dispositions,
  // no-answer reassignments, and follow-up events that already persisted stay
  // exactly as they are, and the notes-draft effect re-syncs from the queue.
  const handleGoBack = useCallback(() => {
    const entry = popHistory();
    if (!entry) return;

    autoHangup();
    clearTimer();
    setActionSuccessMessage(null);

    // The queue array still holds the entity we're returning to â€” no refetch
    // needed, and the notes-draft effect re-syncs from it.
    setQueueIndex(entry.index);
    // Suppress the auto-dial effect from re-dialing the lead we just returned to.
    lastDialedIndexRef.current = entry.index;
  }, [autoHangup, clearTimer, popHistory]);

  // â”€â”€ Back navigation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleBack = useCallback(() => {
    let decodedList = listId || '';
    try {
      decodedList = decodeURIComponent(listId || '');
    } catch {
      decodedList = listId || '';
    }
    if (decodedList.startsWith('work:')) {
      window.location.href = `/work?domain=${phase3Domain}`;
    } else if (isAgentList) {
      window.location.href = '/agents';
    } else if (isBuyerEntity) {
      window.location.href = '/buyers';
    } else {
      window.location.href = '/prospects';
    }
  }, [isAgentList, isBuyerEntity, listId, phase3Domain]);

  // â”€â”€ Compute derived values and Map Entity to Lead interface â”€â”€
  const rawEntity = queueIndex < queue.length ? queue[queueIndex] : null;
  // Directory agents (Homes.com imports) can have a public directory/brokerage
  // number; the dialer offers a personal-phone editor only for this cohort.
  const currentAgentIsDirectory = Boolean(
    isAgentList && rawEntity && isDirectoryAgent(rawEntity, campaignLists),
  );
  // Latest vendor-provided investment observation for the current buyer, if
  // this is a first-class buyer queue. Kept out of the manually verified Lead
  // identity fields; the presenter labels it as unverified vendor data.
  const currentBuyerIntelligence = isBuyerEntity
    ? ((rawEntity as BuyerDialerEntity | null)?.buyer_intelligence ?? null)
    : null;
  const buyerEntity = isBuyerEntity
    ? (rawEntity as BuyerDialerEntity | null)
    : null;
  const currentBuyerProfile: BuyerQualificationDraft | null = buyerEntity
    ? {
        qualification_status: buyerEntity.qualification_status ?? 'unqualified',
        purchasing_availability: buyerEntity.purchasing_availability ?? 'unknown',
        investment_strategies: buyerEntity.investment_strategies ?? [],
        funding_methods: buyerEntity.funding_methods ?? [],
        typical_closing_timeframe: '',
        purchase_frequency: '',
        proof_of_funds_status: buyerEntity.proof_of_funds_status ?? 'unknown',
        last_confirmed_acquisition_date: '',
        last_qualification_date: '',
        expected_capital_availability_date: '',
        qualification_notes: buyerEntity.qualification_notes ?? '',
        status_reason: buyerEntity.status_reason ?? '',
      }
    : null;
  const queueLength = queue.length;
  const currentIndex = queueIndex;
  // Buyer intent belongs to the contact, not the current list: No Answer,
  // Nurture and Call Again all replace list_id. Fall back to the route's
  // buyer-list flag so a queue loaded before the migration backfill still
  // offers Qualify to Buyer.
  const currentIsBuyerLead =
    !isAgentList &&
    !isBuyerEntity &&
    Boolean((rawEntity as Lead | null)?.buyer_intent || isBuyerList);

  const progressPercent = queueLength > 0
    ? Math.floor(((currentIndex + 1) / queueLength) * 100)
    : 0;

  let currentLead = null;
  
  if (rawEntity) {
    if (isAgentList) {
      // property_price is stored in cents (unlike Lead.listed_price, which the
      // wire already carries in dollars) â€” route through the shared helpers.
      const propertyDollars = Math.round(centsToDollars(Number(rawEntity.property_price || 0)));
      const formattedPrice = propertyDollars > 0
        ? ` (${formatPrice(propertyDollars)})`
        : '';

      const propertyContext = rawEntity.property_address
        ? `ðŸ“ Listed Property: ${rawEntity.property_address}${formattedPrice}`
        : `Email: ${agentEmailDisplay(rawEntity.email)}`;

      currentLead = {
        id: rawEntity.id,
        address: `${rawEntity.full_name} (Agent)`,
        owner_name: propertyContext,
        owner_phone: rawEntity.phone,
        potential_contacts: null,
        // Latest listing's Zillow link â€” rendered as a tag on the
        // "ðŸ“ Listed Property" banner in the presenter.
        source_url: rawEntity.property_source_url ?? null,
        // Agent dial counters (from the agents LATERAL join) so the dialer's
        // follow-up/touch counter also works in agent mode.
        call_count: rawEntity.call_count ?? 0,
        answered_count: rawEntity.answered_count ?? 0,
        // Gates the No Answer action (hidden at AGENT_NO_ANSWER_COUNT_CAP).
        no_answer_count: rawEntity.no_answer_count ?? 0,
      } as Lead;
    } else {
      currentLead = rawEntity as Lead;
    }
  }

  // Offer-modal prefill sources: in agents mode the seller identity comes from
  // the selected property lead, the agent identity from the agent record; in
  // prospects mode the lead carries the seller identity. All fields remain
  // manually editable in the modal.
  const selectedAgentProperty = isAgentList
    ? agentProperties.find((p) => p.id === selectedPropertyId) || null
    : null;

  // Shared OfferModal prop-bag (PR 4 Â§8.4); called before the error early-return
  // so the hook order stays stable.
  const offerModalTarget = useOfferModalTarget(
    isAgentList
      ? {
          id: selectedPropertyId || undefined,
          source: 'agents',
          email: selectedAgentProperty?.owner_email,
          sellerName: selectedAgentProperty?.owner_name,
          agentName: rawEntity?.full_name,
          agentEmail: usableAgentEmail(rawEntity?.email),
        }
      : {
          id: rawEntity?.id,
          source: 'prospects',
          email: rawEntity?.owner_email || rawEntity?.email,
          sellerName: rawEntity?.owner_name,
          agentName: '',
          agentEmail: '',
        },
  );

  // â”€â”€ Error state â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Relationship-owner display for the current contact. Leads have no
  // relationship ownership (their owner_name is the seller contact name), so
  // the indicator is only meaningful for agent and buyer queues.
  const currentRelationshipOwnerName = (() => {
    const entity = queue[queueIndex];
    if (!entity || (!isAgentList && !isBuyerEntity)) return null;
    const ownerId =
      (isBuyerEntity
        ? entity.relationship_owner_operator_id ?? entity.assigned_representative_id
        : entity.owner_operator_id) ?? null;
    const storedName = isBuyerEntity
      ? entity.relationship_owner_name ?? entity.assigned_representative_name
      : entity.owner_name;
    if (storedName) return storedName;
    if (ownerId) {
      const op = orgOperators.find((candidate) => candidate.id === ownerId);
      return op?.display_name || op?.username || null;
    }
    return null;
  })();
  const showQueueModeControls = !adHoc && (isAgentList || isBuyerEntity);

  return (
    <div data-testid="power-dialer-container">
      <PowerDialerPresenter
        isDemo={isDemo.value}
        currentLead={currentLead}
        buyerIntelligence={currentBuyerIntelligence}
        buyerProfile={currentBuyerProfile}
        onSaveBuyerQualification={
          isBuyerEntity ? handleSaveBuyerQualification : undefined
        }
        onVerifyBuyer={isBuyerEntity ? handleVerifyBuyer : undefined}
        buyBoxes={isBuyerEntity ? dialerBuyBoxes.buyBoxes : []}
        buyBoxesLoading={isBuyerEntity ? dialerBuyBoxes.buyBoxesLoading : false}
        buyBoxesError={isBuyerEntity ? dialerBuyBoxes.buyBoxesError : null}
        isSavingBuyBox={dialerBuyBoxes.isSavingBuyBox}
        buyBoxActionError={isBuyerEntity ? dialerBuyBoxes.buyBoxActionError : null}
        onClearBuyBoxActionError={dialerBuyBoxes.clearBuyBoxActionError}
        onCreateBuyBox={isBuyerEntity ? dialerBuyBoxes.createBuyBox : undefined}
        onDeactivateBuyBox={isBuyerEntity ? dialerBuyBoxes.deactivateBuyBox : undefined}
        onReactivateBuyBox={isBuyerEntity ? dialerBuyBoxes.reactivateBuyBox : undefined}
        queueLength={queueLength}
        currentIndex={currentIndex}
        progressPercent={progressPercent}
        loading={loading}
        isLoadingMore={loadingMore}
        hasMorePages={hasMorePages}
        adHoc={adHoc}
        queueMode={queueMode}
        onQueueModeChange={(mode) => {
          setQueueMode(mode);
          if (mode === 'owner' && !ownerQueueOperatorId && currentOperatorId) {
            setOwnerQueueOperatorId(currentOperatorId);
          }
        }}
        ownerQueueOperatorId={ownerQueueOperatorId}
        onOwnerQueueChange={setOwnerQueueOperatorId}
        queueOperators={orgOperators}
        canCoverOtherQueues={canCoverOtherQueues}
        showQueueModeControls={showQueueModeControls}
        hideSharedQueue={allocationEnabled}
        ownerName={currentRelationshipOwnerName}
        queueError={error}
        queueEligibility={queueEligibility}
        queueEligibilityLoading={queueEligibilityLoading}
        onRetry={handleRetryQueue}
        skipNotice={skipNotice}
        onDismissSkipNotice={() => setSkipNotice(null)}
        notesDraft={notesDraft}
        onNotesChange={setNotesDraft}
        onDisposition={handleDisposition}
        isBuyerList={currentIsBuyerLead}
        isBuyerEntity={isBuyerEntity}
        onQualifyBuyer={isBuyerEntity ? undefined : handleQualifyBuyer}
        onQualifyToLead={handleQualifyToLead}
        onBack={handleBack}
        onOpenFollowUpModal={handleOpenFollowUpModal}
        onNoAnswer={handleNoAnswer}
        onDead={handleDead}
        onNurture={handleNurture}
        onCallAgain={handleCallAgain}
        onSendBuyerToActiveDeals={
          isBuyerEntity ? handleSendBuyerToActiveDeals : undefined
        }
        isBuyerInActiveDeals={
          isBuyerEntity && currentLead ? isBuyerInActiveDeals(currentLead) : false
        }
        hasUpcomingEvent={agentHasUpcomingEvent}
        onVerifyContact={handleVerifyContact}
        onOpenOfferModal={offerModal.open}
        onRecordVerbalOffer={handleRecordVerbalOffer}
        showOfferTools={canUseOfferTools.value && !isBuyerEntity}
        showFollowUp
        showDead={!isBuyerEntity || isAdmin.value}
        isRecordingVerbalOffer={isRecordingVerbalOffer}
        callStatus={callStatus}
        isMuted={isMuted}
        isMock={isMock}
        onCall={handleCall}
        onHangup={hangup}
        onSimulateNoAnswer={() => hangup('no_answer')}
        onToggleMute={toggleMute}
        actionSuccessMessage={actionSuccessMessage}
        outcomePending={!!postCallContext || postCallGate}
        autoOutcomeNotice={autoOutcomeNotice}
        postCallPanel={
          postCallContext ? (
            <PostCallForm
              context={postCallContext}
              surface="dialer"
              operators={orgOperators}
              initialNote={notesDraft}
              onNoteChange={setNotesDraft}
              allowCallAgainQueue={!adHoc}
              onSubmitted={handleOutcomeSubmitted}
            />
          ) : postCallError ? (
            <Alert variant="error" className="text-sm">
              {postCallError}
            </Alert>
          ) : postCallGate ? (
            <LoadingBlock message="Checking call result…" />
          ) : null
        }
        onNextLead={handleNextLead}
        canGoBack={canGoBack}
        onGoBack={handleGoBack}
        canGoForward={queueLength > 0}
        onGoForward={handleNextLead}
        autoDialEnabled={autoDialEnabled}
        onToggleAutoDial={setAutoDialEnabled}
        countdown={countdown}
        onPauseCountdown={clearTimer}
        agentProperties={agentProperties}
        selectedPropertyId={selectedPropertyId}
        onSelectProperty={setSelectedPropertyId}
        isAddPropertyModalOpen={addPropertyModal.isOpen}
        setAddPropertyModalOpen={addPropertyModal.setOpen}
        newPropertyAddress={newPropertyAddress}
        setNewPropertyAddress={setNewPropertyAddress}
        onAddPocketListing={handleAddPocketListing}
        isAgentList={isAgentList}
        campaignLists={campaignLists}
        currentAgentListId={isAgentList ? (queue[queueIndex]?.list_id ?? null) : null}
        currentListId={listId}
        onAssignCampaignList={handleAssignCampaignList}
        onCreateCampaignList={handleCreateCampaignList}
        agentEmail={emailDraft}
        onAgentEmailChange={setEmailDraft}
        onSaveAgentEmail={handleSaveEmail}
        isSavingEmail={isSavingEmail}
        emailSaveMessage={emailSaveMessage}
        emailSaveError={emailSaveError}
        isDirectoryAgent={currentAgentIsDirectory}
        agentPersonalPhone={phoneDraft}
        onAgentPersonalPhoneChange={setPhoneDraft}
        onSaveAgentPersonalPhone={handleSavePersonalPhone}
        isSavingPersonalPhone={isSavingPhone}
        personalPhoneSaveMessage={phoneSaveMessage}
        personalPhoneSaveError={phoneSaveError}
        onSendDTMF={sendDTMF}
        sentDigits={sentDigits}
        onClearSentDigits={clearSentDigits}
        isKeypadOpen={isKeypadOpen}
        onToggleKeypad={toggleKeypad}
      />
      
      <FollowUpModal
        isOpen={followUpModal.isOpen}
        leadId={isAgentList || isBuyerEntity ? null : modalEntityId}
        agentId={isAgentList ? modalEntityId : null}
        buyerId={isBuyerEntity ? modalEntityId : null}
        assignees={orgOperators}
        defaultAssigneeId={currentOperatorId}
        onClose={handleCloseModal}
        onSchedule={handleScheduleFollowUp}
      />

      <OfferModal
        isOpen={offerModal.isOpen}
        {...offerModalTarget}
        agentId={isAgentList ? (rawEntity?.id || undefined) : undefined}
        onClose={offerModal.close}
        onSuccess={(message) => {
          offerModal.close();
          setActionSuccessMessage(message || 'Offer sent!');
        }}
      />

      <QualifyLeadsModal
        isOpen={qualifyLeadsModal.isOpen}
        listings={agentProperties.filter((p) => p.kanban_stage === AGENT_LISTING_STAGE)}
        selectedIds={qualifySelectedIds}
        onToggle={handleToggleQualifyListing}
        onSelectAll={handleSelectAllQualifyListings}
        onClearAll={handleClearQualifyListings}
        onConfirm={handleConfirmQualifyListings}
        onClose={qualifyLeadsModal.close}
        isSubmitting={isQualifyingListings}
      />
    </div>
  );
}
