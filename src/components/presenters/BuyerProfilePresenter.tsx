/**
 * frontend/src/components/presenters/BuyerProfilePresenter.tsx
 *
 * Dedicated buyer profile page presenter (/buyers/:id, Task 1.1). Organized
 * into Overview, Investment criteria, Buy boxes, Contact information, Activity
 * timeline, Follow-ups, Source intelligence and Notes. Pure props-only UI: all
 * state and API interaction comes from hooks/useBuyerProfile.ts via
 * BuyerProfileContainer. Buy boxes (Task 1.2) are managed in their own tab by
 * BuyerProfileBuyBoxes.
 *
 * Vendor-derived intelligence is displayed in the Source intelligence tab with
 * explicit unverified framing and never shown as confirmed relationship data.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  FormField,
  LoadingBlock,
  Modal,
  PageHeader,
  SelectInput,
  TextArea,
  TextInput,
  type BadgeVariant,
} from '../ui';
import { FollowUpModal } from './FollowUpModal';
import { BuyerProfileBuyBoxes } from './BuyerProfileBuyBoxes';
import {
  BuyerQualificationForm,
  buyerQualificationDraftFromBuyer,
  buyerQualificationDraftToPayload,
  type BuyerQualificationDraft,
} from './BuyerQualificationForm';
import { formatBuyerMarket, formatDateTime, formatPrice } from '../../lib/format';
import {
  US_STATES,
  isLegacyMarketProvenance,
  marketProvenanceLabel,
} from '../../lib/geography';
import {
  buyerAvailabilityBadgeVariant,
  buyerClosingTimeframeLabel,
  buyerCommunicationMethodLabel,
  buyerFundingMethodLabel,
  buyerInvestmentStrategyLabel,
  buyerProofOfFundsLabel,
  buyerProviderLabel,
  buyerPurchaseFrequencyLabel,
  buyerPurchasingAvailability,
  buyerPurchasingAvailabilityLabel,
  buyerQualificationStatus,
  buyerQualificationStatusBadgeVariant,
  buyerQualificationStatusLabel,
  buyerSourceLabel,
} from '../../hooks/useBuyers';
import type { UseBuyerProfileResult } from '../../hooks/useBuyerProfile';
import type {
  Buyer,
  BuyerPayload,
  BuyerQualificationHistoryEntry,
  BuyerRepresentative,
  EventStatus,
} from '../../lib/types';
import type { CallLog, EventRecord, OrgOperator } from '../../api/client';

const PROFILE_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'criteria', label: 'Investment criteria' },
  { id: 'buyboxes', label: 'Buy boxes' },
  { id: 'contact', label: 'Contact information' },
  { id: 'timeline', label: 'Activity timeline' },
  { id: 'followups', label: 'Follow-ups' },
  { id: 'intelligence', label: 'Source intelligence' },
  { id: 'notes', label: 'Notes' },
] as const;

type ProfileTab = (typeof PROFILE_TABS)[number]['id'];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

function formatDateOnly(value?: string | null): string {
  if (!value) return 'Unknown';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON — use the raw message.
  }
  return err.message;
}

// ─────────────────────────────────────────────────────────────────────────────
// Profile edit modal (all relationship + qualification fields)
// ─────────────────────────────────────────────────────────────────────────────

interface BuyerProfileEditModalProps {
  open: boolean;
  buyer: Buyer;
  representatives: BuyerRepresentative[];
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (updates: Partial<BuyerPayload>) => Promise<Buyer>;
}

function BuyerProfileEditModal({
  open,
  buyer,
  representatives,
  saving,
  error,
  onClose,
  onSave,
}: BuyerProfileEditModalProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [buyerType, setBuyerType] = useState<'buyer' | 'developer'>('buyer');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [mailingAddress, setMailingAddress] = useState('');
  const [mailingCity, setMailingCity] = useState('');
  const [mailingState, setMailingState] = useState('');
  const [mailingZip, setMailingZip] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [decisionMaker, setDecisionMaker] = useState('');
  const [preferredComm, setPreferredComm] = useState('');
  const [representativeId, setRepresentativeId] = useState('');
  const [notes, setNotes] = useState('');
  const [qualification, setQualification] = useState<BuyerQualificationDraft>(
    buyerQualificationDraftFromBuyer(buyer),
  );
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFullName(buyer.full_name || '');
    setPhone(buyer.phone || '');
    setEmail(buyer.email || '');
    setBuyerType(buyer.buyer_type === 'developer' ? 'developer' : 'buyer');
    setFacebookUrl(buyer.facebook_url || '');
    setMailingAddress(buyer.mailing_address || '');
    setMailingCity(buyer.mailing_city || '');
    setMailingState(buyer.mailing_state || '');
    setMailingZip(buyer.mailing_zip || '');
    setCompanyName(buyer.company_name || '');
    setDecisionMaker(buyer.primary_decision_maker || '');
    setPreferredComm(buyer.preferred_communication_method || '');
    setRepresentativeId(buyer.assigned_representative_id || '');
    setNotes(buyer.notes || '');
    setQualification(buyerQualificationDraftFromBuyer(buyer));
    setFormError(null);
  }, [open, buyer]);

  const handleSave = async () => {
    if (saving) return;
    if (!fullName.trim() || !phone.trim()) {
      setFormError('Name and phone are required.');
      return;
    }
    const cleanedEmail = email.trim().toLowerCase();
    if (cleanedEmail && !EMAIL_PATTERN.test(cleanedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    setFormError(null);
    const updates: Partial<BuyerPayload> = {
      full_name: fullName.trim(),
      phone: phone.trim(),
      email: cleanedEmail || null,
      buyer_type: buyerType,
      facebook_url: facebookUrl.trim() || null,
      mailing_address: mailingAddress.trim() || null,
      mailing_city: mailingCity.trim() || null,
      mailing_state: mailingState.trim() || null,
      mailing_zip: mailingZip.trim() || null,
      company_name: companyName.trim() || null,
      primary_decision_maker: decisionMaker.trim() || null,
      preferred_communication_method:
        (preferredComm as Buyer['preferred_communication_method']) || null,
      assigned_representative_id: representativeId || null,
      notes: notes.trim() || null,
      ...buyerQualificationDraftToPayload(qualification, true),
    };
    try {
      await onSave(updates);
      onClose();
    } catch (err) {
      setFormError(getErrorMessage(err, 'Failed to save the investor profile.'));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="3xl"
      lockClose={saving}
      testId="buyer-profile-edit-modal"
      title="Edit investor profile"
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSave}
            loading={saving}
            data-testid="buyer-profile-edit-save"
          >
            Save profile
          </Button>
        </>
      }
    >
      <div class="space-y-4 text-left">
        <section>
          <h4 class="font-semibold text-sm uppercase tracking-wider text-base-content/60 mb-2">
            Identity &amp; contact
          </h4>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
            <FormField label="Full name">
              <TextInput
                type="text"
                value={fullName}
                onInput={(e: any) => setFullName(e.currentTarget.value)}
                data-testid="buyer-profile-edit-name"
              />
            </FormField>
            <FormField label="Phone">
              <TextInput
                type="tel"
                value={phone}
                onInput={(e: any) => setPhone(e.currentTarget.value)}
                data-testid="buyer-profile-edit-phone"
              />
            </FormField>
            <FormField label="Email">
              <TextInput
                type="email"
                value={email}
                onInput={(e: any) => setEmail(e.currentTarget.value)}
                data-testid="buyer-profile-edit-email"
              />
            </FormField>
            <FormField label="Buyer type">
              <SelectInput
                value={buyerType}
                onChange={(e: any) =>
                  setBuyerType(e.currentTarget.value as 'buyer' | 'developer')
                }
                data-testid="buyer-profile-edit-type"
              >
                <option value="buyer">Buyer</option>
                <option value="developer">Developer</option>
              </SelectInput>
            </FormField>
            <FormField label="Company or LLC name">
              <TextInput
                type="text"
                value={companyName}
                onInput={(e: any) => setCompanyName(e.currentTarget.value)}
                data-testid="buyer-profile-edit-company"
              />
            </FormField>
            <FormField label="Primary decision-maker">
              <TextInput
                type="text"
                value={decisionMaker}
                onInput={(e: any) => setDecisionMaker(e.currentTarget.value)}
                data-testid="buyer-profile-edit-decision-maker"
              />
            </FormField>
            <FormField label="Preferred communication method">
              <SelectInput
                value={preferredComm}
                onChange={(e: any) => setPreferredComm(e.currentTarget.value)}
                data-testid="buyer-profile-edit-preferred-comm"
              >
                <option value="">Unknown</option>
                <option value="phone">Phone</option>
                <option value="sms">SMS / text</option>
                <option value="email">Email</option>
                <option value="mail">Mail</option>
                <option value="other">Other</option>
              </SelectInput>
            </FormField>
            <FormField label="Assigned relationship representative">
              <SelectInput
                value={representativeId}
                onChange={(e: any) => setRepresentativeId(e.currentTarget.value)}
                data-testid="buyer-profile-edit-representative"
              >
                <option value="">Unassigned</option>
                {representatives.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.display_name}
                  </option>
                ))}
              </SelectInput>
            </FormField>
          </div>
        </section>

        <section>
          <h4 class="font-semibold text-sm uppercase tracking-wider text-base-content/60 mb-2">
            Qualification &amp; investment capacity
          </h4>
          <BuyerQualificationForm
            draft={qualification}
            onChange={(patch) => setQualification((prev) => ({ ...prev, ...patch }))}
            disabled={saving}
            idPrefix="buyer-profile-edit-qualification"
          />
        </section>

        <section>
          <h4 class="font-semibold text-sm uppercase tracking-wider text-base-content/60 mb-2">
            Mailing address &amp; links
          </h4>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
            <FormField label="Mailing address">
              <TextInput
                type="text"
                value={mailingAddress}
                onInput={(e: any) => setMailingAddress(e.currentTarget.value)}
                data-testid="buyer-profile-edit-mailing-address"
              />
            </FormField>
            <FormField label="Mailing city">
              <TextInput
                type="text"
                value={mailingCity}
                onInput={(e: any) => setMailingCity(e.currentTarget.value)}
                data-testid="buyer-profile-edit-mailing-city"
              />
            </FormField>
            <FormField label="Mailing state">
              <SelectInput
                value={mailingState}
                onChange={(e: any) => setMailingState(e.currentTarget.value)}
                data-testid="buyer-profile-edit-mailing-state"
              >
                <option value="">State</option>
                {US_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </SelectInput>
            </FormField>
            <FormField label="Mailing ZIP">
              <TextInput
                type="text"
                value={mailingZip}
                onInput={(e: any) => setMailingZip(e.currentTarget.value)}
                data-testid="buyer-profile-edit-mailing-zip"
              />
            </FormField>
            <FormField label="Facebook profile URL" className="sm:col-span-2">
              <TextInput
                type="url"
                value={facebookUrl}
                onInput={(e: any) => setFacebookUrl(e.currentTarget.value)}
                placeholder="https://facebook.com/..."
                data-testid="buyer-profile-edit-facebook"
              />
            </FormField>
          </div>
        </section>

        <section>
          <h4 class="font-semibold text-sm uppercase tracking-wider text-base-content/60 mb-2">
            Relationship notes
          </h4>
          <FormField label="Notes">
            <TextArea
              rows={3}
              value={notes}
              onInput={(e: any) => setNotes(e.currentTarget.value)}
              data-testid="buyer-profile-edit-notes"
            />
          </FormField>
        </section>

        {(formError || error) && (
          <Alert variant="error" className="text-sm">
            {formError || error}
          </Alert>
        )}
      </div>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Explicit verification modal
// ─────────────────────────────────────────────────────────────────────────────

interface VerifyInvestorModalProps {
  open: boolean;
  buyer: Buyer;
  verifying: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (note?: string) => Promise<void>;
}

function VerifyInvestorModal({
  open,
  buyer,
  verifying,
  error,
  onClose,
  onConfirm,
}: VerifyInvestorModalProps) {
  const [note, setNote] = useState('');

  useEffect(() => {
    if (open) setNote('');
  }, [open]);

  const handleConfirm = async () => {
    await onConfirm(note);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="lg"
      lockClose={verifying}
      testId="buyer-verify-modal"
      title="Verify investor"
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={verifying}>
            Cancel
          </Button>
          <Button
            variant="success"
            size="sm"
            onClick={handleConfirm}
            loading={verifying}
            data-testid="buyer-verify-confirm"
          >
            Confirm verification
          </Button>
        </>
      }
    >
      <div class="text-left space-y-3">
        <Alert variant="warning" className="text-sm">
          This is an explicit authorized action. It marks{' '}
          <strong>{buyer.full_name}</strong> as <strong>Verified</strong> and
          records proof-of-funds verification with your operator identity in the
          auditable qualification history.
        </Alert>
        <p class="text-sm text-base-content/70">
          Vendor-imported observations never establish verified status. Only
          confirm after reviewing the investor's proof of funds.
        </p>
        <FormField label="Verification note (optional)">
          <TextArea
            rows={3}
            value={note}
            onInput={(e: any) => setNote(e.currentTarget.value)}
            placeholder="e.g. POF letter received 2026-12-21"
            data-testid="buyer-verify-note"
          />
        </FormField>
        {error && (
          <Alert variant="error" className="text-sm" testId="buyer-verify-error">
            {error}
          </Alert>
        )}
      </div>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Activity timeline
// ─────────────────────────────────────────────────────────────────────────────

interface TimelineEntry {
  id: string;
  timestamp: string;
  kind: 'qualification' | 'verification' | 'profile' | 'call' | 'followup' | 'created';
  title: string;
  detail?: string;
  actor?: string;
}

function timelineKindBadge(kind: TimelineEntry['kind']): BadgeVariant {
  switch (kind) {
    case 'verification': return 'success';
    case 'qualification': return 'primary';
    case 'call': return 'info';
    case 'followup': return 'warning';
    default: return 'neutral';
  }
}

function timelineKindLabel(kind: TimelineEntry['kind']): string {
  switch (kind) {
    case 'verification': return 'Verification';
    case 'qualification': return 'Qualification';
    case 'call': return 'Call';
    case 'followup': return 'Follow-up';
    default: return 'Profile';
  }
}

function buildTimeline(
  buyer: Buyer,
  history: BuyerQualificationHistoryEntry[],
  callLogs: CallLog[],
  events: EventRecord[],
): TimelineEntry[] {
  const entries: TimelineEntry[] = [];

  for (const entry of history) {
    const isVerification = entry.action === 'verification_recorded';
    const isQualification = entry.action === 'qualification_updated';
    entries.push({
      id: `history-${entry.id}`,
      timestamp: entry.created_at,
      kind: isVerification ? 'verification' : isQualification ? 'qualification' : 'profile',
      title: isVerification
        ? 'Investor verified'
        : isQualification
          ? 'Qualification updated'
          : 'Profile updated',
      detail: [entry.summary, entry.note].filter(Boolean).join(' — '),
      actor: entry.actor_display_name || entry.actor_username || undefined,
    });
  }

  for (const log of callLogs) {
    const direction = (log.direction || 'call').toLowerCase();
    const duration = log.duration ? ` · ${log.duration}s` : '';
    entries.push({
      id: `call-${log.id}`,
      timestamp: log.created_at,
      kind: 'call',
      title: `${direction === 'inbound' ? 'Inbound' : 'Outbound'} call${duration}`,
      detail: log.disposition || 'No disposition recorded',
    });
  }

  for (const ev of events) {
    const status = ev.status ?? 'Pending';
    entries.push({
      id: `event-${ev.id}`,
      timestamp: ev.created_at || ev.event_time,
      kind: 'followup',
      title: `Follow-up ${status.toLowerCase()} — ${formatDateTime(ev.event_time)}`,
      detail: ev.notes || undefined,
    });
  }

  if (buyer.created_at) {
    entries.push({
      id: `created-${buyer.id}`,
      timestamp: buyer.created_at,
      kind: 'created',
      title: 'Buyer record created',
      detail: `Source: ${buyerSourceLabel(buyer.source)}`,
    });
  }

  return entries.sort((a, b) => {
    const at = new Date(a.timestamp).getTime();
    const bt = new Date(b.timestamp).getTime();
    if (Number.isNaN(at) && Number.isNaN(bt)) return 0;
    if (Number.isNaN(at)) return 1;
    if (Number.isNaN(bt)) return -1;
    return bt - at;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Profile presenter
// ─────────────────────────────────────────────────────────────────────────────

export type BuyerProfilePresenterProps = UseBuyerProfileResult & {
  /** Organization operators for the follow-up assignee picker (optional). */
  orgOperators?: OrgOperator[];
  /** Viewing operator id — default assignee for new follow-ups. */
  currentOperatorId?: string | null;
};

export function BuyerProfilePresenter(props: BuyerProfilePresenterProps) {
  const {
    orgOperators = [],
    currentOperatorId = null,
    buyerId,
    buyer,
    buyerLoading,
    buyerError,
    history,
    historyLoading,
    events,
    eventsLoading,
    eventsError,
    callLogs,
    callLogsLoading,
    representatives,
    buyBoxes,
    buyBoxesLoading,
    buyBoxesError,
    buyBoxHistory,
    buyBoxHistoryLoading,
    marketAttribution,
    marketAttributionLoading,
    isSavingBuyBox,
    buyBoxActionError,
    clearBuyBoxActionError,
    createBuyBox,
    updateBuyBox,
    duplicateBuyBox,
    deactivateBuyBox,
    reactivateBuyBox,
    archiveBuyBox,
    isSavingProfile,
    profileError,
    clearProfileError,
    saveProfile,
    isVerifying,
    verifyError,
    clearVerifyError,
    verifyBuyer,
    actionNotice,
    clearActionNotice,
    isFollowUpModalOpen,
    followUpTargetId,
    followUpEditingEvent,
    followUpInitialDate,
    followUpInitialTime,
    followUpInitialNotes,
    followUpError,
    openScheduleFollowUp,
    openRescheduleFollowUp,
    closeFollowUpModal,
    scheduleFollowUp,
    setFollowUpStatus,
    deleteFollowUp,
    stopRecurringFollowUp,
  } = props;

  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isVerifyOpen, setIsVerifyOpen] = useState(false);

  const timeline = useMemo(
    () => (buyer ? buildTimeline(buyer, history, callLogs, events) : []),
    [buyer, history, callLogs, events],
  );

  if (buyerLoading) {
    return (
      <div class="p-4 max-w-7xl mx-auto" data-testid="buyer-profile-page">
        <Link href="/buyers" class="btn btn-ghost btn-sm mb-2">← Back to Buyers</Link>
        <LoadingBlock height="h-64" testId="buyer-profile-loading" />
      </div>
    );
  }

  if (buyerError || !buyer) {
    return (
      <div class="p-4 max-w-7xl mx-auto space-y-3" data-testid="buyer-profile-page">
        <Link href="/buyers" class="btn btn-ghost btn-sm">← Back to Buyers</Link>
        <Alert variant="error" testId="buyer-profile-error">
          {buyerError || 'Buyer not found.'}
        </Alert>
      </div>
    );
  }

  const qStatus = buyerQualificationStatus(buyer);
  const availability = buyerPurchasingAvailability(buyer);
  const isVerified = qStatus === 'verified';
  const facebookUrl =
    buyer.facebook_url && isHttpUrl(buyer.facebook_url) ? buyer.facebook_url : null;
  const strategies = buyer.investment_strategies ?? [];
  const fundingMethods = buyer.funding_methods ?? [];
  const qualificationNotes = buyer.qualification_notes;
  const statusReason = buyer.status_reason;
  const repName = buyer.assigned_representative_name || buyer.owner_name;

  const handleOpenVerify = () => {
    clearVerifyError();
    setIsVerifyOpen(true);
  };

  const handleConfirmVerify = async (note?: string) => {
    await verifyBuyer(note);
    setIsVerifyOpen(false);
  };

  return (
    <div class="p-4 max-w-7xl mx-auto space-y-4" data-testid="buyer-profile-page">
      <Link href="/buyers" class="btn btn-ghost btn-sm" data-testid="buyer-profile-back-link">
        ← Back to Buyers
      </Link>

      <PageHeader
        title={buyer.full_name}
        subtitle={[
          buyer.company_name,
          buyerSourceLabel(buyer.source),
          `Buyer ID ${buyer.id}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <Button
              variant="primary"
              outline
              size="sm"
              onClick={() => {
                clearProfileError();
                setIsEditOpen(true);
              }}
              data-testid="buyer-profile-edit-button"
            >
              Edit profile
            </Button>
            <Button
              variant={isVerified ? 'neutral' : 'success'}
              size="sm"
              onClick={handleOpenVerify}
              loading={isVerifying}
              data-testid="buyer-profile-verify-button"
            >
              {isVerified ? 'Re-verify investor' : 'Verify investor'}
            </Button>
          </>
        }
      />

      <div class="flex flex-wrap items-center gap-2" data-testid="buyer-profile-badges">
        <Badge
          variant={buyerQualificationStatusBadgeVariant(qStatus)}
          data-testid="buyer-profile-qualification-badge"
        >
          {buyerQualificationStatusLabel(qStatus)}
        </Badge>
        <Badge
          variant={buyerAvailabilityBadgeVariant(availability)}
          data-testid="buyer-profile-availability-badge"
        >
          {buyerPurchasingAvailabilityLabel(availability)}
        </Badge>
        <Badge
          variant={buyer.proof_of_funds_status === 'verified' ? 'success' : 'neutral'}
          data-testid="buyer-profile-pof-badge"
        >
          Proof of funds: {buyerProofOfFundsLabel(buyer.proof_of_funds_status)}
        </Badge>
        <Badge variant="neutral" data-testid="buyer-profile-representative-badge">
          Rep: {repName || 'Unassigned'}
        </Badge>
      </div>

      {actionNotice && (
        <Alert
          variant="success"
          className="text-sm"
          testId="buyer-profile-action-notice"
        >
          {actionNotice}
          <button
            type="button"
            class="btn btn-ghost btn-xs ml-2"
            onClick={clearActionNotice}
            aria-label="Dismiss notice"
          >
            ✕
          </button>
        </Alert>
      )}
      {profileError && (
        <Alert variant="error" className="text-sm" testId="buyer-profile-save-error">
          {profileError}
        </Alert>
      )}
      {verifyError && (
        <Alert variant="error" className="text-sm" testId="buyer-profile-verify-error">
          {verifyError}
        </Alert>
      )}

      <div class="tabs tabs-boxed" role="tablist" aria-label="Buyer profile sections">
        {PROFILE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            class={`tab ${activeTab === tab.id ? 'tab-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            data-testid={`buyer-profile-tab-${tab.id}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Overview ─────────────────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div class="space-y-4" data-testid="buyer-profile-section-overview">
          <Card>
            <CardBody>
              <h3 class="font-semibold mb-3">Relationship summary</h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-sm">
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Qualification</span>
                  <p class="font-medium" data-testid="buyer-overview-qualification">
                    {buyerQualificationStatusLabel(qStatus)}
                  </p>
                </div>
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Purchasing availability</span>
                  <p class="font-medium" data-testid="buyer-overview-availability">
                    {buyerPurchasingAvailabilityLabel(availability)}
                  </p>
                </div>
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Proof of funds</span>
                  <p class="font-medium">
                    {buyerProofOfFundsLabel(buyer.proof_of_funds_status)}
                    {buyer.proof_of_funds_verified_at
                      ? ` · ${formatDateOnly(buyer.proof_of_funds_verified_at)}`
                      : ''}
                  </p>
                </div>
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Company / LLC</span>
                  <p class="font-medium" data-testid="buyer-overview-company">
                    {buyer.company_name || 'Unknown'}
                  </p>
                </div>
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Primary decision-maker</span>
                  <p class="font-medium">{buyer.primary_decision_maker || 'Unknown'}</p>
                </div>
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Relationship representative</span>
                  <p class="font-medium" data-testid="buyer-overview-representative">
                    {repName || 'Unassigned'}
                  </p>
                </div>
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Last qualification date</span>
                  <p class="font-medium" data-testid="buyer-overview-last-qualified">
                    {formatDateOnly(buyer.last_qualification_date)}
                  </p>
                </div>
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Last confirmed acquisition</span>
                  <p class="font-medium">
                    {formatDateOnly(buyer.last_confirmed_acquisition_date)}
                  </p>
                </div>
                <div>
                  <span class="text-xs text-base-content/60 uppercase tracking-wider">Expected capital availability</span>
                  <p class="font-medium">
                    {formatDateOnly(buyer.expected_capital_availability_date)}
                  </p>
                </div>
              </div>
              {(statusReason || qualificationNotes) && (
                <div class="mt-4 space-y-1 text-sm">
                  {statusReason && (
                    <p data-testid="buyer-overview-status-reason">
                      <span class="text-base-content/60">Disqualification / pause reason:</span>{' '}
                      <span class="font-medium">{statusReason}</span>
                    </p>
                  )}
                  {qualificationNotes && (
                    <p class="whitespace-pre-wrap break-words" data-testid="buyer-overview-qualification-notes">
                      <span class="text-base-content/60">Qualification notes:</span>{' '}
                      {qualificationNotes}
                    </p>
                  )}
                </div>
              )}
            </CardBody>
          </Card>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardBody>
                <h3 class="font-semibold mb-2">Investment snapshot</h3>
                <div class="flex flex-wrap gap-1 mb-2" data-testid="buyer-overview-strategies">
                  {strategies.length === 0 ? (
                    <span class="text-sm text-base-content/50 italic">Strategies unknown</span>
                  ) : (
                    strategies.map((strategy) => (
                      <Badge key={strategy} variant="primary" size="sm">
                        {buyerInvestmentStrategyLabel(strategy)}
                      </Badge>
                    ))
                  )}
                </div>
                <div class="flex flex-wrap gap-1">
                  {fundingMethods.length === 0 ? (
                    <span class="text-sm text-base-content/50 italic">Funding methods unknown</span>
                  ) : (
                    fundingMethods.map((method) => (
                      <Badge key={method} variant="info" size="sm">
                        {buyerFundingMethodLabel(method)}
                      </Badge>
                    ))
                  )}
                </div>
                <p class="text-sm text-base-content/70 mt-3">
                  Closing timeframe: {buyerClosingTimeframeLabel(buyer.typical_closing_timeframe)}
                  {' · '}Purchase frequency: {buyerPurchaseFrequencyLabel(buyer.purchase_frequency)}
                </p>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
                <h3 class="font-semibold mb-2">Dialer &amp; engagement</h3>
                <div class="grid grid-cols-2 gap-2 text-sm">
                  <p>Queue list: <span class="font-medium">{buyer.list_id || '—'}</span></p>
                  <p>Calls: <span class="font-medium">{buyer.call_count ?? 0}</span></p>
                  <p>Answered: <span class="font-medium">{buyer.answered_count ?? 0}</span></p>
                  <p>No answer: <span class="font-medium">{buyer.no_answer_count ?? 0}</span></p>
                  <p class="col-span-2">
                    Last contacted:{' '}
                    <span class="font-medium">
                      {buyer.last_contacted_at ? formatDateTime(buyer.last_contacted_at) : 'Never'}
                    </span>
                  </p>
                </div>
                <p class="text-xs text-base-content/50 mt-2">
                  Dialer queue membership is independent of qualification and purchasing availability.
                </p>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {/* ── Investment criteria ──────────────────────────────────────────── */}
      {activeTab === 'criteria' && (
        <Card testId="buyer-profile-section-criteria">
          <CardBody class="space-y-4">
            <h3 class="font-semibold">Investment criteria</h3>
            <div>
              <h4 class="text-xs uppercase tracking-wider text-base-content/60 mb-1">
                Investment strategies
              </h4>
              {strategies.length === 0 ? (
                <p class="text-sm text-base-content/50 italic" data-testid="buyer-criteria-strategies-unknown">
                  Unknown — no confirmed investment strategy yet.
                </p>
              ) : (
                <div class="flex flex-wrap gap-1" data-testid="buyer-criteria-strategies">
                  {strategies.map((strategy) => (
                    <Badge key={strategy} variant="primary" size="sm">
                      {buyerInvestmentStrategyLabel(strategy)}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 class="text-xs uppercase tracking-wider text-base-content/60 mb-1">
                Funding methods
              </h4>
              {fundingMethods.length === 0 ? (
                <p class="text-sm text-base-content/50 italic" data-testid="buyer-criteria-funding-unknown">
                  Unknown — no confirmed funding method yet.
                </p>
              ) : (
                <div class="flex flex-wrap gap-1" data-testid="buyer-criteria-funding">
                  {fundingMethods.map((method) => (
                    <Badge key={method} variant="info" size="sm">
                      {buyerFundingMethodLabel(method)}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Typical closing timeframe</span>
                <p class="font-medium">{buyerClosingTimeframeLabel(buyer.typical_closing_timeframe)}</p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Purchase frequency</span>
                <p class="font-medium">{buyerPurchaseFrequencyLabel(buyer.purchase_frequency)}</p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Expected capital availability</span>
                <p class="font-medium">
                  {formatDateOnly(buyer.expected_capital_availability_date)}
                </p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Last confirmed acquisition</span>
                <p class="font-medium">
                  {formatDateOnly(buyer.last_confirmed_acquisition_date)}
                </p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Last qualification date</span>
                <p class="font-medium">{formatDateOnly(buyer.last_qualification_date)}</p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Proof of funds</span>
                <p class="font-medium">
                  {buyerProofOfFundsLabel(buyer.proof_of_funds_status)}
                  {buyer.proof_of_funds_verified_at
                    ? ` (${formatDateOnly(buyer.proof_of_funds_verified_at)})`
                    : ''}
                </p>
              </div>
            </div>
            <div class="border-t border-base-300 pt-3">
              <h4 class="text-xs uppercase tracking-wider text-base-content/60 mb-1">
                Confirmed investment markets
              </h4>
              {buyer.is_nationwide ? (
                <Badge variant="warning" size="sm">Nationwide</Badge>
              ) : buyer.markets.length === 0 ? (
                <p class="text-sm text-base-content/50 italic">
                  Unclassified — no confirmed investment markets.
                </p>
              ) : (
                <div class="flex flex-wrap gap-1">
                  {buyer.markets.map((market) => (
                    <Badge
                      key={market.id}
                      variant={isLegacyMarketProvenance(market.provenance) ? 'warning' : 'info'}
                      size="sm"
                      title={`Attribution: ${marketProvenanceLabel(market.provenance)}`}
                    >
                      {formatBuyerMarket(market)}
                      <span class="opacity-70 ml-1">
                        ({marketProvenanceLabel(market.provenance)})
                      </span>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            {((buyer.observed_markets && buyer.observed_markets.length > 0) ||
              (buyer.market_observations && buyer.market_observations.length > 0)) && (
              <div data-testid="buyer-profile-observed-markets">
                <h4 class="text-xs uppercase tracking-wider text-base-content/60 mb-1">
                  Historically observed markets
                </h4>
                <div class="flex flex-wrap gap-1">
                  {(buyer.observed_markets && buyer.observed_markets.length > 0
                    ? buyer.observed_markets
                    : (buyer.market_observations ?? []).map((obs) => ({
                        city: obs.city,
                        state: obs.state,
                      }))
                  ).map((obs, index) => (
                    <Badge key={`${obs.state}-${obs.city ?? ''}-${index}`} variant="neutral" size="sm">
                      {formatBuyerMarket(obs)}
                    </Badge>
                  ))}
                </div>
                <p class="text-xs text-base-content/50 mt-1">
                  Transaction evidence only — not confirmed preferences.
                </p>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* ── Contact information ──────────────────────────────────────────── */}
      {activeTab === 'contact' && (
        <Card testId="buyer-profile-section-contact">
          <CardBody>
            <h3 class="font-semibold mb-3">Contact information</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Phone</span>
                <p class="font-medium" data-testid="buyer-contact-phone">{buyer.phone || '—'}</p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Email</span>
                <p class="font-medium break-words" data-testid="buyer-contact-email">
                  {buyer.email || '—'}
                </p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Preferred communication</span>
                <p class="font-medium">
                  {buyerCommunicationMethodLabel(buyer.preferred_communication_method)}
                </p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Assigned relationship rep</span>
                <p class="font-medium">{repName || 'Unassigned'}</p>
              </div>
              <div class="sm:col-span-2">
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Mailing address</span>
                <p class="font-medium" data-testid="buyer-contact-mailing-address">
                  {[
                    buyer.mailing_address,
                    [buyer.mailing_city, buyer.mailing_state].filter(Boolean).join(', '),
                    buyer.mailing_zip,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Unknown'}
                </p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Source</span>
                <p class="font-medium">{buyerSourceLabel(buyer.source)}</p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Buyer type</span>
                <p class="font-medium">
                  {buyer.buyer_type === 'developer' ? 'Developer' : 'Buyer'}
                </p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Reach</span>
                <p class="font-medium">
                  {buyer.is_nationwide ? 'Nationwide' : 'Selected markets'}
                </p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Facebook</span>
                {facebookUrl ? (
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="link link-info"
                  >
                    View profile ↗
                  </a>
                ) : (
                  <p class="font-medium">—</p>
                )}
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Added</span>
                <p class="font-medium">{formatDateTime(buyer.created_at)}</p>
              </div>
              <div>
                <span class="text-xs text-base-content/60 uppercase tracking-wider">Updated</span>
                <p class="font-medium">{formatDateTime(buyer.updated_at)}</p>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {/* ── Activity timeline ────────────────────────────────────────────── */}
      {activeTab === 'timeline' && (
        <Card testId="buyer-profile-section-timeline">
          <CardBody>
            <h3 class="font-semibold mb-1">Activity timeline</h3>
            <p class="text-xs text-base-content/50 mb-3">
              Qualification changes, verifications, calls and follow-ups in reverse chronological order.
            </p>
            {(historyLoading || callLogsLoading || eventsLoading) && timeline.length === 0 ? (
              <LoadingBlock height="h-32" size="sm" />
            ) : timeline.length === 0 ? (
              <EmptyState testId="buyer-timeline-empty">No activity recorded yet.</EmptyState>
            ) : (
              <ol class="space-y-2" data-testid="buyer-timeline-list">
                {timeline.map((item) => (
                  <li
                    key={item.id}
                    class="rounded-box border border-base-300 p-3"
                    data-testid="buyer-timeline-item"
                    data-timeline-kind={item.kind}
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <Badge variant={timelineKindBadge(item.kind)} size="sm">
                          {timelineKindLabel(item.kind)}
                        </Badge>
                        <span class="font-medium text-sm">{item.title}</span>
                      </div>
                      <span class="text-xs text-base-content/50">
                        {formatDateTime(item.timestamp)}
                      </span>
                    </div>
                    {item.detail && (
                      <p class="text-sm text-base-content/80 mt-1 whitespace-pre-wrap break-words">
                        {item.detail}
                      </p>
                    )}
                    {item.actor && (
                      <p class="text-xs text-base-content/50 mt-1">By {item.actor}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      )}

      {/* ── Follow-ups ───────────────────────────────────────────────────── */}
      {activeTab === 'followups' && (
        <Card testId="buyer-profile-section-followups">
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 class="font-semibold">Follow-ups</h3>
              <Button
                variant="warning"
                size="sm"
                outline
                data-testid="buyer-profile-schedule-followup"
                onClick={openScheduleFollowUp}
              >
                + Schedule Follow-up
              </Button>
            </div>
            {(followUpError || eventsError) && (
              <Alert variant="error" className="text-sm py-2 mb-2">
                {followUpError || eventsError}
              </Alert>
            )}
            {eventsLoading ? (
              <LoadingBlock height="h-24" size="sm" />
            ) : events.length === 0 ? (
              <EmptyState testId="buyer-profile-followups-empty">
                No follow-ups scheduled.
              </EmptyState>
            ) : (
              <div class="space-y-2" data-testid="buyer-profile-followups-list">
                {events.map((ev) => {
                  const status = ev.status ?? 'Pending';
                  const isCompleted = status === 'Completed';
                  const isCanceled = status === 'Canceled';
                  return (
                    <div
                      key={ev.id}
                      class={`rounded-box border border-base-300 p-3 ${
                        isCompleted ? 'bg-base-200/50' : ''
                      } ${isCanceled ? 'opacity-70' : ''}`}
                      data-testid={`buyer-profile-followup-${ev.id}`}
                    >
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-sm font-medium">{formatDateTime(ev.event_time)}</span>
                        <div class="flex items-center gap-1">
                          <Badge
                            variant={isCompleted ? 'success' : isCanceled ? 'error' : 'warning'}
                            size="sm"
                          >
                            {status}
                          </Badge>
                          {ev.recurrence_id != null && (
                            <Badge variant="info" size="sm">
                              {ev.recurrence_canceled_at != null ? 'Series canceled' : 'Recurring'}
                            </Badge>
                          )}
                        </div>
                      </div>
                      {ev.notes && (
                        <p class="text-sm italic mt-1 whitespace-pre-wrap break-words">
                          {ev.notes}
                        </p>
                      )}
                      <div class="flex flex-wrap gap-2 mt-2">
                        {!isCompleted && !isCanceled && (
                          <>
                            <Button
                              variant="success"
                              size="xs"
                              outline
                              onClick={() => setFollowUpStatus(ev.id, 'Completed' as EventStatus)}
                              data-testid={`buyer-profile-followup-complete-${ev.id}`}
                            >
                              ✓ Complete
                            </Button>
                            <Button
                              variant="warning"
                              size="xs"
                              outline
                              onClick={() => setFollowUpStatus(ev.id, 'Canceled' as EventStatus)}
                              data-testid={`buyer-profile-followup-cancel-${ev.id}`}
                            >
                              Cancel
                            </Button>
                          </>
                        )}
                        {isCanceled && (
                          <Button
                            variant="info"
                            size="xs"
                            outline
                            onClick={() => setFollowUpStatus(ev.id, 'Pending' as EventStatus)}
                            data-testid={`buyer-profile-followup-restore-${ev.id}`}
                          >
                            Restore
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => openRescheduleFollowUp(ev)}
                          data-testid={`buyer-profile-followup-reschedule-${ev.id}`}
                        >
                          Reschedule
                        </Button>
                        {ev.recurrence_id && !ev.recurrence_canceled_at && !isCompleted && (
                          <Button
                            variant="error"
                            size="xs"
                            outline
                            onClick={() => stopRecurringFollowUp(ev.recurrence_id!)}
                            data-testid={`buyer-profile-followup-stop-${ev.id}`}
                          >
                            Stop Recurring
                          </Button>
                        )}
                        <Button
                          variant="error"
                          size="xs"
                          onClick={() => deleteFollowUp(ev.id)}
                          data-testid={`buyer-profile-followup-delete-${ev.id}`}
                        >
                          Trash
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* ── Source intelligence ──────────────────────────────────────────── */}
      {activeTab === 'intelligence' && (
        <Card testId="buyer-profile-section-intelligence">
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 class="font-semibold">Source intelligence</h3>
                <p class="text-xs text-base-content/50 mt-0.5">
                  Vendor-derived data is kept separate from employee/investor-confirmed
                  information and never establishes qualification or verification.
                </p>
              </div>
              <Badge variant="neutral" size="sm">Vendor data (unverified)</Badge>
            </div>
            {!buyer.intelligence || buyer.intelligence.length === 0 ? (
              <EmptyState testId="buyer-profile-intelligence-empty">
                No vendor intelligence data on file.
              </EmptyState>
            ) : (
              <div class="space-y-3">
                {buyer.intelligence.map((intel) => {
                  const profileUrl =
                    intel.source_profile_url && isHttpUrl(intel.source_profile_url)
                      ? intel.source_profile_url
                      : null;
                  return (
                    <div
                      key={intel.id}
                      class="rounded-box border border-base-300 p-3"
                      data-testid={`buyer-profile-intelligence-${intel.provider}`}
                    >
                      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div class="flex items-center gap-2">
                          <span class="font-semibold text-sm">
                            {buyerProviderLabel(intel.provider)}
                          </span>
                          <Badge variant="neutral" size="sm">Vendor data (unverified)</Badge>
                        </div>
                        {profileUrl && (
                          <a
                            href={profileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            class="link link-info text-xs"
                          >
                            View source profile ↗
                          </a>
                        )}
                      </div>
                      <div class="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-sm">
                        <div>
                          <span class="text-xs text-base-content/60 uppercase tracking-wider">Vendor classification</span>
                          <p class="font-medium">{intel.source_buyer_type ?? 'Unknown'}</p>
                        </div>
                        <div>
                          <span class="text-xs text-base-content/60 uppercase tracking-wider">Total transactions</span>
                          <p class="font-medium">
                            {intel.total_transactions != null ? intel.total_transactions : 'Unknown'}
                          </p>
                        </div>
                        <div>
                          <span class="text-xs text-base-content/60 uppercase tracking-wider">Properties owned</span>
                          <p class="font-medium">
                            {intel.properties_owned != null ? intel.properties_owned : 'Unknown'}
                          </p>
                        </div>
                        <div>
                          <span class="text-xs text-base-content/60 uppercase tracking-wider">Avg sale price</span>
                          <p class="font-medium">
                            {intel.avg_sale_price != null
                              ? formatPrice(intel.avg_sale_price)
                              : 'Unknown'}
                          </p>
                        </div>
                        <div>
                          <span class="text-xs text-base-content/60 uppercase tracking-wider">County</span>
                          <p class="font-medium">{intel.county ?? 'Unknown'}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* ── Buy boxes ────────────────────────────────────────────────────── */}
      {activeTab === 'buyboxes' && (
        <div data-testid="buyer-profile-section-buyboxes">
          <BuyerProfileBuyBoxes
            buyBoxes={buyBoxes}
            loading={buyBoxesLoading}
            error={buyBoxesError}
            isSaving={isSavingBuyBox}
            actionError={buyBoxActionError}
            onClearActionError={clearBuyBoxActionError}
            onCreate={createBuyBox}
            onUpdate={updateBuyBox}
            onDuplicate={duplicateBuyBox}
            onDeactivate={deactivateBuyBox}
            onReactivate={reactivateBuyBox}
            onArchive={archiveBuyBox}
            marketAttribution={marketAttribution}
            marketAttributionLoading={marketAttributionLoading}
            history={buyBoxHistory}
            historyLoading={buyBoxHistoryLoading}
          />
        </div>
      )}

      {/* ── Notes ────────────────────────────────────────────────────────── */}
      {activeTab === 'notes' && (
        <Card testId="buyer-profile-section-notes">
          <CardBody class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h3 class="font-semibold">Notes</h3>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  clearProfileError();
                  setIsEditOpen(true);
                }}
              >
                Edit notes
              </Button>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Qualification notes</span>
              {qualificationNotes ? (
                <p class="text-sm whitespace-pre-wrap break-words mt-1" data-testid="buyer-notes-qualification">
                  {qualificationNotes}
                </p>
              ) : (
                <p class="text-sm text-base-content/50 italic mt-1" data-testid="buyer-notes-qualification">
                  No qualification notes yet.
                </p>
              )}
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Disqualification or pause reason</span>
              <p class="text-sm mt-1">{statusReason || 'None recorded.'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">General notes</span>
              {buyer.notes ? (
                <p class="text-sm whitespace-pre-wrap break-words mt-1" data-testid="buyer-notes-general">
                  {buyer.notes}
                </p>
              ) : (
                <p class="text-sm text-base-content/50 italic mt-1" data-testid="buyer-notes-general">
                  No notes yet.
                </p>
              )}
              {(buyer.notes_updated_by_name || buyer.notes_updated_by_operator_id) && (
                <p class="text-xs text-base-content/50 mt-1" data-testid="buyer-profile-notes-attribution">
                  Last edited by {buyer.notes_updated_by_name || buyer.notes_updated_by_operator_id}
                </p>
              )}
            </div>
          </CardBody>
        </Card>
      )}

      <BuyerProfileEditModal
        open={isEditOpen}
        buyer={buyer}
        representatives={representatives}
        saving={isSavingProfile}
        error={profileError}
        onClose={() => setIsEditOpen(false)}
        onSave={saveProfile}
      />

      <VerifyInvestorModal
        open={isVerifyOpen}
        buyer={buyer}
        verifying={isVerifying}
        error={verifyError}
        onClose={() => setIsVerifyOpen(false)}
        onConfirm={handleConfirmVerify}
      />

      <FollowUpModal
        isOpen={isFollowUpModalOpen}
        leadId={null}
        agentId={null}
        buyerId={followUpTargetId ?? buyerId}
        initialDate={followUpInitialDate}
        initialTime={followUpInitialTime}
        initialNotes={followUpInitialNotes}
        editingEventId={followUpEditingEvent?.id ?? null}
        allowRecurring={followUpEditingEvent === null}
        assignees={orgOperators}
        defaultAssigneeId={currentOperatorId}
        initialAssigneeId={followUpEditingEvent?.assigned_operator_id ?? null}
        initialAssigneeName={followUpEditingEvent?.assigned_operator_name ?? null}
        initialAssignedByName={followUpEditingEvent?.assigned_by_operator_name ?? null}
        initialCreatedByName={followUpEditingEvent?.created_by_operator_name ?? null}
        initialCompletedByName={followUpEditingEvent?.completed_by_operator_name ?? null}
        onClose={closeFollowUpModal}
        onSchedule={scheduleFollowUp}
      />
    </div>
  );
}
