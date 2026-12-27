/**
 * frontend/src/lib/postCall.ts
 *
 * Phase 2D unified post-call contracts and vocabulary. Mirrors
 * backend/post_call/schemas.py, backend/calls/constants.py, and the
 * 10-outcome CHECK constraint from migration 094.
 */

export type PostCallOutcome =
  | 'no_answer'
  | 'voicemail'
  | 'busy'
  | 'failed'
  | 'wrong_number'
  | 'brief_contact'
  | 'productive_conversation'
  | 'requested_callback'
  | 'not_interested'
  | 'do_not_contact';

export type EventPurpose = 'follow_up' | 'appointment' | 'callback';
export type CallbackResolutionChoice = 'resolve' | 'keep_outstanding' | 'schedule_next' | 'dismiss';
export type OutcomeState = 'not_required' | 'required' | 'recorded';
export type CallContext = 'direct' | 'queue' | 'adhoc' | 'callback' | 'inbound';

export interface OutcomeOption {
  id: PostCallOutcome;
  label: string;
  kind: 'technical' | 'human';
  meaningful_default?: boolean;
  meaningful_confirmable?: boolean;
  guidance?: string | null;
}

export interface OpenObligationSummary {
  id: string;
  state: string;
  scheduled_for?: string | null;
  assigned_operator_id?: string | null;
  assigned_operator_name?: string | null;
  contact_type?: string | null;
  contact_id?: string | null;
  phone_key?: string | null;
  attempt_count?: number;
  origin?: string;
}

export interface PostCallContext {
  call_id: string;
  call_sid: string | null;
  direction: 'inbound' | 'outbound';
  call_context: string;
  contact_type: 'agent' | 'buyer' | 'lead' | null;
  contact_id: string | null;
  contact_name: string;
  contact_phone: string | null;
  contact_phone_key: string | null;
  relationship_status: string | null;
  relationship_owner_id: string | null;
  relationship_owner_name: string | null;
  is_unknown: boolean;
  lead_kanban_stage: string | null;
  lead_assigned_representative_id: string | null;
  business_outcome: PostCallOutcome | null;
  business_outcome_source: string | null;
  outcome_state: OutcomeState;
  outcome_recorded_at: string | null;
  outcome_recorded_by_operator_id: string | null;
  can_record_outcome: boolean;
  can_correct_outcome: boolean;
  meaningful_interaction: boolean;
  open_obligation: OpenObligationSummary | null;
  candidates: Array<{
    entity_type: string;
    entity_id: string;
    name?: string | null;
    phone?: string | null;
    relationship_status?: string | null;
    owner_operator_id?: string | null;
    do_not_contact?: boolean;
  }>;
  allowed_outcomes: OutcomeOption[];
  guidance: Record<string, string>;
}

export interface ScheduleEventActionPayload {
  type: 'schedule_event';
  purpose: Exclude<EventPurpose, 'callback'>;
  event_time: string;
  assigned_operator_id?: string | null;
  notes?: string | null;
}

export interface RelationshipUpdateActionPayload {
  type: 'relationship_update';
  contact_type?: 'agent' | 'buyer' | null;
  status: string;
  reason?: string | null;
  notes?: string | null;
}

export interface AssignRepresentativeActionPayload {
  type: 'assign_representative';
  operator_id?: string | null;
}

export interface CallbackResolutionActionPayload {
  type: 'callback_resolution';
  obligation_id?: string | null;
  resolution: CallbackResolutionChoice;
  scheduled_for?: string | null;
  timezone?: string | null;
  assigned_operator_id?: string | null;
  notes?: string | null;
  dismissal_reason?:
    | 'duplicate'
    | 'spam'
    | 'wrong_number'
    | 'vendor'
    | 'already_handled'
    | 'no_action_required'
    | 'other';
}

export interface DoNotContactActionPayload {
  type: 'do_not_contact';
  confirmed: true;
  reason?: string | null;
}

export interface AssociateContactActionPayload {
  type: 'associate_contact';
  contact_type: 'agent' | 'buyer' | 'lead';
  contact_id: string;
}

export interface CreateContactActionPayload {
  type: 'create_contact';
  contact_type: 'agent' | 'buyer' | 'lead';
  full_name?: string | null;
  email?: string | null;
  address?: string | null;
  brokerage?: string | null;
  lead_source?: string | null;
  is_nationwide?: boolean;
  markets?: Array<Record<string, unknown>>;
  confirm_duplicate?: boolean;
}

export interface ClassifyPhoneActionPayload {
  type: 'classify_phone';
  classification: 'spam' | 'vendor' | 'wrong_number' | 'unrelated';
  notes?: string | null;
  confirmed?: boolean;
  persist?: boolean;
}

export type PostCallActionPayload =
  | ScheduleEventActionPayload
  | RelationshipUpdateActionPayload
  | AssignRepresentativeActionPayload
  | CallbackResolutionActionPayload
  | DoNotContactActionPayload
  | AssociateContactActionPayload
  | CreateContactActionPayload
  | ClassifyPhoneActionPayload;

export interface PostCallOutcomeSubmitPayload {
  call_id?: string | null;
  call_sid?: string | null;
  business_outcome: PostCallOutcome;
  meaningful_confirmed?: boolean;
  note?: string | null;
  requested_callback_scheduled_for?: string | null;
  requested_callback_timezone?: string | null;
  requested_callback_assignee_id?: string | null;
  actions: PostCallActionPayload[];
}

export interface PostCallActionResults {
  note_ids: string[];
  event_ids: string[];
  relationship_change: Record<string, any> | null;
  lead_assigned_operator_id: string | null;
  callback_obligation_id: string | null;
  callback_obligation_state: string | null;
  callback_resolution: string | null;
  callback_event_id: string | null;
  suppression_id: string | null;
  dismissed_obligation_ids: string[];
  associated_contact: Record<string, any> | null;
  created_contact: Record<string, any> | null;
  classification_id: string | null;
}

export interface PostCallOutcomeResponse {
  call_id: string;
  call_sid: string | null;
  previous_outcome: string | null;
  business_outcome: PostCallOutcome;
  business_outcome_label: string;
  business_outcome_source: string;
  outcome_state: OutcomeState;
  outcome_recorded_at: string | null;
  outcome_recorded_by_operator_id: string | null;
  meaningful_interaction: boolean;
  meaningful_interaction_id: string | null;
  meaningful_created: boolean;
  idempotent_replay: boolean;
  actions: Partial<PostCallActionResults>;
  warnings?: string[];
  correction_reason?: string | null;
}

export interface OutstandingOutcomeItem {
  call_id: string;
  call_sid: string | null;
  direction: 'inbound' | 'outbound';
  created_at: string;
  contact_type: 'agent' | 'buyer' | 'lead' | null;
  contact_id: string | null;
  contact_name: string;
  contact_phone: string | null;
  call_context: string;
  employee_name: string | null;
  open_obligation_id: string | null;
}

export interface OutstandingOutcomesResponse {
  items: OutstandingOutcomeItem[];
  total: number;
}

export const POST_CALL_OUTCOME_LABELS: Record<PostCallOutcome, string> = {
  no_answer: 'No Answer',
  voicemail: 'Voicemail',
  busy: 'Busy',
  failed: 'Failed',
  wrong_number: 'Wrong Number',
  brief_contact: 'Brief Contact',
  productive_conversation: 'Productive Conversation',
  requested_callback: 'Requested Callback',
  not_interested: 'Not Interested',
  do_not_contact: 'Do Not Contact',
};

export const POST_CALL_TECHNICAL_OUTCOMES: PostCallOutcome[] = [
  'no_answer',
  'voicemail',
  'busy',
  'failed',
];

export const POST_CALL_HUMAN_OUTCOMES: PostCallOutcome[] = [
  'wrong_number',
  'brief_contact',
  'productive_conversation',
  'requested_callback',
  'not_interested',
  'do_not_contact',
];

export const POST_CALL_MEANINGFUL_CONFIRMABLE: PostCallOutcome[] = [
  'requested_callback',
  'not_interested',
];

export const POST_CALL_BRIEF_GUIDANCE =
  'Brief Contact: live exchange without substantive business discussion — a greeting, immediate rejection, or a simple request to call later.';
export const POST_CALL_PRODUCTIVE_GUIDANCE =
  'Productive Conversation: substantive business information, qualification, relationship development, or opportunity discussion.';

export const POST_CALL_USER_GUIDANCE: Record<string, string> = {
  brief_contact: 'A live exchange without substantive business discussion — greeting, immediate rejection, or simple request to call later.',
  productive_conversation: 'Substantive business information, qualification, relationship development, or opportunity discussion.',
};

export const RELATIONSHIP_STATUS_OPTIONS = [
  { value: 'Active', label: 'Active' },
  { value: 'Nurture', label: 'Nurture' },
  { value: 'Dormant', label: 'Dormant' },
  { value: 'Disqualified', label: 'Disqualified' },
  { value: 'Cold', label: 'Cold' },
];

export const RELATIONSHIP_REASON_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  Nurture: [
    { value: 'potential_future_inventory', label: 'Potential future inventory' },
    { value: 'interested_in_working_with_dba', label: 'Interested in working with DBA' },
    { value: 'requested_future_contact', label: 'Requested future contact' },
    { value: 'potential_investor_relationship', label: 'Potential investor relationship' },
    { value: 'future_purchasing_availability', label: 'Future purchasing availability' },
    { value: 'other', label: 'Other' },
  ],
  Disqualified: [
    { value: 'irrelevant_business_activity', label: 'Irrelevant business activity' },
    { value: 'no_applicable_investment_interest', label: 'No applicable investment interest' },
    { value: 'invalid_commercial_fit', label: 'Invalid commercial fit' },
    { value: 'unwilling_to_work_with_dba', label: 'Unwilling to work with DBA' },
    { value: 'other', label: 'Other' },
  ],
};

export function outcomeOrderForContact(
  contactType: string | null | undefined,
  allowed?: OutcomeOption[],
): OutcomeOption[] {
  if (allowed && allowed.length > 0) return allowed;
  const base: PostCallOutcome[] =
    contactType === 'lead' || contactType === 'agent' || contactType === 'buyer'
      ? [
          'no_answer',
          'voicemail',
          'busy',
          'failed',
          'brief_contact',
          'productive_conversation',
          'requested_callback',
          'not_interested',
          'do_not_contact',
          'wrong_number',
        ]
      : [
          'brief_contact',
          'productive_conversation',
          'requested_callback',
          'not_interested',
          'wrong_number',
          'do_not_contact',
          'no_answer',
          'voicemail',
          'busy',
          'failed',
        ];
  return base.map((id) => ({
    id,
    label: POST_CALL_OUTCOME_LABELS[id],
    kind: POST_CALL_TECHNICAL_OUTCOMES.includes(id) ? 'technical' : 'human',
    meaningful_default: id === 'productive_conversation',
    meaningful_confirmable: POST_CALL_MEANINGFUL_CONFIRMABLE.includes(id),
    guidance: POST_CALL_USER_GUIDANCE[id] ?? null,
  }));
}

export function computeMeaningful(outcome: PostCallOutcome, confirmed: boolean): boolean {
  if (outcome === 'productive_conversation') return true;
  if (POST_CALL_MEANINGFUL_CONFIRMABLE.includes(outcome)) return confirmed;
  return false;
}

export function isHumanOutcome(outcome: string | null | undefined): boolean {
  return !!outcome && (POST_CALL_HUMAN_OUTCOMES as string[]).includes(outcome);
}

export function newSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function draftStorageKey(callSid: string | null | undefined, callId?: string | null): string {
  return `dba_post_call_draft_${callId || callSid || 'unknown'}`;
}
