/**
 * frontend/src/components/presenters/PowerDialerPresenter.tsx
 *
 * Pure UI presenter for the Power Dialer.
 * Compact workstation: identity + call controls, notes, properties, and
 * dispositions — built on the unified ui/ primitives.
 */

import type { ComponentChildren } from 'preact';
import type { BuyerIntelligence, Lead } from '../../lib/types';
import type { CampaignList, DialerQueueEligibilityResponse } from '../../api/client';
import type { CallStatus } from '../../context/TwilioVoiceContext.types';
import { formatPrice } from '../../lib/format';
import { buyerIntelligenceHighlights, buyerProviderLabel } from '../../hooks/useBuyers';
import { BuyerDialerQualificationPanel } from './BuyerDialerQualificationPanel';
import { BuyerDialerBuyBoxPanel } from './BuyerDialerBuyBoxPanel';
import type { BuyerQualificationDraft } from './BuyerQualificationForm';
import type { BuyerPayload, BuyerBuyBox, BuyerBuyBoxPayload } from '../../lib/types';
import { CallButton } from '../common/CallButton';
import { CampaignListPicker } from '../common/CampaignListPicker';
import { customAgentLists } from '../../lib/campaignLists';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardActions,
  CardBody,
  CardTitle,
  EmptyState,
  FormField,
  LoadingBlock,
  Modal,
  TextArea,
  TextInput,
  Toggle,
} from '../ui';

// ── Source-URL guard ─────────────────────────────────────────
// source_url is webhook-ingested (Zillow), so only render http(s) links —
// a javascript: href here would be a clickable XSS sink (OWASP A03).
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

// ── In-call DTMF keypad ──────────────────────────────────────
// Standard 12-key dialpad in reading order. The values are exactly the
// characters Call.sendDigits() accepts: brokerage IVRs commonly ask for a 3-4
// digit extension followed by '#', and '*' returns to the main operator — so
// neither may be omitted from the pad.
const KEYPAD_KEYS: ReadonlyArray<{ value: string; label: string; aria: string }> = [
  { value: '1', label: '1', aria: '1' },
  { value: '2', label: '2', aria: '2' },
  { value: '3', label: '3', aria: '3' },
  { value: '4', label: '4', aria: '4' },
  { value: '5', label: '5', aria: '5' },
  { value: '6', label: '6', aria: '6' },
  { value: '7', label: '7', aria: '7' },
  { value: '8', label: '8', aria: '8' },
  { value: '9', label: '9', aria: '9' },
  { value: '*', label: '*', aria: 'Star' },
  { value: '0', label: '0', aria: '0' },
  { value: '#', label: '#', aria: 'Hash' },
];

const keypadTestId = (value: string) => (value === '*' ? 'star' : value === '#' ? 'hash' : value);

export interface PowerDialerPresenterProps {
  currentLead: Lead | null;
  queueLength: number;
  currentIndex: number;
  progressPercent: number;
  loading: boolean;
  /** True while the next page of the queue is being appended. */
  isLoadingMore?: boolean;
  /** True when the endpoint reported more pages not loaded yet. */
  hasMorePages?: boolean;
  /**
   * Filtered/ad-hoc queue: hide the list-mutating quick actions (No Answer,
   * Call Again). Nurture/Follow-up/Qualify remain and apply the Active Relationships
   * preservation guard in the container.
   */
  adHoc?: boolean;
  notesDraft: string;

  // Ownership-based shared queue (migration 089)
  queueMode?: 'shared' | 'mine' | 'owner';
  onQueueModeChange?: (mode: 'shared' | 'mine' | 'owner') => void;
  ownerQueueOperatorId?: string | null;
  onOwnerQueueChange?: (operatorId: string | null) => void;
  queueOperators?: Array<{ id: string; display_name?: string; username?: string }>;
  canCoverOtherQueues?: boolean;
  showQueueModeControls?: boolean;
  /** Phase 3: shared dialing is replaced by Shared Inventory pull. */
  hideSharedQueue?: boolean;
  /** Relationship owner of the current contact (display-only indicator). */
  ownerName?: string | null;

  autoDialEnabled: boolean;
  onToggleAutoDial: (enabled: boolean) => void;
  countdown: number | null;
  onPauseCountdown: () => void;

  callStatus?: CallStatus;
  isMuted?: boolean;
  isMock?: boolean;
  onCall?: (phoneNumber: string) => void;
  onHangup?: () => void;
  onSimulateNoAnswer?: () => void;
  onToggleMute?: () => void;
  /** Phase 2D unified post-call panel replaces legacy disposition strip. */
  outcomePending?: boolean;
  autoOutcomeNotice?: string | null;
  postCallPanel?: ComponentChildren;

  onNotesChange: (notes: string) => void;
  onDisposition: (leadId: string, newStage: string) => void;
  /** Buyer-list mode (legacy lead buyer-intent): show "Qualify to Buyer". */
  isBuyerList?: boolean;
  onQualifyBuyer?: (leadId: string) => void;
  /** First-class buyer dialer mode (buyers table, migration 073). */
  isBuyerEntity?: boolean;
  /** Latest vendor investment observation for the current buyer (unverified). */
  buyerIntelligence?: BuyerIntelligence | null;
  /** Saved structured qualification snapshot for the buyer dialer (Task 1.1). */
  buyerProfile?: BuyerQualificationDraft | null;
  /** Persist compact qualification changes without advancing the queue. */
  onSaveBuyerQualification?: (buyerId: string, updates: Partial<BuyerPayload>) => Promise<void>;
  /** Explicit authorized verification action during the call. */
  onVerifyBuyer?: (buyerId: string, note?: string) => Promise<void>;
  /** Compact structured buy boxes for the current buyer (Task 1.2). */
  buyBoxes?: BuyerBuyBox[];
  buyBoxesLoading?: boolean;
  buyBoxesError?: string | null;
  isSavingBuyBox?: boolean;
  buyBoxActionError?: string | null;
  onClearBuyBoxActionError?: () => void;
  onCreateBuyBox?: (payload: BuyerBuyBoxPayload) => Promise<BuyerBuyBox>;
  onDeactivateBuyBox?: (boxId: string) => Promise<BuyerBuyBox>;
  onReactivateBuyBox?: (boxId: string) => Promise<BuyerBuyBox>;
  /** Hide the notes textarea (legacy callers without a notes column). */
  hideNotes?: boolean;
  /** Buyer dialer: send the current buyer to the Active Relationships (qualified) queue. */
  onSendBuyerToActiveDeals?: (buyerId: string) => void;
  /** True when the current buyer already sits in Active Relationships. */
  isBuyerInActiveDeals?: boolean;
  /** Hide the Dead/trash button when the caller cannot soft-delete (non-admin buyers). */
  showDead?: boolean;
  /** Hide calendar follow-up actions when the entity has no event model (buyers). */
  showFollowUp?: boolean;
  /**
   * Agent-list mode: "Qualify to Lead" opens the pocket-listing picker so the
   * operator chooses which listings advance onto the Leads pipeline. The
   * container falls back to the plain agent disposition when there are none.
   */
  onQualifyToLead?: () => void;
  onBack: () => void;
  /** Phase 2E corrections: empty/error/exhausted queue chrome + eligibility info. */
  onRetry?: () => void;
  queueError?: string | null;
  queueEligibility?: DialerQueueEligibilityResponse | null;
  queueEligibilityLoading?: boolean;
  skipNotice?: string | null;
  onDismissSkipNotice?: () => void;
  onOpenFollowUpModal: (leadId: string) => void;
  onNoAnswer: (leadId: string) => void;
  onDead: (leadId: string) => void;
  /**
   * Agent-only follow-up split:
   * - onNurture parks the agent in Nurture with no calendar event. Disabled
   *   when a follow-up is already scheduled (hasUpcomingEvent).
   * - onCallAgain moves the agent to the employee's Call Again re-dial queue
   *   without creating an event.
   */
  onNurture?: (agentId: string) => void;
  onCallAgain?: (agentId: string) => void;
  hasUpcomingEvent?: boolean;
  onVerifyContact?: (leadId: string, name: string, phone: string) => void;
  onOpenOfferModal?: () => void;
  onRecordVerbalOffer?: (leadId: string) => void;
  isRecordingVerbalOffer?: boolean;
  /**
   * Whether to render the offer/qualify actions (Send Cash Offer, Verbal Offer
   * Given, Qualify to Lead/Buyer). Scoped out of the employee role so the cold
   * caller only sees Follow-up, No Answer, and Dead. Defaults to true for
   * direct presenter usage; the container passes the real role gate.
   */
  showOfferTools?: boolean;
  actionSuccessMessage?: string | null;
  onNextLead?: () => void;

  // ── Back / forward navigation ──────────────────────────────
  canGoBack: boolean;
  onGoBack: () => void;
  canGoForward: boolean;
  onGoForward: () => void;

  agentProperties?: Lead[];
  selectedPropertyId?: string | null;
  onSelectProperty?: (id: string) => void;
  isAddPropertyModalOpen?: boolean;
  setAddPropertyModalOpen?: (open: boolean) => void;
  newPropertyAddress?: string;
  setNewPropertyAddress?: (address: string) => void;
  onAddPocketListing?: () => void;

  // ── Agent email editing (agent lists only) ─────────────────
  isAgentList?: boolean;
  agentEmail?: string;
  onAgentEmailChange?: (email: string) => void;
  onSaveAgentEmail?: (agentId: string, email: string) => void;
  isSavingEmail?: boolean;
  emailSaveMessage?: string | null;
  emailSaveError?: boolean;

  // ── Agent personal phone editing (directory agents only) ───
  /** True when the dialed agent came from a directory import. */
  isDirectoryAgent?: boolean;
  agentPersonalPhone?: string;
  onAgentPersonalPhoneChange?: (phone: string) => void;
  onSaveAgentPersonalPhone?: (agentId: string, phone: string) => void;
  isSavingPersonalPhone?: boolean;
  personalPhoneSaveMessage?: string | null;
  personalPhoneSaveError?: boolean;

  // ── Custom campaign list (agent lists only) ────────────────
  /** Custom agent lists offered by the picker (system lists filtered inside). */
  campaignLists?: CampaignList[];
  /** The dialed entity's current list id. */
  currentAgentListId?: string | null;
  /** The URL-scoped queue/list id for the empty-state campaign selector. */
  currentListId?: string | null;
  /** Move the dialed agent into a custom list. */
  onAssignCampaignList?: (listId: string, list?: CampaignList) => void | Promise<void>;
  /** Create a custom list and return it so the picker can select it. */
  onCreateCampaignList?: (name: string) => Promise<CampaignList>;

  // ── In-call DTMF keypad (brokerage IVR navigation) ─────────
  /**
   * Send a DTMF digit on the active call (RFC 2833 via the SDK's sendDigits).
   * When omitted, no keypad is rendered.
   */
  onSendDTMF?: (digit: string) => void;
  /** Digits sent on the current call, echoed back (an IVR gives no feedback). */
  sentDigits?: string[];
  /** Clear the sent-digits echo after a misdial. */
  onClearSentDigits?: () => void;
  /** Whether the collapsible keypad is expanded. */
  isKeypadOpen?: boolean;
  /** Toggle the keypad open/closed. */
  onToggleKeypad?: () => void;
  /** Read-only demo account: calling disabled, show notice and muted call UI. */
  isDemo?: boolean;
}

export function PowerDialerPresenter(props: PowerDialerPresenterProps) {
  const { currentLead, queueLength, currentIndex, progressPercent, loading, isLoadingMore = false, hasMorePages = false, adHoc = false, queueMode = 'shared', onQueueModeChange,
    ownerQueueOperatorId = null, onOwnerQueueChange, queueOperators = [], canCoverOtherQueues = false, showQueueModeControls = false, hideSharedQueue = false, ownerName = null, notesDraft, onNotesChange, onDisposition, isBuyerList, onQualifyBuyer, onQualifyToLead, onBack, onOpenFollowUpModal,
    onCallAgain, onVerifyContact, onOpenOfferModal,
    onRecordVerbalOffer, isRecordingVerbalOffer, callStatus, isMuted, isMock = false, onCall, onHangup, onSimulateNoAnswer, onToggleMute, actionSuccessMessage, onNextLead, canGoBack, onGoBack, canGoForward, onGoForward,
    autoDialEnabled, onToggleAutoDial, countdown, onPauseCountdown, agentProperties,
    selectedPropertyId, onSelectProperty, isAddPropertyModalOpen, setAddPropertyModalOpen,
    newPropertyAddress, setNewPropertyAddress, onAddPocketListing, isAgentList, isBuyerEntity,
    hideNotes, onSendBuyerToActiveDeals, isBuyerInActiveDeals = false, showFollowUp = true,
    outcomePending = false, autoOutcomeNotice = null, postCallPanel = null,
    agentEmail, onAgentEmailChange, onSaveAgentEmail, isSavingEmail, emailSaveMessage,
    emailSaveError, isDirectoryAgent, agentPersonalPhone, onAgentPersonalPhoneChange,
    onSaveAgentPersonalPhone, isSavingPersonalPhone, personalPhoneSaveMessage,
    personalPhoneSaveError, campaignLists, currentAgentListId, currentListId, onAssignCampaignList,
    onCreateCampaignList, showOfferTools = true, onSendDTMF, sentDigits, onClearSentDigits,
    isKeypadOpen, onToggleKeypad, buyerIntelligence = null, buyerProfile = null,
    onSaveBuyerQualification, onVerifyBuyer, buyBoxes = [], buyBoxesLoading = false, buyBoxesError = null, isSavingBuyBox = false, buyBoxActionError = null, onClearBuyBoxActionError,
    onCreateBuyBox, onDeactivateBuyBox, onReactivateBuyBox, isDemo = false,
    onRetry, queueError = null, queueEligibility = null, queueEligibilityLoading = false,
    skipNotice = null, onDismissSkipNotice } = props;

  const isCallActive = ['dialing', 'ringing', 'connected'].includes(callStatus || '');
  const entityTerms = isAgentList
    ? { singular: 'agent', plural: 'agents', origin: 'Agents' }
    : isBuyerEntity
      ? { singular: 'buyer', plural: 'buyers', origin: 'Buyers' }
      : { singular: 'seller prospect', plural: 'seller prospects', origin: 'Prospects' };
  const queueScopeLabel = queueMode === 'mine'
    ? 'My Queue'
    : queueMode === 'owner'
      ? (ownerName ? `${ownerName}'s queue` : 'Coverage queue')
      : 'Shared Queue';

  const renderQueueState = (kind: 'loading' | 'error' | 'exhausted' | 'empty') => {
    const isExhausted = kind === 'exhausted';
    const isLoading = kind === 'loading' || (kind === 'empty' && queueEligibilityLoading && !queueEligibility && !queueError);
    const isError = kind === 'error' || (kind === 'empty' && !!queueError);
    const eligibility = queueEligibility;
    const excludedEntries = eligibility
      ? Object.entries(eligibility.excluded || {}).sort((a, b) => b[1] - a[1])
      : [];
    const reasonLabels = eligibility?.reason_labels || {};
    const eligible = eligibility?.eligible_count ?? 0;
    const scopeTotal = eligibility?.scope_total ?? 0;
    const available = eligibility?.eligible_available_count ?? 0;
    const noEligible = !isError && !isExhausted && eligibility && scopeTotal > 0 && eligible === 0;
    const exhaustedByEligibility = !isError && !isExhausted && eligibility && scopeTotal > 0 && eligible > 0 && available === 0;
    const emptyCampaign = !isError && !isExhausted && eligibility && scopeTotal === 0;
    let heading = `No ${entityTerms.plural} available`;
    let lead = '';
    let guidance = '';
    if (isExhausted) {
      heading = 'Queue complete for this session';
      lead = `You have worked through all ${queueLength} ${entityTerms.plural} loaded in this session.`;
      guidance = 'Refresh to look for newly eligible contacts or switch queues. Contacts remain in their original list/campaign for historical attribution; established relationships are never made dialable by expanding import campaigns.';
    } else if (isError) {
      heading = `Could not load this ${entityTerms.singular} queue`;
      lead = queueError || 'The queue request failed. Your current filters and queue selection were preserved.';
      guidance = hideSharedQueue
        ? 'Return to My Work and restart the selection, or retry the request.'
        : 'Retry the request, switch to another queue, or return to the originating page.';
    } else if (noEligible) {
      heading = `No eligible ${entityTerms.plural} in ${queueScopeLabel}`;
      lead = `This ${adHoc ? 'filtered queue' : 'campaign'} contains ${scopeTotal} ${scopeTotal === 1 ? entityTerms.singular : entityTerms.plural}, but none are currently eligible for ${queueScopeLabel}.`;
      guidance = queueMode === 'shared'
        ? 'Shared Queue only includes unassigned cold relationships. Owned or established relationships stay with their owner and should not be dialed by expanding the original import campaign. Try My Queue, Coverage (if authorized), another campaign, or refresh.'
        : `No ${entityTerms.plural} in this scope currently meet all ownership, relationship, retry, DNC, commitment, and communication-hold rules. Refresh or try another queue.`;
    } else if (exhaustedByEligibility) {
      heading = `All eligible ${entityTerms.plural} already worked`;
      lead = `${eligible} ${eligible === 1 ? entityTerms.singular + ' is' : entityTerms.plural + ' are'} eligible in ${queueScopeLabel}, but already processed in this session.`;
      guidance = 'Refresh to check for newly eligible contacts or switch queues.';
    } else if (emptyCampaign) {
      heading = `No ${entityTerms.plural} in this ${adHoc ? 'queue' : 'campaign'}`;
      lead = `This ${adHoc ? 'filtered queue' : 'campaign'} currently contains no ${entityTerms.plural}.`;
      guidance = 'Choose another campaign or queue, clear or adjust filters, or refresh.';
    } else if (!isLoading && !isError) {
      heading = `No eligible ${entityTerms.plural} in ${queueScopeLabel}`;
      lead = `There are no ${entityTerms.plural} available in this campaign or queue right now.`;
      guidance = 'Refresh, switch queues, or return to the originating page.';
    }

    const queueState = isError ? 'error' : isLoading ? 'loading' : isExhausted || exhaustedByEligibility ? 'exhausted' : noEligible ? 'no-eligible' : emptyCampaign ? 'empty-campaign' : 'empty';
    return (
      <div class="space-y-3" data-testid="power-dialer-presenter" data-queue-state={queueState}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <Button variant="neutral" outline size="sm" onClick={onBack} data-testid="dialer-empty-back">
              ← Back to {hideSharedQueue ? 'My Work' : entityTerms.origin}
            </Button>
            <h1 class="text-lg font-bold m-0" data-testid="dialer-empty-title">{entityTerms.origin} Power Dialer</h1>
            <Badge variant="outline" size="sm">{queueScopeLabel}</Badge>
            {isExhausted && <Badge variant="info" size="sm">Session complete · {queueLength} processed</Badge>}
          </div>
          <Button
            variant="primary"
            outline
            size="sm"
            onClick={() => onRetry?.()}
            loading={isLoading || queueEligibilityLoading}
            disabled={!onRetry}
            data-testid={isError ? 'dialer-retry-button' : 'dialer-empty-refresh'}
          >
            {isError ? 'Retry' : 'Refresh queue'}
          </Button>
        </div>

        <div class="flex flex-wrap items-center gap-2 rounded-box border border-base-300 bg-base-100 px-3 py-2" data-testid="dialer-empty-toolbar">
          {campaignLists && campaignLists.length > 0 && (
            <div class="flex items-center gap-2 min-w-0" data-testid="dialer-empty-campaign-selector">
              <span class="text-xs uppercase tracking-wider text-base-content/50">List</span>
              <select
                class="select select-bordered select-xs max-w-[18rem]"
                aria-label="Campaign or list"
                data-testid="dialer-empty-campaign-select"
                value={currentListId && campaignLists.some((l) => l.id === currentListId) ? currentListId : ''}
                onChange={(e: any) => {
                  const nextId = e.currentTarget.value;
                  if (!nextId) return;
                  const params = new URLSearchParams();
                  params.set('type', isAgentList ? 'agent' : isBuyerEntity ? 'buyer' : 'prospect');
                  params.set('mode', queueMode);
                  if (queueMode === 'owner' && ownerQueueOperatorId) {
                    params.set('owner', ownerQueueOperatorId);
                  }
                  window.location.href = `/dialer/${encodeURIComponent(nextId)}?${params.toString()}`;
                }}
              >
                <option value="">Select campaign/list…</option>
                {campaignLists.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
          )}
          {isAgentList && campaignLists && campaignLists.length > 0 && !currentListId && (
            <span class="text-xs text-base-content/60" data-testid="dialer-empty-campaign-hint">
              {campaignLists.length} lists available
            </span>
          )}
          {showQueueModeControls && onQueueModeChange && (
            <div class="flex flex-wrap items-center gap-2" data-testid="dialer-queue-mode">
              <span class="text-xs uppercase tracking-wider text-base-content/50">Queue</span>
              <select
                class="select select-bordered select-xs"
                aria-label="Dialer queue mode"
                data-testid="dialer-queue-mode-select"
                value={queueMode}
                onChange={(e: any) => onQueueModeChange(e.currentTarget.value as 'shared' | 'mine' | 'owner')}
              >
                {!hideSharedQueue && <option value="shared">Shared Queue</option>}
                <option value="mine">My Queue</option>
                {canCoverOtherQueues && <option value="owner">Cover Representative…</option>}
              </select>
              {queueMode === 'owner' && (
                <select
                  class="select select-bordered select-xs"
                  aria-label="Representative queue to cover"
                  data-testid="dialer-owner-queue-select"
                  value={ownerQueueOperatorId ?? ''}
                  onChange={(e: any) => onOwnerQueueChange?.(e.currentTarget.value || null)}
                >
                  <option value="">Select representative…</option>
                  {queueOperators.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.display_name || op.username || op.id}
                    </option>
                  ))}
                </select>
              )}
              <span class="text-xs text-base-content/60" data-testid="dialer-owner-indicator">
                Owner: {ownerName || 'Unassigned'}
              </span>
            </div>
          )}
          {showQueueModeControls && (
            <span class="text-[11px] text-base-content/50">
              Shared Queue excludes representatives' established/owned relationships.
            </span>
          )}
        </div>

        {skipNotice && (
          <Alert variant="warning" icon={false} className="text-sm" role="status" testId="dialer-skip-notice">
            <span class="inline-flex items-center gap-2 flex-wrap">
              {skipNotice}
              <button type="button" class="btn btn-ghost btn-xs" onClick={onDismissSkipNotice} aria-label="Dismiss">✕</button>
            </span>
          </Alert>
        )}

        <Card class="shadow border border-base-300" testId="dialer-empty-card">
          <CardBody class="gap-3 p-5">
            {isLoading ? (
              <LoadingBlock testId="dialer-empty-loading" />
            ) : (
              <>
                <CardTitle size="base">
                  <span data-testid="dialer-empty-heading">{heading}</span>
                </CardTitle>
                {isError ? (
                  <Alert variant="error" role="alert" testId="dialer-empty-error">{lead}</Alert>
                ) : (
                  <p class="text-sm text-base-content/80" data-testid="dialer-empty-message">{lead}</p>
                )}
                {noEligible && excludedEntries.length > 0 && (
                  <div class="rounded-box bg-base-200/60 border border-base-300 p-3" data-testid="dialer-empty-exclusions">
                    <div class="text-xs font-semibold uppercase tracking-wide text-base-content/50 mb-1">
                      Why contacts are not eligible
                    </div>
                    <ul class="text-sm space-y-0.5">
                      {excludedEntries.map(([reason, count]) => (
                        <li key={reason}>• {count} {count === 1 ? 'contact' : 'contacts'}: {reasonLabels[reason] || reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {eligibility && noEligible && (
                  <div class="text-xs text-base-content/55" data-testid="dialer-empty-counts">
                    {eligibility.scope_total} total in scope · {eligibility.eligible_count} eligible · {eligibility.eligible_available_count} available in this session
                  </div>
                )}
                {guidance && (
                  <p class="text-xs text-base-content/65" data-testid="dialer-empty-guidance">{guidance}</p>
                )}
                <div class="flex flex-wrap gap-2">
                  {isError && (
                    <Button variant="primary" onClick={() => onRetry?.()} data-testid="dialer-empty-retry-primary">
                      Retry
                    </Button>
                  )}
                  {!isExhausted && (
                    <Button variant="ghost" outline onClick={() => onRetry?.()} data-testid="dialer-empty-refresh-secondary">
                      Refresh
                    </Button>
                  )}
                  <Button variant="ghost" onClick={onBack} data-testid="dialer-empty-back-primary">
                    Back to {hideSharedQueue ? 'My Work' : entityTerms.origin}
                  </Button>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </div>
    );
  };

  // ── Loading State ──────────────────────────────────────────
  if (loading) {
    return renderQueueState('loading');
  }
  if (queueError) {
    return renderQueueState('error');
  }
  if (!currentLead && queueLength > 0) {
    if (hasMorePages || isLoadingMore) {
      return renderQueueState('loading');
    }
    return renderQueueState('exhausted');
  }
  if (!currentLead) {
    return renderQueueState('empty');
  }

  // ── List Complete (queue exhausted) ────────────────────────
  if (!currentLead && queueLength > 0) {
    // The queue is paged; never claim completion while another page is
    // available or in flight. The container prefetches before the last row,
    // so this is a short transitional state rather than a normal view.
    if (hasMorePages || isLoadingMore) {
      return <LoadingBlock testId="power-dialer-presenter" />;
    }
    return (
      <div class="flex flex-col items-center justify-center py-12" data-testid="power-dialer-presenter">
        <Card class="shadow max-w-md w-full text-center">
          <CardBody class="gap-3 p-6">
            <CardTitle size="lg" className="justify-center">List Complete</CardTitle>
            <p class="text-base-content/70 text-sm">
              You have dispositioned all {queueLength} leads in this list.
            </p>
            <CardActions class="justify-center mt-2">
              <Button
                variant="neutral"
                outline
                size="sm"
                onClick={onGoBack}
                disabled={!canGoBack}
                aria-label="Go back to previous lead"
                data-testid="dialer-back-button"
              >
                ◀ Back
              </Button>
              <Button size="md" onClick={onBack}>
                Back to Kanban
              </Button>
            </CardActions>
          </CardBody>
        </Card>
      </div>
    );
  }

  // ── Empty state (no leads loaded at all) ────────────────────
  if (!currentLead) {
    return (
      <EmptyState testId="power-dialer-presenter">
        No leads found for this list.
      </EmptyState>
    );
  }

  // ── Parse potential contacts ───────────────────────────────
  let potentialContacts: Array<{ name: string; phones: string[] }> | null = null;
  if (currentLead.potential_contacts) {
    try {
      const parsed = JSON.parse(currentLead.potential_contacts);
      if (Array.isArray(parsed) && parsed.length > 0) {
        potentialContacts = parsed;
      }
    } catch {
      // Invalid JSON — fall through to standard view
    }
  }

  const showAssociatedProperties = currentLead.address.includes('(Agent)') && !!agentProperties;
  const phoneLabel = currentLead.owner_phone || '';

  // ── Verbal offer target ──────────────────────────────────
  // Prospect mode: the lead being dialed. Agent mode: the SELECTED property
  // lead (offers are made on properties, mirroring the cash-offer modal's
  // prospectOrLeadId = selectedPropertyId convention). With no property
  // selected the button is disabled with a hint — there is nothing to make
  // an offer on yet.
  const selectedAgentProperty = isAgentList
    ? (agentProperties ?? []).find((p) => p.id === selectedPropertyId) || null
    : null;
  const verbalOfferGiven = isAgentList
    ? !!selectedAgentProperty?.verbal_offer_given_at
    : !!currentLead.verbal_offer_given_at;
  const verbalOfferDisabled = isAgentList
    ? !selectedPropertyId || verbalOfferGiven
    : verbalOfferGiven;

  // ── Active Lead View ──────────────────────────────────────
  return (
    <div class="space-y-3" data-testid="power-dialer-presenter">
      {/* Progress + queue chrome */}
      <div class="w-full">
        <progress
          class="progress progress-primary w-full h-2"
          value={progressPercent}
          max="100"
          role="progressbar"
        ></progress>
        <div class="flex flex-wrap items-center justify-between gap-2 text-sm text-base-content/70 mt-1">
          {!isDemo && (
            <Toggle
              label="⚡ Auto-Dial Next"
              size="sm"
              checked={autoDialEnabled}
              onChange={onToggleAutoDial}
              className="min-h-0 py-0"
            />
          )}

          {/* Custom campaign list — move the dialed agent without leaving the
              queue. System lists are excluded (they are dispositions). */}
          {isAgentList && campaignLists && onAssignCampaignList && onCreateCampaignList && (
            <div class="flex min-w-0 items-center gap-2" data-testid="dialer-campaign-list">
              <span class="text-xs uppercase tracking-wider text-base-content/50">List</span>
              <CampaignListPicker
                lists={customAgentLists(campaignLists)}
                value={currentAgentListId ?? null}
                onSelect={onAssignCampaignList}
                onCreate={onCreateCampaignList}
                placeholder="No custom list"
                compact
                testId="dialer-custom-list-picker"
              />
            </div>
          )}

          {/* Ownership-based queue mode + relationship-owner indicator */}
          {showQueueModeControls && onQueueModeChange && (
            <div class="flex flex-wrap items-center gap-2" data-testid="dialer-queue-mode">
              <span class="text-xs uppercase tracking-wider text-base-content/50">Queue</span>
              <select
                class="select select-bordered select-xs"
                aria-label="Dialer queue mode"
                data-testid="dialer-queue-mode-select"
                value={queueMode}
                onChange={(e: any) =>
                  onQueueModeChange(e.currentTarget.value as 'shared' | 'mine' | 'owner')
                }
              >
                {!hideSharedQueue && <option value="shared">Shared Queue</option>}
                <option value="mine">My Queue</option>
                {canCoverOtherQueues && <option value="owner">Cover Representative…</option>}
              </select>
              {queueMode === 'owner' && (
                <select
                  class="select select-bordered select-xs"
                  aria-label="Representative queue to cover"
                  data-testid="dialer-owner-queue-select"
                  value={ownerQueueOperatorId ?? ''}
                  onChange={(e: any) => onOwnerQueueChange?.(e.currentTarget.value || null)}
                >
                  <option value="">Select representative…</option>
                  {queueOperators.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.display_name || op.username || op.id}
                    </option>
                  ))}
                </select>
              )}
              <span class="text-xs text-base-content/60" data-testid="dialer-owner-indicator">
                Owner: {ownerName || 'Unassigned'}
              </span>
            </div>
          )}

          {countdown !== null && (
            <div class="flex items-center gap-2 text-warning font-semibold">
              <span>Calling next in {countdown}s…</span>
              <Button
                variant="warning"
                outline
                size="xs"
                onClick={onPauseCountdown}
              >
                ⏸️ Pause
              </Button>
            </div>
          )}

          <div class="flex items-center gap-1">
            <Button
              variant="neutral"
              outline
              size="xs"
              class="btn-circle"
              onClick={onGoBack}
              disabled={!canGoBack}
              aria-label="Go to previous lead"
              title="Previous lead"
              data-testid="dialer-back-button"
            >
              ◀
            </Button>
            <span class="min-w-[4.5rem] text-center tabular-nums">
              {currentIndex + 1} of {queueLength}
            </span>
            {isLoadingMore && (
              <span class="text-xs text-base-content/60 inline-flex items-center gap-1">
                <span class="loading loading-spinner loading-xs" />
                Loading more
              </span>
            )}
            <Button
              variant="neutral"
              outline
              size="xs"
              class="btn-circle"
              onClick={onGoForward}
              disabled={!canGoForward}
              aria-label="Skip to next lead"
              title="Next lead"
              data-testid="dialer-forward-button"
            >
              ▶
            </Button>
          </div>
        </div>
      </div>

      {isDemo && (
        <Alert variant="warning" icon={false} className="text-sm" role="status" testId="dialer-demo-notice">
          Calling is disabled in the demo account. You can still review sample contacts and log dispositions.
        </Alert>
      )}

      {skipNotice && (
        <Alert variant="warning" icon={false} className="text-sm" role="status" testId="dialer-skip-notice">
          <span class="inline-flex items-center gap-2 flex-wrap">
            {skipNotice}
            <button type="button" class="btn btn-ghost btn-xs" onClick={onDismissSkipNotice} aria-label="Dismiss">✕</button>
          </span>
        </Alert>
      )}

      {/* The dialer card is keyed by queue index so the entity-swap flash
          (index.css .dialer-entity-swap) replays on every transition — any
          button that advances or rewinds the queue remounts this subtree,
          which is safe because every value inside is controlled from the
          container via props. border-base-300 gives the flash's border-color
          animation a resting edge to light up. */}
      <Card
        key={currentIndex}
        class="card-compact shadow border border-base-300 dialer-entity-swap"
        testId="dialer-card"
      >
        <CardBody class="gap-3 p-4">
          {potentialContacts ? (
            // ── Potential Contacts View (Staging) ────────────────
            <div class="flex flex-col gap-3">
              <h1 class="text-xl font-bold leading-tight" data-testid="dialer-address">{currentLead.address}</h1>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {potentialContacts.map((contact) => (
                  <div class="rounded-box border border-base-300 bg-base-200/60 px-3 py-2" key={contact.name}>
                    <p class="text-sm font-semibold text-base-content/80 mb-1.5">{contact.name}</p>
                    <div class="flex flex-wrap gap-1.5">
                      {contact.phones.map((phone) => (
                        <div class="flex items-center gap-1.5" key={phone}>
                          <CallButton
                            phoneNumber={phone}
                            label={phone}
                            size="xs"
                            className="btn-outline"
                            metadata={{ leadId: currentLead.id }}
                          />
                          <Button
                            variant="success"
                            size="xs"
                            onClick={() => onVerifyContact?.(currentLead.id, contact.name, phone)}
                          >
                            Verify
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            // ── Standard Verified View ───────────────────────────
            <>
              <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div class="min-w-0 flex-1">
                  {isAgentList ? (
                    <div class="text-left">
                      <h1 class="text-xl md:text-2xl font-bold leading-tight" data-testid="dialer-address">{currentLead.address}</h1>
                      <div class="mt-2 max-w-md">
                        <FormField label="Agent Email" className="text-left">
                          {!agentEmail?.trim() && (
                            <p class="text-xs text-base-content/60 mb-1" data-testid="agent-email-not-provided">
                              Email not provided — add a real address below.
                            </p>
                          )}
                          <div class="flex gap-2">
                            <TextInput
                              type="email"
                              placeholder="agent@example.com"
                              value={agentEmail || ''}
                              onInput={(e: any) => onAgentEmailChange?.(e.target.value)}
                              className="input-sm"
                              data-testid="agent-email-input"
                            />
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => onSaveAgentEmail?.(currentLead.id, agentEmail || '')}
                              loading={!!isSavingEmail}
                              disabled={!agentEmail?.trim()}
                              data-testid="save-email-button"
                            >
                              Save
                            </Button>
                          </div>
                        </FormField>
                        {emailSaveMessage && (
                          <p
                            class={`text-xs mt-1 ${emailSaveError ? 'text-error' : 'text-success'}`}
                            data-testid="email-save-message"
                          >
                            {emailSaveMessage}
                          </p>
                        )}
                        {isDirectoryAgent && onSaveAgentPersonalPhone && (
                          <FormField label="Personal Phone" className="text-left mt-3">
                            <p class="text-xs text-base-content/60 mb-1" data-testid="agent-personal-phone-hint">
                              Directory listings often show an office number. Set the personal
                              number to use it as the primary for calls and texts; the directory
                              number is kept as the alternate.
                            </p>
                            <div class="flex gap-2">
                              <TextInput
                                type="tel"
                                placeholder="(314) 555-0123"
                                value={agentPersonalPhone || ''}
                                onInput={(e: any) => onAgentPersonalPhoneChange?.(e.target.value)}
                                onKeyDown={(e: any) => {
                                  if (e.key === 'Enter') {
                                    onSaveAgentPersonalPhone(currentLead.id, agentPersonalPhone || '');
                                  }
                                }}
                                className="input-sm"
                                data-testid="agent-personal-phone-input"
                              />
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() =>
                                  onSaveAgentPersonalPhone(currentLead.id, agentPersonalPhone || '')
                                }
                                loading={!!isSavingPersonalPhone}
                                disabled={!agentPersonalPhone?.trim()}
                                data-testid="save-personal-phone-button"
                              >
                                Save
                              </Button>
                            </div>
                            {personalPhoneSaveMessage && (
                              <p
                                class={`text-xs mt-1 ${personalPhoneSaveError ? 'text-error' : 'text-success'}`}
                                data-testid="personal-phone-save-message"
                              >
                                {personalPhoneSaveMessage}
                              </p>
                            )}
                          </FormField>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div class="text-left">
                      <h1 class="text-xl md:text-2xl font-bold leading-tight" data-testid="dialer-address">{currentLead.address}</h1>
                      {currentLead.owner_name?.startsWith('📍 Listed Property:') ? (
                        <Alert variant="info" icon={false} className="py-1.5 px-3 mt-2 shadow-sm text-sm font-semibold">
                          <span class="inline-flex items-center gap-2 flex-wrap">
                            <span>{currentLead.owner_name}</span>
                            {/* Source-link tag: opens the listed property's source_url (Zillow)
                                in a new tab. Populated in agent mode from the agents
                                LATERAL join (property_source_url → currentLead.source_url). */}
                            {currentLead.source_url && isHttpUrl(currentLead.source_url) && (
                              <a
                                href={currentLead.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open listing source in a new tab"
                                data-testid="listed-property-source-link"
                              >
                                <Badge variant="accent" size="sm" className="gap-1">
                                  Zillow ↗
                                </Badge>
                              </a>
                            )}
                          </span>
                        </Alert>
                      ) : currentLead.owner_name ? (
                        <p class="text-sm text-base-content/70 mt-1">{currentLead.owner_name}</p>
                      ) : null}
                      {!isBuyerList && ((currentLead as any).relationship_status || (currentLead as any).connection_status) && (
                        <p
                          class="text-xs text-base-content/60 mt-1 flex flex-wrap items-center gap-2"
                          data-testid="dialer-relationship-info"
                        >
                          <span>
                            Relationship:{' '}
                            <span class="font-semibold">
                              {(currentLead as any).relationship_status || (currentLead as any).connection_status}
                            </span>
                          </span>
                          {((currentLead as any).relationship_owner_name ||
                            (currentLead as any).owner_operator_name ||
                            (currentLead as any).assigned_representative_name) && (
                            <span>
                              Owner:{' '}
                              <span class="font-semibold">
                                {(currentLead as any).relationship_owner_name ||
                                  (currentLead as any).owner_operator_name ||
                                  (currentLead as any).assigned_representative_name}
                              </span>
                            </span>
                          )}
                          {((currentLead as any).acquisition_method === 'directory_scrape' || isDirectoryAgent) && (
                            <Badge variant="info" size="sm">Directory origin</Badge>
                          )}
                        </p>
                      )}
                      {/* Touch counter: how many outbound attempts we have made
                          on this contact and how many they answered, so a
                          repeat follow-up is visible while re-dialing. */}
                      {(currentLead.call_count ?? 0) > 0 && (
                        <p class="text-xs text-base-content/50 mt-1" data-testid="dialer-touch-count">
                          {currentLead.call_count} call{(currentLead.call_count ?? 0) === 1 ? '' : 's'}
                          {' · '}
                          {currentLead.answered_count ?? 0} answered
                        </p>
                      )}
                      {/* Compact vendor investor summary for the buyer dialer.
                          Clearly labeled unverified and kept separate from the
                          manually verified buyer identity/type. */}
                      {isBuyerEntity && buyerIntelligence && (() => {
                        const highlights = buyerIntelligenceHighlights(buyerIntelligence);
                        return (
                          <div
                            class="mt-2 rounded-box border border-base-300 bg-base-200/50 px-2.5 py-1.5 text-left"
                            data-testid="dialer-buyer-intelligence"
                          >
                            <p class="text-xs text-base-content/80 flex flex-wrap items-center gap-1.5">
                              <Badge variant="neutral" size="sm">
                                {buyerProviderLabel(buyerIntelligence.provider)} vendor
                              </Badge>
                              {buyerIntelligence.source_buyer_type && (
                                <span class="font-semibold">{buyerIntelligence.source_buyer_type}</span>
                              )}
                              {highlights.length > 0 && (
                                <span data-testid="dialer-buyer-intel-metrics">
                                  {highlights.join(' · ')}
                                </span>
                              )}
                            </p>
                            <p class="text-xs text-base-content/50 mt-0.5">
                              Unverified investor data
                              {buyerIntelligence.county ? ` · ${buyerIntelligence.county} County` : ''}
                            </p>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                <div class="shrink-0 w-full lg:w-auto lg:min-w-[14rem]">
                  {isCallActive ? (
                    <div class="flex gap-2 w-full lg:w-auto">
                      <Button
                        variant={isMuted ? 'warning' : 'neutral'}
                        size="md"
                        className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 leading-none"
                        onClick={onToggleMute}
                      >
                        <span class="leading-none" aria-hidden="true">🎙️</span>
                        <span class="leading-none">{isMuted ? 'Unmute' : 'Mute'}</span>
                      </Button>
                      <Button
                        variant="error"
                        size="md"
                        className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 leading-none"
                        onClick={onHangup}
                      >
                        <span class="leading-none" aria-hidden="true">🛑</span>
                        <span class="leading-none">End ({callStatus === 'connected' ? 'Live' : callStatus})</span>
                      </Button>
                      {isMock && onSimulateNoAnswer && (
                        <Button
                          variant="ghost"
                          outline
                          size="md"
                          className="flex-1 lg:flex-none leading-none"
                          onClick={onSimulateNoAnswer}
                          data-testid="mock-simulate-no-answer"
                          title="Dev mock only: simulate a reliable provider No Answer result"
                        >
                          Mock: No Answer
                        </Button>
                      )}
                      {onToggleKeypad && (
                        <Button
                          variant={isKeypadOpen ? 'neutral' : 'ghost'}
                          outline={!isKeypadOpen}
                          size="md"
                          className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 leading-none"
                          onClick={onToggleKeypad}
                          aria-expanded={!!isKeypadOpen}
                          aria-controls="dialer-keypad"
                          testId="dialer-keypad-toggle"
                        >
                          <span class="leading-none" aria-hidden="true">⌨️</span>
                          <span class="leading-none">Keypad</span>
                        </Button>
                      )}
                    </div>
                  ) : isDemo ? (
                    <Button
                      variant="ghost"
                      size="md"
                      className="w-full lg:w-auto inline-flex items-center justify-center gap-2 leading-none"
                      disabled
                      title="Calling is disabled in the demo account."
                      testId="dialer-call-disabled"
                    >
                      <span class="leading-none" aria-hidden="true">📞</span>
                      <span class="leading-none">Calling disabled</span>
                    </Button>
                  ) : (
                    <Button
                      variant="success"
                      size="md"
                      className="w-full lg:w-auto inline-flex items-center justify-center gap-2 leading-none"
                      onClick={() => onCall?.(currentLead.owner_phone || '')}
                    >
                      <span class="leading-none" aria-hidden="true">📞</span>
                      <span class="leading-none">Call {phoneLabel}</span>
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}

          {isCallActive && onSendDTMF && isKeypadOpen && (
            <section
              id="dialer-keypad"
              class="rounded-box border border-base-300 bg-base-200/40 p-3"
              aria-label="Dial keypad"
              data-testid="dialer-keypad"
            >
              <div class="flex items-center justify-between gap-3 mb-2">
                <h3 class="text-sm font-semibold text-base-content/70">Keypad</h3>
                <div class="flex items-center gap-2 min-w-0">
                  {/* There is no IVR feedback channel, so echo what was sent. */}
                  <span
                    class="text-xs font-mono tabular-nums text-base-content/60 truncate max-w-[10rem]"
                    data-testid="dialer-keypad-echo"
                    aria-live="polite"
                  >
                    {(sentDigits ?? []).length > 0
                      ? (sentDigits ?? []).join(' ')
                      : 'Press keys to navigate the menu'}
                  </span>
                  {onClearSentDigits && (sentDigits ?? []).length > 0 && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={onClearSentDigits}
                      testId="dialer-keypad-clear"
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
              <div class="grid grid-cols-3 gap-2 w-full max-w-[14rem] mx-auto">
                {KEYPAD_KEYS.map((key) => (
                  <Button
                    key={key.value}
                    variant="neutral"
                    outline
                    size="md"
                    class="font-semibold"
                    onClick={() => onSendDTMF(key.value)}
                    aria-label={key.aria}
                    testId={`dialer-keypad-${keypadTestId(key.value)}`}
                  >
                    {key.label}
                  </Button>
                ))}
              </div>
            </section>
          )}

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            {isAgentList && !potentialContacts && (
              <section class="rounded-box border border-base-300 bg-base-200/40 p-3 text-left">
                <h3 class="text-sm font-semibold text-base-content/70 mb-2">Listed Properties</h3>
                {(agentProperties ?? []).length === 0 ? (
                  <p class="text-xs text-base-content/60 italic">No listed properties found for this agent.</p>
                ) : (
                  <div class="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                    {(agentProperties ?? []).map((prop) => (
                      <div
                        key={prop.id}
                        class="bg-base-100 rounded-md px-2.5 py-1.5 border border-base-300 text-sm leading-snug"
                        data-testid="listed-property-card"
                      >
                        {/* Address, ($price) and the Zillow source link flow
                            inline — no forced wraps, so the card stays one
                            compact line wherever the address length allows.
                            listed_price is dollars on the wire (LeadResponse
                            cents→dollars validator), same convention as
                            AgentDetailsModal. */}
                        <span class="font-semibold">📍 {prop.address}</span>
                        {prop.listed_price != null && prop.listed_price > 0 && (
                          <span class="text-base-content/70"> ({formatPrice(prop.listed_price)})</span>
                        )}
                        {prop.source_url && isHttpUrl(prop.source_url) && (
                          <a
                            href={prop.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open listing source in a new tab"
                            data-testid="listed-property-source-link"
                            class="inline-block ml-1.5 align-middle"
                          >
                            <Badge variant="accent" size="sm" className="gap-1">
                              Zillow ↗
                            </Badge>
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {showAssociatedProperties && !potentialContacts && (
              <section class="rounded-box border border-base-300 bg-base-200/40 p-3 text-left">
                <h3 class="text-sm font-semibold text-base-content/70 mb-2">Associated Properties</h3>
                {agentProperties!.length === 0 ? (
                  <p class="text-xs text-base-content/60 italic mb-2">No properties found for this agent.</p>
                ) : (
                  <div class="flex flex-col gap-1 mb-2 max-h-40 overflow-y-auto">
                    {agentProperties!.map((prop) => (
                      <label key={prop.id} class="cursor-pointer flex items-center gap-2 bg-base-100 rounded-md px-2.5 py-1.5 border border-transparent hover:border-primary transition-colors">
                        <input
                          type="radio"
                          name="selectedProperty"
                          class="radio radio-primary radio-xs"
                          checked={selectedPropertyId === prop.id}
                          onChange={() => onSelectProperty?.(prop.id)}
                        />
                        <span class="label-text font-medium text-sm">{prop.address}</span>
                      </label>
                    ))}
                  </div>
                )}
                <Button
                  variant="primary"
                  outline
                  size="xs"
                  onClick={() => setAddPropertyModalOpen?.(true)}
                >
                  + Add Pocket Listing
                </Button>
              </section>
            )}

            {!hideNotes && (
              <section class={`text-left ${!isAgentList && !showAssociatedProperties ? 'md:col-span-2' : ''}`}>
                <TextArea
                  className="bg-base-200 text-sm textarea-sm min-h-0"
                  rows={3}
                  placeholder="Notes during the call…"
                  value={notesDraft}
                  onInput={(e: any) => onNotesChange(e.target.value)}
                />
              </section>
            )}
          </div>

          {/* Compact qualification form for first-class buyer dialing (Task 1.1).
              Saves without losing call or queue state; the profile link opens
              in a new tab. */}
          {isBuyerEntity && buyerProfile && onSaveBuyerQualification && onVerifyBuyer && (
            <BuyerDialerQualificationPanel
              buyerId={currentLead.id}
              profile={buyerProfile}
              onSave={(updates) => onSaveBuyerQualification(currentLead.id, updates)}
              onVerify={(note) => onVerifyBuyer(currentLead.id, note)}
            />
          )}

          {isBuyerEntity && onCreateBuyBox && onDeactivateBuyBox && onReactivateBuyBox && (
            <BuyerDialerBuyBoxPanel
              buyBoxes={buyBoxes}
              loading={buyBoxesLoading}
              error={buyBoxesError}
              isSaving={isSavingBuyBox}
              actionError={buyBoxActionError}
              onClearActionError={onClearBuyBoxActionError || (() => {})}
              onCreate={onCreateBuyBox}
              onDeactivate={onDeactivateBuyBox}
              onReactivate={onReactivateBuyBox}
            />
          )}

          {autoOutcomeNotice && (
            <Alert variant="success" icon={false} className="text-sm font-semibold py-2" testId="auto-outcome-notice">
              {autoOutcomeNotice}
            </Alert>
          )}

          {outcomePending ? (
            <div data-testid="power-dialer-post-call">{postCallPanel}</div>
          ) : (
            <>
              {actionSuccessMessage && (
                <div class="flex flex-col gap-2">
                  <Alert variant="success" icon={false} className="text-sm font-semibold py-2">
                    {actionSuccessMessage}
                  </Alert>
                  <div class="flex flex-wrap gap-2">
                    <Button size="sm" onClick={onNextLead}>
                      Next Lead ➔
                    </Button>
                  </div>
                </div>
              )}
              <div class="flex flex-wrap gap-2">
                {showFollowUp && (
                  <Button
                    variant="warning"
                    outline
                    size="sm"
                    onClick={() => onOpenFollowUpModal(currentLead.id)}
                  >
                    Follow-up
                  </Button>
                )}
                {onCallAgain && !adHoc && (
                  <Button
                    variant="neutral"
                    outline
                    size="sm"
                    onClick={() => onCallAgain(currentLead.id)}
                    title="Move to the Call Again list for an employee re-dial."
                  >
                    Call Again
                  </Button>
                )}
                {isBuyerEntity && onSendBuyerToActiveDeals && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => onSendBuyerToActiveDeals(currentLead.id)}
                    disabled={isBuyerInActiveDeals}
                    title={
                      isBuyerInActiveDeals
                        ? 'This buyer relationship is already Active.'
                        : 'Set the buyer relationship to Active (does not qualify the buyer).'
                    }
                    data-testid="send-to-active-deals-btn"
                  >
                    {isBuyerInActiveDeals ? 'Relationship Active' : 'Set Relationship Active'}
                  </Button>
                )}
                {showOfferTools && !isBuyerList && onOpenOfferModal && (
                  <Button variant="success" size="sm" onClick={onOpenOfferModal}>
                    ⚡ Send Cash Offer
                  </Button>
                )}
                {showOfferTools && !isBuyerList && onRecordVerbalOffer && (
                  <Button
                    variant="success"
                    outline
                    size="sm"
                    onClick={() => onRecordVerbalOffer(isAgentList ? (selectedPropertyId || '') : currentLead.id)}
                    loading={!!isRecordingVerbalOffer}
                    disabled={verbalOfferDisabled}
                    title={isAgentList && !selectedPropertyId ? 'Select or add a property to record the verbal offer' : undefined}
                  >
                    {verbalOfferGiven ? '✓ Verbal Offer Given' : 'Verbal Offer Given'}
                  </Button>
                )}
                {isBuyerList ? (
                  onQualifyBuyer && (
                    <Button size="sm" onClick={() => onQualifyBuyer(currentLead.id)}>
                      Qualify to Buyer
                    </Button>
                  )
                ) : showOfferTools ? (
                  isAgentList ? (
                    <Button size="sm" onClick={() => onQualifyToLead?.()}>
                      Qualify to Lead
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => onDisposition(currentLead.id, 'Ingested')}>
                      Qualify to Lead
                    </Button>
                  )
                ) : null}
              </div>
            </>
          )}
        </CardBody>
      </Card>

      <Modal
        open={!!isAddPropertyModalOpen}
        onClose={() => setAddPropertyModalOpen?.(false)}
        title="Add Pocket Listing"
        className="text-left"
        actions={
          <>
            <Button variant="ghost" onClick={() => setAddPropertyModalOpen?.(false)}>
              Cancel
            </Button>
            <Button disabled={!newPropertyAddress} onClick={onAddPocketListing}>
              Create &amp; Select
            </Button>
          </>
        }
      >
        <FormField label="Property Address" className="mb-4">
          <TextInput
            type="text"
            placeholder="123 Main St, Nashville, TN"
            value={newPropertyAddress}
            onInput={(e: any) => setNewPropertyAddress?.(e.target.value)}
            autoFocus
          />
        </FormField>
      </Modal>
    </div>
  );
}
