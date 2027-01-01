/**
 * frontend/src/components/presenters/DealsPresenter.tsx
 *
 * Phase 4D practical deal-tracking workspace. List deals, open a deal, update
 * lifecycle/financials, manage multiple buyer engagements, log verified email
 * replies, and inspect evidence-backed contributions/history. Purchase price is
 * shown as acquisition contract value, never revenue; unknown financials are
 * displayed as unknown rather than zero.
 */

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  EmptyState,
  FormField,
  LoadingBlock,
  PageHeader,
  Pagination,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';
import { formatCurrency, formatDateTimeShort } from '../../lib/format';
import type { DealDetailResponse, DealEngagement, DealReceipt, DealStage, DealUpdatePayload, DealsListResponse } from '../../api/client';
import type { DealBuyerOption } from '../../hooks/useDeals';
import { DealWorkflowPanel } from './DealWorkflowPanel';

const STAGE_LABELS: Record<string, string> = {
  not_started: 'Not Started',
  buyer_interest: 'Buyer Interest',
  negotiating: 'Negotiating',
  assignment_pending: 'Assignment Pending',
  assignment_signed: 'Assignment Signed',
  pending_closing: 'Pending Closing',
  closed: 'Closed',
  fell_through: 'Fell Through',
};

const ENGAGEMENT_STATUSES = [
  { value: 'interested', label: 'Interested' },
  { value: 'negotiating', label: 'Negotiating' },
  { value: 'offer_made', label: 'Offer Made' },
  { value: 'offer_rejected', label: 'Offer Rejected' },
  { value: 'offer_withdrawn', label: 'Offer Withdrawn' },
  { value: 'selected', label: 'Selected' },
  { value: 'not_selected', label: 'Not Selected' },
];

const ENGAGEMENT_CHANNELS = ['call', 'sms', 'email', 'manual', 'other'];

const TRANSACTION_TYPES = [
  { value: 'assignment', label: 'Wholesale assignment' },
  { value: 'double_close', label: 'Double close (no assignment agreement)' },
  { value: 'sub_to', label: 'Subject-To (Sub-To)' },
  { value: 'creative_financing', label: 'Creative financing' },
  { value: 'other', label: 'Other / custom structure' },
];

function stageOptionsFor(transactionType: string): string[] {
  if (transactionType === 'assignment') {
    return ['buyer_interest', 'negotiating', 'assignment_pending', 'assignment_signed', 'pending_closing', 'closed', 'fell_through'];
  }
  return ['buyer_interest', 'negotiating', 'pending_closing', 'closed', 'fell_through'];
}

const ACTIVE_DEAL_STAGES = [
  'buyer_interest',
  'negotiating',
  'assignment_pending',
  'assignment_signed',
  'pending_closing',
];
const TERMINAL_DEAL_STAGES = ['closed', 'fell_through'];

function dealStageOrder(transactionType: string): Record<string, number> {
  if (transactionType === 'assignment') {
    return {
      buyer_interest: 0,
      negotiating: 1,
      assignment_pending: 2,
      assignment_signed: 3,
      pending_closing: 4,
      closed: 5,
    };
  }
  return { buyer_interest: 0, negotiating: 1, pending_closing: 2, closed: 3 };
}

// Mirrors the backend's backward/reopen predicate so rendered stage options
// and save validation agree with server authorization.
function isBackwardOrReopenStage(
  fromStage: string,
  toStage: string,
  transactionType: string,
): boolean {
  if (fromStage === toStage) return false;
  if (TERMINAL_DEAL_STAGES.includes(fromStage)) return true;
  const fromActive = ACTIVE_DEAL_STAGES.includes(fromStage);
  const toActive = ACTIVE_DEAL_STAGES.includes(toStage);
  if (!fromActive || !toActive) return false;
  const order = dealStageOrder(transactionType);
  return (order[toStage] ?? 99) < (order[fromStage] ?? 99);
}

function phase5dCreationStageError(
  stage: string,
  perms: Record<string, boolean>,
): string | null {
  if (stage === 'assignment_signed') {
    return 'Assignment Signed requires verified canonical assignment execution evidence.';
  }
  if (stage === 'pending_closing' || stage === 'closed') {
    if (!perms.can_close) return 'Closing progression requires explicit Phase 5D closing permission.';
    return null;
  }
  if (stage === 'fell_through') {
    if (!(perms.can_close || perms.can_correct)) {
      return 'Terminating the underlying acquisition contract requires Phase 5D closing or correction permission.';
    }
    return null;
  }
  if ((stage === 'negotiating' || stage === 'assignment_pending') && !perms.can_manage_engagements) {
    return 'Advancing or changing disposition stages requires Phase 5D disposition management permission.';
  }
  return null;
}

function phase5dStageTransitionError(
  fromStage: string,
  toStage: string,
  transactionType: string,
  correctionReason: string,
  perms: Record<string, boolean>,
): string | null {
  if (fromStage === toStage) return null;
  if (toStage === 'assignment_signed') {
    return 'Assignment Signed requires verified canonical assignment execution evidence.';
  }
  const backwardOrReopen = isBackwardOrReopenStage(fromStage, toStage, transactionType);
  if (backwardOrReopen) {
    if (!perms.can_correct) {
      return 'Correcting or reopening a deal stage requires Phase 5D correction permission.';
    }
    if (!correctionReason.trim()) {
      return 'An audited correction/reopen reason is required when correcting or reopening a deal stage.';
    }
  }
  if (toStage === 'pending_closing' || toStage === 'closed') {
    if (!perms.can_close) return 'Closing progression requires explicit Phase 5D closing permission.';
    return null;
  }
  if (toStage === 'fell_through') {
    if (!(perms.can_close || perms.can_correct)) {
      return 'Terminating the underlying acquisition contract requires Phase 5D closing or correction permission.';
    }
    return null;
  }
  if (['buyer_interest', 'negotiating', 'assignment_pending'].includes(toStage)) {
    if (!backwardOrReopen && !perms.can_manage_engagements) {
      return 'Advancing or changing disposition stages requires Phase 5D disposition management permission.';
    }
  }
  return null;
}

function phase5dStageOptionsFor(
  transactionType: string,
  currentStage: string,
  perms: Record<string, boolean>,
): string[] {
  const allowed = new Set<string>([currentStage]);
  const canManageEngagements = Boolean(perms.can_manage_engagements);
  const canClose = Boolean(perms.can_close);
  const canCorrect = Boolean(perms.can_correct);
  if (canManageEngagements || canCorrect) {
    ['buyer_interest', 'negotiating', 'assignment_pending'].forEach((s) => allowed.add(s));
  }
  if (canClose) {
    ['pending_closing', 'closed'].forEach((s) => allowed.add(s));
  }
  if (canClose || canCorrect) allowed.add('fell_through');
  if (canCorrect) {
    ['buyer_interest', 'negotiating', 'assignment_pending', 'pending_closing', 'closed', 'fell_through']
      .forEach((s) => allowed.add(s));
  }
  // assignment_signed is recorded only through verified canonical execution evidence.
  allowed.delete('assignment_signed');
  allowed.add(currentStage);
  const ordered = stageOptionsFor(transactionType).filter((s) => allowed.has(s));
  if (canCorrect) return ordered;
  return ordered.filter(
    (s) => s === currentStage || !isBackwardOrReopenStage(currentStage, s, transactionType),
  );
}

const CONTRIBUTION_LABELS: Record<string, string> = {
  buyer_engagement: 'Buyer engagement',
  buyer_negotiation: 'Buyer negotiation',
  buyer_offer_made: 'Buyer offer / negotiation',
  buyer_engagement_selected: 'Buyer selected',
  buyer_engagement_lost: 'Buyer pursuit closed',
  email_reply_recorded: 'Verified email reply',
  assignment_prepared: 'Assignment prepared',
  assignment_secured: 'Assignment secured',
  closing_coordinated: 'Closing coordination',
  deal_closed: 'Closing completed',
  deal_fell_through: 'Deal fell through',
  funds_received_recorded: 'Funds received recorded',
};

const BASIS_LABELS: Record<string, string> = {
  recorded: 'Recorded evidence',
  derived_legacy: 'Derived from history',
  explicit_role: 'Explicit role',
};

interface DealFormState {
  stage: string;
  transaction_type: string;
  performed_by_operator_id: string;
  correction_reason: string;
  assignment_buyer_id: string;
  acquisition_purchase_price: string;
  buyer_assignment_price: string;
  expected_assignment_fee: string;
  actual_assignment_fee: string;
  actual_assignment_costs: string;
  assignment_signed_at: string;
  closed_at: string;
  fell_through_at: string;
  fell_through_reason: string;
  closing_coordinator_operator_id: string;
  closing_target_date: string;
  financing_structure: string;
  notes: string;
}

function emptyForm(detail: DealDetailResponse): DealFormState {
  const d = detail.deal;
  const datePart = (value: string | null) => (value ? value.slice(0, 10) : '');
  return {
    stage: d.stage === 'not_started' ? 'buyer_interest' : d.stage,
    transaction_type: d.transaction_type ?? 'assignment',
    performed_by_operator_id: '',
    correction_reason: '',
    assignment_buyer_id: d.assignment_buyer_id ?? '',
    acquisition_purchase_price: d.acquisition_purchase_price != null ? String(d.acquisition_purchase_price) : '',
    buyer_assignment_price: d.buyer_assignment_price != null ? String(d.buyer_assignment_price) : '',
    expected_assignment_fee: d.expected_assignment_fee != null ? String(d.expected_assignment_fee) : '',
    actual_assignment_fee: d.actual_assignment_fee != null ? String(d.actual_assignment_fee) : '',
    actual_assignment_costs: d.actual_assignment_costs != null ? String(d.actual_assignment_costs) : '',
    assignment_signed_at: datePart(d.assignment_signed_at),
    closed_at: datePart(d.closed_at),
    fell_through_at: datePart(d.fell_through_at),
    fell_through_reason: d.fell_through_reason ?? '',
    closing_coordinator_operator_id: d.closing_coordinator_operator_id ?? '',
    closing_target_date: d.closing_target_date ? d.closing_target_date.slice(0, 10) : '',
    financing_structure: d.financing_structure ?? '',
    notes: d.notes ?? '',
  };
}

type DealFormKey = keyof DealFormState;

interface DealFormAuthority {
  fields: Record<DealFormKey, boolean>;
  canWrite: boolean;
  canManageEngagements: boolean;
  canManageFinancials: boolean;
  financialsRestricted: boolean;
  buyerDetailsRestricted: boolean;
  canCorrect: boolean;
}

// Mirrors the rendered disabled/authorization predicates so reconciliation
// never preserves a draft for a field the current authorization can no longer
// view or submit.
function dealFormAuthority(detail: DealDetailResponse): DealFormAuthority {
  const p = detail.permissions || {};
  const deal = detail.deal;
  const phase5d = Boolean(p.phase5d);
  const canWrite = Boolean(p.can_write);
  const canManageEngagements = !phase5d || Boolean(p.can_manage_engagements);
  const canCorrect = Boolean(p.can_correct);
  const canClose = Boolean(p.can_close);
  const executedAssignment = Boolean(deal.assignment_signed_at || deal.closed_at);
  const canEditStructure = !phase5d || canManageEngagements || canCorrect;
  const canEditStage = !phase5d || canManageEngagements || canClose || canCorrect;
  const canEditBuyer = !phase5d || ((canManageEngagements || canCorrect) && !executedAssignment);
  const canEditFinancials = !phase5d || Boolean(p.can_manage_financials);
  const canEditSignedAt = !phase5d || canCorrect;
  const canCloseOutcome = !phase5d || canClose || canCorrect;
  const buyerDetailsRestricted = Boolean(
    deal.buyer_details_restricted
    || (phase5d && !p.can_view_buyer_details && !canManageEngagements),
  );
  const financialsRestricted = Boolean(
    deal.disposition_financials_restricted
    || (phase5d && !p.can_view_disposition_financials && !p.can_manage_financials),
  );
  const acquisitionPriceRestricted = Boolean(deal.acquisition_price_restricted);
  return {
    canWrite,
    canManageEngagements,
    canManageFinancials: Boolean(p.can_manage_financials),
    financialsRestricted,
    buyerDetailsRestricted,
    canCorrect,
    fields: {
      stage: canWrite && canEditStage,
      transaction_type: canWrite && canEditStructure,
      performed_by_operator_id: canWrite,
      correction_reason: canCorrect,
      assignment_buyer_id: canWrite && !buyerDetailsRestricted && canEditBuyer,
      closing_coordinator_operator_id: canWrite && !phase5d,
      acquisition_purchase_price: canWrite
        && Boolean(p.can_view_acquisition_price)
        && !acquisitionPriceRestricted
        && canEditFinancials,
      buyer_assignment_price: Boolean(p.can_manage_financials),
      expected_assignment_fee: Boolean(p.can_manage_financials),
      actual_assignment_fee: Boolean(p.can_manage_financials),
      actual_assignment_costs: Boolean(p.can_manage_financials),
      assignment_signed_at: canWrite && canEditSignedAt,
      closed_at: canWrite && canCloseOutcome,
      closing_target_date: canWrite,
      fell_through_at: canWrite && (!phase5d || canCloseOutcome),
      fell_through_reason: canWrite && (!phase5d || canCloseOutcome),
      financing_structure: canWrite,
      notes: canWrite,
    },
  };
}

function reconcileDealForm(
  current: DealFormState,
  previousAuthoritative: DealFormState,
  nextAuthoritative: DealFormState,
  nextAuthority: DealFormAuthority,
  submitted: DealFormState | null,
): DealFormState {
  const result = { ...current };
  for (const key of Object.keys(nextAuthoritative) as DealFormKey[]) {
    const draft = current[key];
    const oldValue = previousAuthoritative[key];
    const nextValue = nextAuthoritative[key];
    if (!nextAuthority.fields[key]) {
      // Newly restricted/unauthorized values and drafts are discarded in
      // favor of the server's authoritative (redacted) value.
      result[key] = nextValue;
      continue;
    }
    if (submitted && submitted[key] === draft) {
      // The field was submitted and the mutation succeeded: reconcile with
      // the persisted server response rather than keeping the local draft.
      result[key] = nextValue;
      continue;
    }
    if (draft === oldValue || draft === nextValue) {
      // Untouched or already matching authoritative state: adopt the newest
      // server value so stale clean fields cannot overwrite newer data.
      result[key] = nextValue;
      continue;
    }
    result[key] = draft;
  }
  return result;
}

function parseMoney(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function nullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

type DealFormPayload = {
  stage: Exclude<DealStage, 'not_started'>;
  transaction_type: 'assignment' | 'double_close' | 'sub_to' | 'creative_financing' | 'other';
  performed_by_operator_id: string | null;
  correction_reason: string | null;
  assignment_buyer_id: string | null;
  acquisition_purchase_price: number | null;
  buyer_assignment_price: number | null;
  expected_assignment_fee: number | null;
  actual_assignment_fee: number | null;
  actual_assignment_costs: number | null;
  assignment_signed_at: string | null;
  closed_at: string | null;
  fell_through_at: string | null;
  fell_through_reason: string | null;
  closing_coordinator_operator_id: string | null;
  closing_target_date: string | null;
  financing_structure: string | null;
  notes: string | null;
};

// Normalize every editable form field to its wire value so dirty detection
// compares semantic values (trimmed text, parsed cents-safe dollars, nulls)
// rather than transient input formatting.
function dealFormPayload(form: DealFormState): DealFormPayload {
  return {
    stage: form.stage as Exclude<DealStage, 'not_started'>,
    transaction_type: form.transaction_type as DealFormPayload['transaction_type'],
    performed_by_operator_id: form.performed_by_operator_id || null,
    correction_reason: nullableText(form.correction_reason),
    assignment_buyer_id: form.assignment_buyer_id || null,
    acquisition_purchase_price: parseMoney(form.acquisition_purchase_price),
    buyer_assignment_price: parseMoney(form.buyer_assignment_price),
    expected_assignment_fee: parseMoney(form.expected_assignment_fee),
    actual_assignment_fee: parseMoney(form.actual_assignment_fee),
    actual_assignment_costs: parseMoney(form.actual_assignment_costs),
    assignment_signed_at: nullableText(form.assignment_signed_at),
    closed_at: nullableText(form.closed_at),
    fell_through_at: nullableText(form.fell_through_at),
    fell_through_reason: nullableText(form.fell_through_reason),
    closing_coordinator_operator_id: form.closing_coordinator_operator_id || null,
    closing_target_date: nullableText(form.closing_target_date),
    financing_structure: nullableText(form.financing_structure),
    notes: nullableText(form.notes),
  };
}

// Only intentionally changed fields that the current authorization still
// allows may be sent in a generic update; untouched financials, buyers and
// other concurrently modified server values must stay omitted.
function dirtyAuthorizedDealPayload(
  form: DealFormState,
  baseline: DealFormState,
  authority: DealFormAuthority,
): DealUpdatePayload {
  const current = dealFormPayload(form);
  const previous = dealFormPayload(baseline);
  const payload: DealUpdatePayload = {};
  if (authority.fields.stage && current.stage !== previous.stage) payload.stage = current.stage;
  if (authority.fields.transaction_type && current.transaction_type !== previous.transaction_type) {
    payload.transaction_type = current.transaction_type;
  }
  if (authority.fields.performed_by_operator_id && current.performed_by_operator_id !== previous.performed_by_operator_id) {
    payload.performed_by_operator_id = current.performed_by_operator_id;
  }
  if (authority.fields.correction_reason && current.correction_reason !== previous.correction_reason) {
    payload.correction_reason = current.correction_reason;
  }
  if (authority.fields.assignment_buyer_id && current.assignment_buyer_id !== previous.assignment_buyer_id) {
    payload.assignment_buyer_id = current.assignment_buyer_id;
  }
  if (authority.fields.acquisition_purchase_price && current.acquisition_purchase_price !== previous.acquisition_purchase_price) {
    payload.acquisition_purchase_price = current.acquisition_purchase_price;
  }
  if (authority.fields.buyer_assignment_price && current.buyer_assignment_price !== previous.buyer_assignment_price) {
    payload.buyer_assignment_price = current.buyer_assignment_price;
  }
  if (authority.fields.expected_assignment_fee && current.expected_assignment_fee !== previous.expected_assignment_fee) {
    payload.expected_assignment_fee = current.expected_assignment_fee;
  }
  if (authority.fields.actual_assignment_fee && current.actual_assignment_fee !== previous.actual_assignment_fee) {
    payload.actual_assignment_fee = current.actual_assignment_fee;
  }
  if (authority.fields.actual_assignment_costs && current.actual_assignment_costs !== previous.actual_assignment_costs) {
    payload.actual_assignment_costs = current.actual_assignment_costs;
  }
  if (authority.fields.assignment_signed_at && current.assignment_signed_at !== previous.assignment_signed_at) {
    payload.assignment_signed_at = current.assignment_signed_at;
  }
  if (authority.fields.closed_at && current.closed_at !== previous.closed_at) {
    payload.closed_at = current.closed_at;
  }
  if (authority.fields.fell_through_at && current.fell_through_at !== previous.fell_through_at) {
    payload.fell_through_at = current.fell_through_at;
  }
  if (authority.fields.fell_through_reason && current.fell_through_reason !== previous.fell_through_reason) {
    payload.fell_through_reason = current.fell_through_reason;
  }
  if (authority.fields.closing_coordinator_operator_id && current.closing_coordinator_operator_id !== previous.closing_coordinator_operator_id) {
    payload.closing_coordinator_operator_id = current.closing_coordinator_operator_id;
  }
  if (authority.fields.closing_target_date && current.closing_target_date !== previous.closing_target_date) {
    payload.closing_target_date = current.closing_target_date;
  }
  if (authority.fields.financing_structure && current.financing_structure !== previous.financing_structure) {
    payload.financing_structure = current.financing_structure;
  }
  if (authority.fields.notes && current.notes !== previous.notes) {
    payload.notes = current.notes;
  }
  return payload;
}

// A nonexistent deal's authoritative stage is not_started; the form's
// buyer_interest value is only a display default and must not be mistaken for
// an unchanged persisted baseline when explicitly starting deal tracking.
function creationBaselineForm(detail: DealDetailResponse): DealFormState {
  const baseline = emptyForm(detail);
  baseline.stage = detail.deal.stage || 'not_started';
  return baseline;
}

function creationAuthorizedDealPayload(
  form: DealFormState,
  baseline: DealFormState,
  authority: DealFormAuthority,
): DealUpdatePayload {
  const payload = dirtyAuthorizedDealPayload(form, baseline, authority);
  const stage = dealFormPayload(form).stage;
  // Starting deal tracking persists the default Buyer Interest stage even for
  // phase-5D writers whose existing-deal lifecycle stage edits are restricted.
  if (payload.stage === undefined && authority.canWrite && stage === 'buyer_interest') {
    payload.stage = stage;
  }
  return payload;
}

function intersectDealFormAuthority(a: DealFormAuthority, b: DealFormAuthority): DealFormAuthority {
  const fields = {} as Record<DealFormKey, boolean>;
  for (const key of Object.keys(a.fields) as DealFormKey[]) {
    fields[key] = a.fields[key] && b.fields[key];
  }
  return {
    fields,
    canWrite: a.canWrite && b.canWrite,
    canManageEngagements: a.canManageEngagements && b.canManageEngagements,
    canManageFinancials: a.canManageFinancials && b.canManageFinancials,
    financialsRestricted: a.financialsRestricted || b.financialsRestricted,
    buyerDetailsRestricted: a.buyerDetailsRestricted || b.buyerDetailsRestricted,
    canCorrect: a.canCorrect && b.canCorrect,
  };
}

function stageVariant(stage: string): 'success' | 'warning' | 'error' | 'info' | 'outline' {
  if (stage === 'closed') return 'success';
  if (stage === 'fell_through') return 'error';
  if (stage === 'assignment_signed' || stage === 'pending_closing') return 'info';
  if (stage === 'assignment_pending' || stage === 'negotiating') return 'warning';
  return 'outline';
}

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `receipt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function MoneySummary(props: { label: string; value: number | null; tone?: string; restricted?: boolean; testId?: string }) {
  return (
    <div class="stat bg-base-100 border border-base-300 rounded-box p-3" data-testid={props.testId}>
      <div class="stat-title text-xs">{props.label}</div>
      <div class={`stat-value text-lg ${props.tone ?? ''}`}>
        {props.restricted
          ? <span class="text-base-content/50" data-testid={props.testId ? `${props.testId}-value` : undefined}>Restricted</span>
          : props.value === null || props.value === undefined ? 'Unknown' : formatCurrency(props.value)}
      </div>
    </div>
  );
}

function EngagementRow(props: {
  engagement: DealEngagement;
  saving: boolean;
  locked: boolean;
  canManage?: boolean;
  onUpdate: (id: string, payload: { status: string; offer_amount: number | null }) => Promise<void>;
}) {
  const { engagement, saving, locked, canManage = true, onUpdate } = props;
  const [status, setStatus] = useState(engagement.status);
  const [offer, setOffer] = useState(engagement.offer_amount != null ? String(engagement.offer_amount) : '');
  useEffect(() => {
    setStatus(engagement.status);
    setOffer(engagement.offer_amount != null ? String(engagement.offer_amount) : '');
  }, [engagement.status, engagement.offer_amount]);

  return (
    <Card className="bg-base-100">
      <CardBody class="gap-3">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">{engagement.buyer_name || 'Buyer'}</CardTitle>
            <p class="text-xs text-base-content/60">
              {engagement.buyer_email || engagement.buyer_phone || 'No contact info'}
              {' · '}{engagement.channel} · updated {formatDateTimeShort(engagement.updated_at)}
            </p>
          </div>
          <Badge variant={engagement.status === 'selected' ? 'success' : engagement.status === 'offer_withdrawn' || engagement.status === 'offer_rejected' || engagement.status === 'not_selected' ? 'error' : 'outline'} size="sm">
            {engagement.status_label}
          </Badge>
        </div>
        {engagement.notes && <p class="text-sm text-base-content/70">{engagement.notes}</p>}
        {engagement.offer_amount !== null && (
          <p class="text-sm font-semibold">Offer: {formatCurrency(engagement.offer_amount)}</p>
        )}
        {engagement.next_follow_up_at && (
          <p class="text-xs text-base-content/50">Next follow-up: {formatDateTimeShort(engagement.next_follow_up_at)}</p>
        )}
        {locked && (
          <p class="text-xs text-warning">Authoritative assignment buyer engagement is locked after assignment execution; reopen/correct the deal to change it.</p>
        )}
        <div class="flex flex-wrap items-end gap-2">
          <FormField label="Status" className="min-w-40">
            <SelectInput disabled={locked || saving || !canManage} value={status} onChange={(e) => setStatus((e.currentTarget as HTMLSelectElement).value)}>
              {ENGAGEMENT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </SelectInput>
          </FormField>
          <FormField label="Offer amount ($)" className="min-w-36">
            <TextInput type="number" min="0" step="100" disabled={locked || saving || !canManage} value={offer} onInput={(e) => setOffer((e.currentTarget as HTMLInputElement).value)} />
          </FormField>
          <Button
            size="sm"
            variant="primary"
            disabled={saving || locked || !canManage}
            onClick={() => onUpdate(engagement.id, { status, offer_amount: parseMoney(offer) })}
          >
            Update
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function ReceiptRow(props: {
  receipt: DealReceipt;
  canManage: boolean;
  canCorrect: boolean;
  saving: boolean;
  onUpdate: (id: string, payload: { amount?: number; received_at?: string | null; evidence_note?: string | null; correction_reason: string; idempotency_key?: string | null }) => Promise<boolean>;
  onVoid: (id: string, payload: { correction_reason: string; idempotency_key?: string | null }) => Promise<boolean>;
}) {
  const { receipt, canManage, canCorrect, saving } = props;
  const [amount, setAmount] = useState(receipt.amount != null ? String(receipt.amount) : '');
  const [receivedAt, setReceivedAt] = useState(receipt.received_at ? receipt.received_at.slice(0, 10) : '');
  const [reason, setReason] = useState('');
  const correctKeyRef = useRef<string>('');
  const voidKeyRef = useRef<string>('');
  useEffect(() => {
    setAmount(receipt.amount != null ? String(receipt.amount) : '');
    setReceivedAt(receipt.received_at ? receipt.received_at.slice(0, 10) : '');
    setReason('');
    correctKeyRef.current = '';
    voidKeyRef.current = '';
  }, [receipt.id, receipt.amount, receipt.received_at, receipt.status]);
  const active = receipt.status === 'active';
  return (
    <tr>
      <td class="text-xs whitespace-nowrap">{formatDateTimeShort(receipt.received_at)}</td>
      <td class="text-right font-semibold">{receipt.amount === null ? 'Unknown' : formatCurrency(receipt.amount)}</td>
      <td class="text-xs">{receipt.recorded_by_name || '—'}</td>
      <td class="text-xs">{receipt.evidence_note || receipt.evidence_reference || '—'}</td>
      <td><Badge variant={active ? 'success' : 'outline'} size="sm">{receipt.status}{receipt.void_reason ? ` · ${receipt.void_reason}` : ''}</Badge></td>
      {canManage && (
        <td>
          {active ? (
            <div class="flex flex-wrap items-end gap-1">
              <TextInput type="number" min="0" step="100" class="input-xs w-24" value={amount} onInput={(e: any) => setAmount(e.currentTarget.value)} aria-label="Receipt amount" />
              <TextInput type="date" class="input-xs w-36" value={receivedAt} onInput={(e: any) => setReceivedAt(e.currentTarget.value)} aria-label="Receipt date" />
              <TextInput class="input-xs w-44" value={reason} onInput={(e: any) => setReason(e.currentTarget.value)} placeholder="Correction reason (required)" aria-label="Correction reason" />
              <Button
                size="xs"
                variant="ghost"
                disabled={saving || reason.trim().length < 3}
                onClick={async () => {
                  if (!correctKeyRef.current) correctKeyRef.current = newIdempotencyKey();
                  const ok = await props.onUpdate(receipt.id, {
                    amount: parseMoney(amount) ?? undefined,
                    received_at: nullableText(receivedAt),
                    correction_reason: reason.trim(),
                    idempotency_key: correctKeyRef.current,
                  });
                  if (ok) {
                    correctKeyRef.current = '';
                    setReason('');
                  }
                }}
              >
                Correct
              </Button>
              {canCorrect && (
                <Button
                  size="xs"
                  variant="warning"
                  disabled={saving || reason.trim().length < 3}
                  onClick={async () => {
                    if (!voidKeyRef.current) voidKeyRef.current = newIdempotencyKey();
                    const ok = await props.onVoid(receipt.id, {
                      correction_reason: reason.trim(),
                      idempotency_key: voidKeyRef.current,
                    });
                    if (ok) {
                      voidKeyRef.current = '';
                      setReason('');
                    }
                  }}
                >
                  Void
                </Button>
              )}
            </div>
          ) : <span class="text-xs text-base-content/50">Voided {receipt.voided_at ? formatDateTimeShort(receipt.voided_at) : ''}</span>}
        </td>
      )}
    </tr>
  );
}

export interface DealsPresenterProps {
  list: DealsListResponse | null;
  page: number;
  setPage: (p: number) => void;
  stageFilter: string;
  setStageFilter: (s: string) => void;
  scopeFilter?: string;
  setScopeFilter?: (s: string) => void;
  responsibilityFilter?: string;
  setResponsibilityFilter?: (s: string) => void;
  availableScopes?: string[];
  selectedLeadId: string | null;
  detail: DealDetailResponse | null;
  buyers: DealBuyerOption[];
  operators: { id: string; display_name: string }[];
  isLoading: boolean;
  detailLoading: boolean;
  saving: boolean;
  error: string | null;
  success: string | null;
  loadList: () => Promise<void>;
  loadDetail: (leadId: string) => Promise<void>;
  clearDetail: () => void;
  saveDeal: (payload: DealUpdatePayload) => Promise<DealDetailResponse | boolean | null | void>;
  addEngagement: (payload: {
    buyer_id: string;
    status?: string;
    channel?: string;
    offer_amount?: number | null;
    notes?: string | null;
  }) => Promise<void>;
  updateEngagement: (id: string, payload: { status?: string; offer_amount?: number | null }) => Promise<void>;
  recordEmailReply: (payload: {
    engagement_id?: string | null;
    buyer_id?: string | null;
    from_email?: string | null;
    subject?: string | null;
    evidence_note: string;
  }) => Promise<void>;
  createReceipt: (payload: {
    amount: number;
    received_at?: string | null;
    evidence_note?: string | null;
    evidence_reference?: string | null;
    idempotency_key?: string | null;
  }) => Promise<boolean>;
  updateReceipt: (receiptId: string, payload: {
    amount?: number;
    received_at?: string | null;
    evidence_note?: string | null;
    evidence_reference?: string | null;
    correction_reason: string;
    idempotency_key?: string | null;
  }) => Promise<boolean>;
  voidReceipt: (receiptId: string, payload: { correction_reason: string; idempotency_key?: string | null }) => Promise<boolean>;
  /** Phase 5E.6 authorized deal-context embedding (no list chrome). */
  contextMode?: boolean;
  contextTitle?: string;
  focusDealId?: string | null;
  focusTaskId?: string | null;
  focusHandoffId?: string | null;
  onRefreshDetail?: () => void | Promise<void>;
}

export function DealsPresenter(props: DealsPresenterProps) {
  const { detail, list, buyers, operators, saving } = props;
  const [form, setForm] = useState<DealFormState | null>(null);
  const [selectedBuyerId, setSelectedBuyerId] = useState('');
  const [newStatus, setNewStatus] = useState('interested');
  const [newChannel, setNewChannel] = useState('call');
  const [newOffer, setNewOffer] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [replyEngagementId, setReplyEngagementId] = useState('');
  const [replyFrom, setReplyFrom] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [replyNote, setReplyNote] = useState('');
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptDate, setReceiptDate] = useState('');
  const [receiptNote, setReceiptNote] = useState('');
  const [editTerminal, setEditTerminal] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const receiptKeyRef = useRef<string>('');
  const formLeadIdRef = useRef<string | null | undefined>(undefined);
  const baselineFormRef = useRef<DealFormState | null>(null);
  const formAuthorityRef = useRef<DealFormAuthority | null>(null);
  const pendingSubmissionRef = useRef<{ id: number; leadId: string; form: DealFormState; resolved: boolean } | null>(null);
  const submissionIdRef = useRef(0);
  const latestDetailRef = useRef<DealDetailResponse | null>(detail);
  latestDetailRef.current = detail;
  const latestSelectedLeadIdRef = useRef<string | null>(props.selectedLeadId ?? null);
  latestSelectedLeadIdRef.current = props.selectedLeadId ?? null;

  const resetDealDrafts = () => {
    setSelectedBuyerId('');
    setNewStatus('interested');
    setNewChannel('call');
    setNewOffer('');
    setNewNotes('');
    setReplyEngagementId('');
    setReplyFrom('');
    setReplySubject('');
    setReplyNote('');
    setReceiptAmount('');
    setReceiptDate('');
    setReceiptNote('');
    setEditTerminal(false);
    receiptKeyRef.current = '';
    setLocalError(null);
  };

  const clearDraftsForRevocation = (prev: DealFormAuthority, next: DealFormAuthority) => {
    let revoked = false;
    const financialsWritable = (a: DealFormAuthority) => a.canManageFinancials && !a.financialsRestricted;
    if (financialsWritable(prev) && !financialsWritable(next)) {
      setReceiptAmount('');
      setReceiptDate('');
      setReceiptNote('');
      receiptKeyRef.current = '';
      revoked = true;
    }
    const buyerDraftsWritable = (a: DealFormAuthority) =>
      a.canManageEngagements && !a.buyerDetailsRestricted;
    if (buyerDraftsWritable(prev) && !buyerDraftsWritable(next)) {
      setSelectedBuyerId('');
      setNewStatus('interested');
      setNewChannel('call');
      setNewOffer('');
      setNewNotes('');
      setReplyEngagementId('');
      setReplyFrom('');
      setReplySubject('');
      setReplyNote('');
      revoked = true;
    }
    if (prev.canCorrect && !next.canCorrect) {
      setEditTerminal(false);
      revoked = true;
    }
    if (revoked) setLocalError(null);
  };

  useEffect(() => {
    const leadId = detail?.lead.id ?? null;
    if (leadId !== formLeadIdRef.current) {
      setForm(detail ? emptyForm(detail) : null);
      resetDealDrafts();
      formLeadIdRef.current = leadId;
      baselineFormRef.current = detail ? emptyForm(detail) : null;
      formAuthorityRef.current = detail ? dealFormAuthority(detail) : null;
      pendingSubmissionRef.current = null;
      return;
    }
    if (!detail) {
      baselineFormRef.current = null;
      formAuthorityRef.current = null;
      pendingSubmissionRef.current = null;
      return;
    }
    const nextAuthoritative = emptyForm(detail);
    const nextAuthority = dealFormAuthority(detail);
    const previousAuthoritative = baselineFormRef.current ?? nextAuthoritative;
    const previousAuthority = formAuthorityRef.current ?? nextAuthority;
    const pending = pendingSubmissionRef.current;
    const submitted =
      pending && pending.leadId === leadId && pending.resolved ? pending.form : null;
    if (submitted) pendingSubmissionRef.current = null;
    clearDraftsForRevocation(previousAuthority, nextAuthority);
    setForm((current) => (
      current
        ? reconcileDealForm(current, previousAuthoritative, nextAuthoritative, nextAuthority, submitted)
        : nextAuthoritative
    ));
    baselineFormRef.current = nextAuthoritative;
    formAuthorityRef.current = nextAuthority;
  }, [detail]);

  const filteredItems = useMemo(() => {
    const items = list?.items ?? [];
    if (!props.stageFilter) return items;
    if (props.stageFilter === 'not_started') return items.filter((d) => d.stage === 'not_started');
    return items.filter((d) => d.stage === props.stageFilter);
  }, [list, props.stageFilter]);

  const handleSaveDeal = async () => {
    if (!form || !detail) return;
    setLocalError(null);
    const phase5d = Boolean(detail.permissions?.phase5d);
    const creating = !detail.deal.deal_exists;
    const terminal = ['closed', 'fell_through'].includes(detail.deal.stage);
    const baseline = creating
      ? creationBaselineForm(detail)
      : (baselineFormRef.current ?? emptyForm(detail));
    const authority = formAuthorityRef.current ?? dealFormAuthority(detail);
    const currentPayload = dealFormPayload(form);
    const baselinePayload = dealFormPayload(baseline);
    const stageChanged = currentPayload.stage !== baselinePayload.stage;
    if (!authority.canWrite) {
      setLocalError('You do not have permission to update this deal.');
      return;
    }
    if (phase5d) {
      if (creating) {
        const stageError = phase5dCreationStageError(
          currentPayload.stage,
          detail.permissions || {},
        );
        if (stageError) {
          setLocalError(stageError);
          return;
        }
      } else if (stageChanged) {
        const stageError = phase5dStageTransitionError(
          baselinePayload.stage,
          currentPayload.stage,
          currentPayload.transaction_type,
          form.correction_reason,
          detail.permissions || {},
        );
        if (stageError) {
          setLocalError(stageError);
          return;
        }
      }
    }
    if (
      creating
      && currentPayload.transaction_type !== baselinePayload.transaction_type
      && !authority.fields.transaction_type
    ) {
      setLocalError('Changing the transaction structure requires disposition management or correction permission.');
      return;
    }
    if (terminal && !form.correction_reason.trim()) {
      setLocalError('An audited correction/reopen reason is required when editing a terminal deal.');
      return;
    }
    // Buyer details may be authoritatively redacted for restricted participants;
    // an unknown/redacted buyer must not be treated as a genuinely missing one.
    const buyerUnknown = authority.buyerDetailsRestricted;
    if (
      form.transaction_type === 'assignment'
      && ['assignment_signed', 'pending_closing', 'closed'].includes(form.stage)
      && !form.assignment_buyer_id
      && !buyerUnknown
    ) {
      setLocalError('Select the assignment buyer before signing the assignment or closing.');
      return;
    }
    const payload = creating
      ? creationAuthorizedDealPayload(form, baseline, authority)
      : dirtyAuthorizedDealPayload(form, baseline, authority);
    if (Object.keys(payload).length === 0) {
      setLocalError(null);
      return;
    }
    const submittedForm = { ...form };
    const submittedLeadId = detail.lead.id;
    const submissionId = ++submissionIdRef.current;
    pendingSubmissionRef.current = {
      id: submissionId,
      leadId: submittedLeadId,
      form: submittedForm,
      resolved: false,
    };
    const result = await props.saveDeal(payload);
    const pending = pendingSubmissionRef.current;
    const stillOwnsForm = pending?.id === submissionId
      && pending.leadId === submittedLeadId
      && latestSelectedLeadIdRef.current === submittedLeadId
      && (latestDetailRef.current?.lead.id ?? null) === submittedLeadId;
    if (!stillOwnsForm) return;
    setEditTerminal(false);
    if (result === false || result === null) {
      pendingSubmissionRef.current = null;
      return;
    }
    if (
      result
      && typeof result === 'object'
      && 'deal' in result
      && 'lead' in result
      && result.lead?.id === submittedLeadId
    ) {
      const persisted = result as DealDetailResponse;
      const persistedAuthoritative = emptyForm(persisted);
      const persistedAuthority = dealFormAuthority(persisted);
      const currentDetail = latestDetailRef.current;
      const currentAuthoritative = currentDetail && currentDetail.lead.id === submittedLeadId
        ? emptyForm(currentDetail)
        : persistedAuthoritative;
      const currentAuthority = currentDetail && currentDetail.lead.id === submittedLeadId
        ? dealFormAuthority(currentDetail)
        : persistedAuthority;
      const nextAuthority = intersectDealFormAuthority(persistedAuthority, currentAuthority);
      const nextAuthoritative = { ...persistedAuthoritative };
      for (const key of Object.keys(nextAuthoritative) as DealFormKey[]) {
        if (!nextAuthority.fields[key]) nextAuthoritative[key] = currentAuthoritative[key];
      }
      const previousAuthoritative = baselineFormRef.current ?? nextAuthoritative;
      const previousAuthority = formAuthorityRef.current ?? nextAuthority;
      clearDraftsForRevocation(previousAuthority, nextAuthority);
      setForm((current) => (
        current
          ? reconcileDealForm(current, previousAuthoritative, nextAuthoritative, nextAuthority, submittedForm)
          : nextAuthoritative
      ));
      baselineFormRef.current = nextAuthoritative;
      formAuthorityRef.current = nextAuthority;
      pendingSubmissionRef.current = null;
    } else {
      pendingSubmissionRef.current = {
        id: submissionId,
        leadId: submittedLeadId,
        form: submittedForm,
        resolved: true,
      };
    }
  };

  const handleAddEngagement = async () => {
    if (!canManageEngagements) {
      setLocalError('Buyer engagement changes require Phase 5D disposition management permission.');
      return;
    }
    if (!selectedBuyerId) {
      setLocalError('Select a buyer for the engagement.');
      return;
    }
    const executed = Boolean(detail?.deal.assignment_signed_at || detail?.deal.closed_at);
    if (executed && newStatus === 'selected') {
      setLocalError('The assignment buyer is locked after assignment execution; use an audited deal correction/reopening to change it.');
      return;
    }
    setLocalError(null);
    await props.addEngagement({
      buyer_id: selectedBuyerId,
      status: newStatus,
      channel: newChannel,
      offer_amount: parseMoney(newOffer),
      notes: nullableText(newNotes),
    });
    setSelectedBuyerId('');
    setNewOffer('');
    setNewNotes('');
  };

  const handleReply = async () => {
    if (!canManageEngagements) {
      setLocalError('Recording buyer email replies requires Phase 5D disposition management permission.');
      return;
    }
    if (replyNote.trim().length < 3) {
      setLocalError('Add a brief evidence note describing the verified email reply.');
      return;
    }
    setLocalError(null);
    const engagement = detail?.engagements.find((e) => e.id === replyEngagementId);
    await props.recordEmailReply({
      engagement_id: replyEngagementId || null,
      buyer_id: engagement?.buyer_id ?? null,
      from_email: nullableText(replyFrom),
      subject: nullableText(replySubject),
      evidence_note: replyNote.trim(),
    });
    setReplyFrom('');
    setReplySubject('');
    setReplyNote('');
    setReplyEngagementId('');
  };

  const buyerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of buyers) {
      map.set(b.id, `${b.full_name || 'Buyer'}${b.qualification_status ? ` · ${b.qualification_status}` : ''}`);
    }
    for (const e of detail?.engagements ?? []) {
      if (!map.has(e.buyer_id)) map.set(e.buyer_id, e.buyer_name || 'Buyer');
    }
    if (detail?.deal.assignment_buyer_id) {
      map.set(detail.deal.assignment_buyer_id, detail.deal.assignment_buyer_name || 'Buyer');
    }
    return Array.from(map.entries());
  }, [buyers, detail]);

  const terminalLocked = Boolean(detail && ['closed', 'fell_through'].includes(detail.deal.stage));
  const executedAssignment = Boolean(detail?.deal.assignment_signed_at || detail?.deal.closed_at);
  const phase5d = Boolean(detail?.permissions?.phase5d);
  const canManageEngagements = !phase5d || Boolean(detail?.permissions?.can_manage_engagements);
  const canCorrectDeal = Boolean(detail?.permissions?.can_correct);
  const canCloseDeal = Boolean(detail?.permissions?.can_close);
  const canEditStructure = !phase5d || canManageEngagements || canCorrectDeal;
  const canEditStage = !phase5d || canManageEngagements || canCloseDeal || canCorrectDeal;
  const canEditBuyer = !phase5d || ((canManageEngagements || canCorrectDeal) && !executedAssignment);
  const canEditFinancials = !phase5d || Boolean(detail?.permissions?.can_manage_financials);
  const canEditSignedAt = !phase5d || canCorrectDeal;
  const canCloseOutcome = !phase5d || canCloseDeal || canCorrectDeal;
  const contextMode = Boolean(props.contextMode);
  const canWriteDeal = Boolean(detail?.permissions?.can_write);
  const readOnlyLifecycle = Boolean(contextMode && detail && !canWriteDeal && !canCorrectDeal);
  const buyerDetailsRestricted = Boolean(detail && (
    detail.deal.buyer_details_restricted
    || (phase5d && !detail.permissions?.can_view_buyer_details && !canManageEngagements)
  ));
  const financialsRestricted = Boolean(detail && (
    detail.deal.disposition_financials_restricted
    || (phase5d && !detail.permissions?.can_view_disposition_financials && !detail.permissions?.can_manage_financials)
  ));
  const acquisitionPriceRestricted = Boolean(detail?.deal.acquisition_price_restricted);
  const focusDealMismatch = Boolean(
    contextMode && detail && props.focusDealId
    && (detail.deal.deal_id || null) !== props.focusDealId
  );
  const stageOptions = phase5d
    ? phase5dStageOptionsFor(form?.transaction_type || 'assignment', form?.stage || '', detail?.permissions || {})
    : stageOptionsFor(form?.transaction_type || 'assignment');

  return (
    <div class="space-y-6">
      <PageHeader
        title={contextMode ? (props.contextTitle || 'Authorized deal context') : 'Deals'}
        actions={
          <div class="flex flex-wrap items-end gap-2">
            {!contextMode && (
              <>
                <FormField label="Stage filter" className="min-w-44">
                  <SelectInput value={props.stageFilter} onChange={(e) => { props.setStageFilter((e.currentTarget as HTMLSelectElement).value); props.setPage(1); }}>
                    <option value="">All stages</option>
                    {Object.entries(STAGE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </SelectInput>
                </FormField>
                {props.setScopeFilter && (
                  <FormField label="Scope" className="min-w-36">
                    <SelectInput
                      value={props.scopeFilter || ''}
                      onChange={(e) => {
                        props.setScopeFilter?.((e.currentTarget as HTMLSelectElement).value);
                        props.setPage(1);
                      }}
                      data-testid="deals-scope-filter"
                    >
                      <option value="">Default scope</option>
                      {(props.availableScopes || []).map((scope) => (
                        <option key={scope} value={scope}>
                          {scope === 'mine' ? 'My deals' : scope === 'team' ? 'Team deals' : 'Company deals'}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>
                )}
                {props.setResponsibilityFilter && (
                  <FormField label="Department" className="min-w-44">
                    <SelectInput
                      value={props.responsibilityFilter || ''}
                      onChange={(e) => {
                        props.setResponsibilityFilter?.((e.currentTarget as HTMLSelectElement).value);
                        props.setPage(1);
                      }}
                      data-testid="deals-responsibility-filter"
                    >
                      <option value="">All departments</option>
                      <option value="acquisitions">Acquisitions</option>
                      <option value="dispositions">Dispositions</option>
                      <option value="transaction_coordination">Transaction Coordination</option>
                    </SelectInput>
                  </FormField>
                )}
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => (contextMode
                ? (props.onRefreshDetail ? props.onRefreshDetail() : props.clearDetail())
                : props.loadList())}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {props.error && <Alert variant="error">{props.error}</Alert>}
      {props.success && <Alert variant="success">{props.success}</Alert>}
      {localError && <Alert variant="warning">{localError}</Alert>}

      {detail ? (
        <div class="space-y-6">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              {!contextMode && <Button size="sm" variant="ghost" onClick={props.clearDetail}>← All deals</Button>}
              <h2 class="text-xl font-bold mt-1">{detail.lead.address || detail.lead.owner_name || 'Deal'}</h2>
              <p class="text-sm text-base-content/60">
                {[detail.lead.city, detail.lead.state].filter(Boolean).join(', ')}
                {detail.lead.contract_signed_at && ` · Acquisition contract executed ${formatDateTimeShort(detail.lead.contract_signed_at)}`}
              </p>
            </div>
            <div class="flex items-center gap-2">
              <Badge variant={stageVariant(detail.deal.stage)}>{detail.deal.stage_label}</Badge>
              {detail.deal.assignment_buyer_name
                ? <Badge variant="outline">Buyer: {detail.deal.assignment_buyer_name}</Badge>
                : detail.deal.buyer_details_restricted
                  ? <Badge variant="outline" data-testid="deal-buyer-restricted-badge">Buyer restricted</Badge>
                  : null}
            </div>
          </div>

          {props.detailLoading ? <LoadingBlock /> : focusDealMismatch ? (
            <Alert variant="warning">
              <span data-testid="deal-context-mismatch">
                The linked deal does not match this lead record or is unavailable for your access.
              </span>
            </Alert>
          ) : form && (
            <>
              {detail.deal.deal_exists && detail.deal.deal_id && (
                <DealWorkflowPanel
                  dealId={detail.deal.deal_id}
                  canViewMarketing={Boolean(detail.permissions?.can_view_marketing)}
                  focusHandoffId={props.focusHandoffId || null}
                  focusTaskId={props.focusTaskId || null}
                  onChanged={() => {
                    if (props.onRefreshDetail) return props.onRefreshDetail();
                    if (props.selectedLeadId) return props.loadDetail(props.selectedLeadId);
                  }}
                />
              )}
              {contextMode && detail.permissions?.phase5d === false && (props.focusTaskId || props.focusHandoffId) && (
                <Alert variant="warning">
                  <span data-testid="deal-context-linked-workflow-unavailable">
                    The linked {props.focusTaskId ? 'task' : 'handoff'} is unavailable because the deal workflow is disabled.
                  </span>
                </Alert>
              )}
              {(acquisitionPriceRestricted || financialsRestricted || buyerDetailsRestricted) && (
                <Alert variant="info">
                  <span data-testid="deal-redaction-notice">
                    Some acquisition, disposition financial, or buyer fields are restricted for your access scope.
                  </span>
                </Alert>
              )}
              <Card>
                <CardBody class="gap-4">
                  <CardTitle className="text-base">{'Lifecycle & financials'}</CardTitle>
                  <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <MoneySummary label="Acquisition contract price" value={detail.deal.acquisition_purchase_price} restricted={acquisitionPriceRestricted} testId="deal-acquisition-price" />
                    <MoneySummary label="Buyer assignment price" value={detail.deal.buyer_assignment_price} restricted={financialsRestricted} testId="deal-buyer-assignment-price-summary" />
                    <MoneySummary label="Expected assignment fee" value={detail.deal.expected_assignment_fee} restricted={financialsRestricted} />
                    <MoneySummary label="Actual assignment fee" value={detail.deal.actual_assignment_fee} restricted={financialsRestricted} />
                    <MoneySummary label="Funds received" value={detail.deal.funds_received} restricted={financialsRestricted} />
                    <MoneySummary label="Outstanding" value={detail.deal.outstanding_receivables} tone={detail.deal.outstanding_receivables ? 'text-warning' : ''} restricted={financialsRestricted} />
                    <MoneySummary label="Gross profit" value={detail.deal.deal_gross_profit} restricted={financialsRestricted} />
                    <div class="stat bg-base-100 border border-base-300 rounded-box p-3">
                      <div class="stat-title text-xs">Closing coordinator</div>
                      <div class="stat-value text-sm font-semibold">{detail.deal.closing_coordinator_name || 'Unassigned'}</div>
                    </div>
                  </div>
                  {(terminalLocked && !editTerminal) || readOnlyLifecycle ? (
                    <div class="space-y-3">
                      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                        <div><span class="text-base-content/50">Structure:</span> {TRANSACTION_TYPES.find((t) => t.value === (detail.deal.transaction_type || 'assignment'))?.label || detail.deal.transaction_type}</div>
                        <div><span class="text-base-content/50">Buyer:</span> {detail.deal.buyer_details_restricted ? 'Restricted' : (detail.deal.assignment_buyer_name || '—')}</div>
                        <div><span class="text-base-content/50">Assignment signed:</span> {detail.deal.assignment_signed_at ? formatDateTimeShort(detail.deal.assignment_signed_at) : 'Not applicable'}</div>
                        <div><span class="text-base-content/50">Closed:</span> {detail.deal.closed_at ? formatDateTimeShort(detail.deal.closed_at) : '—'}</div>
                        <div><span class="text-base-content/50">Closing target:</span> {detail.deal.closing_target_date || 'Unknown'}</div>
                        <div><span class="text-base-content/50">Fell through:</span> {detail.deal.fell_through_at ? formatDateTimeShort(detail.deal.fell_through_at) : '—'}</div>
                        <div class="lg:col-span-2"><span class="text-base-content/50">Notes:</span> {detail.deal.notes || '—'}</div>
                      </div>
                      {terminalLocked ? (
                        <>
                          <Alert variant="info">
                            This is a terminal deal. Historical lifecycle and financial edits are locked behind an authorized, audited correction/reopening action.
                          </Alert>
                          {detail.permissions?.can_correct ? (
                            <Button variant="warning" size="sm" onClick={() => setEditTerminal(true)} data-testid="deal-open-correction">
                              Correct / reopen deal
                            </Button>
                          ) : (
                            <p class="text-xs text-base-content/50">Only a manager or administrator with correction permission can reopen or correct this deal.</p>
                          )}
                        </>
                      ) : (
                        <Alert variant="info">
                          <span data-testid="deal-readonly-lifecycle">
                            You have read-only access to this deal lifecycle. Editing actions are not available for your access scope.
                          </span>
                        </Alert>
                      )}
                    </div>
                  ) : (
                  <>
                  <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    <FormField label="Transaction structure" hint="Creative/non-assignment structures do not require a fictional assignment agreement.">
                      <SelectInput
                        data-testid="deal-transaction-type"
                        value={form.transaction_type}
                        disabled={!detail.permissions?.can_write || !canEditStructure}
                        onChange={(e) => {
                          const nextType = (e.currentTarget as HTMLSelectElement).value;
                          const allowed = stageOptionsFor(nextType);
                          setForm({
                            ...form,
                            transaction_type: nextType,
                            stage: allowed.includes(form.stage) ? form.stage : (nextType === 'assignment' ? form.stage : 'pending_closing'),
                          });
                        }}
                      >
                        {TRANSACTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </SelectInput>
                    </FormField>
                    <FormField label="Deal stage" hint={phase5d ? 'Assignment Signed is recorded only through verified assignment execution evidence; closing/fell-through require explicit Phase 5D authority.' : undefined}>
                      <SelectInput data-testid="deal-stage" value={form.stage} disabled={!detail.permissions?.can_write || !canEditStage} onChange={(e) => setForm({ ...form, stage: (e.currentTarget as HTMLSelectElement).value })}>
                        {stageOptions.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
                      </SelectInput>
                    </FormField>
                    <FormField label="Performed by (contribution credit)" hint="Separate from the employee recording this update; managers/TC recording a milestone should select the actual contributor.">
                      <SelectInput value={form.performed_by_operator_id} disabled={!detail.permissions?.can_write} onChange={(e) => setForm({ ...form, performed_by_operator_id: (e.currentTarget as HTMLSelectElement).value })}>
                        <option value="">Recorded by me / no extra contributor</option>
                        {operators.map((op) => <option key={op.id} value={op.id}>{op.display_name}</option>)}
                      </SelectInput>
                    </FormField>
                    <FormField label="Correction / reopen reason" hint="Required for reopening a closed/fell-through deal or correcting milestone dates.">
                      <TextInput data-testid="deal-correction-reason" value={form.correction_reason} disabled={!detail.permissions?.can_correct} onInput={(e) => setForm({ ...form, correction_reason: (e.currentTarget as HTMLInputElement).value })} placeholder="Audited reason when correcting or reopening" />
                    </FormField>
                    <FormField label="Assignment buyer" hint={phase5d ? 'Executed buyers are preserved; use buyer engagement workflow or renewed marketing.' : undefined}>
                      <SelectInput data-testid="deal-assignment-buyer" value={form.assignment_buyer_id} disabled={!detail.permissions?.can_write || !!detail.deal.buyer_details_restricted || !canEditBuyer} onChange={(e) => setForm({ ...form, assignment_buyer_id: (e.currentTarget as HTMLSelectElement).value })}>
                        <option value="">Select buyer...</option>
                        {buyerOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </SelectInput>
                    </FormField>
                    <FormField label="Closing coordinator" hint={phase5d ? 'Departmental responsibilities are assigned through the deal workflow responsibility controls.' : undefined}>
                      <SelectInput data-testid="deal-closing-coordinator" value={form.closing_coordinator_operator_id} disabled={!detail.permissions?.can_write || phase5d} onChange={(e) => setForm({ ...form, closing_coordinator_operator_id: (e.currentTarget as HTMLSelectElement).value })}>
                        <option value="">Unassigned</option>
                        {operators.map((op) => <option key={op.id} value={op.id}>{op.display_name}</option>)}
                      </SelectInput>
                    </FormField>
                    <FormField label="Acquisition contract price ($)">
                      <TextInput type="number" min="0" step="100" disabled={!detail.permissions?.can_write || !detail.permissions?.can_view_acquisition_price || !canEditFinancials} value={form.acquisition_purchase_price} onInput={(e) => setForm({ ...form, acquisition_purchase_price: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Buyer assignment price ($)">
                      <TextInput data-testid="deal-buyer-assignment-price" type="number" min="0" step="100" disabled={!detail.permissions?.can_manage_financials} value={form.buyer_assignment_price} onInput={(e) => setForm({ ...form, buyer_assignment_price: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Expected assignment fee ($)">
                      <TextInput type="number" min="0" step="100" disabled={!detail.permissions?.can_manage_financials} value={form.expected_assignment_fee} onInput={(e) => setForm({ ...form, expected_assignment_fee: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Actual assignment fee ($)">
                      <TextInput type="number" min="0" step="100" disabled={!detail.permissions?.can_manage_financials} value={form.actual_assignment_fee} onInput={(e) => setForm({ ...form, actual_assignment_fee: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Actual assignment costs ($)">
                      <TextInput type="number" min="0" step="100" disabled={!detail.permissions?.can_manage_financials} value={form.actual_assignment_costs} onInput={(e) => setForm({ ...form, actual_assignment_costs: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Assignment signed date" hint={phase5d ? 'Verified assignment execution evidence is required; timestamp changes require an audited correction.' : undefined}>
                      <TextInput type="date" disabled={!detail.permissions?.can_write || form.transaction_type !== 'assignment' || !canEditSignedAt} value={form.assignment_signed_at} onInput={(e) => setForm({ ...form, assignment_signed_at: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Closing completed date">
                      <TextInput type="date" disabled={!detail.permissions?.can_write || !canCloseOutcome} value={form.closed_at} onInput={(e) => setForm({ ...form, closed_at: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Closing target date">
                      <TextInput type="date" disabled={!detail.permissions?.can_write} value={form.closing_target_date} onInput={(e) => setForm({ ...form, closing_target_date: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Fell through date">
                      <TextInput type="date" disabled={!detail.permissions?.can_write || (phase5d && !canCloseOutcome)} value={form.fell_through_at} onInput={(e) => setForm({ ...form, fell_through_at: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                    <FormField label="Fell through reason">
                      <TextInput disabled={!detail.permissions?.can_write || (phase5d && !canCloseOutcome)} value={form.fell_through_reason} onInput={(e) => setForm({ ...form, fell_through_reason: (e.currentTarget as HTMLInputElement).value })} />
                    </FormField>
                  </div>
                  <FormField label="Financing / transaction structure notes">
                    <TextArea rows={2} disabled={!detail.permissions?.can_write} value={form.financing_structure} onInput={(e) => setForm({ ...form, financing_structure: (e.currentTarget as HTMLTextAreaElement).value })} />
                  </FormField>
                  <FormField label="Deal notes">
                    <TextArea data-testid="deal-notes" rows={2} disabled={!detail.permissions?.can_write} value={form.notes} onInput={(e) => setForm({ ...form, notes: (e.currentTarget as HTMLTextAreaElement).value })} />
                  </FormField>
                  <div class="flex flex-wrap items-center gap-2">
                    <Button
                      data-testid="deal-save"
                      variant="primary"
                      onClick={handleSaveDeal}
                      disabled={saving || !detail.permissions?.can_write || (terminalLocked && !form.correction_reason.trim())}
                    >
                      {saving ? 'Saving…' : detail.deal.deal_exists ? (terminalLocked ? 'Save audited correction' : 'Save deal') : 'Start deal tracking'}
                    </Button>
                    {terminalLocked && (
                      <Button variant="ghost" size="sm" onClick={() => { setEditTerminal(false); setForm(emptyForm(detail)); }}>
                        Cancel correction
                      </Button>
                    )}
                    <p class="text-xs text-base-content/50">
                      Leave unknown financial fields blank — blank is stored as unknown, not zero. Purchase price is contract value, not revenue. Actual receipts are recorded separately below by receipt date.
                    </p>
                  </div>
                  </>
                  )}
                </CardBody>
              </Card>

              {financialsRestricted ? (
                <section class="space-y-3" data-testid="deal-receipts-restricted">
                  <h3 class="text-lg font-semibold">Receipts ledger</h3>
                  <Card>
                    <CardBody class="gap-2">
                      <Alert variant="info">
                        Disposition financials and receipt records are restricted for your access scope.
                      </Alert>
                    </CardBody>
                  </Card>
                </section>
              ) : (
              <section class="space-y-3" data-testid="deal-receipts-section">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="text-lg font-semibold">Receipts ledger ({detail.receipts.length})</h3>
                  <span class="text-xs text-base-content/50">Multiple partial receipts are reported by receipt date, separately from closing and assignment execution; corrections and voids are audited.</span>
                </div>
                <Card>
                  <CardBody class="gap-2">
                    <CardTitle className="text-sm">Record a receipt</CardTitle>
                    {detail.permissions?.can_manage_financials ? (
                      <div class="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
                        <FormField label="Amount ($)">
                          <TextInput data-testid="receipt-amount" type="number" min="0" step="100" value={receiptAmount} onInput={(e: any) => setReceiptAmount(e.currentTarget.value)} />
                        </FormField>
                        <FormField label="Receipt date">
                          <TextInput data-testid="receipt-date" type="date" value={receiptDate} onInput={(e: any) => setReceiptDate(e.currentTarget.value)} />
                        </FormField>
                        <FormField label="Evidence / reference">
                          <TextInput data-testid="receipt-evidence" value={receiptNote} onInput={(e: any) => setReceiptNote(e.currentTarget.value)} placeholder="Wire confirmation, check #, closing statement…" />
                        </FormField>
                        <Button
                          data-testid="receipt-add-button"
                          size="sm"
                          variant="primary"
                          disabled={saving || parseMoney(receiptAmount) === null || (parseMoney(receiptAmount) ?? 0) <= 0}
                          onClick={async () => {
                            setLocalError(null);
                            const amount = parseMoney(receiptAmount);
                            if (amount === null || amount <= 0) {
                              setLocalError('Enter a positive receipt amount.');
                              return;
                            }
                            if (!receiptKeyRef.current) receiptKeyRef.current = newIdempotencyKey();
                            const ok = await props.createReceipt({
                              amount,
                              received_at: nullableText(receiptDate),
                              evidence_note: nullableText(receiptNote),
                              idempotency_key: receiptKeyRef.current,
                            });
                            if (ok) {
                              receiptKeyRef.current = '';
                              setReceiptAmount('');
                              setReceiptDate('');
                              setReceiptNote('');
                            }
                          }}
                        >
                          Add receipt
                        </Button>
                      </div>
                    ) : (
                      <p class="text-xs text-base-content/60">Financial permission is required to record or correct receipts.</p>
                    )}
                    {detail.receipts.length > 0 && (
                      <div class="overflow-x-auto mt-2">
                        <table class="table table-sm">
                          <thead><tr><th>Received</th><th class="text-right">Amount</th><th>Recorded by</th><th>Evidence</th><th>Status</th>{detail.permissions?.can_manage_financials && <th>Audited action</th>}</tr></thead>
                          <tbody>
                            {detail.receipts.map((r) => (
                              <ReceiptRow
                                key={r.id}
                                receipt={r}
                                canManage={Boolean(detail.permissions?.can_manage_financials)}
                                canCorrect={Boolean(detail.permissions?.can_correct)}
                                saving={saving}
                                onUpdate={props.updateReceipt}
                                onVoid={props.voidReceipt}
                              />
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardBody>
                </Card>
              </section>
              )}

              {buyerDetailsRestricted ? (
                <section class="space-y-3" data-testid="deal-buyer-restricted-section">
                  <h3 class="text-lg font-semibold">Buyer engagement</h3>
                  <Card>
                    <CardBody class="gap-2">
                      <Alert variant="info">
                        Buyer details, engagements and buyer correspondence are restricted for your access scope.
                      </Alert>
                    </CardBody>
                  </Card>
                </section>
              ) : (
              <section class="space-y-3" data-testid="deal-buyer-engagement-section">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="text-lg font-semibold">Buyer engagement ({detail.engagements.length})</h3>
                  <span class="text-xs text-base-content/50">Multiple buyers may pursue the same deal; rejected or withdrawn negotiations are not completed dispositions.</span>
                </div>
                <Card>
                  <CardBody class="gap-2">
                    <CardTitle className="text-sm">Add buyer engagement</CardTitle>
                    {executedAssignment && (
                      <p class="text-xs text-warning">Assignment execution is complete. The authoritative selected buyer is locked; additional pursuits may be recorded as non-selected only. Reopen/correct the deal to change assignment buyer.</p>
                    )}
                    {!canManageEngagements && (
                      <p class="text-xs text-base-content/60">Buyer engagement changes require Phase 5D disposition management permission for this deal.</p>
                    )}
                    {(!contextMode || canManageEngagements) && (
                    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
                      <FormField label="Buyer">
                        <SelectInput value={selectedBuyerId} disabled={saving || !canManageEngagements} onChange={(e) => setSelectedBuyerId((e.currentTarget as HTMLSelectElement).value)}>
                          <option value="">Select buyer…</option>
                          {buyerOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                        </SelectInput>
                      </FormField>
                      <FormField label="Status">
                        <SelectInput value={newStatus} disabled={saving || !canManageEngagements} onChange={(e) => setNewStatus((e.currentTarget as HTMLSelectElement).value)}>
                          {ENGAGEMENT_STATUSES.map((s) => <option key={s.value} value={s.value} disabled={executedAssignment && s.value === 'selected'}>{s.label}</option>)}
                        </SelectInput>
                      </FormField>
                      <FormField label="Channel">
                        <SelectInput value={newChannel} disabled={saving || !canManageEngagements} onChange={(e) => setNewChannel((e.currentTarget as HTMLSelectElement).value)}>
                          {ENGAGEMENT_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                        </SelectInput>
                      </FormField>
                      <FormField label="Offer ($)">
                        <TextInput type="number" min="0" step="100" disabled={saving || !canManageEngagements} value={newOffer} onInput={(e) => setNewOffer((e.currentTarget as HTMLInputElement).value)} />
                      </FormField>
                      <Button data-testid="deal-add-engagement" size="sm" variant="primary" onClick={handleAddEngagement} disabled={saving || !canManageEngagements}>Add engagement</Button>
                    </div>
                    )}
                    {(!contextMode || canManageEngagements) && (
                    <FormField label="Engagement notes">
                      <TextInput disabled={saving || !canManageEngagements} value={newNotes} onInput={(e) => setNewNotes((e.currentTarget as HTMLInputElement).value)} placeholder="Buyer interest, terms discussed, next step…" />
                    </FormField>
                    )}
                  </CardBody>
                </Card>
                {detail.engagements.length === 0 ? (
                  <EmptyState>No buyers recorded on this deal yet.</EmptyState>
                ) : (
                  <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {detail.engagements.map((eng) => {
                      const engagementLocked = executedAssignment && (
                        eng.buyer_id === detail.deal.assignment_buyer_id || eng.status === 'selected'
                      );
                      return (
                        <EngagementRow
                          key={eng.id}
                          engagement={eng}
                          saving={saving}
                          locked={Boolean(engagementLocked)}
                          canManage={canManageEngagements}
                          onUpdate={props.updateEngagement}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
              )}

              {!buyerDetailsRestricted && (
              <section class="space-y-3" data-testid="deal-email-replies-section">
                <h3 class="text-lg font-semibold">Verified email replies</h3>
                <Card>
                  <CardBody class="gap-2">
                    {!canManageEngagements && (
                      <p class="text-xs text-base-content/60">Recording buyer replies requires Phase 5D disposition management permission for this deal.</p>
                    )}
                    {(!contextMode || canManageEngagements) && (
                    <>
                    <div class="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
                      <FormField label="Buyer engagement">
                        <SelectInput value={replyEngagementId} disabled={saving || !canManageEngagements} onChange={(e) => setReplyEngagementId((e.currentTarget as HTMLSelectElement).value)}>
                          <option value="">Select engagement…</option>
                          {detail.engagements.map((eng) => <option key={eng.id} value={eng.id}>{eng.buyer_name || 'Buyer'} · {eng.status_label}</option>)}
                        </SelectInput>
                      </FormField>
                      <FormField label="From email">
                        <TextInput disabled={saving || !canManageEngagements} value={replyFrom} onInput={(e) => setReplyFrom((e.currentTarget as HTMLInputElement).value)} placeholder="buyer@example.com" />
                      </FormField>
                      <FormField label="Subject">
                        <TextInput disabled={saving || !canManageEngagements} value={replySubject} onInput={(e) => setReplySubject((e.currentTarget as HTMLInputElement).value)} />
                      </FormField>
                      <Button size="sm" variant="primary" onClick={handleReply} disabled={saving || !canManageEngagements || !detail.engagements.length}>Record reply</Button>
                    </div>
                    <FormField label="Evidence note (required)">
                      <TextInput disabled={saving || !canManageEngagements} value={replyNote} onInput={(e) => setReplyNote((e.currentTarget as HTMLInputElement).value)} placeholder="Describe the verified reply and where it was confirmed" />
                    </FormField>
                    </>
                    )}
                    {detail.email_replies.length > 0 && (
                      <div class="overflow-x-auto mt-2">
                        <table class="table table-sm">
                          <thead><tr><th>Received</th><th>Buyer</th><th>From</th><th>Subject</th><th>Evidence</th></tr></thead>
                          <tbody>
                            {detail.email_replies.map((r) => (
                              <tr key={r.id}>
                                <td class="text-xs whitespace-nowrap">{formatDateTimeShort(r.received_at)}</td>
                                <td>{detail.engagements.find((e) => e.id === r.engagement_id)?.buyer_name || 'Buyer'}</td>
                                <td class="text-xs">{r.from_email || '—'}</td>
                                <td class="text-sm">{r.subject || '—'}</td>
                                <td class="text-xs text-base-content/70">{r.evidence_note}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardBody>
                </Card>
              </section>
              )}

              <section class="space-y-3">
                <h3 class="text-lg font-semibold">{'Contributions & history'}</h3>
                <DataTable framed head={<><th>When</th><th>Employee</th><th>Contribution</th><th>Basis</th></>}>
                  {detail.contributions.length === 0 ? (
                    <tr><td colspan={4}><EmptyState>No contribution evidence recorded yet.</EmptyState></td></tr>
                  ) : detail.contributions.map((c) => (
                    <tr key={c.id}>
                      <td class="text-xs whitespace-nowrap">{formatDateTimeShort(c.occurred_at)}</td>
                      <td class="text-sm">{c.operator_name || 'Unknown employee'}</td>
                      <td class="text-sm">{CONTRIBUTION_LABELS[c.contribution_type] || c.contribution_type.replace(/_/g, ' ')}</td>
                      <td class="text-xs">{BASIS_LABELS[c.attribution_basis] || c.attribution_basis}</td>
                    </tr>
                  ))}
                </DataTable>
                {detail.events.length > 0 && (
                  <div class="overflow-x-auto">
                    <table class="table table-xs">
                      <thead><tr><th>Deal history</th><th>Actor</th><th>Stage</th><th>When</th></tr></thead>
                      <tbody>
                        {detail.events.map((ev) => (
                          <tr key={ev.id}>
                            <td class="capitalize">{ev.event_type.replace(/_/g, ' ')}</td>
                            <td>{ev.actor_name || 'System / unrecorded'}</td>
                            <td>{ev.from_stage ? `${STAGE_LABELS[ev.from_stage] || ev.from_stage} → ` : ''}{STAGE_LABELS[ev.to_stage || ''] || ev.to_stage || '—'}</td>
                            <td class="whitespace-nowrap text-xs">{formatDateTimeShort(ev.occurred_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      ) : (
        <>
          {props.isLoading ? <LoadingBlock /> : (
            <>
              {props.detailLoading && <LoadingBlock />}
              {filteredItems.length === 0 ? (
                <EmptyState>No contracted or buyer-stage deals found for this filter.</EmptyState>
              ) : (
                <DataTable
                  framed
                  testId="deals-table"
                  head={<><th>Property / seller</th><th>Lifecycle</th><th>Acquisition contract</th><th>Buyer</th><th class="text-right">Acquisition price</th><th class="text-right">Actual fee</th><th>Updated</th><th /></>}
                >
                  {filteredItems.map((deal) => (
                    <tr key={deal.lead_id}>
                      <td>
                        <div class="font-semibold">{deal.lead_address || deal.lead_owner_name || 'Lead'}</div>
                        <div class="text-xs text-base-content/50">{[deal.lead_city, deal.lead_state].filter(Boolean).join(', ')}</div>
                      </td>
                      <td><Badge variant={stageVariant(deal.stage)}>{deal.stage_label}</Badge></td>
                      <td class="text-xs">{deal.contract_signed_at ? formatDateTimeShort(deal.contract_signed_at) : 'Not recorded'}</td>
                      <td class="text-sm">{deal.assignment_buyer_name || '—'}</td>
                      <td class="text-right">{deal.acquisition_purchase_price === null ? 'Unknown' : formatCurrency(deal.acquisition_purchase_price)}</td>
                      <td class="text-right">{deal.actual_assignment_fee === null ? 'Unknown' : formatCurrency(deal.actual_assignment_fee)}</td>
                      <td class="text-xs whitespace-nowrap">{deal.updated_at ? formatDateTimeShort(deal.updated_at) : '—'}</td>
                      <td class="text-right">
                        <Button size="xs" variant="primary" onClick={() => props.loadDetail(deal.lead_id)}>Open</Button>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
              {list && list.pages > 1 && (
                <div class="flex justify-center mt-4">
                  <Pagination page={list.page} totalPages={list.pages} onPageChange={props.setPage} />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
