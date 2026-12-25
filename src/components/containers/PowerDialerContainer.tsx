/**
 * frontend/src/components/containers/PowerDialerContainer.tsx
 *
 * Universal Container component for the Power Dialer.
 * Handles both Prospect leads and Agent records based on isAgentList prop.
 */

import { useEffect, useState, useCallback, useRef } from 'preact/hooks';
import { PowerDialerPresenter } from '../presenters/PowerDialerPresenter';
import { FollowUpModal } from '../presenters/FollowUpModal';
import { OfferModal } from '../presenters/OfferModal';
import { QualifyLeadsModal } from '../presenters/QualifyLeadsModal';
import {
  apiAcquireNextDialerContact,
  apiAssignToNoAnswerList,
  apiCreateCampaignList,
  apiCreateEvent,
  apiScheduleFollowUp,
  apiDeleteAgent,
  apiDeleteLead,
  apiGetAgentEvents,
  apiGetCampaignLists,
  apiGetLeadsFiltered,
  apiReleaseDialerReservation,
  apiRenewDialerReservation,
  type DialerQueueEntityType,
  type DialerQueueMode,
  type DialerQueueReservation,
  apiUpdateLead,
  apiUpdateLeadStage,
  apiCreateLead,
  apiUpdateAgent,
  apiSetAgentPersonalPhone,
  apiUpdateBuyer,
  apiVerifyBuyer,
  apiRecordAgentNoAnswer,
  apiRecordBuyerNoAnswer,
  apiMoveBuyer,
  apiDeleteBuyer,
  apiRecordVerbalOffer,
  apiQualifyBuyerFromLead,
  AGENT_CALL_AGAIN_LIST_ID,
  AGENT_NURTURE_LIST_ID,
  BUYER_ACTIVE_DEALS_LIST_ID,
  BUYER_CALL_AGAIN_LIST_ID,
  BUYER_NO_ANSWER_LIST_ID,
  BUYER_NURTURE_LIST_ID,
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
import { isAgentInActiveDeals, isBuyerInActiveDeals, isDirectoryAgent } from '../../lib/campaignLists';
import { centsToDollars, formatPrice } from '../../lib/format';
import { agentEmailDisplay, usableAgentEmail } from '../../lib/email';
import { Alert } from '../ui';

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
 * single named reference here instead of re-inlining the literal (PR 4 §8.7).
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
 * modal form). Shift is deliberately not treated as a modifier — '*' and '#'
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

/** An active outbound leg (dialing/ringing/connected) — the DTMF pad window. */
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
        .join(' · ');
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
 * entry and rewinds the index to view the previous entity — history is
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

  const { status: callStatus, makeCall, hangup, isMuted, toggleMute, tagDisposition, sendDTMF, sentDigits, clearSentDigits } = useVoice();
  const { operators: orgOperators } = useOrgOperators();
  const currentOperatorId = authState.value.profile?.id ?? null;
  const currentOperatorRole = authState.value.profile?.role;
  const canCoverOtherQueues = isAdmin.value || currentOperatorRole === 'manager';
  const [queueMode, setQueueMode] = useState<DialerQueueMode>(initialQueueModeProp);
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

  // ── Modal state ─────────────────────────────────────────────
  const followUpModal = useDisclosure();
  const [modalEntityId, setModalEntityId] = useState<string | null>(null);
  const offerModal = useDisclosure();

  const [notesDraft, setNotesDraft] = useState('');
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const [isRecordingVerbalOffer, setIsRecordingVerbalOffer] = useState(false);

  // ── Agent email editing state ─────────────────────────────
  const [emailDraft, setEmailDraft] = useState('');
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [emailSaveMessage, setEmailSaveMessage] = useState<string | null>(null);
  const [emailSaveError, setEmailSaveError] = useState(false);

  // ── Agent personal phone editing state (directory agents) ──
  const [phoneDraft, setPhoneDraft] = useState('');
  const [isSavingPhone, setIsSavingPhone] = useState(false);
  const [phoneSaveMessage, setPhoneSaveMessage] = useState<string | null>(null);
  const [phoneSaveError, setPhoneSaveError] = useState(false);

  // ── Property Association State ──────────────────────────────
  const [agentProperties, setAgentProperties] = useState<Lead[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  // True when the current agent already has a Pending calendar event. The
  // Nurture (no follow-up) action is disabled in that case — the partner
  // already owns the scheduled follow-up.
  const [agentHasUpcomingEvent, setAgentHasUpcomingEvent] = useState(false);
  const addPropertyModal = useDisclosure();
  const [newPropertyAddress, setNewPropertyAddress] = useState('');

  // ── Qualify-to-Lead listing picker (agent lists) ────────────
  const qualifyLeadsModal = useDisclosure();
  const [qualifySelectedIds, setQualifySelectedIds] = useState<string[]>([]);
  const [isQualifyingListings, setIsQualifyingListings] = useState(false);

  // ── In-call DTMF keypad ─────────────────────────────────────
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

  // 👈 SYNCHRONOUS MEMORY GUARDS
  const isTransitioningRef = useRef(false);
  const lastDialedIndexRef = useRef<number | null>(null);

  // ── Back/forward navigation history ────────────────────────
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

    // 👈 SYNCHRONOUS LOCK: Blocks auto-dial in this exact frame before re-render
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
      if (!actionSuccessMessage) {
        startAutoAdvanceCountdown();
      }
    }

    prevCallStatusRef.current = callStatus;
  }, [callStatus, actionSuccessMessage, startAutoAdvanceCountdown]);

  // ── Physical-keyboard DTMF (active call only) ───────────────
  // While a call is live, a digit key sends the tone so the caller can navigate
  // a brokerage IVR without reaching for the pad. Guarded so typing never fires
  // a tone: ignore events aimed at a text field or an open modal (Modal renders
  // role="dialog"), and ignore Ctrl/Alt/Meta — Shift stays allowed because '*'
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

    if (isAgentList) {
      makeCall(targetPhone, {
        agentId: currentEntity.id,
        ...(adHoc ? { dialMode: 'adhoc' as const } : {}),
      });
    } else if (isBuyerEntity) {
      makeCall(targetPhone, {
        buyerId: currentEntity.id,
        ...(adHoc ? { dialMode: 'adhoc' as const } : {}),
      });
    } else {
      makeCall(targetPhone, {
        leadId: currentEntity.id,
        ...(adHoc ? { dialMode: 'adhoc' as const } : {}),
      });
    }
  }, [queue, queueIndex, isAgentList, isBuyerEntity, adHoc, makeCall]);

  // 👈 FIX: Auto-Dial Effect with Synchronous Guard & Duplicate Protection
  useEffect(() => {
    if (!autoDialEnabled) return;
    if (isTransitioningRef.current) return; // 🛑 Blocked synchronously during countdown

    if (queue.length > 0 && queueIndex < queue.length) {
      // 🛑 Block re-dialing the same queue index repeatedly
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

  // Reset success message when queue changes
  useEffect(() => {
    setActionSuccessMessage(null);
  }, [queueIndex]);

  // Identity of the dialed entity. Draft sync keys off this (not the queue
  // array) so in-place queue patches — email/phone saves, dispositions — do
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

  // ── Fetch the queue: backend atomically allocates contact reservations ───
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

      const items: any[] = [];
      for (let i = 0; i < ACQUIRE_BATCH_SIZE; i += 1) {
        const response = await apiAcquireNextDialerContact({
          entity_type: entityType,
          list_id: adHoc ? null : listId,
          market: market || null,
          mode: queueModeRef.current,
          owner_operator_id:
            queueModeRef.current === 'owner'
              ? ownerQueueRef.current || currentOperatorId
              : null,
          exclude_ids: [...allocatedIdsRef.current],
          ad_hoc: adHoc,
          filters: adHoc ? adHocFilters : undefined,
        });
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
  }, [fetchQueuePage, releaseAllReservations]);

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

  // ── Fetch custom campaign lists (agent mode picker) ────────
  useEffect(() => {
    if (!isAgentList) {
      setCampaignLists([]);
      return;
    }
    let cancelled = false;
    apiGetCampaignLists('AGENT')
      .then((lists) => {
        if (!cancelled) setCampaignLists(lists);
      })
      .catch((err) => {
        // The picker is supplementary: a failed load must not block dialing.
        console.error('Failed to load campaign lists:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [isAgentList]);

  // ── Fetch Agent Properties ──────────────────────────────────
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

  // ── Upcoming-event gate for the Nurture action ─────────────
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

  // ── Active Deals preservation ──────────────────────────────
  // Decision: an entity already in Active Deals is never demoted to Nurture
  // by a follow-up/Nurture action, in any dialer mode. The event (or notes)
  // still gets created; only list/status membership is left alone.
  const isEntityInActiveDeals = useCallback(
    (entity: any): boolean => {
      if (!entity) return false;
      if (isAgentList) {
        return isAgentInActiveDeals(entity);
      }
      if (isBuyerEntity) {
        return isBuyerInActiveDeals(entity);
      }
      // Leads have no Active Deals list; "in Active Deals" means the lead has
      // advanced into the acquisition board (KANBAN_STAGES excludes the
      // pre-pipeline Prospect / Agent Listing stages).
      return (
        typeof entity.kanban_stage === 'string' &&
        (KANBAN_STAGES as readonly string[]).includes(entity.kanban_stage)
      );
    },
    [isAgentList, isBuyerEntity],
  );

  const findQueueEntity = useCallback(
    (entityId: string) => queue.find((item) => item.id === entityId) || null,
    [queue],
  );

  // ── Disposition handler ────────────────────────────────────
  const handleDisposition = useCallback(async (entityId: string, newStage: string) => {
    autoHangup();
    clearTimer();
    // Tag the call for analytics before any async work
    tagDisposition('Answered');
    try {
      if (isAgentList) {
        if (newStage === 'Ingested') {
          await apiUpdateAgent(entityId, {
            connection_status: 'Active Deals',
            list_id: 'agent-active-deals-list',
            description: notesDraft,
            last_contacted_at: new Date().toISOString(),
          });
          updateQueueEntity(entityId, {
            connection_status: 'Active Deals',
            list_id: 'agent-active-deals-list',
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

  // ── Nurture without a follow-up ────────────────────────────
  // Parks the contact long-term. Agents also set connection_status; leads are
  // list-only. The agent path is guarded when a Pending event exists: the
  // presenter disables the button, and this guard keeps a stale click safe.
  const handleNurture = useCallback(async (entityId: string) => {
    if (isAgentList && agentHasUpcomingEvent) return;
    tagDisposition('Answered');
    clearTimer();
    const preserveActiveDeal = isEntityInActiveDeals(findQueueEntity(entityId));
    try {
      if (isAgentList) {
        if (preserveActiveDeal) {
          // Already in Active Deals: save the notes but do not change the
          // pipeline list/status. The generic success message is replaced
          // below so the operator sees why nothing moved.
          await apiUpdateAgent(entityId, { description: notesDraft });
          updateQueueEntity(entityId, { description: notesDraft });
        } else {
          const updated = await apiUpdateAgent(entityId, {
            connection_status: 'Nurture',
            list_id: AGENT_NURTURE_LIST_ID,
            description: notesDraft,
            last_contacted_at: new Date().toISOString(),
          });
          updateQueueEntity(entityId, {
            connection_status: 'Nurture',
            list_id: updated.list_id ?? AGENT_NURTURE_LIST_ID,
            description: notesDraft,
          });
        }
      } else if (isBuyerEntity) {
        if (preserveActiveDeal) {
          // Already in Active Deals: keep the list while persisting notes.
          const updated = await apiMoveBuyer(
            entityId, BUYER_ACTIVE_DEALS_LIST_ID, notesDraft,
          );
          updateQueueEntity(entityId, {
            notes: updated.notes ?? notesDraft,
            last_contacted_at: updated.last_contacted_at,
          });
        } else {
          const updated = await apiMoveBuyer(entityId, BUYER_NURTURE_LIST_ID, notesDraft);
          updateQueueEntity(entityId, {
            list_id: updated.list_id ?? BUYER_NURTURE_LIST_ID,
            notes: updated.notes ?? notesDraft,
            last_contacted_at: updated.last_contacted_at,
          });
        }
      } else {
        if (preserveActiveDeal) {
          await apiUpdateLead(entityId, { notes: notesDraft });
          updateQueueEntity(entityId, { notes: notesDraft });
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
      if (preserveActiveDeal) {
        setActionSuccessMessage(
          'Already in Active Deals — notes saved, list left unchanged.',
        );
      }
      pushHistory({ index: queueIndex });
      setQueueIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move to Nurture');
    }
  }, [
    isAgentList, isBuyerEntity, agentHasUpcomingEvent, tagDisposition, clearTimer, notesDraft,
    updateQueueEntity, pushHistory, queueIndex, isEntityInActiveDeals, findQueueEntity,
  ]);

  // ── Call Again ─────────────────────────────────────────────
  // List-only employee follow-up: no event, and for agents no
  // connection_status change either.
  const handleCallAgain = useCallback(async (entityId: string) => {
    tagDisposition('Follow-up');
    clearTimer();
    try {
      if (isAgentList) {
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
  }, [isAgentList, isBuyerEntity, tagDisposition, clearTimer, notesDraft, updateQueueEntity, pushHistory, queueIndex]);

  // ── Send buyer to Active Deals (qualified pool) ────────────
  // Explicit qualification action in the buyer power dialer: moves the buyer
  // to the buyer Active Deals queue and persists the dialer notes draft. The
  // entity stays on screen with a success message (same pattern as offer /
  // campaign-list moves) so the operator can confirm, then hit Next Lead.
  const handleSendBuyerToActiveDeals = useCallback(async (buyerId: string) => {
    try {
      const updated = await apiMoveBuyer(buyerId, BUYER_ACTIVE_DEALS_LIST_ID, notesDraft);
      updateQueueEntity(buyerId, {
        list_id: updated.list_id ?? BUYER_ACTIVE_DEALS_LIST_ID,
        notes: updated.notes ?? notesDraft,
        last_contacted_at: updated.last_contacted_at,
      });
      setActionSuccessMessage('Buyer sent to Active Deals.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send buyer to Active Deals');
    }
  }, [notesDraft, updateQueueEntity]);

  // ── Compact in-call investor qualification (Task 1.1) ──────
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
      setActionSuccessMessage('Investor verified — proof of funds recorded.');
    },
    [updateQueueEntity],
  );

  // ── Custom campaign-list move (agent mode) ─────────────────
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

  // ── Qualify to Buyer (buyer lists) ─────────────────────────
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

  // ── Qualify to Lead (agent lists) ──────────────────────────
  // Pocket listings are leads in the 'Agent Listing' kanban stage, which the
  // Leads page hides (useLeads filters that stage out). Pressing Qualify to
  // Lead opens a picker so the operator chooses which of the agent's listings
  // advance onto the pipeline ('Ingested'); the agent itself is moved to Active
  // Deals regardless — the same promotion the plain disposition always did.
  const handleQualifyToLead = useCallback(() => {
    if (!isAgentList) return;
    const pending = agentProperties.filter((p) => p.kanban_stage === AGENT_LISTING_STAGE);
    if (pending.length === 0) {
      // No pocket listings — keep the original agent disposition path.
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

      // Agent promotion — identical to the plain Qualify to Lead behavior.
      if (agentId) {
        await apiUpdateAgent(agentId, {
          connection_status: 'Active Deals',
          list_id: 'agent-active-deals-list',
          description: notesDraft,
          last_contacted_at: new Date().toISOString(),
        });
        updateQueueEntity(agentId, {
          connection_status: 'Active Deals',
          list_id: 'agent-active-deals-list',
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
          : 'Agent moved to Active Deals!',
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

  // ── Follow-up modal handlers ───────────────────────────────
  const handleOpenFollowUpModal = useCallback((entityId: string) => {
    setModalEntityId(entityId);
    followUpModal.open();
  }, []);

  const handleCloseModal = useCallback(() => {
    followUpModal.close();
    setModalEntityId(null);
  }, []);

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
      const preserveActiveDeal = isEntityInActiveDeals(findQueueEntity(targetId));

      if (isBuyerEntity) {
        // Buyer callback/reminder lives on the shared events calendar keyed
        // by buyer_id, so later list moves never detach it. Park the buyer in
        // Nurture unless protected by Active Deals, persist the dialer notes
        // draft, and keep the queue position/navigation identical to
        // lead/agent follow-ups (success message + Next Lead, notes intact).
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

        if (preserveActiveDeal) {
          await apiMoveBuyer(targetId, BUYER_ACTIVE_DEALS_LIST_ID, notesDraft);
          updateQueueEntity(targetId, { notes: notesDraft });
        } else {
          const updated = await apiMoveBuyer(targetId, BUYER_NURTURE_LIST_ID, notesDraft);
          updateQueueEntity(targetId, {
            notes: notesDraft,
            list_id: updated.list_id ?? BUYER_NURTURE_LIST_ID,
          });
        }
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

        if (preserveActiveDeal) {
          // Active Deals is protected: create the event and save notes, but
          // leave the agent's pipeline list/status untouched.
          await apiUpdateAgent(targetId, { description: notesDraft });
          updateQueueEntity(targetId, { description: notesDraft });
        } else {
          const updated = await apiUpdateAgent(targetId, {
            connection_status: 'Nurture',
            list_id: AGENT_NURTURE_LIST_ID,
            description: notesDraft,
            last_contacted_at: new Date().toISOString(),
          });
          updateQueueEntity(targetId, {
            connection_status: 'Nurture',
            list_id: updated.list_id ?? AGENT_NURTURE_LIST_ID,
            description: notesDraft,
          });
        }
        // The new Pending event is the partner's follow-up; the Nurture
        // (no follow-up) action must stay disabled for this agent.
        setAgentHasUpcomingEvent(true);
      } else {
        // Match the agent behavior: a scheduled follow-up parks the prospect
        // in Nurture so the source queue cannot dial them again before the
        // event. buyer_intent survives this move (migration 067).
        // Active-pipeline leads are exempt: the event and next_follow_up_at
        // are recorded without demoting the lead into the prospect queue.
        if (preserveActiveDeal) {
          await apiUpdateLead(targetId, { notes: notesDraft });
          updateQueueEntity(targetId, { notes: notesDraft });
        } else {
          const updated = await apiUpdateLead(targetId, {
            notes: notesDraft,
            list_id: PROSPECT_NURTURE_LIST_ID,
          });
          updateQueueEntity(targetId, {
            notes: notesDraft,
            list_id: updated.list_id ?? PROSPECT_NURTURE_LIST_ID,
          });
        }

        if (recurrence) {
          // Recurring series: the backend materializes the instances and
          // returns the first occurrence — that's what leads.next_follow_up_at
          // should point at, not the caller's guessed start time.
          const created = await apiCreateEvent({
            lead_id: targetId,
            agent_id: null,
            event_time: followUpAt,
            notes,
            assigned_operator_id: assignedOperatorId,
            recurrence_weekdays: recurrence.weekdays,
            recurrence_times: recurrence.times,
            recurrence_until: recurrence.until,
          });
          const nextOccurrence =
            'next_occurrence' in created ? created.next_occurrence : followUpAt;
          await apiScheduleFollowUp(targetId, nextOccurrence);
        } else {
          await apiScheduleFollowUp(targetId, followUpAt);
          await apiCreateEvent({
            lead_id: targetId,
            agent_id: null,
            event_time: followUpAt,
            notes,
            assigned_operator_id: assignedOperatorId,
          });
        }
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
    queueIndex, isEntityInActiveDeals, findQueueEntity,
  ]);

  // ── Add Pocket Listing Handler ──────────────────────────────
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

  // ── Verbal Offer handler ─────────────────────────────────
  // Prospect mode records on the lead itself. Agent mode records on the
  // SELECTED property lead — the same entity the cash-offer modal targets —
  // because offers are made on properties, not on the agent. No property
  // selected (agent with no listings) is a no-op; the presenter disables the
  // button with a hint. The backend is idempotent per lead, so a second
  // press on the same property — from this dialer or the lead-details page —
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
        // The queue holds agents, not properties — patch the property lead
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

  // ── No Answer handler ──────────────────────────────────────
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

  // ── Dead (trash) handler ──────────────────────────────────
  // 'Dead' is not a disposition — the VALID_DISPOSITIONS registry dropped it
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

  // ── Verify Contact handler ──────────────────────────────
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

  // ── Save Agent Email handler ──────────────────────────────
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

  // ── Save Agent Personal Phone handler (directory agents) ──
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

  // ── Back navigation ────────────────────────────────────────
  // View-only: pops the history entry and rewinds the queue index to re-see a
  // previous entity. It never mutates server state — dispositions,
  // no-answer reassignments, and follow-up events that already persisted stay
  // exactly as they are, and the notes-draft effect re-syncs from the queue.
  const handleGoBack = useCallback(() => {
    const entry = popHistory();
    if (!entry) return;

    autoHangup();
    clearTimer();
    setActionSuccessMessage(null);

    // The queue array still holds the entity we're returning to — no refetch
    // needed, and the notes-draft effect re-syncs from it.
    setQueueIndex(entry.index);
    // Suppress the auto-dial effect from re-dialing the lead we just returned to.
    lastDialedIndexRef.current = entry.index;
  }, [autoHangup, clearTimer, popHistory]);

  // ── Back navigation ────────────────────────────────────────
  const handleBack = useCallback(() => {
    if (isAgentList) {
      window.location.href = '/agents';
    } else if (isBuyerEntity) {
      window.location.href = '/buyers';
    } else {
      window.location.href = '/prospects';
    }
  }, [isAgentList, isBuyerEntity]);

  // ── Compute derived values and Map Entity to Lead interface ──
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
      // wire already carries in dollars) — route through the shared helpers.
      const propertyDollars = Math.round(centsToDollars(Number(rawEntity.property_price || 0)));
      const formattedPrice = propertyDollars > 0
        ? ` (${formatPrice(propertyDollars)})`
        : '';

      const propertyContext = rawEntity.property_address
        ? `📍 Listed Property: ${rawEntity.property_address}${formattedPrice}`
        : `Email: ${agentEmailDisplay(rawEntity.email)}`;

      currentLead = {
        id: rawEntity.id,
        address: `${rawEntity.full_name} (Agent)`,
        owner_name: propertyContext,
        owner_phone: rawEntity.phone,
        potential_contacts: null,
        // Latest listing's Zillow link — rendered as a tag on the
        // "📍 Listed Property" banner in the presenter.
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

  // Shared OfferModal prop-bag (PR 4 §8.4); called before the error early-return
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

  // ── Error state ─────────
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

  if (error) {
    return (
      <div data-testid="power-dialer-container">
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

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
        ownerName={currentRelationshipOwnerName}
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
        onCall={handleCall}
        onHangup={hangup}
        onToggleMute={toggleMute}
        actionSuccessMessage={actionSuccessMessage}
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