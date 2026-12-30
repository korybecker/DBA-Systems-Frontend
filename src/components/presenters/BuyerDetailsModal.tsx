/**
 * frontend/src/components/presenters/BuyerDetailsModal.tsx
 *
 * Buyer profile modal for the Buyers dialer page (/buyers). Shows every buyer
 * field (contact, type, reach, markets, source, Facebook profile link, dialer
 * queue, attempt/contact timestamps) and embeds the shared CallHistory widget
 * so an operator can play recordings. Buyer-scoped operators get an Edit
 * button for approved relationship fields (name, phone, email, type, reach,
 * mailing address, Facebook URL, notes); editing investment markets stays
 * admin-only (canEditMarkets). Persists through PATCH /api/buyers/{id}.
 * Includes the buyer Follow-ups section (Task 0.6)
 * showing events attached via buyer_id with schedule/reschedule/complete/
 * cancel/trash/stop-recurring actions delegated to the hook. Pure props-only
 * UI built on the ui/ primitives.
 */

import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import {
  Alert,
  Badge,
  Button,
  FormField,
  Modal,
  SelectInput,
  Spinner,
  TextArea,
  TextInput,
  type BadgeVariant,
} from '../ui';
import { CallHistory } from '../common/CallHistory';
import { FacebookIcon } from '../common/FacebookIcon';
import { formatBuyerMarket, formatDateTime, formatPrice } from '../../lib/format';
import {
  US_STATES,
  isLegacyMarketProvenance,
  marketProvenanceLabel,
} from '../../lib/geography';
import {
  buyerAvailabilityBadgeVariant,
  buyerFundingMethodLabel,
  buyerInvestmentStrategyLabel,
  buyerProofOfFundsLabel,
  buyerProviderLabel,
  buyerPurchasingAvailability,
  buyerPurchasingAvailabilityLabel,
  buyerQualificationStatus,
  buyerQualificationStatusBadgeVariant,
  buyerQualificationStatusLabel,
  buyerSourceLabel,
} from '../../hooks/useBuyers';
import type { Buyer, BuyerPayload, EventStatus } from '../../lib/types';
import type { CallLog, EventRecord } from '../../api/client';
import {
  acquisitionMethodLabel,
  describeMaintenance,
  normalizeRelationshipStatus,
  relationshipStatusBadgeVariant,
} from '../../lib/relationships';

interface BuyerDetailsModalProps {
  isOpen: boolean;
  buyer: Buyer | null;
  onClose: () => void;
  /** Human-readable queue name for the buyer's current list. */
  listName?: string;
  /** Profile edit gate (buyer-scoped operators + admins). */
  canEdit: boolean;
  /**
   * Markets matching configuration is admin-only; buyer-scoped operators
   * cannot PATCH `markets` (defaults to canEdit for legacy callers).
   */
  canEditMarkets?: boolean;
  /** Persist profile field edits; reject to keep the editor open. */
  onSaveBuyer: (buyerId: string, updates: Partial<BuyerPayload>) => Promise<unknown>;
  loadCallLogs: (params: {
    leadId?: string | null;
    agentId?: string | null;
    buyerId?: string | null;
  }) => Promise<CallLog[]>;
  createRecordingAudioUrl: (recordingSid: string) => Promise<string>;
  /** Buyer follow-ups (Task 0.6): events attached to this buyer via buyer_id. */
  events?: EventRecord[];
  eventsLoading?: boolean;
  followUpError?: string | null;
  onScheduleFollowUp?: (buyerId: string) => void;
  onRescheduleFollowUp?: (event: EventRecord) => void;
  onSetFollowUpStatus?: (eventId: string, status: EventStatus) => void;
  onDeleteFollowUp?: (eventId: string) => void;
  onStopRecurringFollowUp?: (recurrenceId: string) => void;
  /** Phase 1 explicit relationship actions (independent of qualification). */
  onChangeRelationship?: (status: string, reason?: string | null, notes?: string | null) => void | Promise<void>;
  onRecordMeaningfulInteraction?: () => void | Promise<void>;
  /** Phase 5A unified contact timeline slot (wired by the owning container). */
  timeline?: ComponentChildren;
}

const SOURCE_BADGE_VARIANT: Record<Buyer['source'], BadgeVariant> = {
  manual: 'neutral',
  public_form: 'success',
  dialer: 'primary',
  facebook: 'info',
  import: 'neutral',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The API client surfaces RFC 7807 bodies as raw JSON inside the APIError
// message; parse out the human-readable detail when present.
function getErrorMessage(err: unknown): string {
  if (!(err instanceof Error) || !err.message) {
    return 'Something went wrong. Please try again.';
  }
  try {
    const body = JSON.parse(err.message);
    const detail = body?.detail?.detail ?? body?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  } catch {
    // Not JSON — fall through to the raw message.
  }
  return err.message;
}

// Defensive XSS guard: only render http(s) profile links, never arbitrary
// stored text as an href.
const isHttpUrl = (url: string) => /^https?:\/\//i.test(url.trim());

interface MarketRowState {
  city: string;
  state: string;
  entireState: boolean;
}

export function BuyerDetailsModal({
  isOpen,
  buyer,
  onClose,
  onSaveBuyer,
  canEdit,
  canEditMarkets = canEdit,
  listName,
  loadCallLogs,
  createRecordingAudioUrl,
  events = [],
  eventsLoading = false,
  followUpError = null,
  onScheduleFollowUp,
  onRescheduleFollowUp,
  onSetFollowUpStatus,
  onDeleteFollowUp,
  onStopRecurringFollowUp,
  onChangeRelationship,
  onRecordMeaningfulInteraction,
  timeline,
}: BuyerDetailsModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState({
    full_name: '',
    phone: '',
    email: '',
    buyer_type: 'buyer' as Buyer['buyer_type'],
    is_nationwide: false,
    facebook_url: '',
    notes: '',
    mailing_address: '',
    mailing_city: '',
    mailing_state: '',
    mailing_zip: '',
  });
  const [markets, setMarkets] = useState<MarketRowState[]>([
    { city: '', state: 'TN', entireState: false },
  ]);
  const [isSaving, setIsSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    setIsEditing(false);
    setIsSaving(false);
    setEditError(null);
  }, [buyer?.id, isOpen]);

  if (!isOpen || !buyer) return null;

  const sourceVariant = SOURCE_BADGE_VARIANT[buyer.source] ?? 'neutral';
  const facebookUrl = buyer.facebook_url && isHttpUrl(buyer.facebook_url) ? buyer.facebook_url : null;

  const updateDraft = (patch: Partial<typeof draft>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  const updateMarket = (index: number, patch: Partial<MarketRowState>) => {
    setMarkets((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const addMarket = () => {
    setMarkets((prev) => [...prev, { city: '', state: 'TN', entireState: false }]);
  };

  const removeMarket = (index: number) => {
    setMarkets((prev) => prev.filter((_, i) => i !== index));
  };

  const startEdit = () => {
    setDraft({
      full_name: buyer.full_name || '',
      phone: buyer.phone || '',
      email: buyer.email || '',
      buyer_type: buyer.buyer_type ?? 'buyer',
      is_nationwide: !!buyer.is_nationwide,
      facebook_url: buyer.facebook_url || '',
      notes: buyer.notes || '',
      mailing_address: buyer.mailing_address || '',
      mailing_city: buyer.mailing_city || '',
      mailing_state: buyer.mailing_state || '',
      mailing_zip: buyer.mailing_zip || '',
    });
    setMarkets(
      buyer.markets.length > 0
        ? buyer.markets.map((m) => ({
            city: m.city ?? '',
            state: m.state,
            entireState: !m.city,
          }))
        : [{ city: '', state: 'TN', entireState: false }],
    );
    setEditError(null);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    if (isSaving) return;
    setIsEditing(false);
    setEditError(null);
  };

  const handleSave = async () => {
    const fullName = draft.full_name.trim();
    const phone = draft.phone.trim();
    const email = draft.email.trim().toLowerCase();
    if (!fullName || !phone) {
      setEditError('Name and phone are required.');
      return;
    }
    if (email && !EMAIL_PATTERN.test(email)) {
      setEditError('Please enter a valid email address.');
      return;
    }
    const cleanMarkets = markets
      .filter((m) => m.state.trim())
      .map((m) => ({
        city: m.entireState ? null : (m.city.trim() || null),
        state: m.state.trim().toUpperCase(),
      }));
    setIsSaving(true);
    setEditError(null);
    try {
      const updates: Partial<BuyerPayload> = {
        full_name: fullName,
        phone,
        email: email || null,
        buyer_type: draft.buyer_type,
        is_nationwide: draft.is_nationwide,
        mailing_address: draft.mailing_address.trim() || null,
        mailing_city: draft.mailing_city.trim() || null,
        mailing_state: draft.mailing_state.trim() || null,
        mailing_zip: draft.mailing_zip.trim() || null,
        facebook_url: draft.facebook_url.trim() || null,
        notes: draft.notes.trim() || null,
      };
      // Markets are administrator-only; omit the key entirely for
      // buyer-scoped operators so the backend allowlist accepts the patch.
      if (canEditMarkets) {
        updates.markets = draft.is_nationwide ? [] : cleanMarkets;
      }
      await onSaveBuyer(buyer.id, updates);
      setIsEditing(false);
    } catch (err) {
      setEditError(getErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal open={isOpen} onClose={onClose} maxWidth="3xl" testId="buyer-details-modal">
      <div class="mb-6">
        <h2 class="font-bold text-xl mb-1 flex items-center justify-between gap-3">
          <span class="truncate" title={buyer.full_name}>{buyer.full_name}</span>
          <Badge variant={sourceVariant} className="shrink-0">
            {buyer.source === 'facebook' && <FacebookIcon size={12} class="mr-1" />}
            {buyerSourceLabel(buyer.source)}
          </Badge>
        </h2>
        {/* Phase 1 relationship lifecycle — independent of qualification and
            purchasing availability. */}
        <div class="mb-4 p-3 rounded-lg bg-base-200" data-testid="buyer-relationship-section">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs text-base-content/60 uppercase tracking-wider">Relationship</span>
            <Badge
              variant={relationshipStatusBadgeVariant(buyer.relationship_status)}
              size="sm"
              testId="buyer-details-relationship-badge"
            >
              {normalizeRelationshipStatus(buyer.relationship_status)}
            </Badge>
            {onChangeRelationship && (
              <>
                <select
                  class="select select-bordered select-xs"
                  value=""
                  aria-label="Change relationship status"
                  data-testid="buyer-relationship-status-select"
                  onChange={async (e: any) => {
                    const status = e.currentTarget.value;
                    e.currentTarget.value = '';
                    if (!status) return;
                    let reason: string | undefined;
                    if (status === 'Disqualified') {
                      const entered = window.prompt('Reason for disqualifying this relationship (required):');
                      if (entered === null) return;
                      reason = entered.trim();
                      if (!reason) return;
                    }
                    await onChangeRelationship(status, reason ?? null, null);
                  }}
                >
                  <option value="">Set relationship…</option>
                  <option value="Cold">Cold</option>
                  <option value="Nurture">Nurture</option>
                  <option value="Active">Active</option>
                  <option value="Dormant">Dormant</option>
                  <option value="Disqualified">Disqualified</option>
                </select>
                {onRecordMeaningfulInteraction && (
                  <button
                    type="button"
                    class="btn btn-outline btn-xs"
                    data-testid="buyer-meaningful-interaction-btn"
                    onClick={() => onRecordMeaningfulInteraction()}
                  >
                    Log Conversation
                  </button>
                )}
              </>
            )}
          </div>
          <div class="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-base-content/70">
            <span>Acquisition: {acquisitionMethodLabel(buyer.acquisition_method)}{buyer.acquisition_source ? ` - ${buyer.acquisition_source}` : ''}</span>
            <span>Last meaningful: {buyer.last_meaningful_interaction_at ? formatDateTime(buyer.last_meaningful_interaction_at) : 'Not logged'}</span>
            <span data-testid="buyer-commitment-summary">{describeMaintenance(buyer).commitmentSummary}</span>
            <span data-testid="buyer-checkin-status">{describeMaintenance(buyer).checkInLabel}</span>
          </div>
          {(buyer.pending_commitments ?? []).length > 0 && (
            <div class="mt-2 space-y-1" data-testid="buyer-pending-commitments">
              {(buyer.pending_commitments ?? []).map((commitment) => (
                <div key={commitment.id} class="text-xs flex flex-wrap items-center gap-2">
                  <Badge variant={commitment.is_overdue ? 'error' : 'info'} size="xs">
                    {commitment.is_overdue ? 'Overdue' : 'Upcoming'} · {formatDateTime(commitment.event_time)}
                  </Badge>
                  <span class="text-base-content/60">
                    Scheduled by {commitment.scheduled_by_name || 'Unknown'} · Assigned to {commitment.assigned_operator_name || 'Unassigned'}
                  </span>
                </div>
              ))}
            </div>
          )}
          {(buyer.meaningful_interactions ?? []).length > 0 && (
            <div class="mt-2" data-testid="buyer-conversations-list">
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Recent Conversations</span>
              <ul class="space-y-1 mt-1">
                {(buyer.meaningful_interactions ?? []).slice(0, 5).map((interaction) => (
                  <li key={interaction.id} class="text-xs flex flex-wrap items-baseline gap-2">
                    <Badge variant="ghost" size="xs">
                      {interaction.source_label ||
                        (interaction.source_type === 'call'
                          ? 'Call'
                          : interaction.source_type === 'sms'
                            ? 'SMS'
                            : 'Manual conversation')}
                    </Badge>
                    <span class="text-base-content/60">
                      {formatDateTime(interaction.occurred_at)}
                      {interaction.logged_by_name ? ` · ${interaction.logged_by_name}` : ''}
                    </span>
                    {interaction.notes && (
                      <span class="text-base-content/80 break-words">{interaction.notes}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div class="flex items-center gap-2 flex-wrap">
            <p class="text-xs text-base-content/60 uppercase tracking-wider">Buyer Profile</p>
            <Badge
              variant={buyerQualificationStatusBadgeVariant(buyerQualificationStatus(buyer))}
              size="sm"
              testId="buyer-details-qualification-badge"
            >
              {buyerQualificationStatusLabel(buyerQualificationStatus(buyer))}
            </Badge>
            <Badge
              variant={buyerAvailabilityBadgeVariant(buyerPurchasingAvailability(buyer))}
              size="sm"
              testId="buyer-details-availability-badge"
            >
              {buyerPurchasingAvailabilityLabel(buyerPurchasingAvailability(buyer))}
            </Badge>
          </div>
          <div class="flex items-center gap-1">
            <a
              href={`/buyers/${encodeURIComponent(buyer.id)}`}
              class="btn btn-primary btn-xs"
              data-testid="buyer-details-full-profile-link"
            >
              Full profile →
            </a>
            {canEdit && !isEditing && (
              <button
                type="button"
                class="btn btn-ghost btn-xs"
                onClick={startEdit}
                data-testid="buyer-details-edit-button"
              >
                Edit
              </button>
            )}
          </div>
        </div>

        {isEditing ? (
          <div class="space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              <FormField label="Full Name">
                <TextInput
                  type="text"
                  value={draft.full_name}
                  onInput={(e: any) => updateDraft({ full_name: e.currentTarget.value })}
                  placeholder="John Buyer"
                  autoFocus
                  data-testid="buyer-edit-name"
                />
              </FormField>
              <FormField label="Phone">
                <TextInput
                  type="tel"
                  value={draft.phone}
                  onInput={(e: any) => updateDraft({ phone: e.currentTarget.value })}
                  placeholder="(615) 555-0123"
                  data-testid="buyer-edit-phone"
                />
              </FormField>
              <FormField label="Email" hint="Optional">
                <TextInput
                  type="email"
                  value={draft.email}
                  onInput={(e: any) => updateDraft({ email: e.currentTarget.value })}
                  placeholder="buyer@example.com"
                  data-testid="buyer-edit-email"
                />
              </FormField>
              <FormField label="Buyer Type">
                <SelectInput
                  value={draft.buyer_type}
                  onChange={(e: any) =>
                    updateDraft({ buyer_type: e.currentTarget.value as Buyer['buyer_type'] })
                  }
                  data-testid="buyer-edit-type"
                >
                  <option value="buyer">Buyer</option>
                  <option value="developer">Developer</option>
                </SelectInput>
              </FormField>
            </div>

            <FormField
              label="Mailing address"
              hint="Stored separately from investment markets and never used to classify where the buyer invests."
            >
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <TextInput
                  type="text"
                  value={draft.mailing_address}
                  onInput={(e: any) => updateDraft({ mailing_address: e.currentTarget.value })}
                  placeholder="Street address"
                  data-testid="buyer-edit-mailing-address"
                />
                <TextInput
                  type="text"
                  value={draft.mailing_city}
                  onInput={(e: any) => updateDraft({ mailing_city: e.currentTarget.value })}
                  placeholder="City"
                  data-testid="buyer-edit-mailing-city"
                />
                <SelectInput
                  value={draft.mailing_state}
                  onChange={(e: any) => updateDraft({ mailing_state: e.currentTarget.value })}
                  data-testid="buyer-edit-mailing-state"
                >
                  <option value="">State</option>
                  {US_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </SelectInput>
                <TextInput
                  type="text"
                  value={draft.mailing_zip}
                  onInput={(e: any) => updateDraft({ mailing_zip: e.currentTarget.value })}
                  placeholder="ZIP"
                  data-testid="buyer-edit-mailing-zip"
                />
              </div>
            </FormField>

            <FormField
              label="Facebook URL"
              hint="Optional — a buyer with a profile link is tagged as a Facebook source."
            >
              <TextInput
                type="url"
                value={draft.facebook_url}
                onInput={(e: any) => updateDraft({ facebook_url: e.currentTarget.value })}
                placeholder="https://facebook.com/john.buyer"
                data-testid="buyer-edit-facebook"
              />
            </FormField>

            <FormField
              label="Notes"
              hint="Operator notes from the buyer dialer; saved with the profile."
            >
              <TextArea
                rows={3}
                value={draft.notes}
                onInput={(e: any) => updateDraft({ notes: e.currentTarget.value })}
                placeholder="Notes about this buyer…"
                data-testid="buyer-edit-notes"
              />
            </FormField>

            <label class="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={draft.is_nationwide}
                onChange={(e: any) => updateDraft({ is_nationwide: e.currentTarget.checked })}
                data-testid="buyer-edit-nationwide"
              />
              Nationwide — receives every blast regardless of market
            </label>

            {canEditMarkets && (
              <FormField
                label="Markets"
                hint={
                  draft.is_nationwide
                    ? 'Nationwide buyers cover every market; the picker is disabled.'
                    : "Confirmed investment markets. A buyer can have several; 'All' covers every city in that state. Leave empty to keep the buyer unclassified. Market changes are admin-only."
                }
              >
              <div class="space-y-2">
                {markets.map((market, index) => (
                  <div key={index} class="grid grid-cols-[1fr_6rem_auto] gap-2 items-center">
                    <TextInput
                      value={market.city}
                      disabled={draft.is_nationwide || market.entireState}
                      onInput={(e: any) => updateMarket(index, { city: e.currentTarget.value })}
                      placeholder={market.entireState ? 'Entire state' : 'City (e.g. Nashville)'}
                      data-testid={`buyer-edit-market-city-${index}`}
                    />
                    <SelectInput
                      value={market.state}
                      disabled={draft.is_nationwide}
                      onChange={(e: any) =>
                        updateMarket(index, { state: e.currentTarget.value })
                      }
                      data-testid={`buyer-edit-market-state-${index}`}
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
                          disabled={draft.is_nationwide}
                          onChange={(e: any) =>
                            updateMarket(index, { entireState: e.currentTarget.checked })
                          }
                          class="checkbox checkbox-xs"
                          data-testid={`buyer-edit-market-all-${index}`}
                        />
                        All
                      </label>
                      {markets.length > 1 && (
                        <Button
                          size="xs"
                          variant="ghost"
                          disabled={draft.is_nationwide}
                          onClick={() => removeMarket(index)}
                        >
                          ✕
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
                <Button
                  size="sm"
                  variant="secondary"
                  outline
                  disabled={draft.is_nationwide}
                  onClick={addMarket}
                  data-testid="buyer-edit-add-market"
                >
                  + Add Market
                </Button>
                </div>
              </FormField>
            )}

            {editError && <Alert variant="error">{editError}</Alert>}
            <div class="flex gap-2">
              <Button
                variant="success"
                size="sm"
                loading={isSaving}
                disabled={isSaving}
                onClick={handleSave}
                data-testid="buyer-details-save-button"
              >
                Save
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCancelEdit}
                disabled={isSaving}
                data-testid="buyer-details-cancel-button"
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Phone</span>
              <p class="font-medium">{buyer.phone || '—'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Email</span>
              <p class="font-medium break-words">{buyer.email || '—'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Type</span>
              <p class="font-medium">{buyer.buyer_type === 'developer' ? 'Developer' : 'Buyer'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Reach</span>
              <p class="font-medium">{buyer.is_nationwide ? 'Nationwide' : 'Selected markets'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Company / LLC</span>
              <p class="font-medium" data-testid="buyer-details-company">{buyer.company_name || '—'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Decision-maker</span>
              <p class="font-medium">{buyer.primary_decision_maker || '—'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Relationship rep</span>
              <p class="font-medium" data-testid="buyer-details-owner">
                {buyer.assigned_representative_name || buyer.owner_name || 'Unassigned'}
              </p>
            </div>
            <div class="sm:col-span-2" data-testid="buyer-details-qualification">
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Investment profile</span>
              <div class="mt-1 flex flex-wrap gap-1">
                {(buyer.investment_strategies ?? []).length === 0 ? (
                  <span class="text-sm text-base-content/50 italic">No confirmed strategies (unknown)</span>
                ) : (
                  (buyer.investment_strategies ?? []).map((strategy) => (
                    <Badge key={strategy} variant="primary" size="sm">
                      {buyerInvestmentStrategyLabel(strategy)}
                    </Badge>
                  ))
                )}
              </div>
              <div class="mt-1 flex flex-wrap gap-1">
                {(buyer.funding_methods ?? []).map((method) => (
                  <Badge key={method} variant="info" size="sm">
                    {buyerFundingMethodLabel(method)}
                  </Badge>
                ))}
              </div>
              <p class="text-xs text-base-content/60 mt-1">
                Proof of funds: {buyerProofOfFundsLabel(buyer.proof_of_funds_status)} · Last qualified:{' '}
                {buyer.last_qualification_date || 'Unknown'}
              </p>
              {buyer.status_reason && (
                <p class="text-xs text-base-content/60 mt-1">Reason: {buyer.status_reason}</p>
              )}
            </div>
            <div class="sm:col-span-2">
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Mailing address</span>
              <p class="font-medium mt-1" data-testid="buyer-mailing-address">
                {[
                  buyer.mailing_address,
                  [buyer.mailing_city, buyer.mailing_state].filter(Boolean).join(', '),
                  buyer.mailing_zip,
                ].filter(Boolean).join(' · ') || '—'}
              </p>
              <p class="text-xs text-base-content/50">
                Reference only — mailing location is not used to determine investment markets.
              </p>
            </div>
            <div class="sm:col-span-2">
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Investment markets</span>
              <div class="mt-1">
                {buyer.is_nationwide ? (
                  <Badge variant="warning" size="sm">Nationwide</Badge>
                ) : buyer.markets.length === 0 ? (
                  <span class="text-base-content/50 italic" data-testid="buyer-markets-unclassified">
                    Unclassified — no confirmed investment markets
                  </span>
                ) : (
                  <div class="flex flex-wrap gap-1">
                    {buyer.markets.map((market) => (
                      <Badge
                        key={market.id}
                        variant={isLegacyMarketProvenance(market.provenance) ? 'warning' : 'info'}
                        size="sm"
                        testId={`buyer-market-${market.id}`}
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
            </div>
            {((buyer.observed_markets && buyer.observed_markets.length > 0) ||
              (buyer.market_observations && buyer.market_observations.length > 0)) && (
              <div class="sm:col-span-2" data-testid="buyer-observed-markets">
                <span class="text-xs text-base-content/60 uppercase tracking-wider">
                  Historically observed markets
                </span>
                <div class="mt-1 flex flex-wrap gap-1">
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
                  Transaction evidence only — not confirmed preferences and not used to authorize contact.
                </p>
              </div>
            )}
            <div class="sm:col-span-2">
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Notes</span>
              {buyer.notes ? (
                <p class="font-medium whitespace-pre-wrap break-words" data-testid="buyer-details-notes">
                  {buyer.notes}
                </p>
              ) : (
                <p class="text-base-content/50 italic" data-testid="buyer-details-notes">
                  No notes yet
                </p>
              )}
              {(buyer.notes_updated_by_name || buyer.notes_updated_by_operator_id) && (
                <p class="text-xs text-base-content/50 mt-1" data-testid="buyer-notes-attribution">
                  Last edited by {buyer.notes_updated_by_name || buyer.notes_updated_by_operator_id}
                </p>
              )}
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Source</span>
              <p class="font-medium">{buyerSourceLabel(buyer.source)}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Buyer list</span>
              <p class="font-medium">{listName || buyer.list_id || '—'}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">No Answer count</span>
              <p class="font-medium">{buyer.no_answer_count}</p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Last contacted</span>
              <p class="font-medium">
                {buyer.last_contacted_at ? formatDateTime(buyer.last_contacted_at) : '—'}
              </p>
            </div>
            <div>
              <span class="text-xs text-base-content/60 uppercase tracking-wider">Facebook</span>
              {facebookUrl ? (
                <a
                  href={facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open Facebook profile in a new tab"
                  class="font-medium text-info inline-flex items-center gap-1 hover:underline"
                >
                  <FacebookIcon size={14} />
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
        )}

        {/* Buyer follow-ups — scheduled callbacks / recurring reminders on
            the shared events calendar keyed by buyer_id. Reuses FollowUpModal
            for create/reschedule and the same lifecycle actions as the
            calendar day modal. */}
        {onScheduleFollowUp && (
          <div class="mt-6 border-t border-base-300 pt-4" data-testid="buyer-followups-section">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 class="font-semibold">Follow-ups</h3>
              <Button
                variant="warning"
                size="sm"
                outline
                data-testid="buyer-schedule-followup-button"
                onClick={() => onScheduleFollowUp(buyer.id)}
              >
                + Schedule Follow-up
              </Button>
            </div>

            {followUpError && (
              <Alert variant="error" className="text-sm py-2 mb-2">
                {followUpError}
              </Alert>
            )}

            {eventsLoading ? (
              <div class="flex justify-center py-3">
                <Spinner size="sm" />
              </div>
            ) : events.length === 0 ? (
              <p
                class="text-sm text-base-content/50 italic"
                data-testid="buyer-followups-empty"
              >
                No follow-ups scheduled.
              </p>
            ) : (
              <div class="space-y-2" data-testid="buyer-followups-list">
                {events.map((ev) => {
                  const status = ev.status ?? 'Pending';
                  const isCompleted = status === 'Completed';
                  const isCanceled = status === 'Canceled';
                  const evTime = new Date(ev.event_time).getTime();
                  const isPending = !isCompleted && !isCanceled;
                  const isOverdue = isPending && !Number.isNaN(evTime) && evTime < Date.now();
                  const scheduledBy =
                    ev.assigned_by_operator_name || ev.created_by_operator_name || ev.operator_id || null;
                  const assignedTo = ev.assigned_operator_name || null;
                  return (
                    <div
                      key={ev.id}
                      class={`rounded-box border border-base-300 p-3 ${
                        isCompleted ? 'bg-base-200/50' : ''
                      } ${isCanceled ? 'opacity-70' : ''}`}
                      data-testid={`buyer-followup-${ev.id}`}
                    >
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-sm font-medium">{formatDateTime(ev.event_time)}</span>
                        <div class="flex items-center gap-1">
                          {isCompleted && (
                            <Badge variant="success" size="sm">✓ Completed</Badge>
                          )}
                          {isCanceled && (
                            <Badge variant="error" size="sm">Canceled</Badge>
                          )}
                          {!isCompleted && !isCanceled && (
                            <Badge variant={isOverdue ? 'error' : 'warning'} size="sm">
                              {isOverdue ? 'Overdue' : 'Upcoming'}
                            </Badge>
                          )}
                          {ev.recurrence_id != null && (
                            <Badge variant="info" size="sm">
                              {ev.recurrence_canceled_at != null ? '↻ Series canceled' : '↻ Recurring'}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <p class="text-xs text-base-content/60 mt-1" data-testid={`buyer-followup-attribution-${ev.id}`}>
                        Scheduled by {scheduledBy || 'Unknown'} · Assigned to {assignedTo || 'Unassigned'}
                      </p>
                      {ev.notes && (
                        <p class="text-sm italic mt-1 whitespace-pre-wrap break-words">
                          {ev.notes}
                        </p>
                      )}
                      <div class="flex flex-wrap gap-2 mt-2">
                        {!isCompleted && !isCanceled && onSetFollowUpStatus && (
                          <>
                            <Button
                              variant="success"
                              size="xs"
                              outline
                              data-testid={`buyer-followup-complete-${ev.id}`}
                              onClick={() => onSetFollowUpStatus(ev.id, 'Completed')}
                            >
                              ✓ Complete
                            </Button>
                            <Button
                              variant="warning"
                              size="xs"
                              outline
                              data-testid={`buyer-followup-cancel-${ev.id}`}
                              onClick={() => onSetFollowUpStatus(ev.id, 'Canceled')}
                            >
                              Cancel
                            </Button>
                          </>
                        )}
                        {isCanceled && onSetFollowUpStatus && (
                          <Button
                            variant="info"
                            size="xs"
                            outline
                            data-testid={`buyer-followup-restore-${ev.id}`}
                            onClick={() => onSetFollowUpStatus(ev.id, 'Pending')}
                          >
                            Restore
                          </Button>
                        )}
                        {onRescheduleFollowUp && (
                          <Button
                            variant="ghost"
                            size="xs"
                            data-testid={`buyer-followup-reschedule-${ev.id}`}
                            onClick={() => onRescheduleFollowUp(ev)}
                          >
                            Reschedule
                          </Button>
                        )}
                        {ev.recurrence_id && !ev.recurrence_canceled_at && !isCompleted && onStopRecurringFollowUp && (
                          <Button
                            variant="error"
                            size="xs"
                            outline
                            data-testid={`buyer-followup-stop-${ev.id}`}
                            onClick={() => onStopRecurringFollowUp(ev.recurrence_id!)}
                          >
                            Stop Recurring
                          </Button>
                        )}
                        {onDeleteFollowUp && (
                          <Button
                            variant="error"
                            size="xs"
                            data-testid={`buyer-followup-delete-${ev.id}`}
                            onClick={() => onDeleteFollowUp(ev.id)}
                          >
                            Trash
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Vendor-provided investment intelligence. Kept visually separate from
            the manually verified buyer fields above; vendor classifications
            never modify Buyer Type. */}
        <div class="mt-6 border-t border-base-300 pt-4" data-testid="buyer-intelligence-section">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 class="font-semibold">Investor Intelligence</h3>
            <span class="text-xs text-base-content/50">
              Vendor-provided data — not manually verified
            </span>
          </div>
          {!buyer.intelligence || buyer.intelligence.length === 0 ? (
            <p class="text-sm text-base-content/50 italic" data-testid="buyer-intelligence-empty">
              No vendor intelligence data on file. Reimport the original PropWire CSV to enrich this buyer.
            </p>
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
                    data-testid={`buyer-intelligence-${intel.provider}`}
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
                          data-testid="buyer-intelligence-profile-link"
                        >
                          View source profile ↗
                        </a>
                      )}
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-sm">
                      <div>
                        <span class="text-xs text-base-content/60 uppercase tracking-wider">
                          Vendor classification
                        </span>
                        <p class="font-medium" data-testid="buyer-intel-classification">
                          {intel.source_buyer_type ?? 'Unknown'}
                        </p>
                      </div>
                      <div>
                        <span class="text-xs text-base-content/60 uppercase tracking-wider">
                          Total transactions
                        </span>
                        <p class="font-medium" data-testid="buyer-intel-transactions">
                          {intel.total_transactions != null ? intel.total_transactions : 'Unknown'}
                        </p>
                      </div>
                      <div>
                        <span class="text-xs text-base-content/60 uppercase tracking-wider">
                          Properties owned
                        </span>
                        <p class="font-medium" data-testid="buyer-intel-properties">
                          {intel.properties_owned != null ? intel.properties_owned : 'Unknown'}
                        </p>
                      </div>
                      <div>
                        <span class="text-xs text-base-content/60 uppercase tracking-wider">
                          Avg sale price
                        </span>
                        <p class="font-medium" data-testid="buyer-intel-avg-sale">
                          {intel.avg_sale_price != null
                            ? formatPrice(intel.avg_sale_price)
                            : 'Unknown'}
                        </p>
                      </div>
                      <div>
                        <span class="text-xs text-base-content/60 uppercase tracking-wider">
                          County
                        </span>
                        <p class="font-medium">{intel.county ?? 'Unknown'}</p>
                      </div>
                      <div>
                        <span class="text-xs text-base-content/60 uppercase tracking-wider">
                          Last transaction
                        </span>
                        <p class="font-medium">{intel.last_transaction_date ?? 'Unknown'}</p>
                      </div>
                      {intel.contact_name && (
                        <div>
                          <span class="text-xs text-base-content/60 uppercase tracking-wider">
                            Source contact name
                          </span>
                          <p class="font-medium">{intel.contact_name}</p>
                        </div>
                      )}
                    </div>
                    <p class="text-xs text-base-content/50 mt-2">
                      First imported{' '}
                      {intel.first_imported_at ? formatDateTime(intel.first_imported_at) : 'Unknown'}
                      {' · '}Last imported{' '}
                      {intel.last_imported_at ? formatDateTime(intel.last_imported_at) : 'Unknown'}
                      {' · '}
                      {intel.import_count} observation{intel.import_count === 1 ? '' : 's'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {timeline && (
        <div class="mt-6 border-t border-base-300 pt-4" data-testid="buyer-details-timeline-section">
          <h3 class="font-semibold mb-2">Activity Timeline</h3>
          {timeline}
        </div>
      )}

      <div class="border-t border-base-300 pt-4">
        <h3 class="font-semibold mb-2">Call History</h3>
        <p class="text-xs text-base-content/50 mb-2">
          Recordings load on demand and are played through your authenticated session.
        </p>
        <CallHistory
          buyerId={buyer.id}
          loadCallLogs={loadCallLogs}
          createRecordingAudioUrl={createRecordingAudioUrl}
        />
      </div>

      <div class="modal-action">
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
    </Modal>
  );
}
